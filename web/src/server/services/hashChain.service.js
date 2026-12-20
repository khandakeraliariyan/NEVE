import { createHash } from "node:crypto";

// Tamper-evident history: each event stores the SHA-256 of its own content
// plus the previous event's hash, so editing, removing or reordering an
// earlier event breaks every hash after it.

const idOf = (value) => (value == null ? null : String(value._id ?? value));

function canonical(value) {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(canonical);
    if (typeof value === "object") {
        if (typeof value.toHexString === "function") return value.toHexString();
        return Object.fromEntries(
            Object.keys(value)
                .sort()
                .map((key) => [key, canonical(value[key])])
        );
    }
    return value;
}

export function sha256Hex(input) {
    return createHash("sha256").update(input).digest("hex");
}

export function hashChainEvent(fields, prevHash) {
    return sha256Hex(JSON.stringify({ prevHash: prevHash ?? null, event: canonical(fields) }));
}

// The fields of an agreement audit event that the hash covers.
export function agreementEventFields(agreementId, event) {
    return {
        agreement: idOf(agreementId),
        actor: idOf(event.actor),
        action: event.action,
        targetType: event.targetType ?? "agreement",
        targetId: idOf(event.targetId),
        createdAt: new Date(event.createdAt).toISOString(),
    };
}

// Checks a list of events in order. Events written before hashing existed
// (no hash) are skipped. If older events were trimmed, the first hashed
// event's prevHash can't be checked, which is reported as `truncated`.
export function verifyHashChain(events, fieldsOf) {
    let previousHash = null;
    let checked = 0;
    let started = false;
    let truncated = false;

    for (let index = 0; index < events.length; index += 1) {
        const event = events[index];
        if (!event.hash) {
            if (started) {
                return { valid: false, checked, brokenAt: index, reason: "An event after the start of the chain has no hash." };
            }
            continue;
        }
        if (!started) {
            started = true;
            truncated = event.prevHash != null;
        } else if (event.prevHash !== previousHash) {
            return { valid: false, checked, brokenAt: index, reason: "An event doesn't point to the event before it." };
        }
        if (hashChainEvent(fieldsOf(event), event.prevHash) !== event.hash) {
            return { valid: false, checked, brokenAt: index, reason: "An event's content doesn't match its hash." };
        }
        previousHash = event.hash;
        checked += 1;
    }

    return { valid: true, checked, brokenAt: null, truncated, headHash: previousHash };
}

// Adds hash and prevHash to a new agreement audit event and appends it.
export function appendChainedAgreementEvent(agreement, event) {
    const trail = agreement.auditTrail;
    const last = trail.length ? trail[trail.length - 1] : null;
    const prevHash = last?.hash ?? null;
    const entry = { ...event, createdAt: event.createdAt ?? new Date() };
    entry.prevHash = prevHash;
    entry.hash = hashChainEvent(agreementEventFields(agreement._id, entry), prevHash);
    trail.push(entry);
    return entry;
}

// Events kept on an agreement; older ones are trimmed (see verifyHashChain).
export const AGREEMENT_AUDIT_LIMIT = 100;

// Moves an agreement's waiting history events (pendingAuditEvents, saved along
// with the change they describe) onto its hash chain, oldest first. Each move
// is one atomic update that only applies while the event is still waiting and
// the stored history still ends with the hash the event points to. So two
// requests at once can't both chain onto the same event (which verifyHashChain
// would report as a break) or record an event twice; the one that loses reads
// again and retries. Returns how many events this call recorded.
export async function drainAgreementEvents(Model, agreementId, { attempts = 8 } = {}) {
    let recorded = 0;
    let conflicts = 0;
    while (conflicts < attempts) {
        const [state] = await Model.aggregate([
            { $match: { _id: agreementId } },
            {
                $project: {
                    lastHash: { $ifNull: [{ $arrayElemAt: ["$auditTrail.hash", -1] }, null] },
                    next: { $arrayElemAt: ["$pendingAuditEvents", 0] },
                },
            },
        ]);
        if (!state) {
            throw new Error("Agreement not found while recording its history.");
        }
        if (!state.next) return recorded;
        const { _id: eventId, actor, action, targetType, targetId, createdAt } = state.next;
        const prevHash = state.lastHash ?? null;
        const entry = { actor, action, targetType, targetId, createdAt, prevHash };
        entry.hash = hashChainEvent(agreementEventFields(agreementId, entry), prevHash);
        const result = await Model.updateOne(
            {
                _id: agreementId,
                "pendingAuditEvents._id": eventId,
                $expr: {
                    $eq: [{ $ifNull: [{ $arrayElemAt: ["$auditTrail.hash", -1] }, null] }, prevHash],
                },
            },
            {
                $push: { auditTrail: { $each: [entry], $slice: -AGREEMENT_AUDIT_LIMIT } },
                $pull: { pendingAuditEvents: { _id: eventId } },
            }
        );
        if (result.matchedCount === 1) {
            recorded += 1;
            conflicts = 0;
        } else {
            conflicts += 1;
        }
    }
    throw new Error("Couldn't record the agreement history: it kept changing.");
}
