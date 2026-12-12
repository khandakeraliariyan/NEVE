import mongoose from "mongoose";
import { defineModel } from "./defineModel.js";

// An identity or property-ownership verification (older records may also be
// legal-reviewer credential checks)
// that an admin reviews from private documents. Neve records the review outcome; it never decides
// verification automatically.
const verificationRequestSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        type: {
            type: String,
            enum: ["identity", "ownership", "credential"],
            required: true,
        },
        property: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Property",
            default: null,
            index: true,
        },
        documentType: {
            type: String,
            enum: [
                "national_id",
                "passport",
                "driving_licence",
                "birth_certificate",
                "title_deed",
                "mutation_record",
                "utility_bill",
                "holding_tax_receipt",
                "management_authorisation",
                "bar_enrolment_certificate",
                "practising_certificate",
                "other_credential",
                "other",
            ],
            required: true,
        },
        documents: {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: "UploadedFile" }],
            validate: {
                validator: (value) => value.length >= 1 && value.length <= 10,
                message: "Attach between 1 and 10 documents.",
            },
        },
        note: { type: String, trim: true, maxlength: 1000, default: "" },
        // Identity requests: the document number and date of birth, encrypted.
        // Cleared by the retention purge once the request has been closed for
        // VERIFICATION_DOCUMENT_RETENTION_DAYS.
        identityDetails: {
            idLast4: { type: String, default: null },
            idNumber: {
                type: {
                    _id: false,
                    cipherText: String,
                    iv: String,
                    authTag: String,
                    keyVersion: Number,
                },
                default: undefined,
                select: false,
            },
            dateOfBirth: {
                type: {
                    _id: false,
                    cipherText: String,
                    iv: String,
                    authTag: String,
                    keyVersion: Number,
                },
                default: undefined,
                select: false,
            },
        },
        // Older credential requests from the removed legal reviewer role.
        credentialDetails: {
            barEnrolmentNumber: { type: String, trim: true, maxlength: 50, default: "" },
            jurisdictions: { type: [String], default: [] },
            expertise: { type: String, trim: true, maxlength: 300, default: "" },
            qualifications: {
                type: [
                    {
                        _id: false,
                        title: { type: String, trim: true, maxlength: 150 },
                        institution: { type: String, trim: true, maxlength: 150, default: "" },
                        year: { type: Number, default: null },
                    },
                ],
                default: [],
            },
        },
        status: {
            type: String,
            enum: ["pending", "approved", "rejected", "cancelled"],
            default: "pending",
            index: true,
        },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        reviewedAt: { type: Date, default: null },
        // Shown to the requester.
        reviewNote: { type: String, trim: true, maxlength: 1000, default: "" },
    },
    { timestamps: true, versionKey: false }
);

// One open request per user, type and property.
verificationRequestSchema.index(
    { user: 1, type: 1, property: 1 },
    { unique: true, partialFilterExpression: { status: "pending" } }
);

const VerificationRequest = defineModel("VerificationRequest", verificationRequestSchema);

export default VerificationRequest;
