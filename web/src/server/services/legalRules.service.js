// Legal compliance checks (ComplianceOS): compares an agreement's recorded
// terms, clauses and payments with specific rules of Bangladesh's rental law,
// and shows for each rule the section it rests on and the values it used.
//
// The checks are deterministic: no AI model is involved, so they run with or
// without an API key and give the same answer every time. A result is a
// prompt to check, never a ruling that a term is unlawful: the Premises Rent
// Control Act applies only where it is in force (section 1(2)), the Rent
// Controller can approve exceptions, and wording can be read more than one way.

import { paidByRenter, recordedTotal } from "../../lib/payments.js";

export const PRCA = "bd-premises-rent-control-act-1991";
export const TPA = "bd-transfer-of-property-act-1882-ch5";

const ACT_NAMES = {
    [PRCA]: "Premises Rent Control Act, 1991",
    [TPA]: "Transfer of Property Act, 1882",
};

// may_conflict: the recorded terms appear to go against the rule.
// needs_review: the rule is relevant and a person should check the details.
// unknown: Neve doesn't have the records to check the rule.
// pass: the recorded terms are consistent with the rule.
export const COMPLIANCE_RESULTS = ["may_conflict", "needs_review", "unknown", "pass"];
const RESULT_RANK = Object.fromEntries(COMPLIANCE_RESULTS.map((result, i) => [result, i]));
const SEVERITY_RANK = { high: 0, medium: 1, low: 2 };

export const COMPLIANCE_DISCLAIMER =
    "These checks compare the recorded agreement with specific sections of Bangladesh's rental law. They are prompts to check, not legal advice or a ruling that a term is unlawful. The Premises Rent Control Act, 1991 applies where the Government has brought it into force (section 1(2)), and the Rent Controller can approve some exceptions. Ask a lawyer or a legal aid office before acting on a result.";

const law = (sourceKey, sectionNumber, provision, says) => ({ sourceKey, act: ACT_NAMES[sourceKey], sectionNumber, provision, says });

// --- Reading text ------------------------------------------------------------

const textOf = (value) => String(value ?? "");
const re = (source, flags = "iu") => new RegExp(source, flags);

const UNITS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NUMBER_WORDS = { ...UNITS, ...TEENS, ...TENS };
const wordsOf = (numbers) => Object.keys(numbers).join("|");
const COUNT_WORD = `(?:${wordsOf(TENS)})(?:[\\s-](?:${wordsOf(UNITS)}))?|${wordsOf(TEENS)}|${wordsOf(UNITS)}`;
// "3", "three", "forty-five", "3 (three)", "three (3)".
const COUNT = `(?<![\\p{L}\\p{M}\\p{N}])(\\d{1,3}|${COUNT_WORD})(?:\\s*\\(\\s*(?:\\d{1,3}|${COUNT_WORD})\\s*\\))?`;
const toCount = (word) =>
    /^\d+$/.test(word) ? Number(word) : word.toLowerCase().split(/[\s-]+/).reduce((sum, part) => sum + NUMBER_WORDS[part], 0);

// A notice period: "30 (thirty) days", "one calendar month's", "a month's notice".
const PERIOD_UNIT = "(?:(?:full|clear|calendar|whole|complete|consecutive|working)\\s+)?(?:days?|weeks?|fortnights?|months?)";
export const NOTICE_PERIOD = re(
    `${COUNT}[\\s-]*${PERIOD_UNIT}|\\ba\\s+${PERIOD_UNIT}['’]?s?\\s+(?:\\S+\\s+){0,2}?notice|notice\\s+of\\s+(?:at\\s+least\\s+)?a\\s+${PERIOD_UNIT}`
);

