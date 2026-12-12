import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

import TenancyCase from "../src/server/models/TenancyCase.js";
import { resolveTenancyCaseAccessScope } from "../src/server/services/tenancyCase.service.js";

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

