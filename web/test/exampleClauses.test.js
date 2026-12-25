import assert from "node:assert/strict";
import test from "node:test";

import { EXAMPLE_CLAUSES } from "../src/lib/exampleClauses.js";
import { checkLegalCompliance } from "../src/server/services/legalRules.service.js";

const flagged = (text) =>
    checkLegalCompliance({ clauses: [{ _id: "example", category: "other", text }] })
        .checks.filter((c) => ["may_conflict", "needs_review"].includes(c.result) && c.clauseIds.includes("example"))
        .map((c) => c.ruleId);

test("each home page example is flagged, and its fairer wording isn't", () => {
    const expected = { eviction: "eviction_protection", salami: "premium_salami", advance: "advance_limit", increase: "rent_increase" };
    for (const example of EXAMPLE_CLAUSES) {
        assert.ok(flagged(example.text).includes(expected[example.id]), example.id);
        assert.deepEqual(flagged(example.fairer), [], example.id);
    }
});
