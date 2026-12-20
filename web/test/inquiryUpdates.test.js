import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";

import mongoose from "mongoose";

import { getInquiryUpdates } from "../src/server/controllers/inquiry.controller.js";
import Inquiry from "../src/server/models/Inquiry.js";
import InquiryMessage from "../src/server/models/InquiryMessage.js";
import Property from "../src/server/models/Property.js";

afterEach(() => mock.restoreAll());

const id = () => new mongoose.Types.ObjectId();

// Mocks a model's count and newest record, and keeps the filters it was asked for.
function stub(Model, state) {
    const filters = [];
    mock.method(Model, "countDocuments", async (filter) => {
        filters.push(filter);
        return state.count;
    });
    mock.method(Model, "findOne", () => ({ sort: () => ({ select: () => ({ lean: async () => state.newest }) }) }));
    return filters;
}

async function check(neveUser, query = {}) {
    const res = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
    await getInquiryUpdates({ neveUser, query }, res, (error) => { throw error; });
    return res;
}

test("a renter's versions change with a new status or a new message", async () => {
    const renter = { _id: id(), role: "renter" };
    const inquiries = { count: 2, newest: { updatedAt: new Date(1000) } };
    const messages = { count: 0, newest: null };
    const filters = stub(Inquiry, inquiries);
    stub(InquiryMessage, messages);
    mock.method(Inquiry, "exists", async () => ({ _id: id() }));
    const query = { inquiryId: String(id()) };

    const first = (await check(renter, query)).body.data;
    assert.deepEqual(first, { inquiries: "2:1000", messages: "0:0" });
    assert.deepEqual(filters[0], { renter: renter._id });
    assert.deepEqual((await check(renter, query)).body.data, first);

    inquiries.newest = { updatedAt: new Date(2000) };
    messages.count = 1;
    messages.newest = { createdAt: new Date(3000) };
    assert.deepEqual((await check(renter, query)).body.data, { inquiries: "2:2000", messages: "1:3000" });
});

test("a landlord's version covers the properties they manage", async () => {
    const propertyIds = [id(), id()];
    mock.method(Property, "find", () => ({ distinct: async () => propertyIds }));
    const filters = stub(Inquiry, { count: 150, newest: { updatedAt: new Date(5) } });
    const { body } = await check({ _id: id(), role: "landlord" });
    assert.deepEqual(body.data, { inquiries: "150:5", messages: null });
    assert.deepEqual(filters[0], { property: { $in: propertyIds } });
});

test("messages of someone else's inquiry aren't revealed, and bad IDs are refused", async () => {
    const renter = { _id: id(), role: "renter" };
    stub(Inquiry, { count: 0, newest: null });
    const messageFilters = stub(InquiryMessage, { count: 9, newest: null });
    mock.method(Inquiry, "exists", async () => null);
    assert.equal((await check(renter, { inquiryId: String(id()) })).body.data.messages, null);
    assert.equal(messageFilters.length, 0);
    assert.equal((await check(renter, { inquiryId: "nope" })).statusCode, 400);
    assert.equal((await check(renter, { inquiryId: ["a", "b"] })).statusCode, 400);
});
