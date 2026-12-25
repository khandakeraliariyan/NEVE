import assert from "node:assert/strict";
import test, { mock } from "node:test";
import mongoose from "mongoose";

import { REVIEW_ELIGIBLE_VIEWING_STATUSES } from "../src/server/controllers/review.controller.js";
import { moderateReview } from "../src/server/controllers/reviewModeration.controller.js";
import AdminAuditLog from "../src/server/models/AdminAuditLog.js";
import Review from "../src/server/models/Review.js";
import ViewingRequest from "../src/server/models/ViewingRequest.js";

test("review eligibility uses viewing statuses that exist in the schema", () => {
    const viewingStatuses = ViewingRequest.schema.path("status").enumValues;

    for (const status of REVIEW_ELIGIBLE_VIEWING_STATUSES) {
        assert.ok(viewingStatuses.includes(status), status);
    }
});

test("only a viewing the landlord accepted makes a renter eligible to review", () => {
    assert.ok(REVIEW_ELIGIBLE_VIEWING_STATUSES.includes("confirmed"));
    assert.ok(!REVIEW_ELIGIBLE_VIEWING_STATUSES.includes("requested"));
    assert.ok(!REVIEW_ELIGIBLE_VIEWING_STATUSES.includes("declined"));
    assert.ok(!REVIEW_ELIGIBLE_VIEWING_STATUSES.includes("cancelled"));
});

test("hiding or restoring a review goes into the admin audit log", async (t) => {
    t.after(() => mock.restoreAll());
    const reviewId = new mongoose.Types.ObjectId();
    const admin = { _id: new mongoose.Types.ObjectId(), role: "admin" };
    mock.method(Review, "findByIdAndUpdate", async (_id, update) => ({ _id: reviewId, property: "p1", ...update.$set }));
    mock.method(AdminAuditLog, "findOne", () => ({ sort: () => ({ select: () => ({ lean: async () => null }) }) }));
    const audited = mock.method(AdminAuditLog, "create", async (doc) => doc);

    for (const [body, action] of [[{ action: "hide", reason: "Abusive language" }, "review_hidden"], [{ action: "restore" }, "review_restored"]]) {
        const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(payload) { this.body = payload; return this; } };
        await moderateReview({ params: { reviewId: String(reviewId) }, body, neveUser: admin }, res, (error) => { throw error; });
        assert.equal(res.statusCode, 200);
        const entry = audited.mock.calls.at(-1).arguments[0];
        assert.equal(entry.action, action);
        assert.equal(entry.targetType, "review");
        // The log refuses an action or record type it doesn't know.
        assert.equal(new AdminAuditLog(entry).validateSync(), undefined);
    }
});
