import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { z } from "zod";

import {
    AIServiceError,
    createAIClient,
    parseStructured,
    toStrictJsonSchema,
    stripLabelRefs,
} from "../src/server/services/aiClient.service.js";
import { anthropicErrorKind, callAnthropic } from "../src/server/services/anthropicClient.service.js";

const Schema = z.object({
    title: z.string(),
    note: z.string().nullable(),
    score: z.number().int(),
    kind: z.enum(["a", "b"]),
    items: z.array(z.object({ text: z.string() })),
});

// A stand-in for fetch that answers every call with one status and body.
function fakeFetch(status, body) {
    const calls = [];
    const impl = async (url, init) => {
        calls.push({ url, init, body: JSON.parse(init.body) });
        return { ok: status >= 200 && status < 300, status, json: async () => body };
    };
    impl.calls = calls;
    return impl;
}

const message = (text, stop_reason = "end_turn") => ({
    model: "claude-sonnet-5-5",
    stop_reason,
    content: [{ type: "text", text }],
    usage: { input_tokens: 120, output_tokens: 30 },
});

const valid = { title: "T", note: null, score: 3, kind: "a", items: [{ text: "x" }] };

test("schemas become strict JSON schemas", () => {
    const schema = toStrictJsonSchema(Schema);
    assert.equal(schema.$schema, undefined);
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required, ["title", "note", "score", "kind", "items"]);
    assert.deepEqual(schema.properties.note.type, ["string", "null"]);
    assert.equal(schema.properties.score.type, "integer");
    assert.equal(schema.properties.score.maximum, undefined);
    assert.equal(schema.properties.items.items.additionalProperties, false);
    assert.deepEqual(schema.properties.items.items.required, ["text"]);
});

test("a request uses strict JSON-schema output, the effort and the conversation", async () => {
    const anthropicFetch = fakeFetch(200, message(JSON.stringify(valid)));
    const records = [];
    const client = createAIClient({ feature: "legal_copilot", anthropicFetch, record: async (r) => records.push(r), now: () => 0 });

    const result = await client.generate({
        model: "claude-sonnet-5-5",
        system: "sys",
        user: ["doc", "question"],
        schema: Schema,
        schemaName: "answer",
        maxTokens: 1000,
        effort: "high",
    });

    const params = anthropicFetch.calls[0].body;
    assert.equal(params.model, "claude-sonnet-5-5");
    assert.equal(params.system, "sys");
    assert.deepEqual(params.messages, [{ role: "user", content: "doc\n\nquestion" }]);
    assert.equal(params.output_config.effort, "high");
    assert.equal(params.max_tokens, 16000);
    assert.equal(params.output_config.format.type, "json_schema");
    assert.equal(params.output_config.format.schema.additionalProperties, false);

    assert.deepEqual(result.parsed, valid);
    assert.equal(result.stopReason, "end");
    assert.deepEqual(result.usage, { inputTokens: 120, outputTokens: 30 });
    assert.equal(records[0].feature, "legal_copilot");
    assert.equal(records[0].response.usage.input_tokens, 120);

    await client.generate({ system: "s", messages: [{ role: "user", content: "hi" }, { role: "assistant", content: "yo" }, { role: "user", content: "q" }], schema: Schema, schemaName: "a" });
    assert.equal(anthropicFetch.calls[1].body.messages.length, 3);
    assert.equal(anthropicFetch.calls[1].body.output_config.effort, "medium");
});

test("truncated, refused or off-schema answers come back unparsed", async () => {
    const truncated = await createAIClient({ feature: "legal_copilot", anthropicFetch: fakeFetch(200, message("{\"title\":", "max_tokens")), record: async () => {} })
        .generate({ system: "s", user: "u", schema: Schema, schemaName: "a" });
    assert.equal(truncated.stopReason, "max_tokens");
    assert.equal(truncated.parsed, null);

    const refused = await createAIClient({ feature: "legal_copilot", anthropicFetch: fakeFetch(200, { ...message(""), stop_reason: "refusal", content: [] }), record: async () => {} })
        .generate({ system: "s", user: "u", schema: Schema, schemaName: "a" });
    assert.equal(refused.parsed, null);

    assert.equal(parseStructured("not json", Schema), null);
    assert.equal(parseStructured(JSON.stringify({ ...valid, kind: "zzz" }), Schema), null);
    assert.equal(parseStructured("", Schema), null);
});

