import assert from "node:assert/strict";
import test, { mock } from "node:test";

process.env.CLIENT_URL ||= "http://localhost:3000";
process.env.MONGODB_URI ||= "mongodb://localhost/neve-test";
process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||= "test-service-account.json";
process.env.OVERPASS_API_URL = "https://first.example/api/interpreter, https://second.example/api/interpreter";

const {
    calculateDistanceMeters,
    categorizePlace,
    fetchNearbyElements,
    findNearbyPlaces,
    MAP_DATA_UNAVAILABLE,
    englishPlaceName,
    isNearbyCacheFresh,
    normalizeNeighborhoodPlace,
} = await import("../src/server/services/neighborhood.service.js");

test("nearby places are assigned to the supported neighborhood categories", () => {
    assert.equal(categorizePlace({ amenity: "pharmacy" }), "healthcare");
    assert.equal(categorizePlace({ amenity: "kindergarten" }), "education");
    assert.equal(categorizePlace({ shop: "supermarket" }), "groceries");
    assert.equal(categorizePlace({ highway: "bus_stop" }), "transport");
    assert.equal(categorizePlace({ amenity: "atm" }), "banking");
    assert.equal(categorizePlace({ leisure: "park" }), "recreation");
    assert.equal(categorizePlace({ amenity: "restaurant" }), "food");
    assert.equal(categorizePlace({ amenity: "library" }), "other");
});

test("nearby distances use a straight-line haversine estimate", () => {
    assert.equal(calculateDistanceMeters(0, 0, 0, 0), 0);
    assert.equal(calculateDistanceMeters(0, 0, 1, 0), 111195);
});

test("legacy nearby cache categories are normalized", () => {
    assert.deepEqual(
        normalizeNeighborhoodPlace({
            category: "school",
            distanceMeters: 1350,
        }),
        {
            category: "education",
            distanceMeters: 1350,
            name: "School",
            distanceKm: 1.35,
        }
    );
});

test("place names are shown in English", () => {
    // OpenStreetMap's English name wins over the local one.
    assert.equal(englishPlaceName({ name: "পূবালী ব্যাংক লিমিটেড", "name:en": "Pubali Bank Limited" }, "bank", "banking"), "Pubali Bank Limited");
    assert.equal(englishPlaceName({ name: "Square Hospital" }, "hospital", "healthcare"), "Square Hospital");
    assert.equal(englishPlaceName({ name: "মৌচাক বাস স্টপ", brand: "BRTC" }, "bus_stop", "transport"), "BRTC");
    // A place named only in Bangla is called by its kind.
    assert.equal(englishPlaceName({ name: "এইচএসবিসি" }, "atm", "banking"), "ATM");
    assert.equal(englishPlaceName({ name: "মৌচাক বাস স্টপ" }, "bus_stop", "transport"), "Bus stop");
    assert.equal(englishPlaceName({}, null, "food"), "Restaurant");
    assert.equal(englishPlaceName({ name: "১২" }, "fast_food", "food"), "Fast food");
    assert.equal(englishPlaceName({ name: "Café Mélange" }, "cafe", "food"), "Café Mélange");
    // Places cached with a Bangla name are renamed when they are read.
    assert.equal(normalizeNeighborhoodPlace({ name: "ব্যাংক এশিয়া", category: "banking", subcategory: "bank", distanceMeters: 300 }).name, "Bank");
    assert.equal(normalizeNeighborhoodPlace({ name: "Bank Asia", category: "banking", subcategory: "bank", distanceMeters: 300 }).name, "Bank Asia");
    assert.equal(normalizeNeighborhoodPlace({ name: "Unnamed place", category: "groceries", subcategory: "convenience", distanceMeters: 300 }).name, "Convenience store");
});

test("nearby-place cache must match its center and requested radius", () => {
    const cache = {
        centerLatitude: 23.8,
        centerLongitude: 90.4,
        radiusMeters: 2000,
        fetchedAt: new Date(),
        places: [],
    };

    assert.equal(
        isNearbyCacheFresh(cache, {
            latitude: 23.8,
            longitude: 90.4,
            radius: 1000,
        }),
        true
    );
    assert.equal(
        isNearbyCacheFresh(cache, {
            latitude: 23.81,
            longitude: 90.4,
            radius: 1000,
        }),
        false
    );
    assert.equal(
        isNearbyCacheFresh(cache, {
            latitude: 23.8,
            longitude: 90.4,
            radius: 3000,
        }),
        false
    );
});

