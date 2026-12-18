import mongoose from "mongoose";

import { defineModel } from "./defineModel.js";

// One counter per limiter, client and time window, shared by every server
// instance (see middleware/rateLimit.middleware.js). MongoDB deletes each
// counter once its window has ended.
const rateLimitCounterSchema = new mongoose.Schema(
    {
        // "<limiter>:<client>:<window start in ms>"
        _id: { type: String, required: true },
        hits: { type: Number, default: 0 },
        expiresAt: { type: Date, required: true },
    },
    { versionKey: false },
);

rateLimitCounterSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default defineModel("RateLimitCounter", rateLimitCounterSchema);
