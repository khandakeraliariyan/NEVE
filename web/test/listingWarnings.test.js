import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";
import mongoose from "mongoose";

import ListingWarning from "../src/server/models/ListingWarning.js";
import { detectListingInconsistencies } from "../src/server/services/listingConsistency.service.js";
import {
    alreadyDismissed,
    countPhotosInOtherListings,
    recordListingWarnings,
} from "../src/server/services/listingWarnings.service.js";

afterEach(() => mock.restoreAll());

const id = () => new mongoose.Types.ObjectId();
const found = (value) => ({ select: () => ({ lean: async () => value, limit: () => ({ lean: async () => value }) }) });
const listing = { pricing: { monthlyRent: 25000 }, address: { city: "Dhaka", area: "Gulshan" }, bedrooms: 2, furnishing: "unfurnished", amenities: [] };

test("a description is only compared with what it really says", () => {
    const cases = [
        ["Unfurnished flat near the lake", {}, []],
        ["Un-furnished flat", {}, []],
        ["Semi-furnished flat", {}, []],
        ["Not furnished", {}, []],
        ["Fully furnished flat", { furnishing: "furnished" }, []],
        ["Fully furnished flat", {}, ["furnished"]],
        // A security deposit isn't a security guard.
        ["Security deposit of two months", {}, []],
        ["Security money: two months", {}, []],
        ["24/7 security", {}, ["security"]],
        ["24/7 security", { amenities: ["Security guard"] }, []],
        ["Parking space included", { amenities: ["Car parking"] }, []],
        ["Parking space included", {}, ["parking"]],
        ["There is no car parking", {}, []],
        ["The building doesn't have a lift", {}, []],
        ["Parking space is not available", {}, []],
        ["No lift, but parking is included", {}, ["parking"]],
        ["Without a generator. Has a lift.", {}, ["elevator"]],
        ["Lift and generator, two balconies", { amenities: ["Lift", "Generator backup", "2 balconies"] }, []],
        ["Lift and generator, two balconies", {}, ["balcony", "elevator", "generator"]],
    ];
    for (const [description, details, expected] of cases) {
        const warnings = detectListingInconsistencies({ ...listing, ...details, description }).filter((w) => w.type === "amenity_mismatch");
        // One warning names everything, so none of them replaces another.
        assert.ok(warnings.length <= 1, description);
        assert.deepEqual([...(warnings[0]?.evidence.descriptionValue ?? [])].sort(), expected, description);
    }
});

test("only the rent in a description is compared with the listed rent", () => {
    const cases = [
        ["Rent BDT 25,000 per month. Service charge BDT 4,000 per month.", false],
        ["Service charge: BDT 4,000 per month", false],
        ["Gas and water bill BDT 1,500/month", false],
        ["৳25,000/month", false],
        ["Rent: BDT 30,000 per month", true],
        ["2 months advance, BDT 30,000 per month", true],
        ["Rent BDT 30,000 per month plus BDT 4,000 per month service charge", true],
    ];
    for (const [description, expected] of cases) {
        const flagged = detectListingInconsistencies({ ...listing, description }).some((w) => w.type === "rent_mismatch");
        assert.equal(flagged, expected, description);
    }
});

const warning = (type, structuredValue, descriptionValue = null) => ({ type, severity: "low", message: "m", evidence: { structuredValue, descriptionValue } });

test("a dismissed warning stays dismissed until its details change", () => {
    const parking = warning("amenity_mismatch", false, ["parking", "balcony"]);
    assert.equal(alreadyDismissed(parking, []), false);
    assert.equal(alreadyDismissed(parking, [parking]), true);
    // Part of what was dismissed is still settled; something new isn't.
    assert.equal(alreadyDismissed(warning("amenity_mismatch", false, ["parking"]), [parking]), true);
    assert.equal(alreadyDismissed(warning("amenity_mismatch", false, ["parking", "elevator"]), [parking]), false);
    assert.equal(alreadyDismissed(warning("bedroom_mismatch", 2, 3), [parking]), false);
    assert.equal(alreadyDismissed(warning("bedroom_mismatch", 2, 4), [warning("bedroom_mismatch", 2, 3)]), false);
    // Other listings' rents move on their own; this rent was accepted.
    assert.equal(alreadyDismissed(warning("unusual_rent", 9000, { comparableMedian: 31000 }), [warning("unusual_rent", 9000, { comparableMedian: 30000 })]), true);
});

test("a dismissed copied photo doesn't settle a different one", () => {
    const match = (photo, otherPhoto) => ({ photo, otherPhoto, otherProperty: "p", differingBits: 2 });
    const copied = (...matches) => warning("duplicate_photo", { matches });
    assert.equal(alreadyDismissed(copied(match("a", "b")), [copied(match("a", "b"), match("c", "d"))]), true);
    assert.equal(alreadyDismissed(copied(match("a", "b"), match("e", "f")), [copied(match("a", "b"))]), false);
});

test("a check closes corrected warnings and returns only the new ones", async () => {
    const propertyId = id();
    const parking = warning("amenity_mismatch", false, ["parking"]);
    mock.method(ListingWarning, "find", () => found([warning("rent_mismatch", 25000, 30000)]));
    const closed = mock.method(ListingWarning, "updateMany", async () => ({}));
    const saved = mock.method(ListingWarning, "bulkWrite", async () => ({ upsertedIds: { 1: id() } }));

    const added = await recordListingWarnings(propertyId, [warning("rent_mismatch", 25000, 30000), warning("bedroom_mismatch", 2, 3), parking]);
    assert.deepEqual(added.map((w) => w.type), ["amenity_mismatch"]);
    const [filter, change] = closed.mock.calls[0].arguments;
    assert.deepEqual(filter.type.$nin, ["bedroom_mismatch", "amenity_mismatch", "duplicate_photo"]);
    assert.equal(filter.status, "open");
    // An appeal waiting for an admin, or a public note, isn't closed by itself.
    assert.deepEqual([filter["appeal.status"], filter.publiclyVisible], [{ $ne: "pending" }, { $ne: true }]);
    assert.deepEqual(change, { $set: { status: "resolved" } });
    // Reviewed warnings are refreshed in place, not raised again.
    assert.deepEqual(saved.mock.calls[0].arguments[0].map((op) => op.updateOne.filter.status), [{ $in: ["open", "reviewed"] }, { $in: ["open", "reviewed"] }]);
});

test("photos count as repeated only where a published listing shows them", async () => {
    const [own, copy, leftover] = [id(), id(), id()];
    const property = { _id: id(), images: [own] };
    const count = async (listings, files = [{ _id: copy, imageFingerprint: "f1" }, { _id: leftover, imageFingerprint: "f1" }]) => {
        const asked = [];
        const result = await countPhotosInOtherListings(property, {
            UploadedFileModel: { find: (filter) => found(filter._id.$in ? [{ _id: own, imageFingerprint: "f1" }] : files) },
            PropertyModel: { find: (filter) => { asked.push(filter); return found(listings); } },
        });
        return { result, asked: asked[0] };
    };
    // Copies left behind by a deleted listing or a draft: no published listing has them.
    const relisted = await count([]);
    assert.equal(relisted.result, 0);
    assert.equal(relisted.asked.status, "published");
    assert.deepEqual(relisted.asked._id, { $ne: property._id });
    // The same picture in two other listings is still one repeated photo.
    assert.equal((await count([{ images: [copy] }, { images: [copy, leftover] }])).result, 1);
    assert.equal((await count([{ images: [own] }], [])).result, 1);
    assert.equal(await countPhotosInOtherListings({ _id: id(), images: [] }), 0);
});
