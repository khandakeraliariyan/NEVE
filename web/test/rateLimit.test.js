import assert from "node:assert/strict";
import test from "node:test";

import { env } from "../src/server/config/env.js";
import { route, setPreflight } from "../src/server/http/route.js";
import {
    apiLimiter,
    createLimiter,
    mongoRateLimitStore,
    uploadLimiter,
    userLimiter,
    UPLOAD_RATE_LIMIT,
} from "../src/server/middleware/rateLimit.middleware.js";
import RateLimitCounter from "../src/server/models/RateLimitCounter.js";

const LISTING_MEDIA_FILES = 20 + 5 + 5;
const REQUESTS_PER_FILE = 2;

const ok = (req, res) => res.sendStatus(200);
const request = (path, init = {}) =>
    new Request(`http://localhost${path}`, { ...init, headers: { "x-forwarded-for": "203.0.113.7", ...init.headers } });

test("a full listing's uploads fit the limit and don't use the general budget", async (t) => {
    setPreflight((req, res, next) => next());
    apiLimiter.reset();
    uploadLimiter.reset();
    t.after(() => setPreflight(null));

    const presign = route("/api/v1/uploads/presign", uploadLimiter, ok);
    const other = route("/api/v1/other", ok);

    const needed = LISTING_MEDIA_FILES * REQUESTS_PER_FILE;
    assert.ok(needed <= UPLOAD_RATE_LIMIT);

    for (let index = 0; index < needed; index += 1) {
        const response = await presign(request("/api/v1/uploads/presign", { method: "POST" }));
        assert.equal(response.status, 200);
    }

    const otherResponse = await other(request("/api/v1/other"));
    assert.equal(otherResponse.status, 200);
    assert.equal(otherResponse.headers.get("ratelimit-remaining"), String(env.API_RATE_LIMIT - 1));

    for (let index = needed; index < UPLOAD_RATE_LIMIT; index += 1) {
        await presign(request("/api/v1/uploads/presign", { method: "POST" }));
    }
    const blocked = await presign(request("/api/v1/uploads/presign", { method: "POST" }));
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);

    // Another client has its own budget.
    const elsewhere = await presign(request("/api/v1/uploads/presign", { method: "POST", headers: { "x-forwarded-for": "198.51.100.4" } }));
    assert.equal(elsewhere.status, 200);
});

test("listing thumbnails don't use the general API budget", async (t) => {
    setPreflight((req, res, next) => next());
    apiLimiter.reset();
    t.after(() => setPreflight(null));

    const thumbnail = route("/api/v1/property-images/:id/thumbnail", ok);
    const other = route("/api/v1/other", ok);

    // A page of cards asks for far more thumbnails than the general limit allows.
    for (let index = 0; index < 150; index += 1) {
        const response = await thumbnail(request("/api/v1/property-images/abc123/thumbnail"));
        assert.equal(response.status, 200);
    }
    const response = await other(request("/api/v1/other"));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("ratelimit-remaining"), String(env.API_RATE_LIMIT - 1));
});

test("browsing doesn't use the strict account limit; account changes still do", async (t) => {
    setPreflight((req, res, next) => next());
    userLimiter.reset();
    apiLimiter.reset();
    t.after(() => setPreflight(null));

    const me = route("/api/v1/users/me", userLimiter, ok);
    const favorite = route("/api/v1/users/me/favorites/:propertyId", userLimiter, ok);
    const viewed = route("/api/v1/users/me/recently-viewed/:propertyId", userLimiter, ok);

    // 75 browsing requests: well past the account limit of 20 and within the
    // default general limit of 100 that route() also applies. None refused.
    for (let i = 0; i < 25; i += 1) {
        assert.equal((await me(request("/api/v1/users/me"))).status, 200);
        assert.equal((await favorite(request("/api/v1/users/me/favorites/p1", { method: "POST" }))).status, 200);
        assert.equal((await viewed(request("/api/v1/users/me/recently-viewed/p1", { method: "POST" }))).status, 200);
    }

    // Profile changes stop after 20.
    const statuses = [];
    for (let i = 0; i < 21; i += 1) statuses.push((await me(request("/api/v1/users/me", { method: "PATCH" }))).status);
    assert.deepEqual(statuses.slice(0, 20), Array(20).fill(200));
    assert.equal(statuses[20], 429);
});

