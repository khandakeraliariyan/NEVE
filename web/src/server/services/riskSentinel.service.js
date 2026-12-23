import { checkLegalCompliance } from "./legalRules.service.js";

// Risk Sentinel: one place for the open items across a person's agreements:
// terms that may conflict with the law, contract-risk findings, conflicts
// between records, and missing records. Everything here is computed from
// stored records and the existing checks; the legal checks run live, so an
// item disappears as soon as the records no longer raise it.
// An item is a prompt for review: it never says anyone is at fault, and a
// priority is a reading of what is at stake, not a legal conclusion.

export const CONFLICT_REVIEW_STATUSES = ["open", "resolved", "dismissed"];

export const SENTINEL_CATEGORIES = {
    legal_compliance: "May conflict with the law",
    contract: "Contract wording to check",
    listing_agreement: "Listing and agreement differ",
    financial: "Payment records differ",
    records: "Other records differ",
    missing: "Missing records or evidence",
    legal_review: "May need legal review",
};

const FINANCIAL = new Set(["conflicting_payment_records", "payment_amount_mismatch", "disputed_payment"]);

// A stable identity for an analysis flag, so a review survives re-computation.
export function flagKey(flag) {
    const ids = [flag.targetId, flag.relatedId, ...(flag.targetIds ?? [])].filter(Boolean).map(String).sort();
    return [flag.type, flag.field ?? flag.paymentType ?? flag.meterType ?? flag.stage ?? "", flag.month ?? "", ids.join(",")].join("|").slice(0, 300);
}

// Adds key and review state to the analysis's conflicts and missing items.
export function applyFlagReviews(analysis, reviews = []) {
    const byKey = new Map(reviews.map((review) => [review.key, review]));
    const withReview = (flag) => {
        const key = flagKey(flag);
        const review = byKey.get(key);
        return {
            ...flag,
            key,
            review: review
                ? { status: review.status, reason: review.reason, reviewedBy: review.reviewedBy ? String(review.reviewedBy) : null, reviewedAt: review.reviewedAt }
                : { status: "open" },
        };
    };
    return {
        ...analysis,
        potentialConflicts: (analysis.potentialConflicts ?? []).map(withReview),
        missingInformation: (analysis.missingInformation ?? []).map(withReview),
    };
}

export function validateFlagReview(body, analysis) {
    const key = typeof body?.key === "string" ? body.key : "";
    const status = body?.status;
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!CONFLICT_REVIEW_STATUSES.includes(status)) return { error: `status must be one of: ${CONFLICT_REVIEW_STATUSES.join(", ")}.` };
    if (status !== "open" && !reason) return { error: "Explain why in reason, for example which record is right or why the difference is expected." };
    if (reason.length > 1000) return { error: "reason must be at most 1000 characters." };
    const flags = [...(analysis.potentialConflicts ?? []), ...(analysis.missingInformation ?? [])];
    const flag = flags.find((item) => flagKey(item) === key);
    if (!flag) return { error: "That flag is no longer raised for this agreement.", status: 404 };
    return { value: { key, status, reason, flagType: flag.type } };
}

// --- Legal checks ---------------------------------------------------------------

// A legal check's review is stored with the evidence-flag reviews
// (agreement.conflictReviews), under this key.
export const legalFlagKey = (ruleId) => `legal_rule|${ruleId}`;

// Why each legal check is ranked where it is: what is at stake, in a line.
const LEGAL_STAKES = {
    advance_limit: "Money paid up front above the one-month limit in section 10(খ).",
    premium_salami: {
        may_conflict: "A payment that section 10(ক) says can't be demanded on top of rent.",
        needs_review: "A deposit on top of rent, which section 10(ক) lists among sums that can't be demanded.",
    },
    rent_receipts: {
        may_conflict: "A clause refuses the rent receipts section 13 requires.",
        needs_review: "Rent paid without the receipt section 13 requires; receipts are the main proof of payment in a dispute.",
    },
    rent_increase: {
        high: "The rent can be raised with no limit; section 7 makes rent above the standard rent unrecoverable.",
        medium: "A scheduled rent increase; check it stays within the standard rent (section 7).",
    },
    eviction_protection: "Housing security: the clause allows ending the tenancy at will, against the protection in section 18.",
    notice_default: "No notice period is agreed, so the 15-day default in section 106 of the Transfer of Property Act applies.",
};

