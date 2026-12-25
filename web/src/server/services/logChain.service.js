import { hashChainEvent } from "./hashChain.service.js";

// Mongoose plugin that makes an append-only log tamper-evident. Every new
// entry gets the next chainSeq, the previous entry's hash, and a SHA-256 of
// its own content. A unique index on chainSeq stops two writers from both
// taking the same position; the losing write is retried (see below).

const lastEntryOf = (Model) =>
    Model.findOne({ chainSeq: { $type: "number" } })
        .sort({ chainSeq: -1 })
        .select("chainSeq hash")
        .lean();

function linkTo(entry, previous) {
    const now = new Date();
    if (!entry.createdAt) entry.createdAt = now;
    if (!entry.updatedAt) entry.updatedAt = entry.createdAt;
    entry.chainSeq = (previous?.chainSeq ?? 0) + 1;
    entry.prevHash = previous?.hash ?? null;
    entry.hash = hashChainEvent(entry.constructor.chainFieldsOf(entry), entry.prevHash);
}

export function logChainPlugin(schema, { fields }) {
    schema.add({
        chainSeq: { type: Number, default: null },
        prevHash: { type: String, default: null },
        hash: { type: String, default: null },
    });
    schema.index(
        { chainSeq: 1 },
        { unique: true, partialFilterExpression: { chainSeq: { $type: "number" } } }
    );
    schema.statics.chainFieldsOf = fields;

    schema.pre("save", async function chainEntry() {
        if (!this.isNew || this.chainSeq != null) return;
        linkTo(this, await lastEntryOf(this.constructor));
    });

    // Chained entries are append-only.
    for (const hook of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne"]) {
        schema.pre(hook, function blockChainedUpdates() {
            throw new Error("Chained log entries can't be modified.");
        });
    }
}

const DUPLICATE_KEY = 11000;
const MAX_ATTEMPTS = 30;

// Writes to one log take turns within this server, so requests that arrive
// together never compete for a position. Kept on globalThis because Next.js
// can load this file once per route bundle.
const turns = (globalThis.__neveLogTurns ??= new WeakMap());

function takeTurn(Model, write) {
    const turn = (turns.get(Model) ?? Promise.resolve()).then(write);
    turns.set(Model, turn.catch(() => {}));
    return turn;
}

// Another server can still take the position first. That write reads the
// chain again and retries after a short random pause.
async function retryWhenBeaten(write) {
    for (let attempt = 1; ; attempt += 1) {
        try {
            return await write();
        } catch (error) {
            const chainConflict = error?.code === DUPLICATE_KEY && /chainSeq/.test(String(error.message));
            if (!chainConflict || attempt >= MAX_ATTEMPTS) throw error;
            await new Promise((resolve) => setTimeout(resolve, Math.random() * Math.min(20 * attempt, 200)));
        }
    }
}

export function createChainedLogEntry(Model, data) {
    return takeTurn(Model, () => retryWhenBeaten(() => Model.create(data)));
}

// Adds several entries with one write, in order. A list of twenty agreements
// needs twenty entries, and one round trip for each would slow the page.
export async function createChainedLogEntries(Model, items) {
    let waiting = items;
    if (!waiting.length) return;
    await takeTurn(Model, () =>
        retryWhenBeaten(async () => {
            let previous = await lastEntryOf(Model);
            const entries = waiting.map((data) => {
                const entry = new Model(data);
                linkTo(entry, previous);
                previous = entry;
                return entry;
            });
            try {
                await Model.insertMany(entries);
            } catch (error) {
                // Entries before the lost position are saved; only the rest try again.
                waiting = waiting.slice(error.insertedDocs?.length ?? 0);
                throw error;
            }
        })
    );
}

// Streams the whole chain in order and verifies it.
export async function verifyLogChain(Model, { limit = 100000 } = {}) {
    const cursor = Model.find({ chainSeq: { $type: "number" } })
        .sort({ chainSeq: 1 })
        .limit(limit)
        .lean()
        .cursor();

    let expectedSeq = null;
    let previousHash = null;
    let checked = 0;
    for await (const entry of cursor) {
        if (expectedSeq === null) {
            expectedSeq = entry.chainSeq;
            if (entry.chainSeq !== 1 || entry.prevHash !== null) {
                return { valid: false, checked, brokenAtSeq: entry.chainSeq, reason: "The chain doesn't start at its first entry." };
            }
        }
        if (entry.chainSeq !== expectedSeq) {
            return { valid: false, checked, brokenAtSeq: expectedSeq, reason: "An entry is missing from the chain." };
        }
        if (entry.prevHash !== previousHash) {
            return { valid: false, checked, brokenAtSeq: entry.chainSeq, reason: "An entry doesn't point to the entry before it." };
        }
        if (hashChainEvent(Model.chainFieldsOf(entry), entry.prevHash) !== entry.hash) {
            return { valid: false, checked, brokenAtSeq: entry.chainSeq, reason: "An entry's content doesn't match its hash." };
        }
        previousHash = entry.hash;
        expectedSeq += 1;
        checked += 1;
    }
    return { valid: true, checked, brokenAtSeq: null, headHash: previousHash };
}
