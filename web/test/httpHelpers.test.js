import assert from "node:assert/strict";
import test from "node:test";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import mongoose from "mongoose";

import Property from "../src/server/models/Property.js";
import { StaffSchema } from "../src/server/controllers/adminStaff.controller.js";
import { InvitationSchema } from "../src/server/controllers/tenancyInvitation.controller.js";
import { validateRequest } from "../src/server/middleware/validateRequest.js";
import { propertySearchSchema } from "../src/server/validators/common.validator.js";
import { env } from "../src/server/config/env.js";
import { createR2Client } from "../src/server/config/r2.js";
import { attachment } from "../src/server/http/contentDisposition.js";
import { firstZodProblem, validationProblems } from "../src/server/http/validationProblems.js";
import { apiPublicUrl, propertyThumbnailUrl } from "../src/server/services/notificationLinks.service.js";

test("a download keeps its name, also with letters a header can't hold", () => {
    assert.equal(attachment("neve-report.pdf"), `attachment; filename="neve-report.pdf"; filename*=UTF-8''neve-report.pdf`);
    const header = attachment('ভাড়া "চুক্তি" (2027).txt');
    // Anything else makes Node refuse the header, and the download fails.
    assert.doesNotThrow(() => new Headers({ "Content-Disposition": header }));
    assert.match(header, /^attachment; filename="[\x20-\x7e]*\(2027\)\.txt"; filename\*=UTF-8''/);
    assert.equal(decodeURIComponent(header.split("UTF-8''")[1]), 'ভাড়া "চুক্তি" (2027).txt');
    assert.doesNotMatch(header.split("UTF-8''")[1], /['()*"]/);
});

const listing = (changes = {}) =>
    new Property({
        landlord: new mongoose.Types.ObjectId(),
        title: "Two bed flat",
        description: "Near the lake.",
        propertyType: "apartment",
        bedrooms: 2,
        bathrooms: 1,
        furnishing: "unfurnished",
        address: { area: "Dhanmondi", city: "Dhaka" },
        pricing: { monthlyRent: 25000 },
        ...changes,
    });
const problems = (changes) => validationProblems(listing(changes).validateSync());

test("form problems name the field and say what's wrong in plain words", () => {
    assert.deepEqual(problems({ areaSqft: 0 }), [{ path: "areaSqft", message: "Floor area must be at least 1." }]);
    assert.deepEqual(problems({ bedrooms: "many" }), [{ path: "bedrooms", message: "Bedrooms has the wrong format." }]);
    assert.deepEqual(problems({ title: undefined }), [{ path: "title", message: "Title is required." }]);
    assert.deepEqual(problems({ propertyType: "castle" }), [{ path: "propertyType", message: "Property type has a value that isn't supported." }]);
    assert.deepEqual(problems({ amenities: ["x".repeat(61)] }).map((p) => p.message), ["Amenities can have at most 60 characters."]);
    assert.deepEqual(problems({ pricing: {} }).map((p) => p.path), ["pricing.monthlyRent"]);
    // A check that fails on an unexpected value isn't quoted to the landlord.
    for (const utilities of [null, [null]]) {
        const messages = problems({ pricing: { monthlyRent: 25000, utilities } }).map((p) => p.message);
        assert.ok(messages.every((message) => !/Cannot read|undefined/.test(message)), messages.join(" "));
    }
});

test("a map location has to be a whole point or nothing", async () => {
    const at = async (location) => {
        try {
            await listing({ address: { area: "Dhanmondi", city: "Dhaka", ...(location === undefined ? {} : { location }) } }).validate();
            return "accepted";
        } catch (error) {
            return validationProblems(error)[0].message;
        }
    };
    assert.equal(await at(undefined), "accepted");
    assert.equal(await at(null), "accepted");
    assert.equal(await at({ type: "Point", coordinates: [90.37, 23.74] }), "accepted");
    // MongoDB can't index these. They used to end in a server error.
    for (const half of ["", { type: "Point" }, { type: "Point", coordinates: [] }, { coordinates: [90.37, 23.74] }, { type: null, coordinates: [90.37, 23.74] }]) {
        assert.equal(await at(half), "The map location isn't valid.", JSON.stringify(half));
    }
    assert.equal(await at({ type: "Point", coordinates: [200, 10] }), "Coordinates must be [longitude, latitude].");
});


test("links to the API work whether or not the setting already ends with its path", (t) => {
    const before = env.API_PUBLIC_URL;
    t.after(() => { env.API_PUBLIC_URL = before; });
    for (const address of ["https://neve.example", "https://neve.example/", "https://neve.example/api/v1", "https://neve.example/api/v1/"]) {
        env.API_PUBLIC_URL = address;
        assert.equal(apiPublicUrl(), "https://neve.example");
        assert.equal(propertyThumbnailUrl({ _id: "p1", images: ["i1"] }), "https://neve.example/api/v1/property-images/p1/thumbnail");
    }
});

test("an upload link doesn't carry the checksum of an empty file", async () => {
    const client = createR2Client({ accountId: "account", accessKeyId: "key", secretAccessKey: "secret" });
    const link = await getSignedUrl(client, new PutObjectCommand({ Bucket: "neve", Key: "photo.jpg", ContentType: "image/jpeg" }), { expiresIn: 60 });
    assert.match(link, /^https:\/\/neve\.account\.r2\.cloudflarestorage\.com\/photo\.jpg\?/);
    assert.doesNotMatch(link, /checksum/i);
});

test("a form that can't be sent says why in plain words", () => {
    const reason = (schema, value) => firstZodProblem(schema.safeParse(value).error);
    const invitation = { propertyId: String(new mongoose.Types.ObjectId()), renterEmail: "rina@example.com", title: "Flat 4B" };
    assert.equal(reason(InvitationSchema, {}), "Property is required.");
    assert.equal(reason(InvitationSchema, { ...invitation, title: "  " }), "Title is required.");
    // Browsers accept an address without a dot.
    assert.equal(reason(InvitationSchema, { ...invitation, renterEmail: "rina@example" }), "Renter email isn't valid.");
    assert.equal(reason(InvitationSchema, { ...invitation, monthlyRentBdt: -5 }), "Monthly rent must be at least 0.");
    assert.equal(reason(InvitationSchema, { ...invitation, title: "x".repeat(151) }), "Title can have at most 150 characters.");
    assert.equal(reason(InvitationSchema, { ...invitation, startAt: "2027-02-01", endAt: "2027-01-01" }), "The end date can't be before the start date.");
    assert.equal(reason(InvitationSchema, { ...invitation, admin: true }), "Unknown field: admin.");
    assert.equal(reason(StaffSchema, { role: "admin", email: "rina@example.com", displayName: "R " }), "Name needs at least 2 characters.");
});

test("a search that can't run says why", () => {
    const answer = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    validateRequest(propertySearchSchema)({ body: {}, params: {}, query: { minRent: "30000", maxRent: "20000" } }, answer, () => assert.fail("accepted"));
    assert.equal(answer.code, 400);
    assert.equal(answer.body.message, "Minimum rent cannot exceed maximum rent.");
    assert.equal(answer.body.errors.length, 1);
});