test("shared limiters count across instances", async (t) => {
    apiLimiter.reset();
    setPreflight((req, res, next) => next());
    t.after(() => setPreflight(null));

    // One counter table stands in for MongoDB; two limiters stand in for two
    // server instances, each with its own in-process store.
    const counters = new Map();
    const sharedStore = async ({ name, key, windowMs, now }) => {
        const id = `${name}:${key}:${Math.floor(now / windowMs)}`;
        counters.set(id, (counters.get(id) ?? 0) + 1);
        return { hits: counters.get(id), resetAt: (Math.floor(now / windowMs) + 1) * windowMs };
    };
    const options = { shared: true, sharedStore, canShare: () => true };
    const first = route("/api/v1/x", createLimiter("sharedTestA", 3, options), ok);
    const second = route("/api/v1/x", createLimiter("sharedTestB", 3, options), ok);
    // Same limiter name on both "instances".
    const a = route("/api/v1/x", createLimiter("sharedTest", 3, options), ok);
    const b = route("/api/v1/x", createLimiter("sharedTest", 3, options), ok);

    const statuses = [];
    for (const handler of [a, b, a, b]) statuses.push((await handler(request("/api/v1/x"))).status);
    assert.deepEqual(statuses, [200, 200, 200, 429]);

    // Different limiters keep separate budgets.
    assert.equal((await first(request("/api/v1/x"))).status, 200);
    assert.equal((await second(request("/api/v1/x"))).status, 200);
});

test("a shared limiter falls back to the in-process count when the database fails", async (t) => {
    apiLimiter.reset();
    setPreflight((req, res, next) => next());
    t.after(() => setPreflight(null));
    const errors = t.mock.method(console, "error", () => {});

    const failing = async () => {
        throw new Error("connection reset");
    };
    const limiter = createLimiter("sharedFallbackTest", 2, { shared: true, sharedStore: failing, canShare: () => true });
    const handler = route("/api/v1/x", limiter, ok);

    const statuses = [];
    for (let i = 0; i < 3; i += 1) statuses.push((await handler(request("/api/v1/x"))).status);
    assert.deepEqual(statuses, [200, 200, 429]);
    assert.ok(errors.mock.callCount() >= 1);
});

test("a shared limiter counts in-process while the database isn't connected", async () => {
    apiLimiter.reset();
    let calls = 0;
    const sharedStore = async () => {
        calls += 1;
        return { hits: 1, resetAt: Date.now() + 1000 };
    };
    const limiter = createLimiter("sharedOfflineTest", 1, { shared: true, sharedStore, canShare: () => false });
    const handler = route("/api/v1/x", limiter, ok);
    setPreflight((req, res, next) => next());
    try {
        assert.equal((await handler(request("/api/v1/x"))).status, 200);
        assert.equal((await handler(request("/api/v1/x"))).status, 429);
    } finally {
        setPreflight(null);
    }
    assert.equal(calls, 0);
});

test("the MongoDB store counts in fixed windows and retries a duplicate first insert", async (t) => {
    const calls = [];
    let attempt = 0;
    t.mock.method(RateLimitCounter, "findOneAndUpdate", async (filter, update, options) => {
        calls.push({ filter, update, options });
        attempt += 1;
        if (attempt === 1) throw Object.assign(new Error("duplicate key"), { code: 11000 });
        return { _id: filter._id, hits: 4 };
    });

    const windowMs = 60_000;
    const now = 10 * windowMs + 1234;
    const result = await mongoRateLimitStore({ name: "auth", key: "203.0.113.7", windowMs, now });

    assert.deepEqual(result, { hits: 4, resetAt: 11 * windowMs });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].filter._id, `auth:203.0.113.7:${10 * windowMs}`);
    assert.deepEqual(calls[0].update.$inc, { hits: 1 });
    assert.deepEqual(calls[0].update.$setOnInsert.expiresAt, new Date(11 * windowMs));
    assert.equal(calls[0].options.upsert, true);
});

test("the MongoDB store passes on other errors", async (t) => {
    t.mock.method(RateLimitCounter, "findOneAndUpdate", async () => {
        throw new Error("not primary");
    });
    await assert.rejects(mongoRateLimitStore({ name: "auth", key: "x", windowMs: 1000, now: 0 }), /not primary/);
});
