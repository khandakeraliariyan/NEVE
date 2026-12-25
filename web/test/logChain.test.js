import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";

import AdminAuditLog from "../src/server/models/AdminAuditLog.js";
import SensitiveAccessLog from "../src/server/models/SensitiveAccessLog.js";
import { hashChainEvent } from "../src/server/services/hashChain.service.js";
import { createChainedLogEntries, createChainedLogEntry, verifyLogChain } from "../src/server/services/logChain.service.js";

afterEach(() => mock.restoreAll());

// Minimal in-memory stand-in for a chained model.
function fakeModel(entries, fieldsOf) {
    return {
        chainFieldsOf: fieldsOf,
        find: () => ({
            sort: () => ({
                limit: () => ({
                    lean: () => ({
                        cursor: () =>
                            (async function* ordered() {
                                yield* [...entries].sort((a, b) => a.chainSeq - b.chainSeq);
                            })(),
                    }),
                }),
            }),
        }),
    };
}

function buildChain(count) {
    const fieldsOf = SensitiveAccessLog.chainFieldsOf;
    const entries = [];
    let prev = null;
    for (let seq = 1; seq <= count; seq += 1) {
        const entry = {
            chainSeq: seq,
            actor: "507f1f77bcf86cd799439001",
            action: `a${seq}`,
            resourceType: "file",
            resourceId: "507f1f77bcf86cd799439002",
            agreement: null,
            outcome: "allowed",
            details: { n: seq },
            ipAddress: null,
            createdAt: new Date(Date.UTC(2026, 0, seq)),
            prevHash: prev,
        };
        entry.hash = hashChainEvent(fieldsOf(entry), prev);
        prev = entry.hash;
        entries.push(entry);
    }
    return { entries, fieldsOf };
}

test("both log models expose chain fields", () => {
    assert.equal(typeof AdminAuditLog.chainFieldsOf, "function");
    assert.ok(AdminAuditLog.schema.path("chainSeq"));
    assert.ok(SensitiveAccessLog.schema.path("hash"));
});

test("verifies an intact chain", async () => {
    const { entries, fieldsOf } = buildChain(5);
    const result = await verifyLogChain(fakeModel(entries, fieldsOf));
    assert.equal(result.valid, true);
    assert.equal(result.checked, 5);
});

test("detects edited and missing entries", async () => {
    const edited = buildChain(4);
    edited.entries[2].details = { n: 99 };
    const wrap = (chain) => fakeModel(chain.entries, chain.fieldsOf);
    const editedResult = await verifyLogChain(wrap(edited));
    assert.deepEqual([editedResult.valid, editedResult.brokenAtSeq], [false, 3]);

    const missing = buildChain(4);
    missing.entries.splice(1, 1);
    const missingResult = await verifyLogChain(wrap(missing));
    assert.deepEqual([missingResult.valid, missingResult.brokenAtSeq], [false, 2]);
});

test("retries a write that lost the race for a chain position", async () => {
    let calls = 0;
    const model = {
        create: async (data) => {
            calls += 1;
            if (calls < 3) {
                const error = new Error("E11000 duplicate key error index: chainSeq_1");
                error.code = 11000;
                throw error;
            }
            return data;
        },
    };
    assert.deepEqual(await createChainedLogEntry(model, { action: "x" }), { action: "x" });
    assert.equal(calls, 3);
});

test("writes to one log take turns, so requests at the same moment don't compete", async () => {
    let writing = 0;
    let mostAtOnce = 0;
    const model = {
        create: async (data) => {
            writing += 1;
            mostAtOnce = Math.max(mostAtOnce, writing);
            await new Promise((resolve) => setImmediate(resolve));
            writing -= 1;
            return data;
        },
    };
    const saved = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((n) => createChainedLogEntry(model, { n })));
    assert.equal(mostAtOnce, 1);
    assert.deepEqual(saved.map((entry) => entry.n), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("a write that fails doesn't stop the ones after it", async () => {
    const model = {
        create: async (data) => {
            if (data.broken) throw new Error("Not valid.");
            return data;
        },
    };
    const [broken, next] = await Promise.allSettled([createChainedLogEntry(model, { broken: true }), createChainedLogEntry(model, { n: 1 })]);
    assert.equal(broken.reason.message, "Not valid.");
    assert.deepEqual(next.value, { n: 1 });
});

const accessEvent = (n) => ({
    actor: "507f1f77bcf86cd799439001",
    action: `listed_${n}`,
    resourceType: "agreement",
    resourceId: "507f1f77bcf86cd799439002",
});

// Keeps the access log in memory instead of MongoDB.
function memoryLog(insertMany) {
    const stored = [];
    mock.method(SensitiveAccessLog, "findOne", () => ({
        sort: () => ({ select: () => ({ lean: async () => stored.at(-1) ?? null }) }),
    }));
    const insert = mock.method(SensitiveAccessLog, "insertMany", async (entries) =>
        insertMany(stored, entries.map((entry) => entry.toObject()))
    );
    return { stored, insert };
}

test("a list's entries are written together and chained in order", async () => {
    const { stored, insert } = memoryLog(async (log, entries) => log.push(...entries));
    // Twenty agreements on one page used to mean twenty competing writes.
    await createChainedLogEntries(SensitiveAccessLog, Array.from({ length: 20 }, (_, n) => accessEvent(n)));
    assert.equal(insert.mock.callCount(), 1);
    assert.deepEqual(stored.map((entry) => entry.action), Array.from({ length: 20 }, (_, n) => `listed_${n}`));
    const result = await verifyLogChain(fakeModel(stored, SensitiveAccessLog.chainFieldsOf));
    assert.deepEqual([result.valid, result.checked], [true, 20]);

    await createChainedLogEntries(SensitiveAccessLog, []);
    assert.equal(insert.mock.callCount(), 1);
});

test("when another server writes in the middle of a list, only the rest is written again", async () => {
    let interrupted = false;
    const { stored, insert } = memoryLog(async (log, entries) => {
        if (interrupted) return log.push(...entries);
        interrupted = true;
        log.push(...entries.slice(0, 2));
        const other = { ...new SensitiveAccessLog(accessEvent("elsewhere")).toObject(), chainSeq: 3, prevHash: log[1].hash, createdAt: new Date() };
        log.push({ ...other, hash: hashChainEvent(SensitiveAccessLog.chainFieldsOf(other), other.prevHash) });
        const error = new Error("E11000 duplicate key error index: chainSeq_1");
        throw Object.assign(error, { code: 11000, insertedDocs: entries.slice(0, 2) });
    });
    await createChainedLogEntries(SensitiveAccessLog, [0, 1, 2, 3, 4].map(accessEvent));
    assert.equal(insert.mock.callCount(), 2);
    assert.deepEqual(stored.map((entry) => entry.action), ["listed_0", "listed_1", "listed_elsewhere", "listed_2", "listed_3", "listed_4"]);
    const result = await verifyLogChain(fakeModel(stored, SensitiveAccessLog.chainFieldsOf));
    assert.deepEqual([result.valid, result.checked], [true, 6]);
});

test("chained logs refuse updates", async () => {
    await assert.rejects(AdminAuditLog.updateOne({}, { $set: { action: "x" } }).exec(), /can't be modified/);
});