function legalStakes(check) {
    const stakes = LEGAL_STAKES[check.ruleId];
    if (typeof stakes === "string") return stakes;
    return stakes?.[check.result] ?? stakes?.[check.severity] ?? "";
}

// The legal checks needing attention on one agreement, as sentinel items. A
// participant's review (resolved or not an issue, with a reason) is matched
// by key, as for evidence flags.
export function legalSentinelItems(agreement) {
    const ref = { agreementId: String(agreement._id), agreementTitle: agreement.title };
    const reviews = new Map((agreement.conflictReviews ?? []).map((review) => [review.key, review]));
    return checkLegalCompliance(agreement)
        .checks.filter((check) => check.result === "may_conflict" || check.result === "needs_review")
        .map((check) => {
            const key = legalFlagKey(check.ruleId);
            const review = reviews.get(key);
            const status = review?.status ?? "open";
            const priority = check.result === "may_conflict" ? "high" : check.severity;
            return {
                ...ref,
                id: `legal:${ref.agreementId}:${check.ruleId}`,
                key,
                source: "legal_rule",
                category: "legal_compliance",
                type: check.ruleId,
                result: check.result,
                title: check.summary,
                description: check.suggestedAction,
                basis: `${check.title}: ${check.references.map((r) => `${r.act}, section ${r.provision}`).join("; ")}.`,
                provisions: check.references.map((r) => r.provision),
                priority,
                priorityReason: `${check.result === "may_conflict" ? "May conflict with the law." : "The law applies and details need checking."} ${legalStakes(check)}`.trim(),
                method: "rule",
                status,
                reviewReason: review?.reason ?? "",
                awaitingReview: status === "open",
                link: `/agreements/${ref.agreementId}?tab=legal`,
                updatedAt: review?.reviewedAt ?? null,
            };
        });
}

// Checks a review of a legal check: the rule must still need attention on
// the agreement's current records.
export function validateLegalFlagReview(body, agreement) {
    const key = typeof body?.key === "string" ? body.key : "";
    const status = body?.status;
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!CONFLICT_REVIEW_STATUSES.includes(status)) return { error: `status must be one of: ${CONFLICT_REVIEW_STATUSES.join(", ")}.` };
    if (status !== "open" && !reason) return { error: "Explain why in reason, for example that the Rent Controller approved the advance or the clause was changed." };
    if (reason.length > 1000) return { error: "reason must be at most 1000 characters." };
    const item = legalSentinelItems(agreement).find((entry) => entry.key === key);
    if (!item) return { error: "That legal check no longer needs attention for this agreement.", status: 404 };
    return { value: { key, status, reason, flagType: `legal_rule:${item.type}` } };
}

// Records a review on the agreement, keeping earlier decisions in history.
export function recordFlagReview(agreement, { key, status, reason, flagType }, actorId, now = new Date()) {
    agreement.conflictReviews ??= [];
    let review = agreement.conflictReviews.find((item) => item.key === key);
    if (!review) {
        agreement.conflictReviews.push({ key, flagType, status, reason, reviewedBy: actorId, reviewedAt: now, history: [] });
        review = agreement.conflictReviews.at(-1);
    } else {
        review.history.push({ status: review.status, reason: review.reason, reviewedBy: review.reviewedBy, reviewedAt: review.reviewedAt });
        if (review.history.length > 20) review.history.splice(0, review.history.length - 20);
        Object.assign(review, { status, reason, reviewedBy: actorId, reviewedAt: now });
    }
    return review;
}

function flagCategory(flag, kind) {
    if (kind === "missing") return "missing";
    if (flag.type === "listing_agreement_mismatch") return "listing_agreement";
    if (FINANCIAL.has(flag.type)) return "financial";
    return "records";
}

const FLAG_PRIORITY = {
    listing_agreement_mismatch: ["medium", "Concerns money the renter pays."],
    conflicting_payment_records: ["high", "The parties' own payment records disagree."],
    payment_amount_mismatch: ["medium", "Concerns money the renter pays."],
    extracted_value_mismatch: ["medium", "The document and the record disagree on a key term."],
    disputed_maintenance: ["medium", "A participant disputes this repair."],
};

