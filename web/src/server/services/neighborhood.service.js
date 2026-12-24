import NearbyPlaceCache from "../models/NearbyPlaceCache.js";
import { env } from "../config/env.js";

const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_PLACES = 500;
const EARTH_RADIUS_METERS = 6371000;

export const NEIGHBORHOOD_CATEGORIES = [
    "healthcare",
    "education",
    "groceries",
    "transport",
    "banking",
    "recreation",
    "food",
];

export function getPropertyCoordinates(property) {
    const coordinates = property.address?.location?.coordinates;

    if (
        property.address?.location?.type === "Point" &&
        Array.isArray(coordinates) &&
        coordinates.length === 2 &&
        Number.isFinite(coordinates[0]) &&
        Number.isFinite(coordinates[1])
    ) {
        return {
            longitude: coordinates[0],
            latitude: coordinates[1],
        };
    }

    if (
        Number.isFinite(property.location?.latitude) &&
        Number.isFinite(property.location?.longitude)
    ) {
        return {
            latitude: property.location.latitude,
            longitude: property.location.longitude,
        };
    }

    return null;
}

// Place names are shown in English: OpenStreetMap's English name, else a
// name already written in Latin letters, else what kind of place it is (many
// places in Bangladesh are named only in Bangla).
// Latin letters plus characters every script shares (digits 0-9, punctuation, spaces);
// Bangla letters, digits and the taka sign fail.
const LATIN_TEXT = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]+$/u;
const KIND_LABELS = {
    atm: "ATM",
    doctors: "Doctor",
    platform: "Transit stop",
    stop_position: "Transit stop",
    subway_entrance: "Metro entrance",
    halt: "Train stop",
    fitness_centre: "Gym",
    convenience: "Convenience store",
};
const CATEGORY_LABELS = {
    healthcare: "Health centre",
    education: "School",
    groceries: "Grocery shop",
    transport: "Transit stop",
    banking: "Bank",
    recreation: "Park",
    food: "Restaurant",
};

const latinName = (value) => (typeof value === "string" && value.trim() && LATIN_TEXT.test(value.trim()) ? value.trim() : null);

function placeKindLabel(subcategory, category) {
    if (subcategory) {
        const text = String(subcategory).replace(/_/g, " ");
        return KIND_LABELS[subcategory] ?? text.charAt(0).toUpperCase() + text.slice(1);
    }
    return CATEGORY_LABELS[category] ?? "Place";
}

export function englishPlaceName(tags = {}, subcategory = null, category = null) {
    return (
        latinName(tags["name:en"]) ??
        latinName(tags.int_name) ??
        latinName(tags.name) ??
        latinName(tags["brand:en"]) ??
        latinName(tags.brand) ??
        placeKindLabel(subcategory, category)
    );
}

export function normalizeNeighborhoodPlace(place) {
    const legacyCategories = {
        school: "education",
        hospital: "healthcare",
        supermarket: "groceries",
        park: "recreation",
    };
    const category = legacyCategories[place.category] || place.category;

    return {
        ...place,
        category,
        // Places cached before names were chosen in English may hold a Bangla name, or the
        // old stand-in "Unnamed place": both give way to the kind of place.
        name: (place.name !== "Unnamed place" && latinName(place.name)) || placeKindLabel(place.subcategory, category),
        distanceKm: Number.isFinite(place.distanceKm)
            ? place.distanceKm
            : Number.isFinite(place.distanceMeters)
              ? Number((place.distanceMeters / 1000).toFixed(2))
              : null,
    };
}

const OVERPASS_SELECTORS = [
    '[amenity~"^(hospital|clinic|doctors|dentist|pharmacy)$"]',
    '[amenity~"^(school|college|university|kindergarten|childcare)$"]',
    '[shop~"^(supermarket|convenience|greengrocer)$"]',
    '[highway="bus_stop"]',
    '[public_transport~"^(platform|stop_position)$"]',
    '[railway~"^(station|halt|tram_stop|subway_entrance)$"]',
    '[amenity~"^(bank|atm)$"]',
    '[leisure~"^(park|fitness_centre|sports_centre)$"]',
    '[amenity~"^(restaurant|cafe|fast_food)$"]',
];

