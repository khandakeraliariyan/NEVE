import assert from "node:assert/strict";
import test from "node:test";

import mongoose from "mongoose";

import TenancyAgreement from "../src/server/models/TenancyAgreement.js";
import {
    AGREEMENT_AUDIT_LIMIT,
    agreementEventFields,
    appendAgreementEventAtomically,
    verifyHashChain,
} from "../src/server/services/hashChain.service.js";
import { appendAuditEvent } from "../src/server/services/tenancyAgreement.service.js";

const agreementId = new mongoose.Types.ObjectId();
const actor = new mongoose.Types.ObjectId();
const fieldsOf = (event) => agreementEventFields(agreementId, event);
const tick = () => new Promise((resolve) => setImmediate(resolve));

// Stands in for the agreements collection: aggregate reads the history's last
// hash and updateOne applies the head-checked $push, like MongoDB, with a
// pause in each so concurrent appends interleave.
function fakeAgreementModel(trail = []) {
    const lastHash = () => trail.at(-1)?.hash ?? null;
    return {
        trail,
        updates: 0,
        async aggregate() {
            await tick();
            return [{ _id: agreementId, lastHash: lastHash() }];
        },
        async updateOne(filter, update) {
            await tick();
            this.updates += 1;
            const expected = filter.$expr.$eq[1];
            if (lastHash() !== expected) return { matchedCount: 0 };
            const { $each, $slice } = update.$push.auditTrail;
            trail.push(...$each);
            const keep = -$slice;
            if (trail.length > keep) trail.splice(0, trail.length - keep);
            return { matchedCount: 1 };
        },
    };
}

test("concurrent appends stay one valid chain", async () => {
    const Model = fakeAgreementModel();
    await Promise.all(
        ["status_changed_to_disputed", "payment_recorded", "clause_added", "obligation_added"].map((action) =>
            appendAgreementEventAtomically(Model, agreementId, { actor, action, targetType: "agreement", targetId: null })
        )
    );

    assert.equal(Model.trail.length, 4);
    assert.ok(Model.updates > 4, "some appends lost the race and retried");
    const result = verifyHashChain(Model.trail, fieldsOf);
    assert.equal(result.valid, true);
    assert.equal(result.checked, 4);
});

test("an append chains onto legacy events that have no hash", async () => {
    const Model = fakeAgreementModel([{ actor, action: "agreement_created", createdAt: new Date("2026-01-01") }]);
    const entry = await appendAgreementEventAtomically(Model, agreementId, { actor, action: "clause_added" });
    assert.equal(entry.prevHash, null);
    assert.equal(verifyHashChain(Model.trail, fieldsOf).valid, true);
});

test("the history keeps the latest events and the update trims it", async () => {
    const Model = fakeAgreementModel();
    for (let index = 0; index < AGREEMENT_AUDIT_LIMIT + 3; index += 1) {
        await appendAgreementEventAtomically(Model, agreementId, { actor, action: `event_${index}` });
    }
    assert.equal(Model.trail.length, AGREEMENT_AUDIT_LIMIT);
    assert.equal(Model.trail.at(-1).action, `event_${AGREEMENT_AUDIT_LIMIT + 2}`);
    const result = verifyHashChain(Model.trail, fieldsOf);
    assert.equal(result.valid, true);
    assert.equal(result.truncated, true);
});

test("an append gives up after repeated conflicts instead of forking the chain", async () => {
    const Model = {
        aggregate: async () => [{ lastHash: null }],
        updateOne: async () => ({ matchedCount: 0 }),
    };
    await assert.rejects(
        appendAgreementEventAtomically(Model, agreementId, { actor, action: "x" }, { attempts: 3 }),
        /kept changing/
    );
});

test("an append to a missing agreement fails", async () => {
    const Model = { aggregate: async () => [], updateOne: async () => ({ matchedCount: 0 }) };
    await assert.rejects(appendAgreementEventAtomically(Model, agreementId, { actor, action: "x" }), /not found/);
});

test("on a stored agreement, events are queued and written after the save", async (t) => {
    const agreement = TenancyAgreement.hydrate({
        _id: agreementId,
        property: new mongoose.Types.ObjectId(),
        inquiry: new mongoose.Types.ObjectId(),
        createdBy: actor,
        renter: actor,
        landlord: new mongoose.Types.ObjectId(),
        title: "Flat 3B",
        status: "shared",
        auditTrail: [],
    });

    agreement.status = "disputed";
    appendAuditEvent(agreement, actor, "status_changed_to_disputed");
    appendAuditEvent(agreement, actor, "clause_added", "clause", new mongoose.Types.ObjectId());

    // The save itself no longer carries the history.
    assert.equal(agreement.auditTrail.length, 0);
    assert.equal(agreement.isModified("auditTrail"), false);
    assert.equal(agreement.$locals.pendingAuditEvents.length, 2);

    const Model = fakeAgreementModel();
    t.mock.method(TenancyAgreement, "aggregate", (...args) => Model.aggregate(...args));
    t.mock.method(TenancyAgreement, "updateOne", (...args) => Model.updateOne(...args));
    const saved = [];
    t.mock.method(TenancyAgreement.collection, "updateOne", async (filter, update) => {
        saved.push(update);
        return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
    });

    await agreement.save();

    assert.equal(saved.length, 1);
    assert.equal(saved[0].$set.status, "disputed");
    assert.equal(saved[0].$push, undefined);
    assert.deepEqual(Model.trail.map((event) => event.action), ["status_changed_to_disputed", "clause_added"]);
    assert.equal(verifyHashChain(Model.trail, fieldsOf).valid, true);
    assert.deepEqual(agreement.$locals.pendingAuditEvents, []);
});
