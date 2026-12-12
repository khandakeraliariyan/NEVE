import assert from "node:assert/strict";
import test from "node:test";

import LegalSource from "../src/server/models/LegalSource.js";
import { validateApplicability, validateLegalSourceInput } from "../src/server/services/legalSource.service.js";

test("legal sources accept and validate applicability information", () => {
    const { value, error } = validateLegalSourceInput(
        {
            applicability: {
                summary: "Covers residential premises let for rent.",
                appliesTo: ["residential", "shared_accommodation", "residential"],
                regions: [" Dhaka "],
                exclusions: "Government-owned housing",
            },
        },
        { partial: true }
    );
    assert.equal(error, undefined);
    assert.deepEqual(value.applicability, {
        summary: "Covers residential premises let for rent.",
        appliesTo: ["residential", "shared_accommodation"],
        regions: ["Dhaka"],
        exclusions: "Government-owned housing",
    });

    assert.ok(validateApplicability({ appliesTo: ["spaceships"] }).error);
    assert.ok(validateApplicability({ unknown: true }).error);
    assert.ok(validateApplicability("residential").error);

    const source = new LegalSource({ applicability: value.applicability });
    assert.deepEqual(source.applicability.appliesTo, ["residential", "shared_accommodation"]);
    assert.equal(source.validateSync()?.errors?.["applicability.appliesTo.0"], undefined);
});
