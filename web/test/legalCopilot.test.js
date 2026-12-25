import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

import {
    agreementLegalChecks,
    buildMessages,
    exportConversation,
    isLegalityQuestion,
    keywordAnswer,
    legalCheckAnswer,
    legalCheckSections,
    normalizeAnswer,
    requestCopilotAnswer,
    retrieveSections,
    titleFromQuestion,
    validateQuestion,
    withCheckSections,
} from "../src/server/services/legalCopilot.service.js";

const sourceId = new mongoose.Types.ObjectId();
const depositSection = new mongoose.Types.ObjectId();
const noticeSection = new mongoose.Types.ObjectId();
const sources = [
    {
        _id: sourceId,
        sourceKey: "bd-premises-rent-control-act-1991",
        version: 2,
        title: "Premises Rent Control Act, 1991",
        citation: "Act No. III of 1991",
        sourceUrl: "https://example.org/act",
        sections: [
            { _id: depositSection, sectionNumber: "10", heading: "Advance and deposit", text: "No landlord shall take an advance or deposit of more than one month's rent.", topics: ["deposit"] },
            { _id: noticeSection, sectionNumber: "18", heading: "Notice to quit", text: "A landlord must give written notice before asking a tenant to leave.", topics: ["notice"] },
        ],
    },
];
const clauseId = new mongoose.Types.ObjectId();
const agreement = {
    title: "Flat 3B",
    jurisdiction: "Bangladesh",
    monthlyRentBdt: 25000,
    depositBdt: 75000,
    clauses: [
        { _id: clauseId, category: "deposit", heading: "Deposit", text: "The tenant pays three months' rent as deposit. Contact 01712345678.", reviewStatus: "confirmed" },
        { _id: new mongoose.Types.ObjectId(), category: "other", text: "Rejected clause", reviewStatus: "rejected" },
    ],
    obligations: [],
};

test("questions must be present and not too long", () => {
    assert.equal(validateQuestion({ question: "  Is my deposit legal? " }).value, "Is my deposit legal?");
    assert.ok(validateQuestion({}).error);
    assert.ok(validateQuestion({ question: "x".repeat(2001) }).error);
    assert.equal(titleFromQuestion("a ".repeat(100)).length, 78);
});

test("questions must be in English", () => {
    assert.match(validateQuestion({ question: "আমার চুক্তি কি আইন মেনে চলে?" }).error, /in English/);
    assert.match(validateQuestion({ question: "Is salami (সালামি) allowed?" }).error, /in English/);
    // The taka sign is a currency symbol, not Bangla text.
    assert.equal(validateQuestion({ question: "Can my landlord ask for ৳75,000 as advance?" }).value, "Can my landlord ask for ৳75,000 as advance?");
});

test("a question in Bangla is refused before anything is looked up or sent to AI", async () => {
    const { askQuestion } = await import("../src/server/controllers/legalCopilot.controller.js");
    const reply = {};
    const res = {
        status(code) { reply.status = code; return this; },
        json(body) { reply.body = body; return this; },
    };
    await askQuestion({ body: { question: "বাড়িওয়ালা কি সালামি নিতে পারেন?" }, params: { conversationId: "unused" } }, res, (error) => { throw error; });
    assert.equal(reply.status, 400);
    assert.equal(reply.body.message, "Please write your question in English: Legal Copilot reads and answers English only.");
});

test("retrieval uses the previous question for follow-ups", () => {
    const direct = retrieveSections(sources, "How much deposit can a landlord take?");
    assert.equal(direct[0].sectionNumber, "10");
    const followUp = retrieveSections(sources, "And for that?", [{ role: "user", content: "notice to quit written" }]);
    assert.equal(followUp[0].sectionNumber, "18");
});

