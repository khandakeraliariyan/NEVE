import mongoose from "mongoose";

import { drainAgreementEvents } from "../services/hashChain.service.js";
import { defineModel } from "./defineModel.js";

const rewriteSuggestionSchema = new mongoose.Schema(
    {
        text: { type: String, required: true, maxlength: 6000 },
        rationale: { type: String, maxlength: 2000, default: "" },
        changes: { type: [String], default: [] },
        concerns: { type: [String], default: [] },
        citations: {
            type: [
                {
                    _id: false,
                    legalSource: { type: mongoose.Schema.Types.ObjectId, ref: "LegalSource", required: true },
                    sectionId: { type: mongoose.Schema.Types.ObjectId, required: true },
                    sourceKey: { type: String, maxlength: 120 },
                    version: { type: Number },
                    sectionNumber: { type: String, maxlength: 40 },
                    title: { type: String, maxlength: 300 },
                },
            ],
            default: [],
        },
        // "ai" wording comes from the AI model; "party" wording was written by
        // the renter or landlord in requestedBy.
        origin: { type: String, enum: ["ai", "party"], default: "ai" },
        model: { type: String, default: null },
        requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        // The clause's wording when this was proposed. If the clause changes
        // first, the proposal is out of date and can't be applied.
        basedOnText: { type: String, maxlength: 6000, default: "" },
        appliedAt: { type: Date, default: null },
        // Each participant's view of the suggestion. Agreeing doesn't change
        // the clause; once both agree, either of them can apply it.
        responses: {
            type: [
                {
                    _id: false,
                    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
                    response: { type: String, enum: ["agree", "dismiss"], required: true },
                    respondedAt: { type: Date, default: Date.now },
                },
            ],
            default: [],
        },
        // Assessments by the removed legal reviewer role; kept as history.
        reviewerAssessments: {
            type: [
                {
                    _id: false,
                    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
                    verdict: { type: String, enum: ["endorsed", "has_concerns"], required: true },
                    note: { type: String, trim: true, maxlength: 2000, default: "" },
                    assessedAt: { type: Date, default: Date.now },
                },
            ],
            default: [],
        },
    },
    { timestamps: true }
);

// A change to a clause that both parties agreed to. Revisions are only added,
// so the original wording is always revisions[0].previousText.
const clauseRevisionSchema = new mongoose.Schema({
    version: { type: Number, required: true, min: 2 },
    previousText: { type: String, required: true, maxlength: 6000 },
    text: { type: String, required: true, maxlength: 6000 },
    origin: { type: String, enum: ["ai", "party"], required: true },
    rationale: { type: String, maxlength: 2000, default: "" },
    suggestion: { type: mongoose.Schema.Types.ObjectId, required: true },
    proposedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvals: {
        type: [
            {
                _id: false,
                user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
                approvedAt: { type: Date, required: true },
            },
        ],
        default: [],
    },
    // The legal rules this change affected, before and after it.
    legalChecks: {
        type: [
            {
                _id: false,
                ruleId: { type: String, maxlength: 60 },
                title: { type: String, maxlength: 200 },
                before: { type: String, maxlength: 20 },
                after: { type: String, maxlength: 20 },
                provisions: { type: [String], default: [] },
            },
        ],
        default: [],
    },
    appliedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    appliedAt: { type: Date, required: true },
});

const clauseSchema = new mongoose.Schema(
    {
        heading: { type: String, trim: true, maxlength: 200, default: "" },
        category: {
            type: String,
            enum: [
                "rent",
                "deposit",
                "term",
                "notice",
                "maintenance",
                "utilities",
                "other",
            ],
            default: "other",
        },
        text: { type: String, required: true, trim: true, maxlength: 6000 },
        plainLanguageNote: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: "",
        },
        sourcePage: { type: Number, min: 1, default: null },
        // "user" clauses are typed by a participant. "ai_extracted" clauses are
        // proposals from the extraction service and stay "proposed" until a
        // participant confirms or rejects them.
        origin: {
            type: String,
            enum: ["user", "ai_extracted"],
            default: "user",
        },
        reviewStatus: {
            type: String,
            enum: ["proposed", "confirmed", "rejected"],
            default: "confirmed",
        },
        // Verbatim quote from the agreement file that the clause is based on.
        sourceText: { type: String, trim: true, maxlength: 6000, default: "" },
        // true/false only when the quote could be checked against the file's
        // text; null when the file is a PDF or image and was not machine-checked.
        sourceVerified: { type: Boolean, default: null },
        ambiguityNote: { type: String, trim: true, maxlength: 1000, default: "" },
        rewriteSuggestions: { type: [rewriteSuggestionSchema], default: [] },
        revisions: { type: [clauseRevisionSchema], default: [] },
        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        reviewedAt: { type: Date, default: null },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
    },
    { timestamps: true }
);

