import AdminAuditLog from "../models/AdminAuditLog.js";
import AIEvaluationRun from "../models/AIEvaluationRun.js";
import AIUsageEvent from "../models/AIUsageEvent.js";
import ContractRiskAnalysis from "../models/ContractRiskAnalysis.js";
import CopilotConversation from "../models/CopilotConversation.js";
import LegalSource from "../models/LegalSource.js";
import SecurityIncident from "../models/SecurityIncident.js";
import SensitiveAccessLog from "../models/SensitiveAccessLog.js";
import SystemJobRun from "../models/SystemJobRun.js";
import { listOutdatedCitationSources } from "./legalCitationCurrency.service.js";
import { verifyLogChain } from "./logChain.service.js";

// GovernanceIQ: one view of how Neve's AI, legal sources and data are
// governed. Each control is a check with evidence a reviewer can follow:
// whether AI features are tested and overruled by people, whether legal
// sources pass the two-person review, whether the audit logs are intact and
// whether retention, backups and incidents are handled. A control that doesn't
// pass becomes a plain-language alert.
//
// buildGovernanceReport is pure (inputs in, report out); loadGovernanceInputs
// reads the inputs from the database.

const DAY = 24 * 60 * 60 * 1000;

// Tasks `npm run eval -- --save` records, each scored on its main metric.
export const GOVERNED_TASKS = {
    risk_detection: { name: "Contract risk detection", metric: "f1" },
    missing_information: { name: "Missing information", metric: "f1" },
    legal_citation: { name: "Legal citation", metric: "f1" },
    source_retrieval: { name: "Legal source retrieval", metric: "recall" },
    evidence_conflict: { name: "Contradiction detection", metric: "f1" },
    legal_compliance: { name: "Legal compliance rules", metric: "f1" },
};
// A drop larger than this between two runs of a task is a regression.
export const REGRESSION_MARGIN = 0.02;
export const EVALUATION_MAX_AGE_DAYS = 30;
export const REVIEW_BACKLOG_DAYS = 7;
export const RETENTION_MAX_AGE_HOURS = 48;
export const BACKUP_MAX_AGE_DAYS = 8;

export const CONTROL_STATUSES = ["fail", "attention", "unknown", "pass"];
const STATUS_RANK = Object.fromEntries(CONTROL_STATUSES.map((status, i) => [status, i]));

export const GOVERNANCE_AREAS = {
    ai: "AI governance",
    legal: "Legal-source governance",
    data: "Data and integrity",
};

export const GOVERNANCE_DISCLAIMER =
    "GovernanceIQ reads Neve's own records: evaluation runs, people's responses to AI findings, Copilot reports, legal-source reviews, hash-chained logs, job runs and security incidents. A passing control shows the records meet the check; it isn't an external audit or a certification.";

const pct = (value) => `${Math.round(value * 100)}%`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const daysBetween = (from, to) => Math.floor((to - new Date(from)) / DAY);
const shortDate = (value) => new Date(value).toISOString().slice(0, 10);

const control = (id, area, title, status, evidence, action = "") => ({ id, area, title, status, evidence, action });

// --- AI governance ---------------------------------------------------------------

// The latest and previous run of each governed task.
// Names for datasets, when one task has more than one.
const DATASET_NAMES = {
    "neve-source-retrieval": "synthetic law",
    "neve-source-retrieval-bd": "Bangladesh law questions",
};