test("Claude errors become AIServiceError kinds, are recorded and are logged", async (t) => {
    const logged = mock.method(console, "error", () => {});
    t.after(() => logged.mock.restore());
    const cases = [
        [401, "bad key", "auth"],
        [429, "slow down", "rate_limit"],
        [529, "overloaded", "rate_limit"],
        [400, "too long", "bad_request"],
        [500, "oops", "api"],
    ];
    for (const [status, text, kind] of cases) {
        const records = [];
        const client = createAIClient({ feature: "contract_risk", anthropicFetch: fakeFetch(status, { error: { message: text } }), record: async (r) => records.push(r) });
        await assert.rejects(client.generate({ system: "s", user: "u", schema: Schema, schemaName: "a" }), (thrown) => {
            assert.ok(thrown instanceof AIServiceError);
            assert.equal(thrown.kind, kind);
            return true;
        });
        assert.ok(records[0].error instanceof AIServiceError);
        // The provider's reason stays in the server log; users only see a short message.
        const line = String(logged.mock.calls.at(-1).arguments[0]);
        assert.match(line, new RegExp(`contract_risk.*${kind}`));
        assert.ok(line.includes(text));
    }
    assert.throws(() => createAIClient({ feature: "not_a_feature" }), TypeError);
});

test("label references the model writes in prose are removed, other brackets stay", () => {
    assert.equal(stripLabelRefs("Section 7 of the Act (L1) says so."), "Section 7 of the Act says so.");
    assert.equal(stripLabelRefs("See the deposit clause [C3, C4]."), "See the deposit clause.");
    assert.equal(stripLabelRefs("under section 10 (sectionId S2)"), "under section 10");
    assert.equal(stripLabelRefs("ধারা ১০ (L7) অনুযায়ী"), "ধারা ১০ অনুযায়ী");
    assert.equal(stripLabelRefs("Rent (BDT 25,000) is due on day (5) under Section 7(c)."), "Rent (BDT 25,000) is due on day (5) under Section 7(c).");
});

// --- Low-level Claude request ------------------------------------------------

test("Claude request carries the key, schema and conversation, and the answer is normalised", async () => {
    const fetchImpl = fakeFetch(200, {
        model: "claude-sonnet-5-5",
        stop_reason: "end_turn",
        content: [{ type: "text", text: "{\"a\":1}" }],
        usage: { input_tokens: 11, output_tokens: 7 },
    });
    const result = await callAnthropic({
        apiKey: "k", model: "claude-sonnet-5-5", system: "sys", messages: [{ role: "user", content: "hi" }],
        maxTokens: 100, jsonSchema: { type: "object" }, fetchImpl,
    });
    const call = fetchImpl.calls[0];
    assert.equal(call.init.headers["x-api-key"], "k");
    assert.equal(call.body.system, "sys");
    assert.equal(call.body.output_config.format.type, "json_schema");
    assert.deepEqual(result, { content: "{\"a\":1}", stopReason: "end", model: "claude-sonnet-5-5", usage: { inputTokens: 11, outputTokens: 7 } });
});

test("Claude max_tokens stop is reported, and HTTP failures map to AI error kinds", async () => {
    const cut = await callAnthropic({
        apiKey: "k", model: "m", system: "s", messages: [], maxTokens: 1, jsonSchema: {},
        fetchImpl: fakeFetch(200, { stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] }),
    });
    assert.equal(cut.stopReason, "max_tokens");
    assert.deepEqual([401, 403, 429, 529, 400, 500].map(anthropicErrorKind), ["auth", "auth", "rate_limit", "rate_limit", "bad_request", "api"]);
    await assert.rejects(
        callAnthropic({ apiKey: "k", model: "m", system: "s", messages: [], maxTokens: 1, jsonSchema: {}, fetchImpl: fakeFetch(429, { error: { message: "slow down" } }) }),
        (error) => error.kind === "rate_limit" && error.message === "slow down"
    );
});