const extractedFactSchema = new mongoose.Schema(
    {
        value: { type: mongoose.Schema.Types.Mixed, default: null },
        sourceText: { type: String, trim: true, maxlength: 2000, default: "" },
        sourcePage: { type: Number, min: 1, default: null },
        sourceVerified: { type: Boolean, default: null },
    },
    { _id: false }
);

const extractionSchema = new mongoose.Schema(
    {
        status: {
            type: String,
            enum: ["not_run", "completed", "failed"],
            default: "not_run",
        },
        model: { type: String, default: null },
        sourceFile: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "UploadedFile",
            default: null,
        },
        requestedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        extractedAt: { type: Date, default: null },
        documentLanguage: { type: String, maxlength: 60, default: null },
        parties: {
            type: [
                new mongoose.Schema(
                    {
                        role: { type: String, maxlength: 30 },
                        name: { type: String, maxlength: 200 },
                        sourceText: { type: String, maxlength: 2000, default: "" },
                        sourceVerified: { type: Boolean, default: null },
                    },
                    { _id: false }
                ),
            ],
            default: [],
        },
        facts: {
            startAt: { type: extractedFactSchema, default: null },
            endAt: { type: extractedFactSchema, default: null },
            monthlyRentBdt: { type: extractedFactSchema, default: null },
            depositBdt: { type: extractedFactSchema, default: null },
            advanceRentBdt: { type: extractedFactSchema, default: null },
        },
        proposedObligations: {
            type: [
                new mongoose.Schema(
                    {
                        description: { type: String, maxlength: 1000 },
                        responsibleParty: {
                            type: String,
                            enum: ["renter", "landlord", "shared"],
                        },
                        dueDescription: { type: String, maxlength: 300, default: "" },
                        amountBdt: { type: Number, min: 0, default: null },
                        sourceText: { type: String, maxlength: 2000, default: "" },
                        sourcePage: { type: Number, min: 1, default: null },
                        sourceVerified: { type: Boolean, default: null },
                        // A participant turns a proposal into an obligation
                        // or dismisses it; until then it stays "pending".
                        decision: {
                            status: { type: String, enum: ["pending", "accepted", "dismissed"], default: "pending" },
                            by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
                            at: { type: Date, default: null },
                            obligation: { type: mongoose.Schema.Types.ObjectId, default: null },
                        },
                    },
                    { _id: true }
                ),
            ],
            default: [],
        },
        limitations: { type: [String], default: [] },
        failureReason: { type: String, maxlength: 500, default: null },
        usage: {
            inputTokens: { type: Number, default: null },
            outputTokens: { type: Number, default: null },
        },
        latencyMs: { type: Number, default: null },
        // How the document's text was read: per page, text or OCR, and how
        // many personal identifiers were removed before analysis.
        textSource: { type: mongoose.Schema.Types.Mixed, default: null },
        // The masked text that was analysed, page by page.
        documentText: {
            type: [
                new mongoose.Schema(
                    {
                        page: { type: Number, min: 1 },
                        text: { type: String, maxlength: 50000, default: "" },
                    },
                    { _id: false }
                ),
            ],
            default: [],
        },
    },
    { _id: false }
);

const obligationSchema = new mongoose.Schema(
    {
        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
        },
        responsibleParty: {
            type: String,
            enum: ["renter", "landlord", "shared"],
            required: true,
        },
        category: {
            type: String,
            enum: ["payment", "maintenance", "notice", "property", "other"],
            default: "other",
        },
        // "ai_extracted" obligations came from a proposal a participant accepted.
        origin: { type: String, enum: ["user", "ai_extracted"], default: "user" },
        sourceText: { type: String, maxlength: 2000, default: "" },
        sourcePage: { type: Number, min: 1, default: null },
        dueAt: { type: Date, default: null },
        // Recurring obligations move to the next due date when completed.
        recurrence: {
            frequency: { type: String, enum: ["none", "weekly", "monthly", "quarterly", "yearly"], default: "none" },
            until: { type: Date, default: null },
            // The day the series was set up with, kept while a shorter month
            // moves a due date earlier (31 Jan, 28 Feb, 31 Mar).
            dayOfMonth: { type: Number, min: 1, max: 31, default: null },
        },
        completions: {
            type: [
                {
                    _id: false,
                    dueAt: { type: Date, default: null },
                    completedAt: { type: Date, default: Date.now },
                    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
                    evidenceFile: { type: mongoose.Schema.Types.ObjectId, ref: "UploadedFile", default: null },
                    note: { type: String, maxlength: 1000, default: "" },
                },
            ],
            default: [],
        },
        amountBdt: { type: Number, min: 0, default: null },
        evidenceFile: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "UploadedFile",
            default: null,
        },
        status: {
            type: String,
            enum: ["open", "completed", "disputed"],
            default: "open",
        },
        notes: { type: String, trim: true, maxlength: 1000, default: "" },
        // The due date the "due soon" reminder was sent for.
        dueReminderFor: { type: Date, default: null },
        // The due date the "overdue" notice was sent for.
        overdueNotifiedFor: { type: Date, default: null },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
    },
    { timestamps: true }
);