const ADVANCE_WORD = "advance";
const MONTHS_THEN_ADVANCE = re(
    `${COUNT}\\s*(?:months?['’]?s?)\\s*(?:of\\s+)?(?:the\\s+)?(?:monthly\\s+)?(?:rent|rents)?\\s*(?:as|in|for)?\\s*(?:an?\\s+)?(?:${ADVANCE_WORD})`,
    "giu"
);
const ADVANCE_THEN_MONTHS = re(
    `(?:${ADVANCE_WORD})[^.\\n]{0,30}?(?:of|equal to|equivalent to|for|amounting to)\\s+${COUNT}\\s*months?`,
    "giu"
);
// "Four months' rent must be paid upfront", "three months' rent before moving in".
const MONTHS_UPFRONT = re(
    `${COUNT}\\s*months?['’]?s?\\s*(?:of\\s+)?rent\\s+(?:(?:must|shall|will|is|are|to|be|paid|payable|due)\\s+){0,4}(?:up[\\s-]?front|in\\s+advance|before\\s+(?:moving|taking|possession|occupation)|(?:on|at|upon)\\s+signing)`,
    "giu"
);
const DEPOSIT_BEFORE = re("deposit|security");
// Rent paid for a longer period up front: "rent is payable quarterly in advance",
// "annual rent, payable in advance", "rent is due in advance every six months".
// Rent reviewed or raised yearly, and other charges, aren't advance rent.
const LONG_PERIODS = [
    [6, "half[\\s-]?year(?:ly)?|six[\\s-]monthly|semi[\\s-]?annual(?:ly)?|bi[\\s-]?annual(?:ly)?|six\\s+months"],
    [3, "quarter(?:ly)?|three[\\s-]monthly|three\\s+months"],
    [12, "year(?:ly)?|annual(?:ly)?|twelve\\s+months"],
];
const LONG_PERIOD = LONG_PERIODS.map(([, words]) => words).join("|");
const NOT_RENT = "increas|review|revis|rais|enhanc|charge|tax|bill|utilit|insurance|receipt|notice|monthly|per\\s+year|a\\s+year|per\\s+annum";
const RENT_GAP = `(?:(?!${NOT_RENT})[^;\\n]){0,80}?`;
const PAID_AHEAD = [
    `\\brent\\b${RENT_GAP}\\b(?<period>${LONG_PERIOD})\\b(?:\\s+(?:basis|instal?lments?|payments?))?,?\\s+in\\s+${ADVANCE_WORD}\\b`,
    `\\brent\\b${RENT_GAP}\\bin\\s+${ADVANCE_WORD},?\\s+(?:(?:on|at|in|for|by|a|an|each|every|the)\\s+){0,3}(?<period>${LONG_PERIOD})\\b`,
    `\\b(?<period>${LONG_PERIOD})\\s+rent\\b${RENT_GAP}\\bin\\s+${ADVANCE_WORD}\\b`,
].map((source) => re(source, "giu"));
const periodMonths = (words) => LONG_PERIODS.find(([, pattern]) => re(`^(?:${pattern})$`).test(words))[0];
const AMOUNT = "(?:৳|tk\\.?|taka|bdt)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)";
const ADVANCE_THEN_AMOUNT = re(`(?:${ADVANCE_WORD})([^\\n]{0,40})`, "giu");
const AMOUNT_THEN_ADVANCE = re(
    `(?:৳|tk\\.?|taka|bdt)?\\s*(\\d[\\d,]{2,}(?:\\.\\d+)?)\\s*(?:/-)?\\s*(?:taka|tk)?\\s*(?:as|in)?\\s*(?:an?\\s+)?(?:${ADVANCE_WORD})`,
    "giu"
);
const NUMBER_IN = re(AMOUNT, "giu");
// Where an amount stops being about the advance: "advance of one month and a
// salami of Tk 50,000" gives the salami amount, not the advance.
const OTHER_SUM = re("\\b(?:and|plus|with|while|besides)\\b|salami|premium|deposit|security|service charge");

const CURRENCY = re("^\\s*(?:৳|tk|taka|bdt|/-)");
const PHONE = /(?<!\d)(?:(?:\+|00)?88)?0?\s?1[3-9]\d{2}[\s-]?\d{3}[\s-]?\d{3}(?!\d)/gu;
const NOT_MONEY_NEXT = re("^\\s*(?:sq\\b|sq\\.|sqft|sft|square|%|percent)");
// Sums of 500 Taka or more. A year ("January 2026"), a floor area and a phone
// or account number aren't sums.
export function amountsIn(value) {
    const text = textOf(value).replace(PHONE, " ");
    return [...text.matchAll(NUMBER_IN)]
        .filter((m) => {
            const next = text.slice(m.index + m[0].length);
            if (NOT_MONEY_NEXT.test(next) || /^0|^\d{8,}/.test(m[1])) return false;
            return !/^(?:19|20)\d{2}$/.test(m[1]) || CURRENCY.test(m[0]) || CURRENCY.test(next);
        })
        .map((m) => Number(m[1].replace(/,/g, "")))
        .filter((n) => Number.isFinite(n) && n >= 500);
}

// "Two months' advance notice", "advance notice of two months" and "inform the
// landlord two months in advance" are about notice, not about advance rent.
const NOTICE_NEXT = re("^\\s*(?:(?:written|prior|formal|signed)\\s+){0,2}(?:notice|intimation)\\b");
const PAYMENT_WORD = "pay|pays|paid|payable|payment|rent|deposit|taka|tk|bdt";
const TOLD_BEFORE = re(`\\b(?:notice|notif\\w+|inform\\w*|intimat\\w+|tell|told)\\b(?!.*\\b(?:${PAYMENT_WORD})\\b).*$`);
function isAboutNotice(sentence, match) {
    const quote = match[0];
    if (/\bnotice\b/iu.test(quote) || NOTICE_NEXT.test(sentence.slice(match.index + quote.length))) return true;
    if (!/\bin\s+advance$/iu.test(quote) || /\brent/iu.test(quote)) return false;
    return !re(`\\b(?:${PAYMENT_WORD})\\b`).test(sentence) || TOLD_BEFORE.test(sentence.slice(0, match.index));
}

