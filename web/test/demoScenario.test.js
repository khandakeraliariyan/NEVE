import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

import { buildDemoScenario, DEMO_AGREEMENT, DEMO_LISTING } from "../scripts/seedDemo.js";
import { legalFindings, ruleFindings } from "../src/server/services/contractRisk.service.js";
import { buildRecordGraphParts } from "../src/server/services/evidenceGraphRecords.service.js";
import { analyzeAgreementEvidence } from "../src/server/services/evidenceGraphAnalysis.service.js";
import { agreementLegalChecks, legalCheckAnswer } from "../src/server/services/legalCopilot.service.js";
import { checkLegalCompliance } from "../src/server/services/legalRules.service.js";
import { legalSentinelItems } from "../src/server/services/riskSentinel.service.js";

// The demo walkthrough (README.md, "Preparing a demo") relies on these flags appearing
// for the seeded scenario, with or without an AI model.
test("the seeded demo scenario produces the findings the demo script shows", async () => {
    const ids = { renterId: new mongoose.Types.ObjectId(), landlordId: new mongoose.Types.ObjectId() };
    const { property, agreement, leak, moveIn } = buildDemoScenario(ids);
    for (const doc of Object.values(buildDemoScenario(ids))) await doc.validate();

    // The titles read like real ones, so the listing says it is a sample, and
    // --reset finds the agreement by its audit entry.
    for (const { title } of [property, agreement, leak]) assert.doesNotMatch(title, /demo|synthetic/i);
    assert.match(property.description, new RegExp(DEMO_LISTING.description.$regex));
    assert.match(property.description, /not a real property/);
    assert.equal(agreement.pendingAuditEvents[0].action, DEMO_AGREEMENT["auditTrail.action"]);
    // Its due dates never send a reminder.
    for (const o of agreement.obligations) for (const sent of [o.dueReminderFor, o.overdueNotifiedFor]) assert.equal(sent?.getTime(), o.dueAt?.getTime());

    const findings = ruleFindings(agreement.toObject());
    const keys = findings.map((f) => f.key);
    assert.ok(keys.includes("unclear_deposit_refund:no_refund_terms"), "deposit deductions without return terms");
    assert.ok(keys.includes("missing_clause:utilities"));

    const plain = { ...agreement.toObject(), extraction: null };
    const analysis = analyzeAgreementEvidence(plain, [], [], [moveIn.toObject()], { maintenanceRequests: [leak.toObject()], property: property.toObject() });
    const conflicts = analysis.potentialConflicts.map((c) => `${c.type}:${c.field ?? c.paymentType ?? ""}`);
    assert.ok(conflicts.includes("listing_agreement_mismatch:monthlyRentBdt"));
    assert.ok(conflicts.includes("listing_agreement_mismatch:depositBdt"));
    assert.ok(conflicts.includes("conflicting_payment_records:rent"));
    assert.ok(conflicts.includes("disputed_maintenance:"));
    assert.ok(conflicts.includes("maintenance_responsibility_changed:"));
    assert.ok(analysis.missingInformation.some((m) => m.type === "maintenance_evidence"));

    const graph = buildRecordGraphParts({ agreement: plain, maintenanceRequests: [leak.toObject()], conditionReports: [moveIn.toObject()] });
    assert.ok(graph.nodes.some((n) => n.type === "maintenance_request"));
    assert.ok(graph.edges.some((e) => e.relationship === "relates_to" && e.from === String(leak._id)), "leak relates to the maintenance clause");
    assert.equal(graph.nodes.filter((n) => n.type === "condition_entry").length, 2);
});

// The five JusticeSphere challenges on the same agreement, all without an AI model.
test("the seeded agreement shows every legal check result the demo walks through", () => {
    const { agreement } = buildDemoScenario({ renterId: new mongoose.Types.ObjectId(), landlordId: new mongoose.Types.ObjectId() });
    const plain = agreement.toObject();

    // ComplianceOS
    const { checks, summary } = checkLegalCompliance(plain);
    assert.deepEqual(
        checks.map((c) => `${c.ruleId}:${c.result}`),
        ["advance_limit:may_conflict", "premium_salami:may_conflict", "eviction_protection:may_conflict", "rent_increase:needs_review", "rent_receipts:needs_review", "notice_default:pass"]
    );
    assert.equal(summary.status, "may_conflict");
    assert.match(checks.find((c) => c.ruleId === "rent_receipts").summary, /^4 of 4 rent payments have no receipt attached\.$/);

    // ContractMind: legal findings, and no false contradiction between the rent and advance amounts
    assert.deepEqual(legalFindings(plain, []).map((f) => f.key), ["legal_conflict:advance_limit", "legal_conflict:premium_salami", "legal_conflict:eviction_protection", "legal_conflict:rent_increase"]);
    assert.ok(!ruleFindings(plain).some((f) => f.key.startsWith("contradiction:rent_amounts")));

    // Risk Sentinel: the legal items, the three possible conflicts ranked high
    const items = legalSentinelItems(plain);
    assert.equal(items.length, 5);
    assert.deepEqual(items.filter((i) => i.result === "may_conflict").map((i) => i.priority), ["high", "high", "high"]);

    // Legal Copilot without AI
    const answer = legalCheckAnswer(agreementLegalChecks(agreement, []), { agreement: plain, question: "Is my agreement legal?" });
    assert.equal(answer.grounding, "rules");
    assert.deepEqual(answer.clauseRefs.map((c) => c.heading), ["Advance", "Salami", "Vacating the flat", "Rent"]);
});

test("the demo's condition records can be corrected and compared like real ones", () => {
    // The server names a record by its room and item, or its meter.
    const { moveIn } = buildDemoScenario({ renterId: new mongoose.Types.ObjectId(), landlordId: new mongoose.Types.ObjectId() });
    for (const entry of moveIn.entries) {
        const expected = entry.kind === "meter_reading" ? `meter:${entry.meterType}` : `room:${entry.room.toLowerCase()}:${entry.item.toLowerCase()}`;
        assert.equal(entry.recordKey, expected);
    }
});
