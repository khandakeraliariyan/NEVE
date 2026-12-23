import { AGREEMENT_AUDIT_LIMIT, appendChainedAgreementEvent } from "./hashChain.service.js";
import mongoose from "mongoose";
import TenancyAgreement from "../models/TenancyAgreement.js";
import ConditionReport from "../models/ConditionReport.js";
import MaintenanceRequest from "../models/MaintenanceRequest.js";
import TenancyEvidenceLink from "../models/TenancyEvidenceLink.js";
import TenancyDocument from "../models/TenancyDocument.js";

export function isAgreementParticipant(agreement, userId) {
    const id = String(userId);
    return (
        String(agreement.renter) === id ||
        String(agreement.landlord) === id
    );
}

// Only the agreement's renter and landlord may manage it. A third (role)
// argument some callers still pass is ignored.
export function canManageAgreement(agreement, userId) {
    const id = String(userId);
    return (
        String(agreement.renter) === id ||
        String(agreement.landlord) === id
    );
}

// Only the renter and landlord can open an agreement. The role argument some
// callers pass is ignored.
export async function findAccessibleAgreement(agreementId, userId) {
    return TenancyAgreement.findOne({
        _id: agreementId,
        $or: [
            { renter: userId },
            { landlord: userId },
        ],
    });
}

export const PAYMENT_STATUSES = ["recorded", "disputed"];

// What a payment update may change: its status, and a receipt for a payment
// that has none. A receipt already attached is evidence, so it is never
// replaced.
export function validatePaymentUpdate(body, payment) {
    const value = {};
    const input = body ?? {};
    if (input.status !== undefined) {
        if (!PAYMENT_STATUSES.includes(input.status)) return { error: "Payment status must be recorded or disputed." };
        value.status = input.status;
    }
    if (input.receiptFileId !== undefined) {
        if (typeof input.receiptFileId !== "string" || !mongoose.isValidObjectId(input.receiptFileId)) return { error: "receiptFileId must be an uploaded file ID." };
        if (payment?.receiptFile) return { error: "This payment already has a receipt attached.", status: 409 };
        value.receiptFileId = input.receiptFileId;
    }
    if (!Object.keys(value).length) return { error: "Send a status or a receiptFileId." };
    return { value };
}

export async function findParticipantAgreement(agreementId, userId) {
    return TenancyAgreement.findOne({
        _id: agreementId,
        $or: [{ renter: userId }, { landlord: userId }],
    });
}

// Records a change in the agreement's hash-linked history. On a stored
// agreement the event is stored by the same save as the change, then chained
// onto whatever the stored history ends with (TenancyAgreement's post-save
// hook), so concurrent saves can't fork the chain. A plain object (as in tests) gets the event appended in memory.
// Use it for changes only: views and downloads belong in the access log
// (recordSensitiveAccess), or they would crowd real events out of the trail.
export function appendAuditEvent(
    agreement,
    actor,
    action,
    targetType = "agreement",
    targetId = null
) {
    const event = {
        actor,
        action,
        targetType,
        targetId:
            targetId && mongoose.isValidObjectId(targetId) ? targetId : null,
        createdAt: new Date(),
    };

    if (agreement instanceof mongoose.Document) {
        agreement.pendingAuditEvents.push(event);
        return;
    }

    appendChainedAgreementEvent(agreement, event);
    if (agreement.auditTrail.length > AGREEMENT_AUDIT_LIMIT) {
        agreement.auditTrail.splice(0, agreement.auditTrail.length - AGREEMENT_AUDIT_LIMIT);
    }
}

export async function findAgreementForEvidenceFile(
    fileId,
    userId,
    userRole
) {
    const agreement = await TenancyAgreement.findOne({
        $and: [
            {
                $or: [
                    { documentFile: fileId },
                    { "obligations.evidenceFile": fileId },
                    { "payments.receiptFile": fileId },
                ],
            },
            {
                $or: [
                    { renter: userId },
                    { landlord: userId },
                ],
            },
        ],
    });

    if (agreement) {
        return agreement;
    }

    const link = await TenancyEvidenceLink.findOne({
        uploadedFile: fileId,
    }).select("agreement");

    if (link) {
        const agreement = await findAccessibleAgreement(
            link.agreement,
            userId,
            userRole
        );
        if (agreement) return agreement;
    }

    const conditionReport = await ConditionReport.findOne({
        "entries.photos": fileId,
    }).select("agreement");
    if (conditionReport) {
        const agreement = await findAccessibleAgreement(
            conditionReport.agreement,
            userId,
            userRole
        );
        if (agreement) return agreement;
    }

    const vaultDocument = await TenancyDocument.findOne({ "versions.file": fileId }).select("agreement owner visibility");
    if (vaultDocument) {
        if (vaultDocument.visibility !== "shared" && String(vaultDocument.owner) !== String(userId)) return null;
        const agreement = await findAccessibleAgreement(vaultDocument.agreement, userId, userRole);
        if (agreement) return agreement;
    }

    const maintenanceRequest = await MaintenanceRequest.findOne({
        $or: [
            { evidenceFiles: fileId },
            { "history.evidenceFiles": fileId },
        ],
    }).select("agreement");
    return maintenanceRequest
        ? findAccessibleAgreement(
            maintenanceRequest.agreement,
            userId,
            userRole
        )
        : null;
}