export function categorizePlace(tags = {}) {
    const amenity = tags.amenity || "";

    if (/^(hospital|clinic|doctors|dentist|pharmacy)$/.test(amenity)) {
        return "healthcare";
    }

    if (/^(school|college|university|kindergarten|childcare)$/.test(amenity)) {
        return "education";
    }

    if (/^(supermarket|convenience|greengrocer)$/.test(tags.shop || "")) {
        return "groceries";
    }

    if (
        tags.highway === "bus_stop" ||
        /^(platform|stop_position)$/.test(tags.public_transport || "") ||
        /^(station|halt|tram_stop|subway_entrance)$/.test(tags.railway || "")
    ) {
        return "transport";
    }

    if (/^(bank|atm)$/.test(amenity)) {
        return "banking";
    }

    if (/^(park|fitness_centre|sports_centre)$/.test(tags.leisure || "")) {
        return "recreation";
    }

    if (/^(restaurant|cafe|fast_food)$/.test(amenity)) {
        return "food";
    }

    return "other";
}

export function calculateDistanceMeters(
    latitude,
    longitude,
    destinationLatitude,
    destinationLongitude
) {
    const toRadians = (degrees) => (degrees * Math.PI) / 180;
    const latitudeDelta = toRadians(destinationLatitude - latitude);
    const longitudeDelta = toRadians(destinationLongitude - longitude);
    const startLatitude = toRadians(latitude);
    const endLatitude = toRadians(destinationLatitude);
    const haversine =
        Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(startLatitude) *
            Math.cos(endLatitude) *
            Math.sin(longitudeDelta / 2) ** 2;

    return Math.round(
        2 *
            EARTH_RADIUS_METERS *
            Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
    );
}

function getElementCoordinates(element) {
    const latitude = element.lat ?? element.center?.lat;
    const longitude = element.lon ?? element.center?.lon;

    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        return null;
    }

    return { latitude, longitude };
}

function buildOverpassQuery(latitude, longitude, radius) {
    const selectors = OVERPASS_SELECTORS.map(
        (selector) =>
            `  nwr(around:${radius},${latitude},${longitude})${selector};`
    ).join("\n");

    return `[out:json][timeout:25];\n(\n${selectors}\n);\nout center tags qt;`;
}

function mapOverpassElements(elements, latitude, longitude, radius) {
    const seen = new Set();

    return elements
        .map((element) => {
            const coordinates = getElementCoordinates(element);

            if (!coordinates) {
                return null;
            }

            const tags = element.tags || {};
            const category = categorizePlace(tags);

            if (
                category === "other" ||
                !Number.isInteger(element.id) ||
                !["node", "way", "relation"].includes(element.type)
            ) {
                return null;
            }

            const distanceMeters = calculateDistanceMeters(
                latitude,
                longitude,
                coordinates.latitude,
                coordinates.longitude
            );

            if (distanceMeters > radius) {
                return null;
            }

            const osmId = `${element.type}/${element.id}`;

            if (seen.has(osmId)) {
                return null;
            }

            seen.add(osmId);

            const subcategory =
                tags.amenity ||
                tags.shop ||
                tags.highway ||
                tags.public_transport ||
                tags.railway ||
                tags.leisure ||
                null;

            return {
                osmId,
                name: englishPlaceName(tags, subcategory, category),
                category,
                subcategory,
                latitude: coordinates.latitude,
                longitude: coordinates.longitude,
                distanceMeters,
                distanceKm: Number((distanceMeters / 1000).toFixed(2)),
                osmType: element.type,
            };
        })
        .filter(Boolean)
        .sort(
            (first, second) =>
                first.distanceMeters - second.distanceMeters ||
                first.osmId.localeCompare(second.osmId)
        )
        .slice(0, MAX_PLACES);
}

function filterPlaces(places, radius, category) {
    return places
        .map(normalizeNeighborhoodPlace)
        .filter(
            (place) =>
                place.distanceMeters <= radius &&
                (!category || place.category === category)
        )
        .sort(
            (first, second) =>
                first.distanceMeters - second.distanceMeters
        );
}