// Negation next to a keyword: "no salami", "no salami, premium or key money",
// "salami will not be charged". Only the words just before the keyword (up to a
// semicolon) and just after it (up to a comma or semicolon) count, so "a
// salami of Tk 1,00,000, which is not refundable" still asks for salami.
const NEGATION_BEFORE = re("\\b(?:no|not|never|nor|without|neither|cannot)\\b|n't\\b");
const NEGATION_AFTER = re(
    "^\\s*(?:\\S+\\s+){0,4}?(?:is|are|shall|will|may|must|can|should)\\s+not\\b|^\\s*(?:\\S+\\s+){0,3}?(?:prohibited|forbidden|not\\s+(?:be\\s+)?(?:charged|payable|paid|taken|required|demanded|allowed))\\b"
);
const CLAUSE_BREAK = /;|,\s/u;
function negatedAt(sentence, index, length) {
    const before = sentence.slice(Math.max(0, index - 40), index).split(";").pop();
    const after = sentence.slice(index + length, index + length + 40).split(CLAUSE_BREAK)[0];
    return NEGATION_BEFORE.test(before) || NEGATION_AFTER.test(after);
}
// Sentences, without splitting after abbreviations such as "Tk." or "No.".
const sentencesOf = (text) =>
    textOf(text)
        .split(/(?<=[.!?])(?<!\b(?:[Tt]k|[Nn]o|[Rr]s|[Mm]rs?|[Dd]r|[Ss]ec|[Cc]l)\.)\s+|\n+/u)
        .filter((s) => s.trim());
const globalOf = (pattern) => new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
// Sentences where the pattern appears at least once without a negation next to it.
const affirmed = (text, pattern) =>
    sentencesOf(text).filter((sentence) => [...sentence.matchAll(globalOf(pattern))].some((m) => !negatedAt(sentence, m.index, m[0].length)));
const firstMatch = (text, pattern) => (textOf(text).match(pattern)?.[0] ?? "").trim();

const taka = (value) => `BDT ${Number(value).toLocaleString("en-US")}`;
const months = (value) => {
    const rounded = Math.round(value * 10) / 10;
    return `${rounded} month${rounded === 1 ? "" : "s"}`;
};
const monthsRent = (value) => {
    const rounded = Math.round(value * 10) / 10;
    return rounded === 1 ? "1 month's rent" : `${rounded} months' rent`;
};

export function activeClauses(agreement) {
    return (agreement?.clauses ?? []).filter((c) => (c.reviewStatus ?? "confirmed") !== "rejected" && c.text);
}

const known = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));

// --- The rules ----------------------------------------------------------------

// How much advance the agreement asks for, from each place it can be recorded.
export function advanceTerms(agreement) {
    const rent = known(agreement.monthlyRentBdt) && Number(agreement.monthlyRentBdt) > 0 ? Number(agreement.monthlyRentBdt) : null;
    const clauseMonths = [];
    const clauseAmounts = [];
    for (const clause of activeClauses(agreement)) {
        for (const sentence of sentencesOf(clause.text)) {
            const matches = (pattern) => [...sentence.matchAll(pattern)].filter((match) => !isAboutNotice(sentence, match));
            for (const match of [...matches(MONTHS_THEN_ADVANCE), ...matches(ADVANCE_THEN_MONTHS)]) {
                const count = toCount(match[1]);
                if (count) clauseMonths.push({ months: count, clauseId: clause._id, quote: match[0].trim() });
            }
            for (const match of matches(MONTHS_UPFRONT)) {
                if (DEPOSIT_BEFORE.test(sentence.slice(0, match.index))) continue;
                clauseMonths.push({ months: toCount(match[1]), clauseId: clause._id, quote: match[0].trim() });
            }
            for (const match of PAID_AHEAD.flatMap(matches)) {
                if (negatedAt(sentence, match.index, match[0].length) || NEGATION_BEFORE.test(match[0])) continue;
                clauseMonths.push({ months: periodMonths(match.groups.period), clauseId: clause._id, quote: match[0].trim() });
            }
            for (const match of sentence.matchAll(ADVANCE_THEN_AMOUNT)) {
                if (NOTICE_NEXT.test(match[1])) continue;
                const amount = amountsIn(match[1].split(OTHER_SUM)[0])[0];
                if (amount) clauseAmounts.push({ amount, clauseId: clause._id, quote: `${match[0].trim()}` });
            }
            for (const match of matches(AMOUNT_THEN_ADVANCE)) {
                const amount = Number(match[1].replace(/,/g, ""));
                if (amount >= 500) clauseAmounts.push({ amount, clauseId: clause._id, quote: match[0].trim() });
            }
        }
    }
    const advancePayments = paidByRenter(
        (agreement.payments ?? []).filter((p) => p.paymentType === "advance" && p.status !== "disputed")
    );
    return {
        rent,
        recorded: known(agreement.advanceRentBdt) ? Number(agreement.advanceRentBdt) : null,
        paid: advancePayments.length ? recordedTotal(advancePayments, agreement.advanceRentBdt) : null,
        paymentIds: advancePayments.map((p) => p._id),
        clauseMonths,
        clauseAmounts,
    };
}

