import assert from "node:assert/strict";
import test from "node:test";

import { ruleFindings } from "../src/server/services/contractRisk.service.js";
import { checkLegalCompliance } from "../src/server/services/legalRules.service.js";

// Ordinary agreement wording and how the rules must read it.
function read(clauses) {
    const agreement = {
        _id: "507f1f77bcf86cd799439011",
        monthlyRentBdt: 25000,
        depositBdt: null,
        advanceRentBdt: null,
        startAt: new Date("2026-01-01"),
        endAt: new Date("2026-12-31"),
        clauses: clauses.map(([category, text], index) => ({ _id: `c${index}`, category, text })),
        payments: [],
        obligations: [],
    };
    const { checks } = checkLegalCompliance(agreement, { sources: [] });
    return {
        advance: checks.find((check) => check.ruleId === "advance_limit").result,
        notice: checks.find((check) => check.ruleId === "notice_default").result,
        risks: ruleFindings(agreement)
            .map((finding) => finding.key)
            .filter((key) => /contradiction|unclear_payment|no_notice/.test(key))
            .map((key) => key.split(":").slice(0, 2).join(":")),
    };
}

function expectAll(cases) {
    for (const [clauses, expected] of cases) {
        const actual = read(clauses);
        for (const [key, value] of Object.entries(expected)) assert.deepEqual(actual[key], value, `${key}: ${clauses.map(([, text]) => text).join(" / ")}`);
    }
}

test("advance notice isn't mistaken for advance rent", () => {
    expectAll([
        [[["notice", "Either party may end the tenancy by giving two months' advance notice in writing."]], { advance: "unknown", notice: "pass" }],
        [[["notice", "The tenant leaves by giving advance notice of two months."]], { advance: "unknown", notice: "pass" }],
        [[["notice", "Three months' advance written notice is required."]], { advance: "unknown", notice: "pass" }],
        [[["notice", "The tenant shall inform the landlord two months in advance before leaving."]], { advance: "unknown", notice: "pass", risks: [] }],
        [[["notice", "Without two months' advance notice, the tenant pays Tk 50,000."]], { advance: "unknown" }],
    ]);
});

test("advance rent over one month is still found, also next to a notice period", () => {
    expectAll([
        [[["deposit", "Both parties must give one month's notice and the tenant pays two months' advance."]], { advance: "may_conflict" }],
        [[["deposit", "One month's notice and two months' advance rent are required."]], { advance: "may_conflict" }],
        [[["rent", "Rent shall be paid three months in advance."]], { advance: "may_conflict" }],
        [[["rent", "The tenant must give notice and pay two months in advance."]], { advance: "may_conflict" }],
        [[["deposit", "An advance of Tk 75,000 (three months' rent) was paid on 1 January 2026."]], { advance: "may_conflict" }],
        [[["deposit", "Advance: Tk. 1,00,000 only."]], { advance: "may_conflict" }],
        [[["deposit", "The tenant shall pay one month's rent as advance."]], { advance: "pass" }],
        [[["deposit", "The tenant paid Tk. 25,000 as advance."]], { advance: "pass" }],
        [[["deposit", "The advance was paid on 1 January 2026."]], { advance: "unknown" }],
    ]);
});

test("notice periods are read in words, digits and both", () => {
    for (const text of [
        "Either party may terminate by 30 (thirty) days written notice.",
        "Either party may terminate by thirty (30) days written notice.",
        "Fifteen days' written notice ends the tenancy.",
        "Twenty-one days notice is needed.",
        "One calendar month's notice in writing is required.",
        "Either party may end the tenancy with a month's notice.",
        "Sixteen (16) weeks' notice is needed.",
    ]) {
        assert.deepEqual([read([["notice", text]]).notice, read([["notice", text]]).risks], ["pass", []], text);
    }
    // A monthly rent in the clause isn't a notice period.
    expectAll([[[["notice", "Notice must be written. Rent of Tk 25,000 a month continues until handover."]], { risks: ["termination_concern:no_notice_period"] }]]);
});

test("phone numbers, accounts, areas and years aren't read as rent", () => {
    const rent = ["rent", "Monthly rent is Tk 25,000, payable by the 5th."];
    expectAll([
        [[rent, ["rent", "Rent is paid to bKash number 01712345678 from January 2026."]], { risks: [] }],
        [[rent, ["rent", "Rent is paid to bKash +880 1712-345678 or 01712 345 678."]], { risks: [] }],
        [[rent, ["rent", "Pay to account 1234567890123."]], { risks: [] }],
        [[["rent", "The 1,200 sq ft flat is let at Tk 25,000, due by the 5th."], ["rent", "Rent of Tk 25,000 covers water."]], { risks: [] }],
        [[["rent", "Rent for January 2026 is due by the 5th."]], { risks: ["unclear_payment:no_amount"] }],
        [[["rent", "Rent for the 3rd floor flat is Tk 25,000."]], { risks: ["unclear_payment:no_due_date"] }],
        [[["rent", "Tk 25,000 is paid monthly on the 7th."]], { risks: [] }],
    ]);
});

test("rents that really differ are still reported", () => {
    expectAll([
        [[["rent", "Monthly rent is Tk 25,000, payable by the 5th."], ["rent", "The rent is 27,000 taka."]], { risks: ["contradiction:rent_amounts"] }],
        [[["rent", "Monthly rent is Tk. 24,000, payable by the 5th."]], { risks: ["contradiction:recorded_rent"] }],
    ]);
});
