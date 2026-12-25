import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";
import mongoose from "mongoose";

import { removeCaseEvidence } from "../src/server/controllers/tenancyCase.controller.js";
import SensitiveAccessLog from "../src/server/models/SensitiveAccessLog.js";
import TenancyAgreement from "../src/server/models/TenancyAgreement.js";
import TenancyCase from "../src/server/models/TenancyCase.js";
import { caseForViewer, resolveTenancyCaseAccessScope } from "../src/server/services/tenancyCase.service.js";

afterEach(() => mock.restoreAll());

const objectId = () => new mongoose.Types.ObjectId();

test("tenancy case supports selected evidence and revocable reviewer access", () => {
    const tenancyCase = new TenancyCase({
        agreement: objectId(),
        title: "Deposit dispute",
        createdBy: objectId(),
        evidence: [{ file: objectId(), addedBy: objectId() }],
        sharedWith: [{ user: objectId(), sharedBy: objectId() }],
    });

    assert.equal(tenancyCase.validateSync(), undefined);
    assert.equal(tenancyCase.evidence[0].removedAt, null);
    assert.equal(tenancyCase.sharedWith[0].revokedAt, null);
});

test("tenancy case rejects unsupported statuses", () => {
    const tenancyCase = new TenancyCase({
        agreement: objectId(),
        title: "Deposit dispute",
        createdBy: objectId(),
        status: "liable",
    });

    assert.ok(tenancyCase.validateSync().errors.status);
});

test("only the agreement's parties can open a case, even with old reviewer shares", () => {
    const renter = objectId();
    const formerReviewer = objectId();
    const agreement = { renter, landlord: objectId() };
    const tenancyCase = { sharedWith: [{ user: formerReviewer, revokedAt: null }] };

    assert.equal(resolveTenancyCaseAccessScope({ tenancyCase, agreement, userId: renter }), "manage");
    assert.equal(resolveTenancyCaseAccessScope({ tenancyCase, agreement, userId: objectId() }), null);
    assert.equal(resolveTenancyCaseAccessScope({ tenancyCase, agreement: null, userId: formerReviewer }), null);
    assert.equal(resolveTenancyCaseAccessScope({ tenancyCase, agreement, userId: formerReviewer }), null);
});


test("a case never carries the other party's private statements", () => {
    const [renter, landlord] = [objectId(), objectId()];
    const tenancyCase = new TenancyCase({
        agreement: objectId(),
        title: "Deposit dispute",
        createdBy: renter,
        sharedWith: [{ user: objectId(), sharedBy: renter }],
        statements: [
            { author: renter, authorRole: "renter", body: "My private draft.", visibility: "private" },
            { author: landlord, authorRole: "landlord", body: "Our shared side.", visibility: "shared" },
        ],
    });
    for (const source of [tenancyCase, tenancyCase.toObject()]) {
        assert.deepEqual(caseForViewer(source, renter).statements.map((s) => s.body), ["My private draft.", "Our shared side."]);
        const forLandlord = caseForViewer(source, landlord);
        assert.deepEqual(forLandlord.statements.map((s) => s.body), ["Our shared side."]);
        assert.equal(forLandlord.sharedWith, undefined);
    }
    // Once names are filled in, the author is an object.
    const populated = { ...tenancyCase.toObject(), statements: [{ author: { _id: renter, displayName: "Rina" }, body: "Draft", visibility: "private" }] };
    assert.equal(caseForViewer(populated, renter).statements.length, 1);
    assert.equal(caseForViewer(populated, landlord).statements.length, 0);
});

test("only the person who added a file can take it out of an open case", async () => {
    const [renter, landlord, file] = [objectId(), objectId(), objectId()];
    const agreement = { _id: objectId(), renter, landlord };
    const saved = mock.fn(async () => {});
    const remove = async (user, status = "open") => {
        const evidence = [{ file, addedBy: renter, removedAt: null }];
        const tenancyCase = { _id: objectId(), agreement: agreement._id, status, evidence, save: saved };
        mock.method(TenancyCase, "findById", async () => tenancyCase);
        mock.method(TenancyAgreement, "findOne", () => ({ select: async () => agreement }));
        mock.method(SensitiveAccessLog, "create", async (entry) => entry);
        const res = { statusCode: 200, set() { return this; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
        await removeCaseEvidence({ params: { caseId: String(tenancyCase._id), fileId: String(file) }, neveUser: { _id: user } }, res, (error) => { throw error; });
        mock.restoreAll();
        return { status: res.statusCode, removedAt: evidence[0].removedAt, message: res.body.message };
    };
    assert.deepEqual(await remove(landlord), { status: 403, removedAt: null, message: "Only the person who added this file can remove it." });
    assert.deepEqual(await remove(renter, "closed"), { status: 409, removedAt: null, message: "This case is closed." });
    assert.equal(saved.mock.callCount(), 0);
    const own = await remove(renter);
    assert.equal(own.status, 200);
    assert.ok(own.removedAt instanceof Date);
});
