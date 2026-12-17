// Turns an area and city typed by a person into map coordinates, using
// OpenStreetMap's Nominatim search. Nominatim's usage policy asks for an
// identifying User-Agent, at most one request a second and cached results,
// so lookups go through this server rather than the browser.

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const CACHE_LIMIT = 500;
const MIN_GAP_MS = 1100;

const cache = (globalThis.__neveGeocodeCache ??= new Map());
const queue = (globalThis.__neveGeocodeQueue ??= { last: 0, chain: Promise.resolve() });

function cacheKey(area, city) {
    return `${area}|${city}`.toLowerCase().replace(/\s+/g, " ").trim();
}

function remember(key, value) {
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(key, value);
}

// Runs one request at a time, spaced at least MIN_GAP_MS apart.
function throttled(task) {
    const run = queue.chain.then(async () => {
        const wait = queue.last + MIN_GAP_MS - Date.now();
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        queue.last = Date.now();
        return task();
    });
    queue.chain = run.catch(() => {});
    return run;
}

async function search(query, fetchImpl) {
    const params = new URLSearchParams({ q: query, format: "jsonv2", limit: "1", countrycodes: "bd", "accept-language": "en", addressdetails: "1" });
    const response = await fetchImpl(`${NOMINATIM_URL}?${params}`, {
        headers: { "User-Agent": "NeveRentalPlatform/1.0", Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Location search failed (${response.status}).`);
    const [hit] = await response.json();
    if (!hit) return null;
    const address = hit.address ?? {};
    return {
        latitude: Number(Number(hit.lat).toFixed(6)),
        longitude: Number(Number(hit.lon).toFixed(6)),
        label: hit.display_name,
        area: address.suburb || address.neighbourhood || address.quarter || address.city_district || null,
        city: address.city || address.town || address.municipality || address.village || address.state_district || null,
    };
}

// Returns { latitude, longitude, label, area, city, precision } or null when nothing matches.
// precision is "area" when the area was found, "city" when only the city was.
export async function geocodeArea({ area = "", city = "" }, fetchImpl = fetch) {
    area = area.trim();
    city = city.trim();
    if (!area && !city) return null;

    const key = cacheKey(area, city);
    if (cache.has(key)) return cache.get(key);

    let result = null;
    if (area) {
        const hit = await throttled(() => search([area, city].filter(Boolean).join(", "), fetchImpl));
        if (hit) result = { ...hit, precision: "area" };
    }
    if (!result && city) {
        const hit = await throttled(() => search(city, fetchImpl));
        if (hit) result = { ...hit, precision: "city" };
    }

    remember(key, result);
    return result;
}
