import assert from "node:assert/strict";
import test from "node:test";

import { geocodeArea } from "../src/server/services/geocode.service.js";
import { getGeocode } from "../src/server/controllers/geocode.controller.js";

// A Nominatim-style answer for one place.
function hit({ lat = "23.79", lon = "90.40", suburb, city = "Dhaka" } = {}) {
    return new Response(JSON.stringify([{ lat, lon, display_name: `${suburb ?? city}, Bangladesh`, address: { suburb, city } }]), { status: 200 });
}

const none = () => new Response("[]", { status: 200 });

// Each test uses its own place names, since results are cached for the process.
test("an area is found with its city, and the city is read from the result", async () => {
    const asked = [];
    const result = await geocodeArea({ area: "Banani-test" }, async (url) => {
        asked.push(new URL(url).searchParams.get("q"));
        return hit({ lat: "23.7937", lon: "90.4066", suburb: "Banani" });
    });
    assert.deepEqual(asked, ["Banani-test"]);
    assert.equal(result.precision, "area");
    assert.equal(result.area, "Banani");
    assert.equal(result.city, "Dhaka");
    assert.equal(result.latitude, 23.7937);
});

test("searches are limited to Bangladesh and identify the app", async () => {
    let request;
    await geocodeArea({ area: "Gulshan-test", city: "Dhaka" }, async (url, options) => {
        request = { params: new URL(url).searchParams, headers: options.headers };
        return hit({ suburb: "Gulshan" });
    });
    assert.equal(request.params.get("q"), "Gulshan-test, Dhaka");
    assert.equal(request.params.get("countrycodes"), "bd");
    assert.match(request.headers["User-Agent"], /^NeveRentalPlatform/);
});

test("an unknown area falls back to the city", async () => {
    const asked = [];
    const result = await geocodeArea({ area: "Nowhere-test", city: "Sylhet-test" }, async (url) => {
        const q = new URL(url).searchParams.get("q");
        asked.push(q);
        return q === "Sylhet-test" ? hit({ city: "Sylhet" }) : none();
    });
    assert.deepEqual(asked, ["Nowhere-test, Sylhet-test", "Sylhet-test"]);
    assert.equal(result.precision, "city");
});

test("repeat lookups are served from the cache, ignoring case and spacing", async () => {
    let calls = 0;
    const fetchImpl = async () => {
        calls += 1;
        return hit({ suburb: "Mirpur" });
    };
    await geocodeArea({ area: "Mirpur-test", city: "Dhaka" }, fetchImpl);
    await geocodeArea({ area: "  mirpur-TEST ", city: "dhaka" }, fetchImpl);
    assert.equal(calls, 1);
});

function fakeResponse() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
}

test("the endpoint needs an area or a city, and rejects very long input", async () => {
    const empty = fakeResponse();
    await getGeocode({ query: {} }, empty, assert.fail);
    assert.equal(empty.statusCode, 400);

    const long = fakeResponse();
    await getGeocode({ query: { area: "x".repeat(121) } }, long, assert.fail);
    assert.equal(long.statusCode, 400);
});