const paymentSchema = new mongoose.Schema(
    {
        paymentType: {
            type: String,
            enum: ["rent", "deposit", "advance", "utilities", "fee", "other"],
            required: true,
        },
        amountBdt: { type: Number, required: true, min: 0.01 },
        paidAt: { type: Date, required: true },
        payer: {
            type: String,
            enum: ["renter", "landlord"],
            required: true,
        },
        reference: { type: String, trim: true, maxlength: 200, default: "" },
        receiptFile: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "UploadedFile",
            default: null,
        },
        status: {
            type: String,
            enum: ["recorded", "disputed"],
            default: "recorded",
        },
        recordedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
    },
    { timestamps: true }
);

const sharedUserSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        sharedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        sharedAt: { type: Date, default: Date.now },
        revokedAt: { type: Date, default: null },
    },
    { _id: false }
);

const conflictReviewDecision = {
    status: { type: String, enum: ["open", "resolved", "dismissed"], required: true },
    reason: { type: String, trim: true, maxlength: 1000, default: "" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reviewedAt: { type: Date, default: Date.now },
};

const conflictReviewSchema = new mongoose.Schema(
    {
        key: { type: String, required: true, maxlength: 300 },
        flagType: { type: String, maxlength: 80, default: "" },
        ...conflictReviewDecision,
        history: { type: [new mongoose.Schema(conflictReviewDecision, { _id: false })], default: [] },
    },
    { _id: false }
);

const auditEventSchema = new mongoose.Schema(
    {
        actor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        action: { type: String, required: true, maxlength: 80 },
        targetType: { type: String, default: "agreement", maxlength: 30 },
        targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
        createdAt: { type: Date, default: Date.now },
        // SHA-256 chain: hash covers this event and prevHash, the previous
        // event's hash. Events from before hashing have neither.
        prevHash: { type: String, default: null },
        hash: { type: String, default: null },
    },
    { _id: false }
);

// A history event saved with the change it describes, waiting to be added to
// the auditTrail hash chain.
const pendingAuditEventSchema = new mongoose.Schema({
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true, maxlength: 80 },
    targetType: { type: String, default: "agreement", maxlength: 30 },
    targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
    createdAt: { type: Date, default: Date.now },
});

const tenancyAgreementSchema = new mongoose.Schema(
    {
        property: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Property",
            required: true,
            index: true,
        },
        inquiry: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Inquiry",
            required: true,
            index: true,
        },
        renter: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        landlord: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        // The signed agreement document. Can be added later when the record
        // was started from a landlord's invitation.
        documentFile: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "UploadedFile",
            default: null,
        },
        invitation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "TenancyInvitation",
            default: null,
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
        },
        jurisdiction: {
            type: String,
            enum: ["Bangladesh"],
            default: "Bangladesh",
        },
        startAt: { type: Date, default: null },
        endAt: { type: Date, default: null },
        // The end date the "lease ending" reminder was sent for.
        leaseEndReminderFor: { type: Date, default: null },
        monthlyRentBdt: { type: Number, min: 0, default: null },
        depositBdt: { type: Number, min: 0, default: null },
        advanceRentBdt: { type: Number, min: 0, default: null },
        status: {
            type: String,
            enum: ["draft", "shared", "under_review", "disputed", "archived"],
            default: "shared",
            index: true,
        },
        clauses: { type: [clauseSchema], default: [] },
        extraction: { type: extractionSchema, default: () => ({}) },
        obligations: { type: [obligationSchema], default: [] },
        payments: { type: [paymentSchema], default: [] },
        sharedWith: { type: [sharedUserSchema], default: [] },
        auditTrail: { type: [auditEventSchema], default: [] },
        pendingAuditEvents: { type: [pendingAuditEventSchema], default: [] },
        // Participants' decisions on automated evidence flags (conflicts and
        // missing records), matched to a flag by its key when it is recomputed.
        conflictReviews: { type: [conflictReviewSchema], default: [] },
    },
    { timestamps: true }
);

tenancyAgreementSchema.index({ renter: 1, createdAt: -1 });
tenancyAgreementSchema.index({ landlord: 1, createdAt: -1 });

// appendAuditEvent (services/tenancyAgreement.service.js) adds history events
// to pendingAuditEvents, so a change and its event are stored by the same
// write. They join the hash chain here, in separate head-checked updates:
// chaining them in the save itself would let two concurrent saves fork it.
// The change is already stored, so a failure here doesn't fail the request
// (the user would retry and, say, record a payment twice). The event stays
// pending until the next change or the reminders job (finishAgreementHistory).
tenancyAgreementSchema.post("save", async function chainPendingAuditEvents() {
    if (!this.pendingAuditEvents?.length) return;
    try {
        await drainAgreementEvents(this.constructor, this._id);
    } catch (error) {
        console.error(`Agreement ${this._id} history is waiting to be recorded:`, error);
    }
});

export default defineModel("TenancyAgreement", tenancyAgreementSchema);
