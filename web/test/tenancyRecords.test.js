import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";
import mongoose from "mongoose";

import ConditionReport from "../src/server/models/ConditionReport.js";
import MaintenanceRequest from "../src/server/models/MaintenanceRequest.js";
import Notification from "../src/server/models/Notification.js";
import SensitiveAccessLog from "../src/server/models/SensitiveAccessLog.js";
import TenancyAgreement from "../src/server/models/TenancyAgreement.js";
import TenancyDocument from "../src/server/models/TenancyDocument.js";
import TenancyEvidenceLink from "../src/server/models/TenancyEvidenceLink.js";
import User from "../src/server/models/User.js";
import { addAgreementPayment, listTenancyAgreements } from "../src/server/controllers/tenancyAgreement.controller.js";
import { reviewConditionEntry, updateMaintenanceRequest } from "../src/server/controllers/tenancyOperations.controller.js";
import { findAgreementForEvidenceFile } from "../src/server/services/tenancyAgreement.service.js";

afterEach(() => mock.restoreAll());

const id = () => new mongoose.Types.ObjectId();
const lean = (value) => ({ lean: async () => value });
const renter = id();
const landlord = id();

async function run(handler, req) {
    const res = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
        set() { return this; },
    };
    await handler({ params: {}, body: {}, query: {}, ...req }, res, (error) => { throw error; });
    return res;
}

const as = (user, role) => ({ neveUser: { _id: user, role } });

function stubRecords(agreement) {
    mock.method(TenancyAgreement, "findOne", async () => agreement);
    mock.method(SensitiveAccessLog, "findOne", () => ({ sort: () => ({ select: () => lean(null) }) }));
    mock.method(SensitiveAccessLog, "create", async (doc) => doc);
    // Nobody is notified in these tests.
    mock.method(User, "find", () => ({ select: () => lean([]) }));
    mock.method(Notification, "create", async (doc) => doc);
}

const agreementRecord = (extra = {}) => ({ _id: id(), renter, landlord, payments: [], auditTrail: [], save: mock.fn(async () => {}), ...extra });

test("a payment says who paid it", async () => {
    const agreement = agreementRecord();
    stubRecords(agreement);
    const record = (body) => run(addAgreementPayment, {
        ...as(landlord, "landlord"),
        params: { agreementId: String(agreement._id) },
        body: { paymentType: "deposit", amountBdt: 50000, paidAt: "2027-01-05", ...body },
    });

    // The landlord records the renter's rent far more often than their own payment.
    assert.equal((await record()).body.data.payer, "renter");
    // Returning the deposit.
    assert.equal((await record({ payer: "landlord" })).body.data.payer, "landlord");
    assert.equal((await record({ payer: "someone else" })).statusCode, 400);
    assert.equal(agreement.payments.length, 2);
    assert.ok(agreement.payments.every((payment) => payment.recordedBy === landlord));
});

test("a repair that's reopened isn't finished any more", async () => {
    const agreement = agreementRecord();
    stubRecords(agreement);
    const request = { _id: id(), agreement: agreement._id, title: "Leak", submittedBy: renter, status: "in_progress", completedAt: null, history: [], save: mock.fn(async () => {}) };
    mock.method(MaintenanceRequest, "findById", async () => request);
    const move = (status) => run(updateMaintenanceRequest, { ...as(landlord, "landlord"), params: { requestId: String(request._id) }, body: { status } });

    assert.equal((await move("completed")).statusCode, 200);
    assert.ok(request.completedAt instanceof Date);
    assert.equal((await move("in_progress")).statusCode, 200);
    assert.equal(request.completedAt, null);
});

test("only the other party confirms or disputes a condition entry", async () => {
    const agreement = agreementRecord();
    stubRecords(agreement);
    const entry = { _id: id(), recordedBy: renter, supersedes: null, reviewEvents: [] };
    const report = { _id: id(), reportType: "move_in", entries: Object.assign([entry], { id: () => entry }), save: mock.fn(async () => {}) };
    mock.method(ConditionReport, "findOne", async () => report);
    const review = (user, role) => run(reviewConditionEntry, {
        ...as(user, role),
        params: { agreementId: String(agreement._id), reportId: String(report._id), entryId: String(entry._id) },
        body: { decision: "confirmed" },
    });

    assert.equal((await review(renter, "renter")).statusCode, 403);
    assert.equal(entry.reviewEvents.length, 0);
    assert.equal((await review(landlord, "landlord")).statusCode, 200);
    assert.equal(entry.reviewEvents.length, 1);
});

test("a private document doesn't open its file to the other party", async () => {
    const file = id();
    for (const Model of [TenancyEvidenceLink, ConditionReport, MaintenanceRequest]) mock.method(Model, "distinct", async () => []);
    const documents = mock.method(TenancyDocument, "distinct", async () => []);
    const find = mock.method(TenancyAgreement, "findOne", async () => null);
    await findAgreementForEvidenceFile(file, landlord);

    // Only shared documents and the person's own private ones count.
    const [, documentFilter] = documents.mock.calls[0].arguments;
    assert.deepEqual(documentFilter.$or, [{ visibility: { $ne: "private" } }, { owner: landlord }]);
    // And only in agreements they're part of.
    assert.deepEqual(find.mock.calls[0].arguments[0].$and[0], { $or: [{ renter: landlord }, { landlord }] });
});

test("a long list of agreements writes its access entries together", async () => {
    // One write for each agreement at the same moment made them compete for the
    // same place in the log, and the whole page failed from six agreements on.
    const agreements = Array.from({ length: 12 }, () => ({ _id: id(), title: "Flat" }));
    const chain = { populate: () => chain, sort: () => chain, skip: () => chain, limit: () => chain, lean: async () => agreements };
    mock.method(TenancyAgreement, "find", () => chain);
    mock.method(TenancyAgreement, "countDocuments", async () => agreements.length);
    mock.method(SensitiveAccessLog, "findOne", () => ({ sort: () => ({ select: () => lean(null) }) }));
    const single = mock.method(SensitiveAccessLog, "create", async (doc) => doc);
    const together = mock.method(SensitiveAccessLog, "insertMany", async (docs) => docs);

    const res = await run(listTenancyAgreements, as(renter, "renter"));
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.length, 12);
    assert.equal(single.mock.callCount(), 0);
    assert.equal(together.mock.callCount(), 1);
    const entries = together.mock.calls[0].arguments[0];
    assert.deepEqual(entries.map((entry) => entry.chainSeq), agreements.map((_, index) => index + 1));
    assert.ok(entries.every((entry) => entry.action === "tenancy_agreement_listed"));
});