function checkAdvanceLimit(agreement) {
    const terms = advanceTerms(agreement);
    const { rent } = terms;
    const readings = [];
    if (terms.recorded !== null && terms.recorded > 0 && rent) readings.push({ from: "recorded on the agreement", months: terms.recorded / rent, amount: terms.recorded });
    if (terms.paid !== null && rent) readings.push({ from: "paid as advance in the payment records", months: terms.paid / rent, amount: terms.paid, paymentIds: terms.paymentIds });
    for (const c of terms.clauseMonths) readings.push({ from: "written in a clause", months: c.months, clauseId: c.clauseId, quote: c.quote });
    if (rent) for (const c of terms.clauseAmounts) readings.push({ from: "written in a clause", months: c.amount / rent, amount: c.amount, clauseId: c.clauseId, quote: c.quote });

    const values = [
        { label: "Monthly rent", value: rent ? taka(rent) : "not recorded" },
        { label: "Advance recorded", value: terms.recorded === null ? "not recorded" : taka(terms.recorded) },
    ];
    if (terms.paid !== null) values.push({ label: "Advance paid", value: taka(terms.paid) });
    for (const quote of new Set([...terms.clauseMonths, ...terms.clauseAmounts].map((c) => c.quote))) values.push({ label: "In a clause", value: `"${quote}"` });

    const over = readings.filter((r) => r.months > 1 + 1e-9);
    const clauseIds = [...new Set(over.map((r) => r.clauseId).filter(Boolean).map(String))];
    const paymentIds = over.flatMap((r) => r.paymentIds ?? []);
    if (over.length) {
        const worst = over.reduce((a, b) => (b.months > a.months ? b : a));
        const excess = rent && worst.amount ? worst.amount - rent : null;
        return {
            result: "may_conflict",
            severity: "high",
            summary: `The advance is ${monthsRent(worst.months)}, more than the one month section 10(b) allows without the Rent Controller's approval.`,
            explanation: `Section 10(b) of the Premises Rent Control Act says a landlord may not demand or take more than one month's rent as advance without the Rent Controller's prior approval. Here the advance ${worst.from} comes to ${months(worst.months)}${worst.amount ? ` (${taka(worst.amount)})` : ""}. Section 23(c) makes taking more than one month's advance without the Controller's written consent punishable by a fine of up to twice the excess for a first offence${excess ? ` (the excess here is ${taka(excess)})` : ""}.`,
            suggestedAction: "Ask whether the Rent Controller approved the larger advance. If not, the parties can agree to limit the advance to one month's rent, or treat the extra as rent paid ahead, and record the change in writing.",
            values,
            clauseIds,
            paymentIds,
        };
    }
    if (readings.length || terms.recorded === 0) {
        return {
            result: "pass",
            severity: "high",
            summary: terms.recorded === 0 && !readings.length ? "No advance is taken." : "The advance is no more than one month's rent.",
            explanation: "Section 10(b) allows up to one month's rent as advance without the Rent Controller's approval. The recorded advance is within that limit.",
            suggestedAction: "",
            values,
            clauseIds: [],
            paymentIds: [],
        };
    }
    const amountWithoutRent = !rent && (terms.recorded || terms.paid || terms.clauseAmounts.length);
    return {
        result: "unknown",
        severity: "high",
        summary: amountWithoutRent ? "The monthly rent isn't recorded, so the advance can't be compared with it." : "No advance amount is recorded.",
        explanation: "Section 10(b) limits advance rent to one month's rent unless the Rent Controller approves more. Neve needs the monthly rent and the advance to check this.",
        suggestedAction: amountWithoutRent ? "Record the monthly rent on the agreement." : "If an advance was paid, record its amount on the agreement or as a payment, so it can be checked.",
        values,
        clauseIds: [],
        paymentIds: [],
    };
}

const SALAMI = re("salami|selami|premium|key money|pagri|goodwill (?:payment|money|fee|amount)");
const SECURITY_DEPOSIT = re("security deposit|security money|security amount");

