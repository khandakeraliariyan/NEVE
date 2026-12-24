import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import mongoose from "mongoose";

import {
    COMPLIANCE_RESULTS,
    LEGAL_RULES,
    PRCA,
    TPA,
    checkLegalCompliance,
    complianceLabels,
    complianceSummary,
    legalComplianceOverview,
    resolveReferences,
} from "../src/server/services/legalRules.service.js";
import { validatePaymentUpdate } from "../src/server/services/tenancyAgreement.service.js";

const id = () => new mongoose.Types.ObjectId();
const clause = (category, text, extra = {}) => ({ _id: id(), category, text, heading: "", reviewStatus: "confirmed", ...extra });
const payment = (paymentType, amountBdt, extra = {}) => ({ _id: id(), paymentType, amountBdt, paidAt: new Date("2026-02-01"), status: "recorded", receiptFile: null, ...extra });

const clearAgreement = () => ({
    monthlyRentBdt: 25000,
    advanceRentBdt: 25000,
    depositBdt: 0,
    clauses: [
        clause("rent", "The tenant pays rent of Tk. 25,000 by the 5th day of each month. Rent will not be increased during the term."),
        clause("deposit", "An advance of Tk. 25,000 is adjusted against the last month's rent. No salami or premium shall be charged."),
        clause("notice", "Either party may end the tenancy with two months' written notice."),
    ],
    payments: [payment("rent", 25000, { receiptFile: id() })],
});

const run = (agreement, options) => checkLegalCompliance(agreement, options);
const check = (agreement, ruleId) => run(agreement).checks.find((c) => c.ruleId === ruleId);

test("a clear agreement passes every rule", () => {
    const { checks, summary } = run(clearAgreement());
    assert.equal(checks.length, LEGAL_RULES.length);
    assert.deepEqual(
        checks.filter((c) => c.result !== "pass").map((c) => `${c.ruleId}:${c.result}`),
        []
    );
    assert.equal(summary.status, "pass");
    assert.equal(summary.pass, LEGAL_RULES.length);
});

test("every rule cites a section that exists in the legal corpus", async () => {
    const corpus = {
        [PRCA]: JSON.parse(await readFile(new URL("../legal-corpus/bd-premises-rent-control-act-1991.json", import.meta.url), "utf8")),
        [TPA]: JSON.parse(await readFile(new URL("../legal-corpus/bd-transfer-of-property-act-1882-ch5.json", import.meta.url), "utf8")),
    };
    for (const rule of LEGAL_RULES) {
        assert.ok(rule.law.length, rule.id);
        for (const entry of rule.law) {
            assert.equal(corpus[entry.sourceKey]?.sourceKey, entry.sourceKey, `${rule.id} cites an unknown source`);
            assert.ok(
                corpus[entry.sourceKey].sections.some((s) => s.sectionNumber === entry.sectionNumber),
                `${rule.id} cites section ${entry.sectionNumber}, which isn't in ${entry.sourceKey}`
            );
        }
    }
});

// --- Advance rent: section 10(b) ---------------------------------------------