test("messages mask personal data, keep alternation, and carry the sections", () => {
    const sections = retrieveSections(sources, "deposit");
    const messages = buildMessages({
        question: "Is the deposit allowed? My phone is 01712345678",
        history: [
            { role: "assistant", content: "orphan" },
            { role: "user", content: "hi" },
            { role: "assistant", content: "hello" },
        ],
        sections,
        agreement,
    });
    assert.deepEqual(messages.map((m) => m.role), ["user", "assistant", "user"]);
    const last = messages.at(-1).content;
    // Short labels, not database IDs, so the model can't confuse neighbouring IDs.
    const depositIndex = sections.findIndex((s) => String(s.sectionId) === String(depositSection));
    assert.ok(depositIndex >= 0);
    assert.ok(last.includes(`sectionId L${depositIndex + 1}:`));
    assert.ok(last.includes("clauseId C1 ("));
    assert.ok(!last.includes(String(depositSection)));
    assert.ok(!last.includes(String(clauseId)));
    assert.ok(!last.includes("Rejected clause"));
    assert.ok(!last.includes("01712345678"));
});

test("answers keep only provided citations and are downgraded when sources are missing", () => {
    const sections = retrieveSections(sources, "deposit advance");
    const answer = normalizeAnswer(
        {
            answer: "The Act limits deposits to one month's rent.",
            citedSectionIds: [String(depositSection), "invented"],
            citedClauseIds: [String(clauseId), "nope"],
            terms: [{ term: "Advance", meaning: "Rent paid before the month starts." }],
            followUpQuestions: ["Can I ask for the rest back?"],
            coverage: "sourced",
            suggestProfessional: false,
        },
        { sections, agreement }
    );
    assert.equal(answer.citations.length, 1);
    assert.equal(answer.citations[0].sectionNumber, "10");
    assert.equal(answer.clauseRefs.length, 1);
    assert.equal(answer.grounding, "partial");

    const unsourced = normalizeAnswer({ answer: "x", citedSectionIds: [], citedClauseIds: [], terms: [], followUpQuestions: [], coverage: "sourced", suggestProfessional: true }, { sections: [], agreement: null });
    assert.equal(unsourced.grounding, "not_covered");

    // The labels the model sees map back to the right section and clause.
    const depositIndex = sections.findIndex((s) => String(s.sectionId) === String(depositSection));
    const labelled = normalizeAnswer(
        { answer: "a", citedSectionIds: [`L${depositIndex + 1}`, `L${depositIndex + 1}`, "L99"], citedClauseIds: ["C1"], terms: [], followUpQuestions: [], coverage: "sourced", suggestProfessional: false },
        { sections, agreement }
    );
    assert.equal(labelled.citations.length, 1);
    assert.equal(String(labelled.citations[0].sectionId), String(depositSection));
    assert.equal(String(labelled.clauseRefs[0].clauseId), String(clauseId));
    assert.equal(labelled.grounding, "partial");

    // A label with extra words still counts.
    const wordy = normalizeAnswer(
        { answer: "a", citedSectionIds: [`sectionId L${depositIndex + 1}`], citedClauseIds: ["clauseId C1"], terms: [], followUpQuestions: [], coverage: "sourced", suggestProfessional: false },
        { sections, agreement }
    );
    assert.equal(String(wordy.citations[0]?.sectionId), String(depositSection));
    assert.equal(String(wordy.clauseRefs[0]?.clauseId), String(clauseId));
    assert.equal(wordy.grounding, "sourced");
    assert.equal(unsourced.suggestProfessional, true);
});

test("without AI the matching sections are listed", () => {
    const answer = keywordAnswer(retrieveSections(sources, "deposit"));
    assert.equal(answer.grounding, "keyword");
    assert.equal(answer.citations[0].sectionNumber, "10");
    assert.equal(keywordAnswer([]).grounding, "not_covered");
});

