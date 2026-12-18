import assert from "node:assert/strict";
import test from "node:test";

import mongoose from "mongoose";

import {
    getTenancyAgreement,
    updateAgreementObligation,
} from "../src/server/controllers/tenancyAgreement.controller.js";
import SensitiveAccessLog from "../src/server/models/SensitiveAccessLog.js";
import TenancyAgreement from "../src/server/models/TenancyAgreement.js";

const id = () => new mongoose.Types.ObjectId();

function response() {
    return {
        statusCode: 200,
        headers: {},
        set(name, value) {
            this.headers[name] = value;
            return this;
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
}

const failOnError = (error) => {
    throw error;
};

test("updating an obligation with a malformed agreement ID is a 400, not a server error", async (t) => {
    const findOne = t.mock.method(TenancyAgreement, "findOne", async () => {
        throw new Error("should not query");
    });
    const res = response();
    await updateAgreementObligation(
        { params: { agreementId: "not-an-id", obligationId: String(id()) }, body: { status: "completed" }, neveUser: { _id: id(), role: "renter" } },
        res,
        failOnError
    );
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, "Invalid agreement ID.");
    assert.equal(findOne.mock.callCount(), 0);
});

test("opening an agreement is logged as access and leaves its history and document untouched", async (t) => {
    const renter = id();
    const agreement = TenancyAgreement.hydrate({
        _id: id(),
        property: id(),
        inquiry: id(),
        createdBy: renter,
        renter,
        landlord: id(),
        title: "Flat 3B",
        status: "shared",
        auditTrail: [],
    });
    t.mock.method(TenancyAgreement, "findOne", async () => agreement);
    t.mock.method(agreement, "populate", async () => agreement);
    const save = t.mock.method(agreement, "save", async () => agreement);
    const logged = [];
    t.mock.method(SensitiveAccessLog, "create", async (entry) => {
        logged.push(entry);
        return entry;
    });

    const res = response();
    await getTenancyAgreement(
        { params: { agreementId: String(agreement._id) }, neveUser: { _id: renter, role: "renter" }, ip: "203.0.113.7" },
        res,
        failOnError
    );

    assert.equal(res.statusCode, 200);
    assert.equal(save.mock.callCount(), 0);
    assert.equal(agreement.auditTrail.length, 0);
    assert.equal(agreement.$locals.pendingAuditEvents, undefined);
    assert.deepEqual(logged.map((entry) => entry.action), ["agreement_viewed"]);
    assert.equal(String(logged[0].agreement), String(agreement._id));
});
