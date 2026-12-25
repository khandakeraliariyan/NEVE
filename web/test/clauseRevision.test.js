import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

import { buildDemoScenario } from "../scripts/seedDemo.js";
import { applyClauseRewrite, checkClauseRewrite, proposeClauseWording, respondToClauseRewrite } from "../src/server/controllers/tenancyAgreement.controller.js";
import Notification from "../src/server/models/Notification.js";
import SensitiveAccessLog from "../src/server/models/SensitiveAccessLog.js";
import TenancyAgreement from "../src/server/models/TenancyAgreement.js";
import { buildAmendment, checkRevision, isStale, revisionBlock } from "../src/server/services/clauseRevision.service.js";
import { checkLegalCompliance } from "../src/server/services/legalRules.service.js";
import { renderAmendmentPdf } from "../src/server/services/reportPdf.service.js";
import { redline } from "../src/lib/redline.js";

function setup(t) {
    const renterId = new mongoose.Types.ObjectId();
    const landlordId = new mongoose.Types.ObjectId();
    const { agreement } = buildDemoScenario({ renterId, landlordId });
    const clause = agreement.clauses.find((c) => c.heading === "Vacating the flat");
    const suggestion = clause.rewriteSuggestions[0];
    t.mock.method(TenancyAgreement, "findOne", async () => agreement);
    const save = t.mock.method(agreement, "save", async () => agreement.validate());
    t.mock.method(SensitiveAccessLog, "create", async (entry) => entry);
    for (const name of ["create", "insertMany"]) t.mock.method(Notification, name, async () => []);
    const call = async (handler, user, { body, clauseId = clause._id, suggestionId = suggestion._id } = {}) => {
        const res = { statusCode: 200, set() { return this; }, status(code) { this.statusCode = code; return this; }, json(payload) { this.body = payload; return this; } };
        await handler(
            { params: { agreementId: String(agreement._id), clauseId: String(clauseId), suggestionId: String(suggestionId) }, body, neveUser: { _id: user, role: "renter" }, ip: "203.0.113.7" },
            res,
            (error) => { throw error; }
        );
        return res;
    };
    return { agreement, clause, suggestion, renterId, landlordId, call, save };
}

const eviction = (agreement) => checkLegalCompliance(agreement.toObject()).checks.find((c) => c.ruleId === "eviction_protection").result;

test("wording is applied only after both parties agree, and the old wording is kept", async (t) => {
    const { agreement, clause, suggestion, renterId, landlordId, call } = setup(t);
    const original = clause.text;

    const early = await call(applyClauseRewrite, renterId);
    assert.equal(early.statusCode, 409);
    assert.equal(clause.text, original);
    assert.equal(eviction(agreement), "may_conflict");

    const agreed = await call(respondToClauseRewrite, landlordId, { body: { response: "agree" } });
    assert.equal(agreed.body.bothAgree, true);
    assert.equal(clause.text, original, "agreeing alone doesn't change the clause");

    const applied = await call(applyClauseRewrite, landlordId);
    assert.equal(applied.statusCode, 200);
    assert.equal(clause.text, suggestion.text);
    assert.equal(clause.revisions.length, 1);
    const [revision] = clause.revisions;
    assert.equal(revision.version, 2);
    assert.equal(revision.previousText, original);
    assert.deepEqual(revision.approvals.map((a) => String(a.user)).sort(), [String(renterId), String(landlordId)].sort());
    assert.ok(revision.legalChecks.some((c) => c.ruleId === "eviction_protection" && c.before === "may_conflict" && c.after === "pass"));
    assert.equal(eviction(agreement), "pass");
    assert.ok(agreement.pendingAuditEvents.some((e) => e.action === "clause_revision_applied"));

    // Neither a second apply nor a late dismissal changes an applied revision.
    assert.equal((await call(applyClauseRewrite, renterId)).statusCode, 409);
    assert.equal((await call(respondToClauseRewrite, renterId, { body: { response: "dismiss" } })).statusCode, 409);
    assert.equal(clause.revisions.length, 1);
});

test("a withdrawn agreement stops the wording being applied", async (t) => {
    const { clause, renterId, landlordId, call } = setup(t);
    await call(respondToClauseRewrite, landlordId, { body: { response: "agree" } });
    await call(respondToClauseRewrite, renterId, { body: { response: "dismiss" } });
    assert.equal((await call(applyClauseRewrite, landlordId)).statusCode, 409);
    assert.equal(clause.revisions.length, 0);
});

test("a save conflict asks the user to reload instead of failing", async (t) => {
    const { agreement, landlordId, call, save } = setup(t);
    await call(respondToClauseRewrite, landlordId, { body: { response: "agree" } });
    save.mock.mockImplementation(async () => {
        throw new mongoose.Error.VersionError(agreement, 1, ["clauses"]);
    });
    const res = await call(applyClauseRewrite, landlordId);
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /Reload/);
});

