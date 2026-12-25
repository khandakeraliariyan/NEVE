import assert from "node:assert/strict";
import test from "node:test";

import { createSavedSearch } from "../src/server/controllers/savedSearch.controller.js";
import SavedSearch from "../src/server/models/SavedSearch.js";
import {
    normalizeSavedSearchInput,
    propertyMatchesSavedSearch,
} from "../src/server/services/savedSearch.service.js";

const publishedProperty = {
    status: "published",
    title: "Sunny apartment",
    description: "Near the university",
    propertyType: "apartment",
    furnishing: "furnished",
    address: { city: "Dhaka", area: "Dhanmondi" },
    pricing: { monthlyRent: 25000 },
    bedrooms: 2,
    availabilityDate: new Date("2026-07-01"),
    leaseDurationMonths: 12,
    amenities: ["Elevator", "Parking"],
};

test("saved search criteria match all selected constraints", () => {
    const savedSearch = {
        query: "university",
        city: "dhaka",
        area: "Dhan",
        propertyType: "apartment",
        furnishing: "furnished",
        minRent: 20000,
        maxRent: 30000,
        minBedrooms: 1,
        maxBedrooms: 2,
        availableBy: new Date("2026-08-01"),
        minLeaseDurationMonths: 6,
        maxLeaseDurationMonths: 24,
        amenities: ["elevator", "parking"],
    };

    assert.equal(
        propertyMatchesSavedSearch(publishedProperty, savedSearch),
        true
    );
    assert.equal(
        propertyMatchesSavedSearch(publishedProperty, {
            ...savedSearch,
            maxRent: 24000,
        }),
        false
    );
    assert.equal(
        propertyMatchesSavedSearch(
            { ...publishedProperty, status: "draft" },
            savedSearch
        ),
        false
    );
});

test("saved search query matches listing text or address and respects availability", () => {
    assert.equal(
        propertyMatchesSavedSearch(publishedProperty, {
            query: "dhan",
            availableBy: new Date("2026-06-30"),
        }),
        false
    );
    assert.equal(
        propertyMatchesSavedSearch(publishedProperty, {
            query: "dhan",
            availableBy: new Date("2026-07-01"),
        }),
        true
    );
});

test("saved search input rejects unsupported values and inverted ranges", () => {
    assert.match(
        normalizeSavedSearchInput({
            name: "Budget",
            city: "Dhaka",
            minRent: 30000,
            maxRent: 20000,
        }).error,
        /cannot exceed/
    );
    assert.match(
        normalizeSavedSearchInput({
            name: "Invalid",
            propertyType: "hotel",
        }).error,
        /unsupported value/
    );
    assert.deepEqual(
        normalizeSavedSearchInput({
            name: "   ",
            city: "Dhaka",
        }).error,
        "A non-empty saved-search name is required."
    );
});

test("saved search respects bathroom count limits", () => {
    const property = { ...publishedProperty, bathrooms: 2 };

    assert.equal(propertyMatchesSavedSearch(property, { minBathrooms: 2, maxBathrooms: 3 }), true);
    assert.equal(propertyMatchesSavedSearch(property, { minBathrooms: 3 }), false);
    assert.equal(propertyMatchesSavedSearch(publishedProperty, { minBathrooms: 1 }), false);

    assert.equal(normalizeSavedSearchInput({ minBathrooms: 1.5 }, { partial: true }).error !== undefined, true);
    assert.match(
        normalizeSavedSearchInput({ minBathrooms: 3, maxBathrooms: 1 }, { partial: true }).error,
        /minBathrooms cannot exceed maxBathrooms/
    );
    assert.deepEqual(
        normalizeSavedSearchInput({ minBathrooms: 1, maxBathrooms: 2 }, { partial: true }).updates,
        { minBathrooms: 1, maxBathrooms: 2 }
    );
});


test("a search can be saved with only a number of bathrooms", async (t) => {
    t.mock.method(SavedSearch, "distinct", async () => []);
    const create = t.mock.method(SavedSearch, "create", async (doc) => doc);
    const save = async (body) => {
        const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(payload) { this.body = payload; return this; } };
        await createSavedSearch({ body, neveUser: { _id: "507f1f77bcf86cd799439011" } }, res, (error) => { throw error; });
        return res;
    };
    assert.equal((await save({ name: "Two baths", minBathrooms: 2 })).statusCode, 201);
    assert.equal(create.mock.calls[0].arguments[0].minBathrooms, 2);
    const empty = await save({ name: "Nothing chosen" });
    assert.deepEqual([empty.statusCode, empty.body.message], [400, "Add at least one search criterion."]);
});