function checkPremiumSalami(agreement) {
    const clauses = activeClauses(agreement);
    const salami = clauses.flatMap((c) => affirmed(c.text, SALAMI).map((sentence) => ({ clauseId: c._id, quote: firstMatch(sentence, SALAMI), sentence })));
    const deposit = known(agreement.depositBdt) && Number(agreement.depositBdt) > 0 ? Number(agreement.depositBdt) : null;
    const depositClauses = clauses.filter((c) => affirmed(c.text, SECURITY_DEPOSIT).length);
    if (!clauses.length && deposit === null) return noClauses("salami, premiums and deposits");
    const values = [{ label: "Deposit recorded", value: deposit === null ? "none recorded" : taka(deposit) }];
    for (const s of salami) values.push({ label: "In a clause", value: `"${s.sentence.trim().slice(0, 200)}"` });

    if (salami.length) {
        return {
            result: "may_conflict",
            severity: "high",
            summary: `A clause asks for ${salami[0].quote.toLowerCase().includes("premium") ? "a premium" : "salami"}, money section 10(a) says can't be demanded on top of rent.`,
            explanation: "Section 10(a) of the Premises Rent Control Act says no one may demand or take any premium, salami, security deposit or similar money in addition to rent for letting, renewing or extending a tenancy. Section 23(b) makes demanding it punishable by a fine of up to 2,000 Taka for a first offence.",
            suggestedAction: "Ask what the payment is for. If it is a charge for granting the tenancy, the parties can remove it from the agreement and record any refund.",
            values,
            clauseIds: [...new Set(salami.map((s) => String(s.clauseId)))],
            paymentIds: [],
        };
    }
    if (deposit !== null || depositClauses.length) {
        return {
            result: "needs_review",
            severity: "medium",
            summary: "A security deposit is taken on top of rent. Section 10(a) lists security deposits among the sums that can't be demanded in addition to rent.",
            explanation: "Section 10(a) says no one may demand or take any premium, salami, security deposit or similar money in addition to rent for letting, renewing or extending a tenancy. If this deposit is really advance rent, the one-month limit in section 10(b) applies instead. Whether the deposit is allowed depends on what it is for and how it is returned.",
            suggestedAction: "Agree in writing what the deposit is for, whether it counts as advance rent, and when it is returned in full.",
            values,
            clauseIds: depositClauses.map((c) => String(c._id)),
            paymentIds: [],
        };
    }
    return {
        result: "pass",
        severity: "high",
        summary: "No salami, premium or separate security deposit is recorded.",
        explanation: "Section 10(a) prohibits premiums, salami and similar sums on top of rent. None is recorded or written in the clauses.",
        suggestedAction: "",
        values,
        clauseIds: [],
        paymentIds: [],
    };
}

const NO_RECEIPT = re(
    "\\b(?:no|not)\\s+(?:rent\\s+)?receipts?\\s+(?:will|shall|is|are)\\s+(?:be\\s+)?(?:given|issued|provided)|\\breceipts?\\s+(?:will|shall)\\s+not\\s+be\\s+(?:given|issued|provided)|\\bwithout\\s+(?:any\\s+)?(?:rent\\s+)?receipts?\\s+(?:being\\s+)?(?:given|issued)|\\bnot\\s+(?:(?:be\\s+)?(?:obliged|required|bound|obligated)\\s+to\\s+)?(?:give|issue|provide)\\s+(?:the\\s+tenant\\s+)?(?:any\\s+|a\\s+)?(?:signed\\s+)?(?:rent\\s+)?receipts?"
);

function checkRentReceipts(agreement) {
    const rentPayments = (agreement.payments ?? []).filter((p) => p.paymentType === "rent");
    const missing = rentPayments.filter((p) => !p.receiptFile);
    const refusal = activeClauses(agreement).filter((c) => NO_RECEIPT.test(textOf(c.text)));
    const values = [
        { label: "Rent payments recorded", value: String(rentPayments.length) },
        { label: "With a receipt attached", value: String(rentPayments.length - missing.length) },
    ];
    const says = "Section 13 of the Premises Rent Control Act says the landlord must give the tenant a signed receipt, in the prescribed form, as soon as rent is paid, and keep the counterfoil.";
    if (refusal.length) {
        return {
            result: "may_conflict",
            severity: "high",
            summary: "A clause says rent receipts won't be given, which goes against section 13.",
            explanation: `${says} A clause in this agreement says receipts won't be given.`,
            suggestedAction: "Remove the clause, and ask for a signed receipt for every rent payment.",
            values,
            clauseIds: refusal.map((c) => String(c._id)),
            paymentIds: missing.map((p) => p._id),
        };
    }
    if (!rentPayments.length) {
        return {
            result: "unknown",
            severity: "medium",
            summary: "No rent payments are recorded yet.",
            explanation: `${says} Record rent payments with their receipts so this can be checked.`,
            suggestedAction: "Record each rent payment and attach its receipt.",
            values,
            clauseIds: [],
            paymentIds: [],
        };
    }
    if (missing.length) {
        return {
            result: "needs_review",
            severity: "medium",
            summary: `${missing.length} of ${rentPayments.length} rent payment${rentPayments.length === 1 ? " has" : "s have"} no receipt attached.`,
            explanation: `${says} ${missing.length} of the ${rentPayments.length} rent payments recorded in Neve have no receipt attached. A bank or bKash reference proves a payment was made, but it isn't the receipt section 13 describes.`,
            suggestedAction: "Ask the landlord for a signed receipt for each of these payments, and attach it to the payment record.",
            values,
            clauseIds: [],
            paymentIds: missing.map((p) => p._id),
        };
    }
    return {
        result: "pass",
        severity: "medium",
        summary: "Every recorded rent payment has a receipt attached.",
        explanation: says,
        suggestedAction: "",
        values,
        clauseIds: [],
        paymentIds: [],
    };
}