// One trend per governed task and dataset: the latest run, and the run before
// it on the same dataset and version. A task can have several datasets run
// side by side (source retrieval has a synthetic one and one on the real
// corpus), so runs are never compared across datasets or dataset versions.
// A governed task with no run gets one empty trend.
export function evaluationTrends(runs = []) {
    const byDataset = new Map();
    for (const run of [...runs].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))) {
        if (!GOVERNED_TASKS[run.task]) continue;
        const key = `${run.task}|${run.datasetName ?? ""}`;
        const entry = byDataset.get(key);
        if (!entry) byDataset.set(key, { task: run.task, dataset: run.datasetName ?? null, latest: run, previous: null });
        else if (!entry.previous && (run.datasetVersion ?? null) === (entry.latest.datasetVersion ?? null)) entry.previous = run;
    }
    return Object.entries(GOVERNED_TASKS).flatMap(([task, { name, metric }]) => {
        const entries = [...byDataset.values()].filter((e) => e.task === task).sort((a, b) => String(a.dataset).localeCompare(String(b.dataset)));
        if (!entries.length) return [{ id: task, task, dataset: null, name, metric, latest: null, previous: null, change: null, regressed: false }];
        return entries.map(({ dataset, latest, previous }) => {
            const score = (run) => (run && typeof run[metric] === "number" ? run[metric] : null);
            const change = score(latest) !== null && score(previous) !== null ? score(latest) - score(previous) : null;
            return {
                id: `${task}|${dataset ?? ""}`,
                task,
                dataset,
                name: entries.length > 1 ? `${name} (${DATASET_NAMES[dataset] ?? dataset})` : name,
                metric,
                latest: { score: score(latest), createdAt: latest.createdAt, modelName: latest.modelName, datasetName: latest.datasetName, datasetVersion: latest.datasetVersion ?? null, caseCount: latest.caseCount },
                previous: previous ? { score: score(previous), createdAt: previous.createdAt } : null,
                change,
                regressed: change !== null && change < -REGRESSION_MARGIN,
            };
        });
    });
}

function evaluationControls(trends, now) {
    // A task counts as tested when any of its datasets ran recently.
    const tasks = Object.entries(GOVERNED_TASKS).map(([task, { name }]) => {
        const latestRun = trends
            .filter((t) => t.task === task && t.latest)
            .map((t) => new Date(t.latest.createdAt))
            .sort((a, b) => b - a)[0];
        return { name, fresh: Boolean(latestRun) && daysBetween(latestRun, now) <= EVALUATION_MAX_AGE_DAYS };
    });
    const stale = tasks.filter((t) => !t.fresh);
    const evaluated = tasks.length - stale.length;
    const tested =
        evaluated === tasks.length
            ? control("ai_evaluated", "ai", "AI features are tested", "pass", `All ${tasks.length} governed tasks were evaluated in the last ${EVALUATION_MAX_AGE_DAYS} days.`)
            : control(
                  "ai_evaluated",
                  "ai",
                  "AI features are tested",
                  evaluated === 0 ? "fail" : "attention",
                  `${evaluated} of ${tasks.length} governed tasks were evaluated in the last ${EVALUATION_MAX_AGE_DAYS} days. Not evaluated recently: ${stale.map((t) => t.name).join(", ")}.`,
                  "Run npm run eval -- --save to record new evaluation runs."
              );

    const regressed = trends.filter((t) => t.regressed);
    const compared = trends.filter((t) => t.change !== null);
    let noRegression;
    if (regressed.length) {
        noRegression = control(
            "ai_no_regression",
            "ai",
            "No drop in test scores",
            "fail",
            regressed
                .map((t) => `${t.name} ${t.metric === "recall" ? "recall" : "F1"} fell from ${pct(t.previous.score)} to ${pct(t.latest.score)} (run of ${shortDate(t.latest.createdAt)})`)
                .join("; ") + ".",
            "Check what changed in the model, prompt or rules before the latest run."
        );
    } else if (!compared.length) {
        noRegression = control("ai_no_regression", "ai", "No drop in test scores", "unknown", "No dataset has two evaluation runs to compare yet.");
    } else {
        noRegression = control("ai_no_regression", "ai", "No drop in test scores", "pass", `None of the ${plural(compared.length, "dataset")} with two runs scored lower in its latest run.`);
    }
    return [tested, noRegression];
}

// People's responses to findings, by where the finding came from.
export function decisionRates(rows = []) {
    return ["ai", "rule", "legal"].map((method) => {
        const row = rows.find((r) => r.method === method) ?? {};
        const accepted = (row.acknowledged ?? 0) + (row.resolved ?? 0);
        const dismissed = row.dismissed ?? 0;
        const decided = accepted + dismissed;
        return { method, open: row.open ?? 0, accepted, dismissed, decided, dismissedRate: decided ? dismissed / decided : null };
    });
}