test("a party can counter-propose, and other proposals go out of date once one is applied", async (t) => {
    const { clause, suggestion, renterId, landlordId, call } = setup(t);
    assert.equal((await call(proposeClauseWording, landlordId, { body: { text: ` ${clause.text} ` } })).statusCode, 400);
    assert.equal((await call(proposeClauseWording, landlordId, { body: { text: "" } })).statusCode, 400);

    const text = "Either party may end the tenancy by giving three months' written notice with a reason allowed by law.";
    const proposed = await call(proposeClauseWording, landlordId, { body: { text } });
    assert.equal(proposed.statusCode, 201);
    const counter = clause.rewriteSuggestions.at(-1);
    assert.deepEqual(counter.responses.map((r) => [String(r.user), r.response]), [[String(landlordId), "agree"]]);

    await call(respondToClauseRewrite, renterId, { body: { response: "agree" }, suggestionId: counter._id });
    assert.equal((await call(applyClauseRewrite, renterId, { suggestionId: counter._id })).statusCode, 200);
    assert.equal(clause.text, text);

    assert.ok(isStale(clause, suggestion));
    const late = await call(respondToClauseRewrite, landlordId, { body: { response: "agree" } });
    assert.equal(late.statusCode, 409);
    assert.match(late.body.message, /has changed/);
});

test("the check shows what new wording fixes, breaks and can't fix", async (t) => {
    const { agreement, landlordId, call } = setup(t);
    const preview = await call(checkClauseRewrite, landlordId);
    const rule = preview.body.data.legal.find((c) => c.ruleId === "eviction_protection");
    assert.deepEqual([rule.before, rule.after, rule.outcome], ["may_conflict", "pass", "resolved"]);
    assert.equal(preview.body.data.blocked, null);

    // Worse wording for a clause that was fine is reported as worse.
    const repairs = agreement.clauses.find((c) => c.heading === "Repairs");
    const worse = checkRevision(agreement, repairs._id, "The landlord does repairs. The tenant shall pay a salami of Tk 5,000 for each repair and no rent receipts will be given.");
    assert.equal(worse.legal.find((c) => c.ruleId === "rent_receipts").outcome, "worse");

    // Rewording doesn't undo an advance already recorded and paid.
    const advance = agreement.clauses.find((c) => c.heading === "Advance");
    const paid = checkRevision(agreement, advance._id, "The tenant pays one month's rent as advance.").legal.find((c) => c.ruleId === "advance_limit");
    assert.equal(paid.after, "may_conflict");
    assert.equal(paid.otherCause, true);
});

test("wording with masked personal details or on an unconfirmed clause is blocked", () => {
    const clause = { text: "Call 01712345678 for repairs.", reviewStatus: "confirmed", revisions: [] };
    const masked = { text: "Call [phone number removed] for urgent repairs.", basedOnText: clause.text };
    assert.match(revisionBlock(clause, masked), /personal details/);
    assert.match(revisionBlock({ ...clause, reviewStatus: "proposed" }, { text: "x", basedOnText: clause.text }), /Confirm the clause/);
    assert.equal(revisionBlock(clause, { text: "Call 01712345678 for urgent repairs.", basedOnText: clause.text }), null);
});

test("the amendment holds the original and agreed wording and renders as a PDF", async (t) => {
    const { agreement, clause, landlordId, call } = setup(t);
    assert.equal(buildAmendment(agreement).clauses.length, 0);
    const original = clause.text;
    await call(respondToClauseRewrite, landlordId, { body: { response: "agree" } });
    await call(applyClauseRewrite, landlordId);
    const amendment = buildAmendment(agreement);
    assert.equal(amendment.clauses.length, 1);
    assert.equal(amendment.clauses[0].originalText, original);
    assert.equal(amendment.clauses[0].text, clause.text);
    assert.deepEqual(amendment.clauses[0].approvals.map((a) => a.role).sort(), ["landlord", "renter"]);
    const pdf = renderAmendmentPdf({ ...amendment, propertyTitle: "Flat", renterName: "Rina", landlordName: "Lamia" });
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
});

test("the redline rebuilds both versions and marks only what changed", () => {
    const before = "The tenant pays Tk 25,000 by the 5th day.";
    const after = "The tenant pays Tk 25,000 by the 10th day of each month.";
    const parts = redline(before, after);
    const join = (skip) => parts.filter((p) => p.type !== skip).map((p) => p.text).join("");
    assert.equal(join("added"), before);
    assert.equal(join("removed"), after);
    assert.deepEqual(parts.filter((p) => p.type !== "same").map((p) => [p.type, p.text]), [["removed", "5th"], ["added", "10th"], ["added", " of each month"]]);
    assert.deepEqual(redline("", ""), []);
});