test("the model is asked with structured output and the answer comes back parsed", async () => {
    let request;
    const client = {
        generate: async (params) => {
            request = params;
            return {
                stopReason: "end",
                model: "claude-sonnet-5-5",
                usage: { inputTokens: 10, outputTokens: 20 },
                parsed: { answer: "ok", citedSectionIds: [], citedClauseIds: [], terms: [], followUpQuestions: [], coverage: "not_covered", suggestProfessional: false },
            };
        },
    };
    const result = await requestCopilotAnswer({ question: "q", history: [], sections: [], agreement: null, client, model: "claude-sonnet-5-5" });
    assert.equal(result.result.answer, "ok");
    assert.equal(result.usage.outputTokens, 20);
    assert.ok(request.schema);
    assert.equal(request.messages.at(-1).role, "user");

    const unparsed = { generate: async () => ({ stopReason: "end", parsed: null }) };
    await assert.rejects(requestCopilotAnswer({ question: "q", history: [], sections: [], agreement: null, client: unparsed }), (error) => error.status === 502);
});

test("exports include a summary, the sources and the full conversation", () => {
    const sections = retrieveSections(sources, "deposit");
    const text = exportConversation(
        {
            title: "Deposit question",
            jurisdiction: "Bangladesh",
            messages: [
                { role: "user", content: "How much deposit?", createdAt: new Date("2026-01-01T10:00:00Z") },
                { role: "assistant", content: "One month's rent at most. More detail follows.", citations: [normalizeAnswer({ citedSectionIds: [String(depositSection)], coverage: "sourced", answer: "a" }, { sections, agreement: null }).citations[0]], grounding: "sourced", suggestProfessional: true },
            ],
        },
        { agreementTitle: "Flat 3B" }
    );
    assert.ok(text.includes("SUMMARY"));
    assert.ok(text.includes("1. How much deposit?"));
    assert.ok(text.includes("One month's rent at most."));
    assert.ok(text.includes("Premises Rent Control Act, 1991"));
    assert.ok(text.includes("not legal advice"));
    assert.ok(text.includes("Consider speaking to a lawyer"));
});

// --- Legal rule checks in Copilot ---------------------------------------------------

const ruleSource = {
    _id: new mongoose.Types.ObjectId(),
    sourceKey: "bd-premises-rent-control-act-1991",
    version: 3,
    title: "Premises Rent Control Act, 1991",
    citation: "Act No. III of 1991",
    jurisdiction: "Bangladesh",
    sourceUrl: "https://example.org/prca",
    sections: [
        { _id: new mongoose.Types.ObjectId(), sectionNumber: "10", heading: "Premium and advance", text: "No more than one month's rent as advance; no salami." },
        { _id: new mongoose.Types.ObjectId(), sectionNumber: "18", heading: "Recovery of possession", text: "No order for possession while the tenant pays the rent." },
        { _id: new mongoose.Types.ObjectId(), sectionNumber: "13", heading: "Receipts", text: "The landlord gives a signed receipt for rent paid." },
    ],
};
const [s10, s18] = ruleSource.sections.map((s) => String(s._id));
const ruleClauses = [
    { _id: new mongoose.Types.ObjectId(), category: "payment", heading: "Advance", text: "The tenant shall pay three months' rent, Tk. 60,000, as advance.", reviewStatus: "confirmed" },
    { _id: new mongoose.Types.ObjectId(), category: "payment", heading: "Salami", text: "The tenant shall pay a salami of Tk 1,00,000. Call 01712345678.", reviewStatus: "confirmed" },
    { _id: new mongoose.Types.ObjectId(), category: "termination", heading: "Termination", text: "The landlord may ask the tenant to vacate at any time at his sole discretion.", reviewStatus: "confirmed" },
    { _id: new mongoose.Types.ObjectId(), category: "notice", heading: "Notice", text: "Either party may end this tenancy with one month's written notice.", reviewStatus: "confirmed" },
];
const riskyAgreement = { _id: new mongoose.Types.ObjectId(), title: "Flat 5A", jurisdiction: "Bangladesh", monthlyRentBdt: 20000, advanceRentBdt: 60000, clauses: ruleClauses, payments: [] };