function oversightControl(rates) {
    const ai = rates.find((r) => r.method === "ai");
    if (!ai.decided) {
        return control("ai_human_oversight", "ai", "People review AI findings", "unknown", "No one has responded to an AI review finding yet. Each finding can be accepted, resolved or dismissed with a note.");
    }
    const evidence = `Of ${plural(ai.decided, "AI review finding")} people responded to, ${ai.accepted} ${ai.accepted === 1 ? "was" : "were"} accepted and ${ai.dismissed} dismissed (${pct(ai.dismissedRate)}).`;
    if (ai.decided >= 10 && ai.dismissedRate > 0.5) {
        return control("ai_human_oversight", "ai", "People review AI findings", "attention", `${evidence} More than half were dismissed.`, "Read the dismissed findings and their notes, then adjust the AI review prompt or model.");
    }
    return control("ai_human_oversight", "ai", "People review AI findings", "pass", evidence);
}

function copilotControl(copilot, now) {
    const waiting = copilot?.awaitingReview ?? 0;
    if (!waiting) {
        return control("ai_reports_reviewed", "ai", "Reported Copilot answers are reviewed", "pass", `No reported answer is waiting for review. ${plural(copilot?.reported ?? 0, "answer")} reported in the period, ${copilot?.reviewed ?? 0} reviewed.`);
    }
    const age = copilot.oldestAwaitingAt ? daysBetween(copilot.oldestAwaitingAt, now) : 0;
    return control(
        "ai_reports_reviewed",
        "ai",
        "Reported Copilot answers are reviewed",
        age > REVIEW_BACKLOG_DAYS ? "fail" : "attention",
        `${plural(waiting, "reported Copilot answer is", "reported Copilot answers are")} waiting for an admin's review; the oldest has waited ${plural(age, "day")}.`,
        "Review them under AI oversight."
    );
}

function reliabilityControl(usage, days) {
    const calls = usage.reduce((sum, row) => sum + (row.calls ?? 0), 0);
    const failures = usage.reduce((sum, row) => sum + (row.failures ?? 0), 0);
    const cost = usage.reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
    if (!calls) return control("ai_reliability", "ai", "AI calls succeed", "unknown", `No AI calls in the last ${days} days.`);
    const evidence = `${calls.toLocaleString("en-US")} AI calls in the last ${days} days, ${failures} failed (${pct(failures / calls)}); estimated cost $${cost.toFixed(2)}.`;
    if (calls >= 20 && failures / calls > 0.1) return control("ai_reliability", "ai", "AI calls succeed", "attention", evidence, "Check AI usage for the failing feature and error type.");
    return control("ai_reliability", "ai", "AI calls succeed", "pass", evidence);
}

// --- Legal-source governance ---------------------------------------------------------

function legalControls(legal, outdated, now, outdatedError) {
    const approved = legal?.counts?.approved ?? 0;
    const controls = [];
    controls.push(
        approved
            ? control("legal_sources_approved", "legal", "Approved legal sources are in use", "pass", `${plural(approved, "approved legal source")} back Legal Copilot and the legal checks.`)
            : control("legal_sources_approved", "legal", "Approved legal sources are in use", "fail", "No legal source is approved, so Legal Copilot and the legal checks can't show reviewed legal text.", "Import the legal corpus and have a second admin approve it.")
    );
    const selfApproved = legal?.selfApproved ?? [];
    const reviewed = legal?.reviewedApproved ?? approved;
    controls.push(
        selfApproved.length
            ? control(
                  "legal_two_person",
                  "legal",
                  "Every approved source was checked by a second admin",
                  "fail",
                  `${plural(selfApproved.length, "approved version was", "approved versions were")} approved by the admin who drafted ${selfApproved.length === 1 ? "it" : "them"}: ${selfApproved.map((s) => `${s.title} v${s.version}`).join(", ")}.`,
                  "Have another admin review these versions."
              )
            : control("legal_two_person", "legal", "Every approved source was checked by a second admin", approved ? "pass" : "unknown", approved ? `All ${plural(reviewed, "approved version")} were approved by an admin other than the one who drafted them.` : "No approved source to check yet.")
    );
    const waiting = (legal?.waiting ?? []).map((s) => ({ ...s, days: daysBetween(s.submittedAt, now) }));
    const overdue = waiting.filter((s) => s.days > REVIEW_BACKLOG_DAYS);
    controls.push(
        overdue.length
            ? control(
                  "legal_review_backlog",
                  "legal",
                  "Submitted sources are reviewed promptly",
                  "attention",
                  `${plural(overdue.length, "legal source has", "legal sources have")} waited more than ${REVIEW_BACKLOG_DAYS} days for a second admin's approval (longest ${plural(Math.max(...overdue.map((s) => s.days)), "day")}): ${overdue.map((s) => s.title).join(", ")}.`,
                  "Review them under Legal sources."
              )
            : control("legal_review_backlog", "legal", "Submitted sources are reviewed promptly", "pass", waiting.length ? `${plural(waiting.length, "source is", "sources are")} in review, none for more than ${REVIEW_BACKLOG_DAYS} days.` : "No source is waiting for review.")
    );
    const answers = outdated.reduce((sum, s) => sum + (s.citingAnswers ?? 0), 0);
    const agreements = outdated.reduce((sum, s) => sum + (s.citingAgreements ?? 0), 0);
    controls.push(
        outdatedError
            ? control("legal_citations_current", "legal", "Citations point to the current law", "unknown", `Citations couldn't be checked: ${outdatedError}`)
            : outdated.length
            ? control(
                  "legal_citations_current",
                  "legal",
                  "Citations point to the current law",
                  "attention",
                  `${plural(answers, "Copilot answer")} and ${plural(agreements, "agreement")} cite a legal-source version that has since been replaced (${outdated.map((s) => `${s.title} v${s.version}`).join(", ")}).`,
                  "The people involved were asked to check their citations; follow up under Legal sources."
              )
            : control("legal_citations_current", "legal", "Citations point to the current law", "pass", "No answer or agreement cites a replaced version of a legal source.")
    );
    return controls;
}

