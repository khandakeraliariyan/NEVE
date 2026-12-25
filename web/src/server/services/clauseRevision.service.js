import { ruleFindings } from "./contractRisk.service.js";
import { checkLegalCompliance } from "./legalRules.service.js";
import { MASKS } from "./piiMasking.service.js";

// Turns proposed wording into an approved revision of a clause:
//   proposal (AI or a party) -> fixed-rule check of the new wording
//   -> both parties agree -> a party applies it -> version history.
// The check uses no AI, so AI wording is never its own judge.

export const MAX_AI_SUGGESTIONS = 10;
export const MAX_PARTY_PROPOSALS = 20;

const ACTIONABLE = new Set(["may_conflict", "needs_review"]);
const RESULT_RANK = { may_conflict: 0, needs_review: 1, unknown: 2, pass: 3 };
const idOf = (value) => String(value?._id ?? value ?? "");
const plain = (agreement) => (typeof agreement.toObject === "function" ? agreement.toObject() : agreement);

export const clauseVersion = (clause) => (clause.revisions?.length ?? 0) + 1;
export const isApplied = (suggestion) => Boolean(suggestion.appliedAt);

// The clause was reworded after this proposal was written, so agreeing to it
// would undo wording the parties approved later. Proposals from before
// basedOnText was stored are out of date once the clause has any revision.
export function isStale(clause, suggestion) {
    if (isApplied(suggestion)) return false;
    return suggestion.basedOnText ? suggestion.basedOnText !== clause.text : (clause.revisions?.length ?? 0) > 0;
}

export function bothPartiesAgree(agreement, suggestion) {
    const agreed = new Set((suggestion.responses ?? []).filter((r) => r.response === "agree").map((r) => idOf(r.user)));
    return agreed.has(idOf(agreement.renter)) && agreed.has(idOf(agreement.landlord));
}

// Personal details are masked before a clause goes to the AI model, so its
// wording can hold "[phone number removed]" where the contract has a number.
export const hasMaskedText = (suggestion, clause) =>
    Object.values(MASKS).some((mask) => suggestion.text.includes(mask) && !clause.text.includes(mask));

// Why this wording can't be agreed to or applied now, or null.
export function revisionBlock(clause, suggestion) {
    if (isApplied(suggestion)) return "This wording has already been applied to the clause.";
    if (isStale(clause, suggestion)) return "The clause has changed since this wording was proposed. Propose new wording based on the current clause.";
    if ((clause.reviewStatus ?? "confirmed") !== "confirmed") return "Confirm the clause against the agreement first, then agree new wording.";
    if (hasMaskedText(suggestion, clause)) return "This wording has personal details removed for privacy. Edit it to put them back, and propose that instead.";
    if (suggestion.text.trim() === clause.text.trim()) return "This wording is the same as the current clause.";
    return null;
}