test("nearby searches reject invalid coordinates, radius, and category", async () => {
    await assert.rejects(
        findNearbyPlaces({ latitude: 91, longitude: 90 }),
        { status: 400 }
    );
    await assert.rejects(
        findNearbyPlaces({
            latitude: 23.8,
            longitude: 90.4,
            radius: 99,
        }),
        { status: 400 }
    );
    await assert.rejects(
        findNearbyPlaces({
            latitude: 23.8,
            longitude: 90.4,
            category: "unlisted",
        }),
        { status: 400 }
    );
});

test("nearby places try the next Overpass server when one fails", async () => {
    const asked = [];
    const fakeFetch = async (url) => {
        asked.push(new URL(url).host);
        if (url.includes("first")) return new Response("busy", { status: 504 });
        return new Response(JSON.stringify({ elements: [{ id: 1 }] }), { status: 200 });
    };
    const elements = await fetchNearbyElements({ latitude: 23.78, longitude: 90.4, radius: 500 }, fakeFetch);
    assert.deepEqual(elements, [{ id: 1 }]);
    assert.deepEqual(asked, ["first.example", "second.example"]);
});

test("a busy Overpass server gets one more try before giving up", async () => {
    const asked = [];
    const fakeFetch = async (url) => {
        asked.push(new URL(url).host);
        if (asked.length <= 2) return new Response("busy", { status: 502 });
        return new Response(JSON.stringify({ elements: [{ id: 2 }] }), { status: 200 });
    };
    const elements = await fetchNearbyElements({ latitude: 23.78, longitude: 90.4, radius: 500 }, fakeFetch, { retryDelayMs: 0 });
    assert.deepEqual(elements, [{ id: 2 }]);
    assert.deepEqual(asked, ["first.example", "second.example", "first.example"]);
});

test("a slow Overpass server is joined by the next one, and the first answer wins", async () => {
    let slowCancelled = false;
    const fakeFetch = (url, { signal }) => {
        if (url.includes("first")) {
            return new Promise((_, reject) => {
                signal.addEventListener("abort", () => {
                    slowCancelled = true;
                    reject(signal.reason);
                });
            });
        }
        return Promise.resolve(new Response(JSON.stringify({ elements: [{ id: 3 }] }), { status: 200 }));
    };
    const elements = await fetchNearbyElements({ latitude: 23.78, longitude: 90.4, radius: 500 }, fakeFetch, { hedgeAfterMs: 10 });
    assert.deepEqual(elements, [{ id: 3 }]);
    assert.equal(slowCancelled, true);
});

test("when every Overpass server fails the error has a plain public message", async () => {
    const fakeFetch = async () => {
        throw new TypeError("fetch failed");
    };
    await assert.rejects(
        fetchNearbyElements({ latitude: 23.78, longitude: 90.4, radius: 500 }, fakeFetch),
        (error) => {
            assert.equal(error.status, 502);
            assert.equal(error.publicMessage, MAP_DATA_UNAVAILABLE);
            assert.match(error.message, /first\.example: unreachable; second\.example: unreachable/);
            return true;
        }
    );
});

test("saved places shown while OpenStreetMap is down say that they're older", async (t) => {
    const { getNeighborhoodInsights } = await import("../src/server/controllers/neighborhoodInsights.controller.js");
    const { default: Property } = await import("../src/server/models/Property.js");
    const { default: NearbyPlaceCache } = await import("../src/server/models/NearbyPlaceCache.js");
    t.after(() => mock.restoreAll());
    const property = { _id: "507f1f77bcf86cd799439011", title: "Flat", address: { location: { type: "Point", coordinates: [90.4, 23.78] } } };
    const saved = { places: [], centerLatitude: 23.78, centerLongitude: 90.4, radiusMeters: 5000, fetchedAt: new Date("2020-01-01") };
    mock.method(Property, "findOne", () => ({ select: async () => property }));
    mock.method(NearbyPlaceCache, "findOne", () => ({ lean: async () => saved }));
    mock.method(globalThis, "fetch", async () => { throw new TypeError("fetch failed"); });
    mock.method(console, "error", () => {});
    mock.method(console, "warn", () => {});

    const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    await getNeighborhoodInsights({ params: { id: property._id }, query: {} }, res, (error) => { throw error; });
    assert.equal(res.code, 200);
    assert.equal(res.body.stale, true);
    assert.match(res.body.notice, /saved earlier/);
});