// --- Data and integrity -----------------------------------------------------------------

function chainControl(id, title, result, name) {
    if (!result) return control(id, "data", title, "unknown", `The ${name} wasn't checked.`);
    if (result.error) return control(id, "data", title, "unknown", `The ${name} couldn't be checked: ${result.error}`);
    if (!result.valid) {
        return control(id, "data", title, "fail", `The ${name}'s hash chain is broken at entry ${result.brokenAtSeq}: ${result.reason}`, "Treat this as a security incident: compare the entry with backups and record what happened.");
    }
    return control(id, "data", title, "pass", `${result.checked.toLocaleString("en-US")} entries checked; the hash chain is unbroken.`);
}

function jobControl(id, title, run, maxAgeMs, name, now) {
    if (!run) return control(id, "data", title, "attention", `The ${name} job hasn't run yet.`, "Check that the scheduled job is set up, or run it under System jobs.");
    if (run.status === "failed") return control(id, "data", title, "fail", `The last ${name} run, started ${shortDate(run.startedAt)}, failed.`, "Open System jobs to see the error and run it again.");
    const at = run.finishedAt ?? run.startedAt;
    const age = now - new Date(at);
    if (age > maxAgeMs) return control(id, "data", title, "attention", `The ${name} last completed ${plural(Math.floor(age / DAY), "day")} ago (${shortDate(at)}).`, "Check that the scheduled job is still running.");
    return control(id, "data", title, "pass", `The ${name} last ${run.status === "running" ? "started" : "completed"} on ${shortDate(at)}.`);
}

function incidentControl(incidents) {
    const serious = incidents.filter((i) => ["high", "critical"].includes(i.severity));
    if (serious.length) {
        return control("data_incidents", "data", "No serious security incident is open", "fail", `${plural(serious.length, "high or critical security incident is", "high or critical security incidents are")} open.`, "Work through them under Security & incidents.");
    }
    if (incidents.length) {
        return control("data_incidents", "data", "No serious security incident is open", "attention", `${plural(incidents.length, "lower-severity incident is", "lower-severity incidents are")} open.`, "Close or contain them under Security & incidents.");
    }
    return control("data_incidents", "data", "No serious security incident is open", "pass", "No security incident is open.");
}

// --- The report ----------------------------------------------------------------------

