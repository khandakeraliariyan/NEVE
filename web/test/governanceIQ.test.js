import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";
import mongoose from "mongoose";

import AdminAuditLog from "../src/server/models/AdminAuditLog.js";
import AIEvaluationRun from "../src/server/models/AIEvaluationRun.js";
import AIUsageEvent from "../src/server/models/AIUsageEvent.js";
import ContractRiskAnalysis from "../src/server/models/ContractRiskAnalysis.js";
import CopilotConversation from "../src/server/models/CopilotConversation.js";
import LegalSource from "../src/server/models/LegalSource.js";
import SecurityIncident from "../src/server/models/SecurityIncident.js";
import SensitiveAccessLog from "../src/server/models/SensitiveAccessLog.js";
import SystemJobRun from "../src/server/models/SystemJobRun.js";
import { governancePeriod } from "../src/server/controllers/governance.controller.js";
import {
    GOVERNED_TASKS,
    buildGovernanceReport,
    decisionRates,
    evaluationTrends,
    loadGovernanceInputs,
} from "../src/server/services/governanceIQ.service.js";
import { renderGovernanceReportPdf } from "../src/server/services/reportPdf.service.js";

afterEach(() => mock.restoreAll());

const now = new Date("2026-12-20T12:00:00Z");
const daysAgo = (n) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);
const id = () => new mongoose.Types.ObjectId();

// Two recent runs of every governed task, no drop.
const goodRuns = () =>
    Object.entries(GOVERNED_TASKS).flatMap(([task, { metric }]) => [
        { task, modelName: "neve-rules", datasetName: task, caseCount: 20, [metric]: 0.95, createdAt: daysAgo(2) },
        { task, modelName: "neve-rules", datasetName: task, caseCount: 20, [metric]: 0.94, createdAt: daysAgo(20) },
    ]);

const goodInputs = () => ({
    days: 30,
    evaluations: goodRuns(),
    findingDecisions: [
        { method: "ai", open: 3, acknowledged: 6, resolved: 4, dismissed: 2 },
        { method: "rule", open: 5, acknowledged: 2, resolved: 8, dismissed: 1 },
        { method: "legal", open: 1, acknowledged: 1, resolved: 2, dismissed: 0 },
    ],
    copilot: { answers: 40, sourced: 35, notCovered: 3, reported: 2, reviewed: 2, awaitingReview: 0, oldestAwaitingAt: null },
    usage: [{ feature: "legal_copilot", calls: 120, failures: 2, costUsd: 3.4 }],
    legalSources: { counts: { approved: 2, retired: 1 }, waiting: [], reviewedApproved: 2, selfApproved: [] },
    outdatedCitations: [],
    integrity: { admin: { valid: true, checked: 1204, brokenAtSeq: null }, access: { valid: true, checked: 830, brokenAtSeq: null } },
    accessLog: { total: 830, denied: 4 },
    jobs: { retention_purge: { status: "completed", startedAt: daysAgo(1), finishedAt: daysAgo(1) }, backup: { status: "completed", startedAt: daysAgo(3), finishedAt: daysAgo(3) } },
    incidents: [],
});

const byId = (report) => Object.fromEntries(report.controls.map((c) => [c.id, c]));

test("a well-run platform passes every control and raises no alert", () => {
    const report = buildGovernanceReport(goodInputs(), { now });
    assert.deepEqual(
        report.controls.filter((c) => c.status !== "pass").map((c) => `${c.id}:${c.status}`),
        []
    );
    assert.equal(report.summary.total, 14);
    assert.equal(report.summary.pass, 14);
    assert.deepEqual(report.alerts, []);
    assert.deepEqual(report.summary.byArea, {
        ai: { total: 5, pass: 5, status: "pass" },
        legal: { total: 4, pass: 4, status: "pass" },
        data: { total: 5, pass: 5, status: "pass" },
    });
    const controls = byId(report);
    assert.match(controls.ai_human_oversight.evidence, /Of 12 AI review findings people responded to, 10 were accepted and 2 dismissed \(17%\)/);
    assert.match(controls.ai_reliability.evidence, /120 AI calls in the last 30 days, 2 failed \(2%\); estimated cost \$3\.40/);
    assert.match(controls.data_admin_trail.evidence, /1,204 entries checked; the hash chain is unbroken/);
    assert.match(controls.legal_two_person.evidence, /All 2 approved versions were approved by an admin other than the one who drafted them/);
});