// One list of items across agreements. `entries` is
// [{ agreement, riskAnalysis, evidenceAnalysis }], with evidenceAnalysis
// already passed through applyFlagReviews.
export function buildSentinel(entries) {
    const items = [];
    for (const { agreement, riskAnalysis, evidenceAnalysis } of entries) {
        const ref = { agreementId: String(agreement._id), agreementTitle: agreement.title };
        items.push(...legalSentinelItems(agreement));
        // The legal checks above run on the current records, so a stored
        // legal_conflict finding from an earlier risk check would repeat one.
        for (const finding of (riskAnalysis?.findings ?? []).filter((f) => f.type !== "legal_conflict")) {
            const status = ["open", "acknowledged"].includes(finding.status) ? "open" : finding.status;
            const needsLegal = finding.legalReferences?.length > 0 && finding.severity === "high";
            items.push({
                ...ref,
                id: `finding:${finding._id}`,
                source: "contract_risk",
                category: needsLegal ? "legal_review" : "contract",
                type: finding.type,
                title: finding.title,
                description: finding.explanation,
                basis: finding.basis ?? "",
                priority: finding.severity,
                priorityReason:
                    needsLegal
                        ? "High priority and linked to an approved legal source, so it may be worth asking a lawyer about it."
                        : finding.severity === "high"
                            ? "Money, housing security or the end of the tenancy is at stake."
                            : "Wording that could be read more than one way or is incomplete.",
                method: finding.method,
                status,
                awaitingReview: status === "open",
                link: `/agreements/${ref.agreementId}/risks`,
                updatedAt: finding.statusAt ?? riskAnalysis.runAt,
            });
        }
        for (const [kind, flags] of [["conflict", evidenceAnalysis?.potentialConflicts ?? []], ["missing", evidenceAnalysis?.missingInformation ?? []]]) {
            for (const flag of flags) {
                const [priority, priorityReason] = kind === "missing" ? ["low", "A record that would help is missing."] : FLAG_PRIORITY[flag.type] ?? ["medium", "Two records disagree."];
                items.push({
                    ...ref,
                    id: `flag:${flag.key}`,
                    key: flag.key,
                    source: kind === "missing" ? "missing_information" : "evidence_conflict",
                    category: flagCategory(flag, kind),
                    type: flag.type,
                    title: flag.message,
                    description: flag.caveat ?? "",
                    values: flag.values ?? null,
                    priority,
                    priorityReason,
                    method: "rule",
                    status: flag.review?.status ?? "open",
                    reviewReason: flag.review?.reason ?? "",
                    awaitingReview: (flag.review?.status ?? "open") === "open",
                    link: `/agreements/${ref.agreementId}/evidence`,
                    updatedAt: flag.review?.reviewedAt ?? null,
                });
            }
        }
    }
    // Highest priority first; within a priority, terms that may conflict with
    // the law, then other legal checks, contract findings, conflicts between
    // records and missing records; then items nobody has responded to yet.
    const open = items.filter((item) => item.status === "open");
    const rank = { high: 0, medium: 1, low: 2 };
    const sourceRank = (item) => (item.result === "may_conflict" ? 0 : { legal_rule: 1, contract_risk: 2, evidence_conflict: 3, missing_information: 4 }[item.source] ?? 5);
    open.sort((a, b) => rank[a.priority] - rank[b.priority] || sourceRank(a) - sourceRank(b) || Number(b.awaitingReview) - Number(a.awaitingReview));
    return {
        summary: {
            agreements: entries.length,
            open: open.length,
            highPriority: open.filter((item) => item.priority === "high").length,
            awaitingReview: open.filter((item) => item.awaitingReview).length,
            resolved: items.filter((item) => item.status === "resolved").length,
            dismissed: items.filter((item) => item.status === "dismissed").length,
            byCategory: Object.fromEntries(Object.keys(SENTINEL_CATEGORIES).map((category) => [category, open.filter((item) => item.category === category).length])),
        },
        categories: SENTINEL_CATEGORIES,
        items: [...open, ...items.filter((item) => item.status !== "open")],
    };
}

export const SENTINEL_DISCLAIMER =
    "Items are prompts to check, computed from the records in Neve and automated checks. They don't verify facts, decide who is right, or say anyone acted wrongly. Priority reflects what is at stake (money, housing, ending the tenancy), not a legal conclusion.";
