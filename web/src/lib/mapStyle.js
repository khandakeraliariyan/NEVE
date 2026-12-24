// The base map comes from OpenFreeMap (https://openfreemap.org): free, no API key, no usage
// limits, commercial use allowed. Its tiles are vector data drawn in the browser, so the app
// chooses which name each label shows. OpenStreetMap's own image tiles print places in
// Bangladesh in Bangla.
export const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

// The English name, else the name written in Latin letters (the tiles carry a transliteration
// of names that are only in Bangla). Never the Bangla name itself: with neither, no label.
export const ENGLISH_LABEL = ["coalesce", ["get", "name:en"], ["get", "name:latin"], ""];

// Every label that shows a place name shows ENGLISH_LABEL. Labels that show something else,
// such as road numbers on shields, stay as they are.
function englishLabel(layer) {
    const field = layer.layout?.["text-field"];
    if (field == null || !JSON.stringify(field).includes("name")) return layer;
    return { ...layer, layout: { ...layer.layout, "text-field": ENGLISH_LABEL } };
}

// The style's road-shield layers compare ref_length, which most roads don't have, and MapLibre
// logs a console warning for each such layer. Checking for it first ("all" stops at the first
// false) draws the same shields without the warnings.
function quietShieldFilter(layer) {
    const { filter } = layer;
    if (!Array.isArray(filter) || filter[0] !== "all" || !JSON.stringify(filter).includes('"ref_length"')) return layer;
    return { ...layer, filter: ["all", ["has", "ref_length"], ...filter.slice(1)] };
}

export function prepareMapStyle(style) {
    return { ...style, layers: (style.layers ?? []).map((layer) => quietShieldFilter(englishLabel(layer))) };
}
