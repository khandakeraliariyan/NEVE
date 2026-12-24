import assert from "node:assert/strict";
import test from "node:test";

import { ENGLISH_LABEL, prepareMapStyle } from "../src/lib/mapStyle.js";

// Label expressions as OpenFreeMap's "liberty" style writes them: Latin and Bangla together.
const BOTH_SCRIPTS = ["case", ["has", "name:nonlatin"], ["concat", ["get", "name:latin"], "\n", ["get", "name:nonlatin"]], ["coalesce", ["get", "name_en"], ["get", "name"]]];
const SHIELD_FILTER = ["all", ["<=", ["get", "ref_length"], 6], ["match", ["geometry-type"], ["LineString", "MultiLineString"], true, false]];

const style = {
    version: 8,
    sources: { openmaptiles: { type: "vector", url: "https://tiles.example/planet" } },
    layers: [
        { id: "background", type: "background", paint: { "background-color": "#f8f4f0" } },
        { id: "poi", type: "symbol", layout: { "text-field": BOTH_SCRIPTS, "text-size": 12 } },
        { id: "place", type: "symbol", layout: { "text-field": "{name:latin} {name:nonlatin}" } },
        { id: "road-shield", type: "symbol", filter: SHIELD_FILTER, layout: { "text-field": ["to-string", ["get", "ref"]] } },
    ],
};

test("map labels show English names, never the Bangla ones", () => {
    const prepared = prepareMapStyle(style);

    assert.deepEqual(prepared.layers[1].layout, { "text-field": ENGLISH_LABEL, "text-size": 12 });
    assert.deepEqual(prepared.layers[2].layout["text-field"], ENGLISH_LABEL);
    assert.ok(!JSON.stringify(ENGLISH_LABEL).includes("nonlatin"));
    // Road numbers and layers without labels keep what they show.
    assert.deepEqual(prepared.layers[3].layout, style.layers[3].layout);
    assert.deepEqual(prepared.layers[0], style.layers[0]);
    assert.deepEqual(prepared.sources, style.sources);
    // The style that was passed in is not changed.
    assert.deepEqual(style.layers[1].layout["text-field"], BOTH_SCRIPTS);
});

test("road shields skip roads without a ref before comparing its length", () => {
    const { filter } = prepareMapStyle(style).layers[3];

    assert.deepEqual(filter, ["all", ["has", "ref_length"], ...SHIELD_FILTER.slice(1)]);
    assert.deepEqual(style.layers[3].filter, SHIELD_FILTER);
});