function buildResult({
    places,
    radius,
    category,
    fetchedAt,
    cached,
}) {
    const visiblePlaces = filterPlaces(places, radius, category);

    return {
        provider: "OpenStreetMap",
        source: "Overpass API",
        attribution: "© OpenStreetMap contributors",
        fetchedAt,
        radiusMeters: radius,
        category: category ?? null,
        count: visiblePlaces.length,
        places: visiblePlaces,
        cached,
    };
}

export function isNearbyCacheFresh(
    cache,
    { latitude, longitude, radius = 100 }
) {
    const fetchedAt = new Date(cache?.fetchedAt).getTime();
    const age = Date.now() - fetchedAt;

    return (
        cache &&
        Array.isArray(cache.places) &&
        cache.centerLatitude === latitude &&
        cache.centerLongitude === longitude &&
        cache.radiusMeters >= radius &&
        age >= 0 &&
        age < CACHE_MAX_AGE_MS
    );
}

// Overpass answers with these when its queue is full or a query timed out upstream.
const BUSY_STATUSES = new Set([429, 502, 503, 504]);

// Shown to people when no Overpass server could give nearby-place data.
export const MAP_DATA_UNAVAILABLE =
    "Nearby-place data from OpenStreetMap is unavailable right now. Please try again in a few minutes.";

function overpassServers() {
    return env.OVERPASS_API_URL.split(",")
        .map((item) => item.trim())
        .filter(Boolean);
}

function providerUnavailable(failures) {
    const error = new Error(
        `Nearby places provider is unavailable (${failures.join("; ")}).`
    );
    error.status = 502;
    error.publicMessage = MAP_DATA_UNAVAILABLE;
    return error;
}

async function fetchFromServer(url, query, fetchImpl, signal) {
    let response;
    try {
        const timeout = AbortSignal.timeout(env.OVERPASS_TIMEOUT_SECONDS * 1000);
        response = await fetchImpl(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                "User-Agent": "NeveRentalPlatform/1.0",
            },
            body: new URLSearchParams({ data: query }),
            signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
        });
    } catch (error) {
        if (signal?.aborted) return { failure: "cancelled" };
        return { failure: error?.name === "TimeoutError" ? "timed out" : "unreachable" };
    }
    if (!response.ok) {
        return { failure: `HTTP ${response.status}`, busy: BUSY_STATUSES.has(response.status) };
    }
    try {
        const data = await response.json();
        if (!Array.isArray(data.elements)) {
            return { failure: "response had no elements list" };
        }
        return { elements: data.elements };
    } catch {
        return { failure: "invalid JSON" };
    }
}

// Asks the configured Overpass servers in order and returns the first answer.
// A server that fails hands over to the next at once; one that is merely slow
// gets company after hedgeAfterMs, and whichever answers first wins. Servers
// that said they were busy get one more try after a short pause, since their
// queues often clear within seconds.
export async function fetchNearbyElements(
    { latitude, longitude, radius },
    fetchImpl = fetch,
    { retryDelayMs = 2000, hedgeAfterMs = 8000 } = {}
) {
    const query = buildOverpassQuery(latitude, longitude, radius);
    const failures = new Map();
    const busy = [];

    const first = await raceServers(overpassServers(), query, fetchImpl, hedgeAfterMs, failures, busy);
    if (first) return first;

    if (busy.length) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        const retried = await raceServers(busy, query, fetchImpl, hedgeAfterMs, failures, []);
        if (retried) return retried;
    }
    throw providerUnavailable([...failures].map(([url, failure]) => `${new URL(url).host}: ${failure}`));
}

// Resolves with the first server's elements, or null when every server failed.
function raceServers(urls, query, fetchImpl, hedgeAfterMs, failures, busy) {
    const controller = new AbortController();
    return new Promise((resolve) => {
        let next = 0;
        let running = 0;
        let done = false;
        let hedgeTimer = null;

        const finish = (elements) => {
            done = true;
            clearTimeout(hedgeTimer);
            controller.abort();
            resolve(elements);
        };

        const launch = () => {
            if (done || next >= urls.length) return;
            const url = urls[next++];
            running++;
            clearTimeout(hedgeTimer);
            hedgeTimer = setTimeout(launch, hedgeAfterMs);
            fetchFromServer(url, query, fetchImpl, controller.signal).then((result) => {
                running--;
                if (done) return;
                if (result.elements) return finish(result.elements);
                failures.set(url, result.failure);
                if (result.busy) busy.push(url);
                if (next < urls.length) launch();
                else if (running === 0) finish(null);
            });
        };

        launch();
    });
}