test("advance: more than one month's rent recorded may conflict, with the excess and section 23", () => {
    const agreement = clearAgreement();
    agreement.advanceRentBdt = 75000;
    const result = check(agreement, "advance_limit");
    assert.equal(result.result, "may_conflict");
    assert.equal(result.severity, "high");
    assert.match(result.summary, /3 months' rent/);
    assert.match(result.explanation, /10\(b\)/);
    assert.match(result.explanation, /23\(c\)/);
    assert.match(result.explanation, /BDT 50,000/);
    assert.ok(result.values.some((v) => v.label === "Advance recorded" && v.value === "BDT 75,000"));
});

test("advance: one month, or none, passes", () => {
    assert.equal(check(clearAgreement(), "advance_limit").result, "pass");
    const none = clearAgreement();
    none.advanceRentBdt = 0;
    none.clauses = none.clauses.filter((c) => c.category !== "deposit");
    const result = check(none, "advance_limit");
    assert.equal(result.result, "pass");
    assert.equal(result.summary, "No advance is taken.");
});

test("advance: months written in English and Bangla clauses, including Bangla digits", () => {
    for (const text of [
        "The tenant shall pay three (3) months' rent as advance.",
        "The tenant pays an advance equal to 3 months of rent.",
        "ভাড়াটিয়া তিন মাসের ভাড়া অগ্রিম হিসেবে প্রদান করিবেন।",
        "ভাড়াটিয়া ৩ মাসের অগ্রিম প্রদান করিবেন।",
        "অগ্রিম বাবদ ৩ মাসের ভাড়া জমা দিতে হইবে।",
    ]) {
        const agreement = clearAgreement();
        agreement.advanceRentBdt = null;
        agreement.clauses = [clause("deposit", text)];
        const result = check(agreement, "advance_limit");
        assert.equal(result.result, "may_conflict", text);
        assert.match(result.summary, /3 months' rent/, text);
        assert.deepEqual(result.clauseIds, [String(agreement.clauses[0]._id)], text);
    }
});

test("advance: an amount after the word advance is compared with the rent, but not a salami that follows it", () => {
    const agreement = clearAgreement();
    agreement.advanceRentBdt = null;
    agreement.clauses = [clause("deposit", "Advance: Tk. 60,000 payable on signing.")];
    assert.match(check(agreement, "advance_limit").summary, /2\.4 months' rent/);

    agreement.clauses = [clause("deposit", "An advance of one month and a salami of Tk 1,00,000 are paid on signing.")];
    const result = check(agreement, "advance_limit");
    assert.equal(result.result, "pass");
});

test("advance: payments recorded as advance count, and disputed ones don't", () => {
    const agreement = clearAgreement();
    agreement.advanceRentBdt = null;
    agreement.clauses = [clause("rent", "Rent of Tk 25,000 is due by the 5th.")];
    const first = payment("advance", 25000);
    const second = payment("advance", 25000);
    agreement.payments = [first, second, payment("advance", 99000, { status: "disputed" })];
    const result = check(agreement, "advance_limit");
    assert.equal(result.result, "may_conflict");
    assert.match(result.summary, /2 months' rent/);
    assert.deepEqual(result.paymentIds.sort(), [String(first._id), String(second._id)].sort());
});

test("advance: without the rent or any advance it can't be checked", () => {
    const agreement = clearAgreement();
    agreement.monthlyRentBdt = null;
    assert.equal(check(agreement, "advance_limit").result, "unknown");
    assert.match(check(agreement, "advance_limit").summary, /monthly rent isn't recorded/);

    const empty = { clauses: [clause("rent", "Rent is Tk 20,000.")], payments: [] };
    assert.equal(check(empty, "advance_limit").result, "unknown");
    assert.equal(check(empty, "advance_limit").summary, "No advance amount is recorded.");
});

// --- Salami and premiums: section 10(a) ---------------------------------------

test("salami: asking for salami or a premium may conflict, even when the sentence says it isn't refundable", () => {
    for (const text of [
        "The tenant shall pay a salami of Tk 1,00,000, which is not refundable.",
        "A premium of Tk 50,000 is payable before moving in.",
        "ভাড়াটিয়া চুক্তির সময় ৫০,০০০ টাকা সালামী প্রদান করিবেন।",
    ]) {
        const agreement = clearAgreement();
        agreement.clauses.push(clause("other", text));
        const result = check(agreement, "premium_salami");
        assert.equal(result.result, "may_conflict", text);
        assert.match(result.explanation, /10\(a\)/);
        assert.match(result.explanation, /23\(b\)/);
    }
});

test("salami: wording that rules it out passes", () => {
    for (const text of ["No salami or premium shall be charged.", "The landlord will not take any salami.", "কোন সালামী নেওয়া হবে না।"]) {
        const agreement = clearAgreement();
        agreement.clauses = [clause("deposit", text)];
        assert.equal(check(agreement, "premium_salami").result, "pass", text);
    }
});

test("salami: a separate security deposit needs review", () => {
    const agreement = clearAgreement();
    agreement.depositBdt = 50000;
    const result = check(agreement, "premium_salami");
    assert.equal(result.result, "needs_review");
    assert.match(result.explanation, /10\(b\)/);

    const bangla = clearAgreement();
    bangla.clauses.push(clause("deposit", "জামানত হিসেবে ৪০,০০০ টাকা জমা থাকিবে।"));
    assert.equal(check(bangla, "premium_salami").result, "needs_review");
});

test("salami: no clauses and no deposit can't be checked", () => {
    assert.equal(check({ clauses: [], payments: [] }, "premium_salami").result, "unknown");
});

// --- Rent receipts: section 13 ------------------------------------------------

test("receipts: rent payments without a receipt need review and are listed", () => {
    const agreement = clearAgreement();
    const withoutReceipt = payment("rent", 25000, { reference: "bKash 8XYZ" });
    agreement.payments.push(withoutReceipt, payment("utilities", 3000));
    const result = check(agreement, "rent_receipts");
    assert.equal(result.result, "needs_review");
    assert.equal(result.summary, "1 of 2 rent payments have no receipt attached.");
    assert.deepEqual(result.paymentIds, [String(withoutReceipt._id)]);
});

test("receipts: every rent payment with a receipt passes; none recorded is unknown", () => {
    assert.equal(check(clearAgreement(), "rent_receipts").result, "pass");
    const agreement = clearAgreement();
    agreement.payments = [payment("advance", 25000)];
    assert.equal(check(agreement, "rent_receipts").result, "unknown");
});

test("receipts: a clause refusing receipts may conflict", () => {
    for (const text of ["Receipts will not be given for rent paid in cash.", "ভাড়া পরিশোধের কোন রশিদ দেওয়া হইবে না।"]) {
        const agreement = clearAgreement();
        agreement.clauses.push(clause("rent", text));
        assert.equal(check(agreement, "rent_receipts").result, "may_conflict", text);
    }
});

// --- Rent increases: sections 7, 15 and 16 --------------------------------------

test("rent increase: at the landlord's discretion is high, a schedule is medium, a ban passes", () => {
    const discretionary = clearAgreement();
    discretionary.clauses.push(clause("rent", "The landlord may increase the rent at any time."));
    const high = check(discretionary, "rent_increase");
    assert.equal(high.result, "needs_review");
    assert.equal(high.severity, "high");
    assert.match(high.explanation, /Section 7/);

    const scheduled = clearAgreement();
    scheduled.clauses = [clause("rent", "Rent will increase by 5% after 12 months.")];
    const medium = check(scheduled, "rent_increase");
    assert.equal(medium.result, "needs_review");
    assert.equal(medium.severity, "medium");

    assert.equal(check(clearAgreement(), "rent_increase").result, "pass");
});

test("rent increase: Bangla wording", () => {
    const discretionary = clearAgreement();
    discretionary.clauses = [clause("rent", "বাড়িওয়ালা প্রয়োজনমত যেকোনো সময় ভাড়া বৃদ্ধি করিতে পারিবেন।")];
    assert.equal(check(discretionary, "rent_increase").severity, "high");

    const banned = clearAgreement();
    banned.clauses = [clause("rent", "চুক্তির মেয়াদে ভাড়া বৃদ্ধি করা যাবে না।")];
    assert.equal(check(banned, "rent_increase").result, "pass");
});

// --- Eviction at will: section 18 ------------------------------------------------

test("eviction: the landlord ending the tenancy at will may conflict", () => {
    for (const text of [
        "The landlord may ask the tenant to vacate the flat at any time without notice.",
        "The owner can terminate the agreement without giving any reason.",
        "মালিক চাহিবামাত্র ভাড়াটিয়া বাসা খালি করে দিতে বাধ্য থাকিবেন।",
        "বাড়িওয়ালা যেকোনো সময় ভাড়াটিয়াকে বাসা ছেড়ে দিতে বলিতে পারিবেন।",
    ]) {
        const agreement = clearAgreement();
        agreement.clauses.push(clause("notice", text));
        const result = check(agreement, "eviction_protection");
        assert.equal(result.result, "may_conflict", text);
        assert.match(result.explanation, /Section 18/);
    }
});

test("eviction: ending with a notice period, or a tenant's own right to leave, passes", () => {
    for (const text of [
        "Either the landlord or the tenant may terminate at any time with two months' written notice.",
        "The tenant may vacate at any time after giving notice.",
    ]) {
        const agreement = clearAgreement();
        agreement.clauses.push(clause("notice", text));
        assert.equal(check(agreement, "eviction_protection").result, "pass", text);
    }
});

// --- Notice: Transfer of Property Act section 106 ------------------------------------

test("notice: no notice period means the section 106 default applies", () => {
    const agreement = clearAgreement();
    agreement.clauses = agreement.clauses.filter((c) => c.category !== "notice");
    const result = check(agreement, "notice_default");
    assert.equal(result.result, "needs_review");
    assert.equal(result.severity, "low");
    assert.match(result.summary, /15 days/);
});

test("notice: a period in English or Bangla passes", () => {
    for (const text of ["Either party gives 2 months written notice.", "যেকোনো পক্ষ ২ মাস পূর্বে লিখিত নোটিশ দিয়ে চুক্তি শেষ করিতে পারিবেন।"]) {
        const agreement = clearAgreement();
        agreement.clauses = [clause("notice", text)];
        assert.equal(check(agreement, "notice_default").result, "pass", text);
    }
});

// --- Clauses, citations, ordering ------------------------------------------------------

test("rejected clauses are ignored", () => {
    const agreement = clearAgreement();
    agreement.clauses.push(clause("other", "A salami of Tk 50,000 is payable.", { reviewStatus: "rejected" }));
    assert.equal(check(agreement, "premium_salami").result, "pass");
});

test("citations link to the approved source version, and name unapproved ones", () => {
    const sectionId = id();
    const sources = [{ _id: id(), sourceKey: PRCA, version: 2, title: "Premises Rent Control Act, 1991", sections: [{ _id: sectionId, sectionNumber: "10", heading: "Premium", text: "১০৷ ..." }] }];
    const [found, missingSection] = resolveReferences(LEGAL_RULES[0].law, sources);
    assert.equal(found.approved, true);
    assert.equal(found.sectionId, String(sectionId));
    assert.equal(found.version, 2);
    assert.equal(found.provision, "10(b)");
    assert.equal(missingSection.approved, false);
    assert.equal(missingSection.sectionNumber, "23");

    const { checks } = run(clearAgreement());
    assert.ok(checks.every((c) => c.references.every((r) => r.approved === false)));
});

test("checks are ordered by result, then severity, and summarised", () => {
    const agreement = clearAgreement();
    agreement.advanceRentBdt = 50000;
    agreement.clauses.push(clause("rent", "Rent will increase by 5% each year."));
    agreement.payments = [];
    const { checks, summary } = run(agreement);
    assert.deepEqual(
        checks.map((c) => c.result),
        ["may_conflict", "needs_review", "unknown", "pass", "pass", "pass"]
    );
    assert.deepEqual(summary, { total: 6, may_conflict: 1, needs_review: 1, unknown: 1, pass: 3, status: "may_conflict" });
    assert.deepEqual(complianceLabels(checks), ["advance_limit:may_conflict", "rent_increase:needs_review"]);
    assert.deepEqual(complianceSummary([]), { total: 0, may_conflict: 0, needs_review: 0, unknown: 0, pass: 0, status: "unknown" });
    assert.deepEqual(COMPLIANCE_RESULTS, ["may_conflict", "needs_review", "unknown", "pass"]);
});

test("salami: a negated list covers every item in it", () => {
    const agreement = clearAgreement();
    agreement.clauses = [clause("deposit", "The landlord confirms that no salami, premium or key money has been taken.")];
    assert.equal(check(agreement, "premium_salami").result, "pass");
});

// --- ComplianceOS overview and receipts ----------------------------------------------

test("the overview totals every agreement and lists what needs attention, most serious first", () => {
    const risky = { ...clearAgreement(), _id: id(), title: "Flat 4C" };
    risky.advanceRentBdt = 75000;
    risky.clauses.push(clause("rent", "Rent will increase by 5% each year."));
    const clear = { ...clearAgreement(), _id: id(), title: "Flat 2A" };
    const { totals, agreements, items } = legalComplianceOverview([clear, risky]);
    assert.deepEqual(totals, { may_conflict: 1, needs_review: 1, unknown: 0, pass: 10 });
    assert.deepEqual(
        agreements.map((a) => [a.title, a.status]),
        [["Flat 4C", "may_conflict"], ["Flat 2A", "pass"]]
    );
    assert.deepEqual(
        items.map((i) => [i.agreementTitle, i.ruleId, i.result]),
        [["Flat 4C", "advance_limit", "may_conflict"], ["Flat 4C", "rent_increase", "needs_review"]]
    );
    assert.deepEqual(items[0].provisions, [
        { act: "Premises Rent Control Act, 1991", provision: "10(b)" },
        { act: "Premises Rent Control Act, 1991", provision: "23(c)" },
    ]);
    assert.deepEqual(legalComplianceOverview([]), { totals: { may_conflict: 0, needs_review: 0, unknown: 0, pass: 0 }, agreements: [], items: [] });
});

test("a payment update can change the status or attach a receipt, but never replace one", () => {
    const fileId = String(id());
    assert.deepEqual(validatePaymentUpdate({ status: "disputed" }, { receiptFile: null }), { value: { status: "disputed" } });
    assert.deepEqual(validatePaymentUpdate({ receiptFileId: fileId }, { receiptFile: null }), { value: { receiptFileId: fileId } });
    assert.deepEqual(validatePaymentUpdate({ status: "recorded", receiptFileId: fileId }, {}), { value: { status: "recorded", receiptFileId: fileId } });
    assert.deepEqual(validatePaymentUpdate({ receiptFileId: fileId }, { receiptFile: id() }), { error: "This payment already has a receipt attached.", status: 409 });
    assert.match(validatePaymentUpdate({ receiptFileId: "not-an-id" }, {}).error, /uploaded file ID/);
    assert.match(validatePaymentUpdate({ status: "paid" }, {}).error, /recorded or disputed/);
    assert.match(validatePaymentUpdate({}, {}).error, /status or a receiptFileId/);
    assert.match(validatePaymentUpdate(null, {}).error, /status or a receiptFileId/);
});
