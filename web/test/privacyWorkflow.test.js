import assert from "node:assert/strict";
import test, { mock } from "node:test";
import mongoose from "mongoose";

import { exportMyData } from "../src/server/controllers/privacy.controller.js";

import DocumentDeletionRequest from "../src/server/models/DocumentDeletionRequest.js";
import SensitiveAccessLog from "../src/server/models/SensitiveAccessLog.js";
import UploadedFile from "../src/server/models/UploadedFile.js";

const objectId = () => new mongoose.Types.ObjectId();

test("document deletion requests require a reason and use supported review states", () => {
    const request = new DocumentDeletionRequest({
        fileId: objectId(),
        requester: objectId(),
        reason: "I uploaded the wrong document.",
    });

    assert.equal(request.validateSync(), undefined);
    request.status = "deleted";
    assert.ok(request.validateSync().errors.status);
});

test("sensitive access logs require actor, action, and a supported resource", () => {
    const log = new SensitiveAccessLog({
        actor: objectId(),
        action: "file_access_url_issued",
        resourceType: "file",
        resourceId: objectId(),
    });

    assert.equal(log.validateSync(), undefined);
    log.resourceType = "public_listing";
    assert.ok(log.validateSync().errors.resourceType);
});

test("uploaded tenancy files support retention dates and legal holds", () => {
    const file = new UploadedFile({
        uploadedBy: objectId(),
        purpose: "tenancy_evidence",
        originalName: "lease.pdf",
        storageKey: "private-evidence/test/lease.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1200,
        retentionUntil: new Date("2030-01-01T00:00:00.000Z"),
        legalHold: true,
    });

    assert.equal(file.validateSync(), undefined);
});

test("the data export leaves out the other party's private statements", async (t) => {
    t.after(() => mock.restoreAll());
    const me = objectId();
    const other = objectId();
    const statement = (author, visibility, body) => ({ _id: objectId(), author, visibility, body });
    const agreement = { _id: objectId(), renter: me, landlord: other, documentFile: null, obligations: [], payments: [] };
    const records = {
        TenancyAgreement: [agreement],
        TenancyCase: [{
            _id: objectId(),
            agreement: agreement._id,
            evidence: [],
            sharedWith: [],
            statements: [statement(me, "private", "My notes"), statement(other, "private", "Their secret notes"), statement(other, "shared", "Their statement")],
        }],
        Property: [{ _id: objectId(), title: "My listing" }],
        SavedSearch: [{ _id: objectId(), name: "Mirpur" }],
    };
    const query = (value) => {
        const chain = { select: () => chain, populate: () => chain, sort: () => chain, lean: async () => value };
        return chain;
    };
    for (const name of mongoose.modelNames()) {
        mock.method(mongoose.model(name), "find", () => query(records[name] ?? []));
        mock.method(mongoose.model(name), "findOne", () => query(null));
        mock.method(mongoose.model(name), "findById", () => query({ _id: me, displayName: "Rina" }));
    }
    mock.method(SensitiveAccessLog, "create", async (doc) => doc);

    const res = { set() { return this; }, type() { return this; }, status() { return this; }, json(body) { this.body = body; return this; } };
    await exportMyData({ neveUser: { _id: me } }, res, (error) => { throw error; });
    const { data } = res.body;
    assert.deepEqual(data.cases[0].statements.map((entry) => entry.body), ["My notes", "Their statement"]);
    assert.equal("sharedWith" in data.cases[0], false);
    assert.equal(data.listings.length, 1);
    assert.equal(data.savedSearches.length, 1);
});
