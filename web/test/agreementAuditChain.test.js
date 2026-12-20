import assert from "node:assert/strict";
import test from "node:test";

import mongoose from "mongoose";

import TenancyAgreement from "../src/server/models/TenancyAgreement.js";
import {
    AGREEMENT_AUDIT_LIMIT,
    agreementEventFields,
    drainAgreementEvents,
    verifyHashChain,
} from "../src/server/services/hashChain.service.js";
import { finishAgreementHistory } from "../src/server/services/notificationReminders.service.js";
import { appendAuditEvent } from "../src/server/services/tenancyAgreement.service.js";

const agreementId = new mongoose.Types.ObjectId();
const actor = new mongoose.Types.ObjectId();
const fieldsOf = (event) => agreementEventFields(agreementId, event);
const tick = () => new Promise((resolve) => setImmediate(resolve));

const waiting = (action) => ({ _id: new mongoose.Types.ObjectId(), actor, action, targetType: "agreement", targetId: null, createdAt: new Date() });

// Stands in for the agreements collection: aggregate reads the history's last
// hash and the oldest waiting event, and updateOne moves that event, like
// MongoDB, with a pause in each so concurrent requests interleave.
function fakeAgreementModel({ trail = [], pending = [] } = {}) {
    const lastHash = () => trail.at(-1)?.hash ?? null;
    return {
        trail,
        pending,
        updates: 0,
        async aggregate() {
            await tick();
            return [{ _id: agreementId, lastHash: lastHash(), next: pending[0] }];
        },
        async updateOne(filter, update) {
            await tick();
            this.updates += 1;
            const index = pending.findIndex((event) => String(event._id) === String(filter["pendingAuditEvents._id"]));
            if (index === -1 || lastHash() !== filter.$expr.$eq[1]) return { matchedCount: 0 };
            assert.equal(String(update.$pull.pendingAuditEvents._id), String(pending[index]._id));
            pending.splice(index, 1);
            const { $each, $slice } = update.$push.auditTrail;
            trail.push(...$each);
            const keep = -$slice;
            if (trail.length > keep) trail.splice(0, trail.length - keep);
            return { matchedCount: 1 };
        },
    };
}

function storedAgreement() {
    return TenancyAgreement.hydrate({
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
}

// Sends the document's own save to the fake collection, so its waiting events
// are stored there, and returns the updates it made.
function mockSave(t, Model) {
    const saved = [];
    t.mock.method(TenancyAgreement.collection, "updateOne", async (filter, update) => {
        saved.push(update);
        Model.pending.push(...(update.$push?.pendingAuditEvents?.$each ?? []));
        return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
    });
    t.mock.method(TenancyAgreement, "aggregate", (...args) => Model.aggregate(...args));
    t.mock.method(TenancyAgreement, "updateOne", (...args) => Model.updateOne(...args));
    return saved;
}

test("concurrent requests record each event once, in one valid chain", async () => {
    const actions = ["status_changed_to_disputed", "payment_recorded", "clause_added", "obligation_added"];
    const Model = fakeAgreementModel({ pending: actions.map(waiting) });
    const counts = await Promise.all(actions.map(() => drainAgreementEvents(Model, agreementId)));

    assert.deepEqual(Model.trail.map((event) => event.action), actions);
    assert.equal(counts.reduce((sum, n) => sum + n, 0), 4);
    assert.equal(Model.pending.length, 0);
    assert.ok(Model.updates > 4, "some requests lost the race and retried");
    const result = verifyHashChain(Model.trail, fieldsOf);
    assert.equal(result.valid, true);
    assert.equal(result.checked, 4);
});

test("an event chains onto legacy events that have no hash", async () => {
    const Model = fakeAgreementModel({
        trail: [{ actor, action: "agreement_created", createdAt: new Date("2026-01-01") }],
        pending: [waiting("clause_added")],
    });
    assert.equal(await drainAgreementEvents(Model, agreementId), 1);
    assert.equal(Model.trail.at(-1).prevHash, null);
    assert.equal(verifyHashChain(Model.trail, fieldsOf).valid, true);
});

test("the history keeps the latest events and the update trims it", async () => {
    const Model = fakeAgreementModel({ pending: Array.from({ length: AGREEMENT_AUDIT_LIMIT + 3 }, (_, i) => waiting(`event_${i}`)) });
    await drainAgreementEvents(Model, agreementId);
    assert.equal(Model.trail.length, AGREEMENT_AUDIT_LIMIT);
    assert.equal(Model.trail.at(-1).action, `event_${AGREEMENT_AUDIT_LIMIT + 2}`);
    const result = verifyHashChain(Model.trail, fieldsOf);
    assert.equal(result.valid, true);
    assert.equal(result.truncated, true);
});

test("recording gives up after repeated conflicts instead of forking the chain", async () => {
    const Model = {
        aggregate: async () => [{ lastHash: null, next: waiting("x") }],
        updateOne: async () => ({ matchedCount: 0 }),
    };
    await assert.rejects(drainAgreementEvents(Model, agreementId, { attempts: 3 }), /kept changing/);
});

test("recording history on a missing agreement fails", async () => {
    const Model = { aggregate: async () => [], updateOne: async () => ({ matchedCount: 0 }) };
    await assert.rejects(drainAgreementEvents(Model, agreementId), /not found/);
});

test("a change and its events are stored by the same write, then chained", async (t) => {
    const agreement = storedAgreement();
    const Model = fakeAgreementModel();
    const saved = mockSave(t, Model);

    agreement.status = "disputed";
    appendAuditEvent(agreement, actor, "status_changed_to_disputed");
    appendAuditEvent(agreement, actor, "clause_added", "clause", new mongoose.Types.ObjectId());
    assert.equal(agreement.isModified("auditTrail"), false);
    await agreement.save();

    assert.equal(saved.length, 1);
    assert.equal(saved[0].$set.status, "disputed");
    assert.equal(saved[0].$push.pendingAuditEvents.$each.length, 2);
    assert.equal(saved[0].$push.auditTrail, undefined);
    assert.deepEqual(Model.trail.map((event) => event.action), ["status_changed_to_disputed", "clause_added"]);
    assert.equal(Model.pending.length, 0);
    assert.equal(verifyHashChain(Model.trail, fieldsOf).valid, true);
});

test("if chaining fails, the save still succeeds and the event is recorded later", async (t) => {
    const agreement = storedAgreement();
    const Model = fakeAgreementModel();
    mockSave(t, Model);
    t.mock.method(console, "error", () => {});
    const chain = Model.updateOne;
    Model.updateOne = async () => {
        throw new Error("connection dropped");
    };

    agreement.status = "disputed";
    appendAuditEvent(agreement, actor, "status_changed_to_disputed");
    await agreement.save();
    assert.equal(Model.trail.length, 0);
    assert.deepEqual(Model.pending.map((event) => event.action), ["status_changed_to_disputed"]);

    // The reminders job finds the waiting event and finishes the history.
    Model.updateOne = chain;
    Model.find = () => ({ select: () => ({ limit: () => ({ lean: async () => [{ _id: agreementId }] }) }) });
    assert.equal(await finishAgreementHistory(new Date(), { AgreementModel: Model }), 1);
    assert.deepEqual(Model.trail.map((event) => event.action), ["status_changed_to_disputed"]);
    assert.equal(verifyHashChain(Model.trail, fieldsOf).valid, true);
});