export function governanceSummary(controls = []) {
    const counts = Object.fromEntries(CONTROL_STATUSES.map((status) => [status, controls.filter((c) => c.status === status).length]));
    const byArea = Object.fromEntries(
        Object.keys(GOVERNANCE_AREAS).map((area) => {
            const inArea = controls.filter((c) => c.area === area);
            const worst = inArea.length ? inArea.reduce((a, b) => (STATUS_RANK[b.status] < STATUS_RANK[a.status] ? b : a)).status : "unknown";
            return [area, { total: inArea.length, pass: inArea.filter((c) => c.status === "pass").length, status: worst }];
        })
    );
    return { total: controls.length, ...counts, byArea };
}

export function buildGovernanceReport(inputs = {}, { now = new Date() } = {}) {
    const days = inputs.days ?? 30;
    const trends = evaluationTrends(inputs.evaluations ?? []);
    const rates = decisionRates(inputs.findingDecisions ?? []);
    const usage = inputs.usage ?? [];
    const outdated = inputs.outdatedCitations ?? [];
    const incidents = inputs.incidents ?? [];
    const controls = [
        ...evaluationControls(trends, now),
        oversightControl(rates),
        copilotControl(inputs.copilot, now),
        reliabilityControl(usage, days),
        ...legalControls(inputs.legalSources, outdated, now, inputs.outdatedCitationsError),
        chainControl("data_admin_trail", "Admin audit trail is intact", inputs.integrity?.admin, "admin audit trail"),
        chainControl("data_access_log", "Sensitive-record access log is intact", inputs.integrity?.access, "sensitive-record access log"),
        jobControl("data_retention", "Expired data is deleted on schedule", inputs.jobs?.retention_purge, RETENTION_MAX_AGE_HOURS * 60 * 60 * 1000, "retention purge", now),
        jobControl("data_backup", "Backups run", inputs.jobs?.backup, BACKUP_MAX_AGE_DAYS * DAY, "backup", now),
        incidentControl(incidents),
    ];
    const alerts = controls
        .filter((c) => c.status === "fail" || c.status === "attention")
        .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status])
        .map((c) => ({ controlId: c.id, area: c.area, severity: c.status === "fail" ? "high" : "medium", message: c.evidence, action: c.action }));
    return {
        generatedAt: now,
        days,
        summary: governanceSummary(controls),
        areas: GOVERNANCE_AREAS,
        controls,
        alerts,
        details: {
            evaluations: trends,
            decisions: rates,
            copilot: inputs.copilot ?? null,
            usage,
            legalSources: { counts: inputs.legalSources?.counts ?? {}, waiting: inputs.legalSources?.waiting ?? [] },
            outdatedCitations: outdated,
            integrity: inputs.integrity ?? {},
            accessLog: inputs.accessLog ?? null,
            jobs: inputs.jobs ?? {},
            incidents,
        },
        disclaimer: GOVERNANCE_DISCLAIMER,
    };
}

// --- Reading the inputs -----------------------------------------------------------------

async function safely(promise) {
    try {
        return await promise;
    } catch (error) {
        return { error: error.message };
    }
}