// Runs the legal rules and the contract checks on the agreement as it is and
// as it would be with the new wording, and reports the difference. Rules that
// also read recorded amounts or payments can stay flagged after rewording:
// new words don't return money already paid.
export function checkRevision(agreement, clauseId, text) {
    const before = plain(agreement);
    const after = { ...before, clauses: (before.clauses ?? []).map((c) => (idOf(c) === idOf(clauseId) ? { ...c, text } : c)) };
    const afterChecks = new Map(checkLegalCompliance(after).checks.map((c) => [c.ruleId, c]));

    const legal = [];
    for (const old of checkLegalCompliance(before).checks) {
        const now = afterChecks.get(old.ruleId);
        const citedBefore = ACTIONABLE.has(old.result) && old.clauseIds.includes(idOf(clauseId));
        const citedAfter = ACTIONABLE.has(now.result) && now.clauseIds.includes(idOf(clauseId));
        const changed = old.result !== now.result || old.severity !== now.severity;
        if (!changed && !citedBefore && !citedAfter) continue;
        const move = RESULT_RANK[now.result] - RESULT_RANK[old.result];
        legal.push({
            ruleId: old.ruleId,
            title: old.title,
            before: old.result,
            after: now.result,
            outcome: move > 0 ? (ACTIONABLE.has(now.result) ? "improved" : "resolved") : move < 0 ? "worse" : "unchanged",
            summary: now.summary,
            // Flagged for something other than this clause's words.
            otherCause: ACTIONABLE.has(now.result) && !citedAfter,
            provisions: now.references.map((r) => `${r.act}, section ${r.provision}`),
        });
    }

    const oldFindings = ruleFindings(before);
    const newFindings = ruleFindings(after);
    const oldKeys = new Set(oldFindings.map((f) => f.key));
    const newKeys = new Set(newFindings.map((f) => f.key));
    const brief = (f) => ({ key: f.key, title: f.title, severity: f.severity });
    return {
        method: "rule",
        legal,
        contract: {
            resolved: oldFindings.filter((f) => !newKeys.has(f.key)).map(brief),
            introduced: newFindings.filter((f) => !oldKeys.has(f.key)).map(brief),
        },
    };
}

export function validateProposal(body, clause) {
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const rationale = typeof body?.rationale === "string" ? body.rationale.trim() : "";
    if (!text) return { error: "Write the wording you propose." };
    if (text.length > 6000) return { error: "The wording must be at most 6000 characters." };
    if (rationale.length > 2000) return { error: "The reason must be at most 2000 characters." };
    if (text === clause.text.trim()) return { error: "The proposed wording is the same as the current clause." };
    return { value: { text, rationale } };
}

// Replaces the clause's wording and keeps the old wording, who agreed and
// what the checks said. Callers check revisionBlock and bothPartiesAgree.
export function applyRevision(agreement, clause, suggestion, actorId, now = new Date()) {
    const checks = checkRevision(agreement, clause._id, suggestion.text);
    clause.revisions.push({
        version: clauseVersion(clause) + 1,
        previousText: clause.text,
        text: suggestion.text,
        origin: suggestion.origin ?? "ai",
        rationale: suggestion.rationale ?? "",
        suggestion: suggestion._id,
        proposedBy: suggestion.requestedBy,
        approvals: suggestion.responses.filter((r) => r.response === "agree").map((r) => ({ user: r.user, approvedAt: r.respondedAt })),
        legalChecks: checks.legal.map(({ ruleId, title, before, after, provisions }) => ({ ruleId, title, before, after, provisions })),
        appliedBy: actorId,
        appliedAt: now,
    });
    clause.text = suggestion.text;
    clause.updatedBy = actorId;
    suggestion.appliedAt = now;
    return clause.revisions.at(-1);
}

// The approved changes as an amendment the parties can print and sign: for
// each reworded clause, the original wording and the wording now agreed.
export function buildAmendment(agreement, now = new Date()) {
    const roleOf = (user) => (idOf(user) === idOf(agreement.renter) ? "renter" : idOf(user) === idOf(agreement.landlord) ? "landlord" : "participant");
    const clauses = (agreement.clauses ?? [])
        .filter((c) => c.revisions?.length && (c.reviewStatus ?? "confirmed") !== "rejected" && c.revisions[0].previousText !== c.text)
        .map((clause) => {
            const latest = clause.revisions.at(-1);
            return {
                heading: clause.heading || "Untitled clause",
                category: clause.category,
                version: latest.version,
                originalText: clause.revisions[0].previousText,
                text: clause.text,
                rationale: latest.rationale,
                origin: latest.origin,
                approvals: latest.approvals.map((a) => ({ role: roleOf(a.user), approvedAt: a.approvedAt })),
                appliedAt: latest.appliedAt,
                legalChecks: latest.legalChecks,
            };
        });
    return { agreementId: idOf(agreement), title: agreement.title, generatedAt: now, clauses };
}