const INCREASE = re("increase|increment|raise|enhance|revise|revision|escalat|\\bgo(?:es)? up\\b|\\brises?\\b");
const RENT_WORD = re("rent");
const DISCRETION = re(
    "discretion|at any time|any time|whenever|as (?:the )?(?:landlord|owner) (?:thinks|deems|decides|wishes|sees fit)|without (?:any )?(?:prior )?notice"
);

function checkRentIncrease(agreement) {
    const clauses = activeClauses(agreement);
    if (!clauses.length) return noClauses("rent increases");
    const increases = clauses.flatMap((c) =>
        affirmed(c.text, INCREASE)
            .filter((sentence) => c.category === "rent" || RENT_WORD.test(sentence))
            .map((sentence) => ({ clauseId: c._id, sentence, discretionary: DISCRETION.test(sentence) }))
    );
    const values = increases.map((i) => ({ label: "In a clause", value: `"${i.sentence.trim().slice(0, 200)}"` }));
    const says =
        "Section 7 of the Premises Rent Control Act says rent raised above the standard rent can't be recovered, whatever the agreement says. The Rent Controller fixes the standard rent on application by either party (section 15) and can re-fix it every two years (section 16(2)). Where no standard rent has been fixed, the rent the parties agreed is the allowable rent.";
    if (!increases.length) {
        return {
            result: "pass",
            severity: "medium",
            summary: "No clause allows the rent to be raised.",
            explanation: says,
            suggestedAction: "",
            values,
            clauseIds: [],
            paymentIds: [],
        };
    }
    const discretionary = increases.filter((i) => i.discretionary);
    return {
        result: "needs_review",
        severity: discretionary.length ? "high" : "medium",
        summary: discretionary.length
            ? "A clause lets the rent be raised at the landlord's discretion, with no limit on when or by how much."
            : "A clause allows the rent to be raised. Increases are limited by the standard rent.",
        explanation: `${says} ${discretionary.length ? "A clause here lets the rent be raised at any time or at one party's discretion, which gives the tenant no certainty about future rent." : "Check that a scheduled increase keeps the rent within the standard rent, if one has been fixed for the property."}`,
        suggestedAction: "Agree in writing how much the rent can rise, how often, and with how much notice. Either party can ask the Rent Controller to fix the standard rent.",
        values,
        clauseIds: [...new Set((discretionary.length ? discretionary : increases).map((i) => String(i.clauseId)))],
        paymentIds: [],
    };
}

const EVICT = re(
    "evict|vacate|leave the (?:premises|flat|house|property|apartment)|quit|terminate|(?:end|cancel) (?:the|this) (?:tenancy|agreement|lease)|(?:throw|kick|put) the (?:tenant|lessee) out|take back (?:the )?(?:possession|premises|flat|house|property|apartment)|(?:ask|tell|require|order|make) the (?:tenant|lessee) (?:to )?(?:leave|move out|go)|remove the (?:tenant|lessee)"
);
const AT_WILL = re(
    "at any time|any time|without (?:any )?(?:prior )?notice|without (?:giving |assigning )?(?:any |a )?(?:reason|cause)|(?:sole|absolute) discretion|whenever|on demand|immediately (?:upon|on) (?:request|demand)|for any reason|if the (?:landlord|owner|lessor) (?:so )?(?:demands|asks|requests|wishes|wants)|(?:when|as) (?:he|she|they) (?:wish(?:es)?|wants?|pleases?|sees? fit)|within \\d+ hours"
);
const WITHOUT_NOTICE = re("without (?:any )?(?:prior )?notice");
const LANDLORD = re("landlord|owner|lessor");
// "The landlord may not evict the tenant without a reason" protects the tenant;
// "shall not be required to give notice before evicting" doesn't.
const LANDLORD_BARRED = re("(?:landlord|owner|lessor)\\s+(?:(?:may|shall|will|must|can|should)\\s+(?:not|never)|cannot|can't)\\b(?!\\s+(?:be\\s+)?(?:need|required|obliged|obligated|bound))");
const TENANT_MUST_LEAVE = re("(?:tenant|lessee) (?:shall|must|will) (?:vacate|leave|quit)");

