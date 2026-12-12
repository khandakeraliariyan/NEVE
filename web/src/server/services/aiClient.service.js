import { z } from "zod";

import { env } from "../config/env.js";
import { AI_FEATURES } from "../models/AIUsageEvent.js";
import { recordAIUsage } from "./aiUsage.service.js";
import { settingsSnapshot } from "./platformSettings.service.js";
import { callAnthropic } from "./anthropicClient.service.js";

// The one place Neve calls an AI model. Every AI feature asks for JSON that
// matches a Zod schema; this module sends the request to Claude (the Anthropic
// Messages API) with a strict JSON schema, validates the answer with the same
// Zod schema, maps provider errors to AIServiceError, and records usage for
// the admin AI monitoring view.

// Thinking tokens count toward the output limit, so every request gets at
// least this much room.
const MIN_OUTPUT_TOKENS = 16000;
// Requests aren't streamed, so the output limit stays well below the model's
// maximum to keep each call inside the HTTP timeout.
const MAX_OUTPUT_TOKENS = 64000;

export class AIServiceError extends Error {
    // kind: "auth" | "rate_limit" | "bad_request" | "api"
    constructor(kind, message) {
        super(message);
        this.name = "AIServiceError";
        this.kind = kind;
    }
}

// AI features need ANTHROPIC_API_KEY, and an admin can switch them off.
export function isAIConfigured() {
    return Boolean(env.ANTHROPIC_API_KEY) && settingsSnapshot().integrations?.aiEnabled !== false;
}

// Keywords structured outputs aren't documented to accept. Lengths and ranges
// are enforced by the Zod validation after the response arrives instead.
const DROPPED_KEYWORDS = [
    "$schema",
    "format",
    "pattern",
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "minLength",
    "maxLength",
    "minItems",
    "maxItems",
    "default",
];

function strictify(node) {
    if (Array.isArray(node)) return node.map(strictify);
    if (!node || typeof node !== "object") return node;
    const out = {};
    for (const [key, value] of Object.entries(node)) {
        if (DROPPED_KEYWORDS.includes(key)) continue;
        out[key] = strictify(value);
    }
    if (out.type === "object" && out.properties) {
        // Strict mode: every property is required (nullable ones may be null)
        // and no other properties are allowed.
        out.required = Object.keys(out.properties);
        out.additionalProperties = false;
    }
    return out;
}

// Converts a Zod schema to the strict JSON schema structured outputs accept.
export function toStrictJsonSchema(schema) {
    return strictify(z.toJSONSchema(schema, { io: "output" }));
}

// Parses and validates the model's JSON. Returns null when it doesn't match.
export function parseStructured(content, schema) {
    if (typeof content !== "string" || !content.trim()) return null;
    let data;
    try {
        data = JSON.parse(content);
    } catch {
        return null;
    }
    const result = schema.safeParse(data);
    return result.success ? result.data : null;
}

// Short labels (C1, S1, …) for the records a prompt lists. Database IDs of
// records created together differ only in their last characters, and models
// copy them wrongly, citing the record next to the one they meant. Show
// label(id) in the prompt and turn the model's answer back with resolve(),
// which also accepts a label with extra words ("clause C3") and returns any
// other value unchanged, so the usual checks against real IDs still apply.
export function idLabels(prefix, ids) {
    const labelOf = new Map();
    const idOf = new Map();
    for (const id of ids) {
        const key = String(id);
        if (labelOf.has(key)) continue;
        const label = `${prefix}${labelOf.size + 1}`;
        labelOf.set(key, label);
        idOf.set(label, key);
    }
    const pattern = new RegExp(`\\b${prefix}\\d+\\b`, "i");
    return {
        label: (id) => labelOf.get(String(id)) ?? String(id),
        resolve: (value) => {
            const text = String(value ?? "").trim();
            const token = text.match(pattern)?.[0]?.toUpperCase();
            return idOf.get(text) ?? (token ? idOf.get(token) : undefined) ?? text;
        },
    };
}

// Labels are internal. Models sometimes still write them in their prose,
// e.g. "section 7 of the Act (L1)" or "[C3, C4]"; this removes such
// references from text people will read.
const LABEL_REFERENCE = /\s*[([]\s*(?:(?:section|clause|record|payment|obligation)(?:Id)?\s*)?[LCSOP]\d+(?:\s*[,;/]\s*(?:(?:section|clause|record|payment|obligation)(?:Id)?\s*)?[LCSOP]\d+)*\s*[)\]]/gi;
export function stripLabelRefs(text) {
    return String(text ?? "").replace(LABEL_REFERENCE, "");
}

// Creates a client for one feature. `anthropicFetch` and `record` are injectable for tests.
export function createAIClient({ feature, anthropicFetch = undefined, record = recordAIUsage, now = () => Date.now() }) {
    if (!AI_FEATURES.includes(feature)) throw new TypeError(`Unknown AI feature: ${feature}`);

    return {
        // Returns { parsed, stopReason, model, usage: { inputTokens, outputTokens } }.
        // stopReason is "end" or "max_tokens"; parsed is null when the answer
        // was cut off, refused, or didn't match the schema.
        // Pass either `user` (a string, or strings joined with blank lines) or
        // `messages`, an earlier conversation of { role, content } turns.
        // effort: "low" | "medium" | "high" | "xhigh" | "max".
        async generate({ model = env.ANTHROPIC_MODEL, system, user, messages, schema, maxTokens = MIN_OUTPUT_TOKENS, effort = "medium" }) {
            const conversation = messages ?? [{ role: "user", content: Array.isArray(user) ? user.join("\n\n") : user }];
            const startedAt = now();
            let result;
            try {
                result = await callAnthropic({
                    apiKey: env.ANTHROPIC_API_KEY,
                    model,
                    system,
                    messages: conversation,
                    maxTokens: Math.min(MAX_OUTPUT_TOKENS, Math.max(MIN_OUTPUT_TOKENS, maxTokens)),
                    jsonSchema: toStrictJsonSchema(schema),
                    effort,
                    fetchImpl: anthropicFetch,
                });
            } catch (error) {
                const mapped = new AIServiceError(error.kind ?? "api", error.message);
                // Users only see "busy" or "couldn't answer"; keep the provider's reason in the log.
                console.error(`AI call failed (${feature}, ${model}, ${mapped.kind}): ${mapped.message}`);
                await record({ feature, model, error: mapped, latencyMs: now() - startedAt });
                throw mapped;
            }
            await record({
                feature,
                model,
                response: {
                    model: result.model,
                    stop_reason: result.stopReason,
                    usage: { input_tokens: result.usage.inputTokens, output_tokens: result.usage.outputTokens },
                },
                latencyMs: now() - startedAt,
            });
            return {
                parsed: result.stopReason === "end" ? parseStructured(result.content, schema) : null,
                stopReason: result.stopReason,
                model: result.model,
                usage: result.usage,
            };
        },
    };
}