test("evaluation trends take the latest two runs of each governed task and flag drops", () => {
    const runs = [
        { task: "risk_detection", f1: 0.88, createdAt: daysAgo(1) },
        { task: "risk_detection", f1: 0.95, createdAt: daysAgo(10) },
        { task: "risk_detection", f1: 0.5, createdAt: daysAgo(30) },
        { task: "source_retrieval", recall: 0.9, createdAt: daysAgo(1) },
        { task: "ocr", f1: 0.1, createdAt: daysAgo(1) },
    ];
    const trends = evaluationTrends(runs);
    assert.deepEqual(trends.map((t) => t.task), Object.keys(GOVERNED_TASKS));
    const risk = trends.find((t) => t.task === "risk_detection");
    assert.equal(risk.latest.score, 0.88);
    assert.equal(risk.previous.score, 0.95);
    assert.equal(risk.regressed, true);
    const retrieval = trends.find((t) => t.task === "source_retrieval");
    assert.equal(retrieval.latest.score, 0.9);
    assert.equal(retrieval.change, null);
    assert.equal(trends.find((t) => t.task === "legal_compliance").latest, null);
});

test("runs are compared only within one dataset and version, never across a task's datasets", () => {
    // One `npm run eval -- --save` stores both source-retrieval datasets; the Bangladesh one scores lower by design.
    const sameRun = [
        { task: "source_retrieval", datasetName: "neve-source-retrieval", datasetVersion: 1, recall: 1, createdAt: daysAgo(1) },
        { task: "source_retrieval", datasetName: "neve-source-retrieval-bd", datasetVersion: 1, recall: 0.89, createdAt: daysAgo(1) },
    ];
    let trends = evaluationTrends(sameRun).filter((t) => t.task === "source_retrieval");
    assert.deepEqual(trends.map((t) => [t.name, t.latest.score, t.previous, t.regressed]), [
        ["Legal source retrieval (synthetic law)", 1, null, false],
        ["Legal source retrieval (Bangladesh law questions)", 0.89, null, false],
    ]);
    assert.equal(byId(buildGovernanceReport({ ...goodInputs(), evaluations: [...goodRuns().filter((r) => r.task !== "source_retrieval"), ...sameRun] }, { now })).ai_no_regression.status, "pass");

    // A real drop on the same dataset is still caught.
    const later = [{ task: "source_retrieval", datasetName: "neve-source-retrieval-bd", datasetVersion: 1, recall: 0.7, createdAt: daysAgo(0) }, ...sameRun];
    trends = evaluationTrends(later).filter((t) => t.task === "source_retrieval");
    assert.deepEqual(trends.map((t) => [t.dataset, t.regressed]), [["neve-source-retrieval", false], ["neve-source-retrieval-bd", true]]);
    const control = byId(buildGovernanceReport({ ...goodInputs(), evaluations: later }, { now })).ai_no_regression;
    assert.equal(control.status, "fail");
    assert.match(control.evidence, /^Legal source retrieval \(Bangladesh law questions\) recall fell from 89% to 70%/);

    // A new dataset version isn't compared with the old one.
    const bumped = [{ task: "risk_detection", datasetName: "neve-risk-detection", datasetVersion: 2, f1: 0.6, createdAt: daysAgo(0) }, { task: "risk_detection", datasetName: "neve-risk-detection", datasetVersion: 1, f1: 0.95, createdAt: daysAgo(3) }];
    const risk = evaluationTrends(bumped).find((t) => t.task === "risk_detection");
    assert.equal(risk.previous, null);
    assert.equal(risk.regressed, false);
});