function checkEvictionProtection(agreement) {
    const clauses = activeClauses(agreement);
    if (!clauses.length) return noClauses("ending the tenancy");
    const atWill = clauses.flatMap((c) =>
        sentencesOf(c.text)
            .filter((s) => !LANDLORD_BARRED.test(s))
            .filter((s) => EVICT.test(s) && AT_WILL.test(s) && (LANDLORD.test(s) || TENANT_MUST_LEAVE.test(s)))
            .filter((s) => WITHOUT_NOTICE.test(s) || !(NOTICE_WORD.test(s) && NOTICE_PERIOD.test(textOf(s))))
            .map((sentence) => ({ clauseId: c._id, sentence }))
    );
    const values = atWill.map((a) => ({ label: "In a clause", value: `"${a.sentence.trim().slice(0, 200)}"` }));
    const says =
        "Section 18 of the Premises Rent Control Act says that while a tenant pays the allowable rent in full and keeps to the terms of the tenancy, no court order to recover possession is made for the landlord, whatever the Transfer of Property Act or the Contract Act says. The exceptions it lists include subletting without written consent, nuisance to neighbours, using the premises for another purpose, and the landlord genuinely needing the premises to build, rebuild or live in. The end of the lease term alone isn't enough (section 18(2)).";
    if (atWill.length) {
        return {
            result: "may_conflict",
            severity: "high",
            summary: "A clause lets the landlord end the tenancy or make the tenant leave at will, which may conflict with the protection in section 18.",
            explanation: `${says} A clause here lets the tenancy be ended at any time, without notice or without a reason.`,
            suggestedAction: "Agree in writing the reasons for which the tenancy can be ended and the notice each party must give, in line with section 18.",
            values,
            clauseIds: [...new Set(atWill.map((a) => String(a.clauseId)))],
            paymentIds: [],
        };
    }
    return {
        result: "pass",
        severity: "high",
        summary: "No clause lets the landlord end the tenancy at will.",
        explanation: says,
        suggestedAction: "",
        values,
        clauseIds: [],
        paymentIds: [],
    };
}

const NOTICE_WORD = re("notice");
const GIVES_NOTICE = re("notice|notif(?:y|ied)|inform|intimat");

function checkNoticeDefault(agreement) {
    const clauses = activeClauses(agreement);
    if (!clauses.length) return noClauses("notice");
    const noticeClauses = clauses.filter((c) => c.category === "notice" || NOTICE_WORD.test(textOf(c.text)));
    const withPeriod = noticeClauses.filter((c) => sentencesOf(textOf(c.text)).some((s) => GIVES_NOTICE.test(s) && NOTICE_PERIOD.test(s)));
    const says =
        "Section 106 of the Transfer of Property Act says that, unless a contract, local law or usage says otherwise, a lease for a purpose other than farming or manufacturing is month to month, and either side can end it with fifteen days' written, signed notice expiring with the end of a month of the tenancy.";
    if (withPeriod.length) {
        return {
            result: "pass",
            severity: "low",
            summary: "The agreement sets its own notice period.",
            explanation: `${says} The agreement states its own notice period, so the default doesn't apply. For premises under the Premises Rent Control Act, section 18 still limits when a tenant can be made to leave.`,
            suggestedAction: "",
            values: withPeriod.map((c) => ({ label: "Notice period in a clause", value: firstMatch(textOf(c.text), NOTICE_PERIOD) })),
            clauseIds: [],
            paymentIds: [],
        };
    }
    return {
        result: "needs_review",
        severity: "low",
        summary: "No notice period is agreed, so the law's default applies: 15 days' written notice ending with a month of the tenancy.",
        explanation: `${says} This agreement doesn't state a notice period, so that default would apply. For premises under the Premises Rent Control Act, section 18 also limits when a tenant can be made to leave.`,
        suggestedAction: "Agree a notice period for each party, and how notice is given, and add it to the agreement.",
        values: [{ label: "Notice clauses", value: noticeClauses.length ? `${noticeClauses.length}, without a period` : "none" }],
        clauseIds: noticeClauses.map((c) => String(c._id)),
        paymentIds: [],
    };
}

function noClauses(topic) {
    return {
        result: "unknown",
        severity: "medium",
        summary: "No clauses are recorded, so this can't be checked.",
        explanation: `Neve checks the agreement's clauses for terms about ${topic}. This agreement has no clauses recorded yet.`,
        suggestedAction: "Upload the agreement and confirm its clauses, or add them by hand.",
        values: [],
        clauseIds: [],
        paymentIds: [],
    };
}