export async function loadGovernanceInputs({ now = new Date(), days = 30 } = {}) {
    const since = new Date(now - days * DAY);
    const [evaluations, decisions, copilotRows, waitingReports, usage, sourceCounts, waiting, approved, outdated, admin, access, accessRows, jobs, incidents] = await Promise.all([
        AIEvaluationRun.find({ task: { $in: Object.keys(GOVERNED_TASKS) }, status: "completed" })
            .sort({ createdAt: -1 })
            .limit(200)
            .select("task modelName datasetName datasetVersion caseCount f1 precision recall exactMatchRate createdAt")
            .lean(),
        ContractRiskAnalysis.aggregate([
            { $unwind: "$findings" },
            {
                $group: {
                    _id: { $cond: [{ $eq: ["$findings.type", "legal_conflict"] }, "legal", "$findings.method"] },
                    open: { $sum: { $cond: [{ $eq: ["$findings.status", "open"] }, 1, 0] } },
                    acknowledged: { $sum: { $cond: [{ $eq: ["$findings.status", "acknowledged"] }, 1, 0] } },
                    resolved: { $sum: { $cond: [{ $eq: ["$findings.status", "resolved"] }, 1, 0] } },
                    dismissed: { $sum: { $cond: [{ $eq: ["$findings.status", "dismissed"] }, 1, 0] } },
                },
            },
        ]),
        CopilotConversation.aggregate([
            { $unwind: "$messages" },
            { $match: { "messages.role": "assistant", "messages.createdAt": { $gte: since } } },
            {
                $group: {
                    _id: null,
                    answers: { $sum: 1 },
                    sourced: { $sum: { $cond: [{ $eq: ["$messages.grounding", "sourced"] }, 1, 0] } },
                    notCovered: { $sum: { $cond: [{ $eq: ["$messages.grounding", "not_covered"] }, 1, 0] } },
                    reported: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$messages.report.reportedAt", null] }, null] }, 1, 0] } },
                    reviewed: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$messages.report.reviewedAt", null] }, null] }, 1, 0] } },
                },
            },
        ]),
        CopilotConversation.aggregate([
            { $unwind: "$messages" },
            { $match: { "messages.report.reportedAt": { $ne: null }, "messages.report.reviewedAt": null } },
            { $group: { _id: null, count: { $sum: 1 }, oldest: { $min: "$messages.report.reportedAt" } } },
        ]),
        AIUsageEvent.aggregate([
            { $match: { createdAt: { $gte: since } } },
            {
                $group: {
                    _id: "$feature",
                    calls: { $sum: 1 },
                    failures: { $sum: { $cond: ["$success", 0, 1] } },
                    costUsd: { $sum: { $ifNull: ["$estimatedCostUsd", 0] } },
                },
            },
            { $sort: { calls: -1 } },
        ]),
        LegalSource.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
        LegalSource.find({ status: "in_review" }).sort({ submittedAt: 1 }).limit(50).select("title version submittedAt").lean(),
        LegalSource.find({ status: { $in: ["approved", "retired"] }, reviewedBy: { $ne: null } }).select("title version status createdBy reviewedBy").lean(),
        safely(listOutdatedCitationSources({ limit: 10 })),
        safely(verifyLogChain(AdminAuditLog)),
        safely(verifyLogChain(SensitiveAccessLog)),
        SensitiveAccessLog.aggregate([
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: null, total: { $sum: 1 }, denied: { $sum: { $cond: [{ $eq: ["$outcome", "denied"] }, 1, 0] } } } },
        ]),
        SystemJobRun.aggregate([
            { $match: { job: { $in: ["retention_purge", "backup"] }, dryRun: { $ne: true } } },
            { $sort: { startedAt: -1 } },
            { $group: { _id: "$job", status: { $first: "$status" }, startedAt: { $first: "$startedAt" }, finishedAt: { $first: "$finishedAt" } } },
        ]),
        SecurityIncident.find({ status: { $ne: "resolved" } }).select("severity status category createdAt").limit(100).lean(),
    ]);

    const approvedNow = approved.filter((s) => s.status === "approved");
    const copilot = copilotRows[0] ?? { answers: 0, sourced: 0, notCovered: 0, reported: 0, reviewed: 0 };
    delete copilot._id;
    return {
        days,
        evaluations,
        findingDecisions: decisions.map(({ _id, ...row }) => ({ method: _id, ...row })),
        copilot: { ...copilot, awaitingReview: waitingReports[0]?.count ?? 0, oldestAwaitingAt: waitingReports[0]?.oldest ?? null },
        usage: usage.map(({ _id, ...row }) => ({ feature: _id, ...row })),
        legalSources: {
            counts: Object.fromEntries(sourceCounts.map((row) => [row._id, row.count])),
            waiting: waiting.map((s) => ({ title: s.title, version: s.version, submittedAt: s.submittedAt })),
            reviewedApproved: approvedNow.length,
            selfApproved: approvedNow.filter((s) => String(s.createdBy) === String(s.reviewedBy)).map((s) => ({ title: s.title, version: s.version })),
        },
        outdatedCitations: Array.isArray(outdated) ? outdated.map((s) => ({ title: s.title, version: s.version, citingAnswers: s.citingAnswers, citingAgreements: s.citingAgreements })) : [],
        outdatedCitationsError: outdated?.error ?? null,
        integrity: { admin, access },
        accessLog: accessRows[0] ? { total: accessRows[0].total, denied: accessRows[0].denied } : { total: 0, denied: 0 },
        jobs: Object.fromEntries(jobs.map(({ _id, ...run }) => [_id, run])),
        incidents,
    };
}