test("stale, missing and regressed evaluations raise AI alerts", () => {
    const inputs = goodInputs();
    inputs.evaluations = [
        ...inputs.evaluations.filter((r) => r.task !== "risk_detection" && r.task !== "legal_compliance"),
        { task: "risk_detection", f1: 0.85, createdAt: daysAgo(1) },
        { task: "risk_detection", f1: 0.95, createdAt: daysAgo(5) },
    ];
    const controls = byId(buildGovernanceReport(inputs, { now }));
    assert.equal(controls.ai_evaluated.status, "attention");
    assert.match(controls.ai_evaluated.evidence, /5 of 6 governed tasks.*Not evaluated recently: Legal compliance rules\./);
    assert.equal(controls.ai_no_regression.status, "fail");
    assert.match(controls.ai_no_regression.evidence, /Contract risk detection F1 fell from 95% to 85% \(run of 2026-12-19\)/);

    const none = goodInputs();
    none.evaluations = [];
    const empty = byId(buildGovernanceReport(none, { now }));
    assert.equal(empty.ai_evaluated.status, "fail");
    assert.equal(empty.ai_no_regression.status, "unknown");
});

test("people dismissing most AI findings needs attention; no decisions is unknown", () => {
    const inputs = goodInputs();
    inputs.findingDecisions = [{ method: "ai", open: 0, acknowledged: 3, resolved: 1, dismissed: 8 }];
    const controls = byId(buildGovernanceReport(inputs, { now }));
    assert.equal(controls.ai_human_oversight.status, "attention");
    assert.match(controls.ai_human_oversight.evidence, /4 were accepted and 8 dismissed \(67%\)/);
    assert.deepEqual(decisionRates([]).map((r) => [r.method, r.decided, r.dismissedRate]), [["ai", 0, null], ["rule", 0, null], ["legal", 0, null]]);

    inputs.findingDecisions = [];
    assert.equal(byId(buildGovernanceReport(inputs, { now })).ai_human_oversight.status, "unknown");
});