export const LEGAL_RULES = [
    {
        id: "advance_limit",
        title: "Advance rent of one month at most",
        law: [
            law(PRCA, "10", "10(b)", "No more than one month's rent as advance without the Rent Controller's prior approval."),
            law(PRCA, "23", "23(c)", "Taking more than one month's advance without the Controller's written consent is punishable by a fine."),
        ],
        check: checkAdvanceLimit,
    },
    {
        id: "premium_salami",
        title: "No salami, premium or extra deposit",
        law: [
            law(PRCA, "10", "10(a)", "No premium, salami, security deposit or similar sum in addition to rent."),
            law(PRCA, "23", "23(b)", "Demanding such a sum is punishable by a fine."),
        ],
        check: checkPremiumSalami,
    },
    {
        id: "rent_receipts",
        title: "A signed receipt for every rent payment",
        law: [law(PRCA, "13", "13", "The landlord gives a signed receipt as soon as rent is paid and keeps the counterfoil.")],
        check: checkRentReceipts,
    },
    {
        id: "rent_increase",
        title: "Rent increases within the standard rent",
        law: [
            law(PRCA, "7", "7", "Rent raised above the standard rent can't be recovered, whatever the agreement says."),
            law(PRCA, "15", "15", "The Rent Controller fixes the standard rent on application."),
            law(PRCA, "16", "16(2)", "The standard rent can be re-fixed every two years."),
        ],
        check: checkRentIncrease,
    },
    {
        id: "eviction_protection",
        title: "No eviction at will",
        law: [law(PRCA, "18", "18", "No order to recover possession while the tenant pays the allowable rent and keeps to the terms, except in listed cases.")],
        check: checkEvictionProtection,
    },
    {
        id: "notice_default",
        title: "A notice period for ending the tenancy",
        law: [law(TPA, "106", "106", "Without a contract term, a residential lease is month to month, ended by 15 days' written notice.")],
        check: checkNoticeDefault,
    },
];

// --- Citations ----------------------------------------------------------------

// Links each rule's sections to the approved legal-source version that holds
// them. A section whose source isn't approved in Neve is still named, marked
// approved: false, so a reader knows Neve can't show its reviewed text.
export function resolveReferences(laws, sources = []) {
    const bySourceKey = new Map(sources.map((source) => [source.sourceKey, source]));
    return laws.map((entry) => {
        const source = bySourceKey.get(entry.sourceKey);
        const section = source?.sections?.find((s) => String(s.sectionNumber) === String(entry.sectionNumber));
        if (!source || !section) return { ...entry, approved: false };
        return {
            ...entry,
            approved: true,
            legalSource: String(source._id),
            sectionId: String(section._id),
            version: source.version,
            title: source.title,
            heading: section.heading ?? "",
            text: section.text,
        };
    });
}

// --- Running the checks --------------------------------------------------------

export function complianceSummary(checks = []) {
    const count = (result) => checks.filter((c) => c.result === result).length;
    const summary = Object.fromEntries(COMPLIANCE_RESULTS.map((result) => [result, count(result)]));
    const worst = checks.length ? checks.reduce((a, b) => (RESULT_RANK[b.result] < RESULT_RANK[a.result] ? b : a)).result : "unknown";
    return { total: checks.length, ...summary, status: worst };
}

// Runs every rule on an agreement. sources are the approved LegalSource
// versions for the agreement's jurisdiction, used to link each citation.
export function checkLegalCompliance(agreement, { sources = [] } = {}) {
    const checks = LEGAL_RULES.map((rule) => {
        const outcome = rule.check(agreement);
        return {
            ruleId: rule.id,
            title: rule.title,
            ...outcome,
            clauseIds: (outcome.clauseIds ?? []).map(String),
            paymentIds: (outcome.paymentIds ?? []).map(String),
            references: resolveReferences(rule.law, sources),
        };
    }).sort((a, b) => RESULT_RANK[a.result] - RESULT_RANK[b.result] || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
    return { checks, summary: complianceSummary(checks), disclaimer: COMPLIANCE_DISCLAIMER };
}

// "<rule>:<result>" for each rule that needs attention, for evaluation.
export function complianceLabels(checks = []) {
    return checks.filter((c) => c.result === "may_conflict" || c.result === "needs_review").map((c) => `${c.ruleId}:${c.result}`);
}

// Legal checks across a person's agreements, for the ComplianceOS page: totals,
// each agreement's summary, and the checks needing attention, most serious
// first. Citations are named by act and provision; the agreement's own page
// links them to the approved source text.
export function legalComplianceOverview(agreements = []) {
    const totals = Object.fromEntries(COMPLIANCE_RESULTS.map((result) => [result, 0]));
    const perAgreement = [];
    const items = [];
    for (const agreement of agreements) {
        const { checks, summary } = checkLegalCompliance(agreement);
        for (const result of COMPLIANCE_RESULTS) totals[result] += summary[result];
        perAgreement.push({ agreementId: agreement._id, title: agreement.title, ...summary });
        for (const check of checks) {
            if (check.result !== "may_conflict" && check.result !== "needs_review") continue;
            items.push({
                agreementId: agreement._id,
                agreementTitle: agreement.title,
                ruleId: check.ruleId,
                title: check.title,
                result: check.result,
                severity: check.severity,
                summary: check.summary,
                provisions: check.references.map((r) => ({ act: r.act, provision: r.provision })),
            });
        }
    }
    items.sort((a, b) => RESULT_RANK[a.result] - RESULT_RANK[b.result] || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
    perAgreement.sort((a, b) => RESULT_RANK[a.status] - RESULT_RANK[b.status] || b.may_conflict - a.may_conflict);
    return { totals, agreements: perAgreement, items };
}