// The neighborhood page asks for places and insights at the same moment, and
// several renters may open a new listing together. Identical lookups that are
// already running share one Overpass request instead of each sending their own.
const inFlight = (globalThis.__neveNearbyInFlight ??= new Map());

function fetchShared({ latitude, longitude, radius }) {
    const key = `${latitude}|${longitude}|${radius}`;
    if (!inFlight.has(key)) {
        const request = fetchNearbyElements({ latitude, longitude, radius }).finally(() => inFlight.delete(key));
        inFlight.set(key, request);
    }
    return inFlight.get(key);
}

// The radius the neighborhood page opens with.
export const DEFAULT_NEARBY_RADIUS = 1000;

// Loads and saves a listing's nearby places ahead of time (e.g. when it is
// published), so the first renter to open its neighborhood report doesn't wait.
// Never throws: a failure only means the first visitor fetches them instead.
export async function warmNearbyPlaces(property) {
    const coordinates = getPropertyCoordinates(property);
    if (!coordinates) return { warmed: false, reason: "no map pin" };
    try {
        await findNearbyPlaces({ ...coordinates, radius: DEFAULT_NEARBY_RADIUS, propertyId: property._id });
        return { warmed: true };
    } catch (error) {
        console.warn(`Nearby places warm-up failed for ${property._id}: ${error.message}`);
        return { warmed: false, reason: error.message };
    }
}

export async function findNearbyPlaces({
    latitude,
    longitude,
    radius = 5000,
    category,
    propertyId,
}) {
    if (
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90 ||
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180
    ) {
        const error = new Error("Valid latitude and longitude are required.");
        error.status = 400;
        throw error;
    }

    if (!Number.isInteger(radius) || radius < 100 || radius > 5000) {
        const error = new Error(
            "Radius must be an integer between 100 and 5000 meters."
        );
        error.status = 400;
        throw error;
    }

    if (category && !NEIGHBORHOOD_CATEGORIES.includes(category)) {
        const error = new Error("Unsupported nearby-place category.");
        error.status = 400;
        throw error;
    }

    let cache = null;

    if (propertyId) {
        cache = await NearbyPlaceCache.findOne({
            property: propertyId,
        }).lean();

        if (isNearbyCacheFresh(cache, { latitude, longitude, radius })) {
            return buildResult({
                places: cache.places,
                radius,
                category,
                fetchedAt: cache.fetchedAt,
                cached: true,
            });
        }
    }

    let elements;
    try {
        elements = await fetchShared({
            latitude,
            longitude,
            radius,
        });
    } catch (error) {
        // Better older places than none: use the last saved result for this
        // listing when it covers the same spot and radius, and say how old it is.
        if (
            cache &&
            Array.isArray(cache.places) &&
            cache.centerLatitude === latitude &&
            cache.centerLongitude === longitude &&
            cache.radiusMeters >= radius
        ) {
            return {
                ...buildResult({
                    places: cache.places,
                    radius,
                    category,
                    fetchedAt: cache.fetchedAt,
                    cached: true,
                }),
                stale: true,
                notice: "OpenStreetMap couldn't be reached, so these are the places saved earlier for this listing.",
            };
        }
        throw error;
    }
    const places = mapOverpassElements(
        elements,
        latitude,
        longitude,
        radius
    );
    const fetchedAt = new Date();

    if (propertyId) {
        const update = {
            places,
            radiusMeters: radius,
            centerLatitude: latitude,
            centerLongitude: longitude,
            fetchedAt,
        };

        try {
            await NearbyPlaceCache.findOneAndUpdate(
                { property: propertyId },
                { $set: update },
                {
                    upsert: true,
                    returnDocument: "after",
                    runValidators: true,
                    setDefaultsOnInsert: true,
                }
            );
        } catch (error) {
            if (error.code !== 11000) {
                throw error;
            }

            await NearbyPlaceCache.findOneAndUpdate(
                { property: propertyId },
                { $set: update },
                { returnDocument: "after", runValidators: true }
            );
        }
    }

    return buildResult({
        places,
        radius,
        category,
        fetchedAt,
        cached: false,
    });
}
