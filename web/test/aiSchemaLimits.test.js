// Structured outputs reject schemas with more than 16 union-typed parameters
// or 24 optional ones. Agreement extraction once had 23 nullable fields and
// every extraction failed with a 400, so check every schema the app sends.
import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";

import { MAX_OPTIONAL_PARAMS, MAX_UNION_PARAMS, parseStructured, toStrictJsonSchema } from "../src/server/services/aiClient.service.js";
import { AgreementExtractionSchema } from "../src/server/services/agreementExtraction.service.js";
import { AIRankingSchema } from "../src/server/services/aiRanking.service.js";
import { ClauseRewriteSchema } from "../src/server/services/clauseRewrite.service.js";
import { CopilotAnswerSchema } from "../src/server/services/legalCopilot.service.js";
import { EvidenceLinkSuggestionSchema } from "../src/server/services/evidenceLinkSuggestion.service.js";
import { RiskReviewSchema } from "../src/server/services/contractRisk.service.js";
import { SuggestionSchema } from "../src/server/services/legalSuggestion.service.js";

function complexity(schema) {
    let unions = 0;
    let optional = 0;
    const walk = (node) => {
        if (Array.isArray(node)) return node.forEach(walk);
        if (!node || typeof node !== "object") return;
        if (node.type === "object" && node.properties) {
            for (const [key, prop] of Object.entries(node.properties)) {
                if (Array.isArray(prop.anyOf) || Array.isArray(prop.type)) unions += 1;
                if (!node.required?.includes(key)) optional += 1;
            }
        }
        Object.values(node).forEach(walk);
    };
    walk(schema);
    return { unions, optional };
}

const SCHEMAS = { AgreementExtractionSchema, AIRankingSchema, ClauseRewriteSchema, CopilotAnswerSchema, EvidenceLinkSuggestionSchema, RiskReviewSchema, SuggestionSchema };

for (const [name, schema] of Object.entries(SCHEMAS)) {
    test(`${name} stays within the structured-output complexity limits`, () => {
        const { unions, optional } = complexity(toStrictJsonSchema(schema));
        assert.ok(unions <= MAX_UNION_PARAMS, `${unions} union-typed parameters`);
        assert.ok(optional <= MAX_OPTIONAL_PARAMS, `${optional} optional parameters`);
    });
}

test("a schema over the union limit sends its last nullable fields as optional", () => {
    const fields = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`f${i}`, z.string().nullable()]));
    const json = toStrictJsonSchema(z.object(fields));
    assert.equal(complexity(json).unions, MAX_UNION_PARAMS);
    assert.ok(!json.required.includes("f19"));
    assert.equal(json.properties.f19.type, "string");
    assert.match(json.properties.f19.description, /Leave this field out/);
    assert.ok(json.required.includes("f0"));
});

test("a schema within the limits is sent unchanged", () => {
    const json = toStrictJsonSchema(z.object({ a: z.string().nullable(), b: z.number() }));
    assert.deepEqual(json.required, ["a", "b"]);
    assert.deepEqual(json.properties.a, { type: ["string", "null"] });
});

test("parseStructured puts null back for nullable fields the model left out", () => {
    const schema = z.object({
        top: z.string().nullable(),
        fact: z.object({ value: z.number().nullable(), quote: z.string().nullable() }),
        items: z.array(z.object({ name: z.string(), note: z.string().nullable() })),
    });
    const parsed = parseStructured(JSON.stringify({ fact: { value: 5 }, items: [{ name: "x" }] }), schema);
    assert.deepEqual(parsed, { top: null, fact: { value: 5, quote: null }, items: [{ name: "x", note: null }] });
});

test("parseStructured reads the text \"null\" in a nullable field as null", () => {
    const schema = z.object({ note: z.string().nullable(), name: z.string() });
    assert.deepEqual(parseStructured(JSON.stringify({ note: "null", name: "null" }), schema), { note: null, name: "null" });
});

test("parseStructured still rejects a missing field that can't be null", () => {
    const schema = z.object({ name: z.string(), note: z.string().nullable() });
    assert.equal(parseStructured(JSON.stringify({ note: "n" }), schema), null);
});