test("an agreement's legal checks bring the sections they cite, once each", () => {
    // A Mongoose document works too.
    const checks = agreementLegalChecks({ toObject: () => riskyAgreement }, [ruleSource]);
    assert.deepEqual(
        checks.filter((c) => c.result === "may_conflict").map((c) => c.ruleId),
        ["advance_limit", "premium_salami", "eviction_protection"]
    );
    assert.deepEqual(agreementLegalChecks(null, [ruleSource]), []);

    // Advance and salami both cite section 10; the receipts check isn't flagged, so section 13 stays out.
    const extra = legalCheckSections(checks, [ruleSource]);
    assert.deepEqual(extra.map((s) => s.sectionId), [s10, s18]);
    assert.equal(extra[0].citation, "Act No. III of 1991");
    assert.equal(extra[0].sourceUrl, "https://example.org/prca");
    assert.equal(extra[0].version, 3);

    const own = [{ sectionId: s18, sectionNumber: "18" }, { sectionId: "other", sectionNumber: "2" }];
    assert.deepEqual(withCheckSections(own, extra).map((s) => s.sectionId), [s18, "other", s10]);
});

test("the model gets the checks with section and clause labels, masked", () => {
    const checks = agreementLegalChecks(riskyAgreement, [ruleSource]);
    const sections = withCheckSections([], legalCheckSections(checks, [ruleSource]));
    const messages = buildMessages({ question: "Is my agreement legal?", sections, agreement: riskyAgreement, legalChecks: checks });
    const context = messages.at(-1).content;
    assert.match(context, /Neve's legal rule checks on this agreement \(fixed rules, not AI\):/);
    assert.match(context, /- May conflict with the law: Advance rent of one month at most\./);
    assert.match(context, /section 10\(b\) of the Premises Rent Control Act, 1991 \(sectionId L1\)/);
    assert.match(context, /section 18 of the Premises Rent Control Act, 1991 \(sectionId L2\)/);
    assert.match(context, /Clauses: clauseId C3\./);
    // Section 23 isn't among the approved sections here, so it gets no label.
    assert.match(context, /section 23\(c\) of the Premises Rent Control Act, 1991;|section 23\(c\) of the Premises Rent Control Act, 1991\./);
    assert.match(context, /- Nothing found: A notice period for ending the tenancy\./);
    assert.doesNotMatch(context, /01712345678/);
    // The checks sit between the agreement and the sections.
    assert.ok(context.indexOf("Agreement context:") < context.indexOf("legal rule checks") && context.indexOf("legal rule checks") < context.indexOf("Approved legal-source sections"));

    const general = buildMessages({ question: "Is salami legal?", sections, agreement: null, legalChecks: checks }).at(-1).content;
    assert.doesNotMatch(general, /legal rule checks/);
    // A model citing the checks' labels gets those sections.
    const answer = normalizeAnswer({ answer: "It may conflict.", citedSectionIds: ["L1", "L2"], citedClauseIds: ["C1"], terms: [], followUpQuestions: [], coverage: "sourced", suggestProfessional: true }, { sections, agreement: riskyAgreement });
    assert.deepEqual(answer.citations.map((c) => c.sectionId), [s10, s18]);
    assert.equal(answer.grounding, "sourced");
});

test("questions about whether something is legal are recognised", () => {
    for (const q of [
        "Is my agreement legal?",
        "Is the salami clause allowed?",
        "Can my landlord ask for 3 months' advance?",
        "Does this follow the rent law?",
        "Is this enforceable",
    ]) {
        assert.equal(isLegalityQuestion(q), true, q);
    }
    for (const q of ["Who pays for repairs?", "What does 'security deposit' mean?", "When is rent due?"]) {
        assert.equal(isLegalityQuestion(q), false, q);
    }
});

test("without AI, a legality question is answered from the checks, citing their sections and clauses", () => {
    const checks = agreementLegalChecks(riskyAgreement, [ruleSource]);
    const otherHit = { legalSourceId: String(ruleSource._id), sourceKey: ruleSource.sourceKey, version: 3, title: ruleSource.title, sectionId: "s-other", sectionNumber: "21", heading: "Repairs", text: "…" };
    const sections = withCheckSections([otherHit], legalCheckSections(checks, [ruleSource]));
    const answer = legalCheckAnswer(checks, { sections, agreement: riskyAgreement, question: "Is my agreement legal?" });
    assert.equal(answer.grounding, "rules");
    assert.match(answer.content, /^AI answers aren't available right now, so this answer comes from Neve's legal rule checks/);
    assert.match(answer.content, /May conflict with the law:\n• Advance rent of one month at most: The advance is 3 months' rent.*\(Premises Rent Control Act, 1991, section 10\(b\)\)/);
    assert.match(answer.content, /• No eviction at will: /);
    assert.match(answer.content, /Can't be checked yet:\n• A signed receipt for every rent payment: No rent payments are recorded yet\./);
    assert.match(answer.content, /Nothing found: Rent increases within the standard rent; A notice period for ending the tenancy\./);
    assert.match(answer.content, /Other approved sections that matched the words in your question:\n• Premises Rent Control Act, 1991, section 21 \(Repairs\)/);
    assert.match(answer.content, /not that a court would find it illegal/);
    // "Illegal" appears only in the caveat that says the checks don't decide that.
    assert.equal(answer.content.match(/illegal/gi).length, 1);
    assert.deepEqual(answer.citations.map((c) => c.sectionId), [s10, s18, "s-other"]);
    assert.deepEqual(answer.clauseRefs.map((c) => c.heading), ["Advance", "Salami", "Termination"]);
    assert.deepEqual(answer.followUpQuestions, ["How much advance rent can a landlord ask for?", "What is salami, and can a landlord ask for it?", "When can a landlord make a tenant leave?"]);
    assert.equal(answer.suggestProfessional, true);
});

test("without AI, an agreement with nothing flagged says so and cites nothing from the checks", () => {
    const fair = { ...riskyAgreement, advanceRentBdt: 20000, clauses: [ruleClauses[3]] };
    const checks = agreementLegalChecks(fair, [ruleSource]);
    assert.deepEqual(legalCheckSections(checks, [ruleSource]), []);
    const answer = legalCheckAnswer(checks, { sections: [], agreement: fair, question: "Is my agreement legal?" });
    assert.match(answer.content, /No check found a term that may conflict with the approved rental law\./);
    assert.deepEqual(answer.citations, []);
    assert.deepEqual(answer.clauseRefs, []);
    assert.deepEqual(answer.followUpQuestions, []);
    assert.equal(answer.suggestProfessional, false);
});

test("exports name answers that came from the legal rule checks", () => {
    const text = exportConversation({
        title: "Is my agreement legal?",
        messages: [
            { role: "user", content: "Is my agreement legal?" },
            { role: "assistant", content: "AI answers aren't available right now.", grounding: "rules", citations: [] },
        ],
    });
    assert.match(text, /\[From Neve's legal rule checks \(AI unavailable\)\]/);
});


test("personal details in earlier questions are masked too", () => {
    const messages = buildMessages({
        question: "And the notice period?",
        history: [
            { role: "user", content: "My landlord is on 01712345678, may they keep my deposit?" },
            { role: "assistant", content: "Section 10 limits the advance. You gave 01712345678." },
        ],
        sections: [],
        agreement: null,
    });
    assert.equal(messages.length, 3);
    assert.doesNotMatch(JSON.stringify(messages), /01712345678/);
    assert.match(messages[0].content, /may they keep my deposit\?/);
});