test("a Copilot report backlog needs attention, and fails after a week", () => {
    const inputs = goodInputs();
    inputs.copilot = { ...inputs.copilot, awaitingReview: 3, oldestAwaitingAt: daysAgo(2) };
    assert.equal(byId(buildGovernanceReport(inputs, { now })).ai_reports_reviewed.status, "attention");
    inputs.copilot.oldestAwaitingAt = daysAgo(9);
    const control = byId(buildGovernanceReport(inputs, { now })).ai_reports_reviewed;
    assert.equal(control.status, "fail");
    assert.match(control.evidence, /3 reported Copilot answers are waiting for an admin's review; the oldest has waited 9 days/);
});

test("frequent AI call failures need attention", () => {
    const inputs = goodInputs();
    inputs.usage = [{ feature: "contract_risk", calls: 40, failures: 6, costUsd: 1 }];
    assert.equal(byId(buildGovernanceReport(inputs, { now })).ai_reliability.status, "attention");
    inputs.usage = [];
    assert.equal(byId(buildGovernanceReport(inputs, { now })).ai_reliability.status, "unknown");
});

test("legal-source controls: nothing approved, self-approval, a review backlog and outdated citations", () => {
    const inputs = goodInputs();
    inputs.legalSources = {
        counts: { in_review: 1 },
        waiting: [{ title: "Premises Rent Control Act, 1991", version: 2, submittedAt: daysAgo(9) }],
        reviewedApproved: 0,
        selfApproved: [],
    };
    inputs.outdatedCitations = [{ title: "Transfer of Property Act", version: 1, citingAnswers: 3, citingAgreements: 1 }];
    let controls = byId(buildGovernanceReport(inputs, { now }));
    assert.equal(controls.legal_sources_approved.status, "fail");
    assert.equal(controls.legal_two_person.status, "unknown");
    assert.equal(controls.legal_review_backlog.status, "attention");
    assert.match(controls.legal_review_backlog.evidence, /1 legal source has waited more than 7 days for a second admin's approval \(longest 9 days\): Premises Rent Control Act, 1991\./);
    assert.equal(controls.legal_citations_current.status, "attention");
    assert.match(controls.legal_citations_current.evidence, /3 Copilot answers and 1 agreement cite a legal-source version that has since been replaced \(Transfer of Property Act v1\)/);

    inputs.legalSources = { counts: { approved: 1 }, waiting: [], reviewedApproved: 1, selfApproved: [{ title: "Premises Rent Control Act, 1991", version: 1 }] };
    controls = byId(buildGovernanceReport(inputs, { now }));
    assert.equal(controls.legal_two_person.status, "fail");
    assert.match(controls.legal_two_person.evidence, /approved by the admin who drafted it: Premises Rent Control Act, 1991 v1/);
});

test("data controls: a broken chain fails, an unreadable one is unknown, jobs and incidents are checked", () => {
    const inputs = goodInputs();
    inputs.integrity = {
        admin: { valid: false, checked: 41, brokenAtSeq: 42, reason: "An entry's content doesn't match its hash." },
        access: { error: "connection lost" },
    };
    inputs.jobs = { retention_purge: { status: "failed", startedAt: daysAgo(1) }, backup: { status: "completed", startedAt: daysAgo(12), finishedAt: daysAgo(12) } };
    inputs.incidents = [{ severity: "critical", status: "investigating" }, { severity: "low", status: "open" }];
    const report = buildGovernanceReport(inputs, { now });
    const controls = byId(report);
    assert.equal(controls.data_admin_trail.status, "fail");
    assert.match(controls.data_admin_trail.evidence, /broken at entry 42: An entry's content doesn't match its hash\./);
    assert.equal(controls.data_access_log.status, "unknown");
    assert.equal(controls.data_retention.status, "fail");
    assert.equal(controls.data_backup.status, "attention");
    assert.match(controls.data_backup.evidence, /last completed 12 days ago/);
    assert.equal(controls.data_incidents.status, "fail");
    assert.equal(report.summary.byArea.data.status, "fail");

    // Alerts: failing controls first, each with what to do.
    assert.deepEqual(
        report.alerts.map((a) => [a.controlId, a.severity]),
        [["data_admin_trail", "high"], ["data_retention", "high"], ["data_incidents", "high"], ["data_backup", "medium"]]
    );
    assert.ok(report.alerts.every((a) => a.action));

    inputs.jobs = {};
    inputs.incidents = [{ severity: "low", status: "open" }];
    const later = byId(buildGovernanceReport(inputs, { now }));
    assert.equal(later.data_retention.status, "attention");
    assert.match(later.data_retention.evidence, /hasn't run yet/);
    assert.equal(later.data_incidents.status, "attention");
});

test("the period is 7 to 365 days, 30 by default", () => {
    assert.equal(governancePeriod({}), 30);
    assert.equal(governancePeriod({ days: "90" }), 90);
    assert.equal(governancePeriod({ days: "1" }), 7);
    assert.equal(governancePeriod({ days: "5000" }), 365);
    assert.equal(governancePeriod({ days: "abc" }), 30);
});

test("the governance report renders as a PDF", () => {
    const inputs = goodInputs();
    inputs.incidents = [{ severity: "high", status: "open" }];
    const pdf = renderGovernanceReportPdf(buildGovernanceReport(inputs, { now }));
    assert.ok(Buffer.isBuffer(pdf));
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.ok(pdf.length > 2000);
});

// A query that ignores select/sort/limit/lean and resolves to value; cursor()
// yields its items.
function query(value) {
    const q = { then: (resolve, reject) => Promise.resolve(value).then(resolve, reject) };
    for (const name of ["select", "lean", "limit", "sort", "populate"]) q[name] = () => q;
    q.cursor = () => (async function* items() {
        yield* value;
    })();
    return q;
}

test("the inputs are read from the records and shaped for the report", async () => {
    const drafter = id();
    const reviewer = id();
    mock.method(AIEvaluationRun, "find", () => query([{ task: "risk_detection", f1: 0.95, createdAt: daysAgo(1) }]));
    mock.method(ContractRiskAnalysis, "aggregate", async () => [{ _id: "ai", open: 1, acknowledged: 2, resolved: 0, dismissed: 1 }]);
    let copilotCall = 0;
    mock.method(CopilotConversation, "aggregate", async () => (copilotCall++ === 0 ? [{ _id: null, answers: 5, sourced: 4, notCovered: 1, reported: 1, reviewed: 0 }] : [{ _id: null, count: 1, oldest: daysAgo(3) }]));
    mock.method(AIUsageEvent, "aggregate", async () => [{ _id: "legal_copilot", calls: 5, failures: 0, costUsd: 0.2 }]);
    mock.method(LegalSource, "aggregate", async () => [{ _id: "approved", count: 2 }, { _id: "in_review", count: 1 }]);
    mock.method(LegalSource, "find", (filter) => {
        if (filter.status === "in_review") return query([{ title: "Draft act", version: 1, submittedAt: daysAgo(4) }]);
        if (filter.status === "retired") return query([]);
        return query([
            { title: "Act A", version: 1, status: "approved", createdBy: drafter, reviewedBy: reviewer },
            { title: "Act B", version: 2, status: "approved", createdBy: drafter, reviewedBy: drafter },
            { title: "Act B", version: 1, status: "retired", createdBy: drafter, reviewedBy: drafter },
        ]);
    });
    mock.method(AdminAuditLog, "find", () => query([]));
    mock.method(SensitiveAccessLog, "find", () => query([]));
    mock.method(SensitiveAccessLog, "aggregate", async () => [{ _id: null, total: 12, denied: 1 }]);
    mock.method(SystemJobRun, "aggregate", async () => [{ _id: "retention_purge", status: "completed", startedAt: daysAgo(1), finishedAt: daysAgo(1) }]);
    mock.method(SecurityIncident, "find", () => query([{ severity: "medium", status: "open" }]));

    const inputs = await loadGovernanceInputs({ now, days: 30 });
    assert.deepEqual(inputs.findingDecisions, [{ method: "ai", open: 1, acknowledged: 2, resolved: 0, dismissed: 1 }]);
    assert.deepEqual(inputs.copilot, { answers: 5, sourced: 4, notCovered: 1, reported: 1, reviewed: 0, awaitingReview: 1, oldestAwaitingAt: daysAgo(3) });
    assert.deepEqual(inputs.usage, [{ feature: "legal_copilot", calls: 5, failures: 0, costUsd: 0.2 }]);
    assert.deepEqual(inputs.legalSources.counts, { approved: 2, in_review: 1 });
    assert.equal(inputs.legalSources.reviewedApproved, 2);
    // Only current approved versions count; the retired self-approved one doesn't.
    assert.deepEqual(inputs.legalSources.selfApproved, [{ title: "Act B", version: 2 }]);
    assert.deepEqual(inputs.integrity.admin, { valid: true, checked: 0, brokenAtSeq: null, headHash: null });
    assert.deepEqual(inputs.accessLog, { total: 12, denied: 1 });
    assert.deepEqual(Object.keys(inputs.jobs), ["retention_purge"]);
    assert.equal(inputs.incidents.length, 1);

    const report = buildGovernanceReport(inputs, { now });
    assert.equal(byId(report).legal_two_person.status, "fail");
    assert.equal(byId(report).data_backup.status, "attention");
});


test("citations that couldn't be checked are unknown, not fine", () => {
    const inputs = { ...goodInputs(), outdatedCitationsError: "Database unavailable." };
    const { legal_citations_current: control } = byId(buildGovernanceReport(inputs, { now }));
    assert.equal(control.status, "unknown");
    assert.match(control.evidence, /couldn't be checked: Database unavailable\./);
    assert.equal(byId(buildGovernanceReport(goodInputs(), { now })).legal_citations_current.status, "pass");
});
