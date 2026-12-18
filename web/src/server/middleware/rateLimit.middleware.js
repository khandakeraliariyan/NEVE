import { isIP } from "node:net";

import mongoose from "mongoose";

import { env } from "../config/env.js";
import RateLimitCounter from "../models/RateLimitCounter.js";

const WINDOW_MS = 15 * 60 * 1000;

// A full listing holds 30 media files, and each file takes two upload requests.
// This leaves room for retries and for opening private files.
export const UPLOAD_RATE_LIMIT = 120;

const MESSAGE = { message: "Too many requests. Please try again later." };

// By default counters live in this process (one serverless instance or one
// server). They are kept on globalThis so every route bundle in the process
// shares one budget. That is cheap but per instance: on Vercel each warm
// instance counts separately. Limiters created with { shared: true } count in
// MongoDB instead, so every instance shares one budget; they fall back to the
// in-process counter when the database isn't connected or the update fails.
const stores = (globalThis.__neveRateLimitStores ??= new Map());

// IPv6 clients usually control a whole /56, so they share one counter.
function clientKey(ip) {
    if (isIP(ip) !== 6) return ip ?? "unknown";
    const [head] = ip.split("%");
    const expanded = head.includes("::")
        ? (() => {
              const [left, right] = head.split("::");
              const leftParts = left ? left.split(":") : [];
              const rightParts = right ? right.split(":") : [];
              return [...leftParts, ...Array(8 - leftParts.length - rightParts.length).fill("0"), ...rightParts];
          })()
        : head.split(":");
    const first56 = expanded.slice(0, 4).map((part) => part.padStart(4, "0"));
    first56[3] = `${first56[3].slice(0, 2)}00`;
    return `${first56.join(":")}::/56`;
}

function prune(store, now) {
    if (store.size < 10000) return;
    for (const [key, entry] of store) {
        if (entry.resetAt <= now) store.delete(key);
    }
}

// Counts a hit in MongoDB, in fixed windows that every instance agrees on.
// Returns { hits, resetAt }.
export async function mongoRateLimitStore({ name, key, windowMs, now }) {
    const windowStart = Math.floor(now / windowMs) * windowMs;
    const resetAt = windowStart + windowMs;
    const filter = { _id: `${name}:${key}:${windowStart}` };
    const update = { $inc: { hits: 1 }, $setOnInsert: { expiresAt: new Date(resetAt) } };
    const options = { upsert: true, returnDocument: "after", lean: true };
    let counter;
    try {
        counter = await RateLimitCounter.findOneAndUpdate(filter, update, options);
    } catch (error) {
        // Two first hits at once: one insert wins, the other retries as an update.
        if (error?.code !== 11000) throw error;
        counter = await RateLimitCounter.findOneAndUpdate(filter, update, options);
    }
    return { hits: counter.hits, resetAt };
}

const databaseReady = () => mongoose.connection.readyState === 1;

export function createLimiter(
    name,
    limit,
    { windowMs = WINDOW_MS, skip = () => false, shared = false, sharedStore = mongoRateLimitStore, canShare = databaseReady } = {},
) {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);

    const countInProcess = (key, now) => {
        let entry = store.get(key);
        if (!entry || entry.resetAt <= now) {
            prune(store, now);
            entry = { hits: 0, resetAt: now + windowMs };
            store.set(key, entry);
        }
        entry.hits += 1;
        return entry;
    };

    const count = async (key, now) => {
        if (shared && canShare()) {
            try {
                return await sharedStore({ name, key, windowMs, now });
            } catch (error) {
                console.error(`Shared rate limit "${name}" unavailable, counting in this instance:`, error?.message ?? error);
            }
        }
        return countInProcess(key, now);
    };

    const limiter = async (req, res, next) => {
        if (skip(req)) return next();
        const now = Date.now();
        const entry = await count(clientKey(req.ip), now);

        const resetSeconds = Math.max(0, Math.ceil((entry.resetAt - now) / 1000));
        res.set("RateLimit-Policy", `${limit};w=${Math.round(windowMs / 1000)}`);
        res.set("RateLimit-Limit", String(limit));
        res.set("RateLimit-Remaining", String(Math.max(0, limit - entry.hits)));
        res.set("RateLimit-Reset", String(resetSeconds));

        if (entry.hits > limit) {
            res.set("Retry-After", String(resetSeconds));
            return res.status(429).json(MESSAGE);
        }
        return next();
    };
    limiter.reset = () => store.clear();
    return limiter;
}

const isUploadRequest = (req) => req.path === "/api/v1/uploads" || req.path.startsWith("/api/v1/uploads/");
// Every listing card loads its own thumbnail, so a page of homes makes dozens of these.
export const THUMBNAIL_RATE_LIMIT = 1000;
const isThumbnailRequest = (req) => /^\/api\/v1\/property-images\/[^/]+\/thumbnail$/.test(req.path);

// Applied to every API request. Uploads and listing thumbnails have their own
// limiters, so they don't also use up the budget for the rest of the API.
// It stays in-process: it runs on every request, before the database
// connects, and a database round trip there would slow every page.
export const apiLimiter = createLimiter("api", env.API_RATE_LIMIT, { skip: (req) => isUploadRequest(req) || isThumbnailRequest(req) });

// The limiters below guard sign-in, account changes, uploads and paid model
// calls, where a per-instance count is too easy to get around, so they are
// shared across instances.
export const authLimiter = createLimiter("auth", 20, { shared: true });
// The strict limit is for account changes. Every page load reads /users/me,
// listings show the landlord's public profile, and browsing saves homes and
// records recently viewed ones; those count only against the general limit.
const isRoutineUserRequest = (req) =>
    req.method === "GET" ||
    req.method === "HEAD" ||
    /^\/api\/v1\/users\/me\/(favorites|recently-viewed)(\/|$)/.test(req.path);
export const userLimiter = createLimiter("user", 20, { skip: isRoutineUserRequest, shared: true });
export const uploadLimiter = createLimiter("upload", UPLOAD_RATE_LIMIT, { shared: true });
export const thumbnailLimiter = createLimiter("thumbnail", THUMBNAIL_RATE_LIMIT);

// Each extraction is a paid model call on a whole document.
export const extractionLimiter = createLimiter("extraction", 10, { shared: true });
// Legal Copilot questions are model calls too, but a conversation needs more.
export const copilotLimiter = createLimiter("copilot", 40, { shared: true });
// Each AI ranking is a paid model call over a whole shortlist.
export const aiRankingLimiter = createLimiter("aiRanking", 10, { shared: true });
