import ConditionReport from "../models/ConditionReport.js";
import MaintenanceRequest from "../models/MaintenanceRequest.js";
import TenancyAgreement from "../models/TenancyAgreement.js";
import TenancyCase from "../models/TenancyCase.js";
import TenancyEvidenceLink from "../models/TenancyEvidenceLink.js";

// Only the agreement's renter and landlord can open its cases.
export function resolveTenancyCaseAccessScope({ agreement, userId }) {
    const isAgreementParty =
        agreement &&
        [agreement.renter, agreement.landlord].some(
            (participant) => String(participant) === String(userId)
        );
    return isAgreementParty ? "manage" : null;
}

// Statements: a party sees all of their own and the other party's shared ones.
export function visibleStatements(statements = [], userId) {
    return statements.filter(
        (s) => s.visibility === "shared" || String(s.author?._id ?? s.author) === String(userId)
    );
}

// A case as one party may see it. Every response that returns a case goes
// through this, so the other party's private statements never leave the server.
export function caseForViewer(tenancyCase, userId) {
    const plain = typeof tenancyCase.toObject === "function" ? tenancyCase.toObject() : { ...tenancyCase };
    plain.statements = visibleStatements(plain.statements, userId);
    delete plain.sharedWith;
    return plain;
}

export function validateStatementInput(body, { partial = false } = {}) {
    const value = {};
    if (!partial || body?.body !== undefined) {
        if (typeof body?.body !== "string" || !body.body.trim() || body.body.trim().length > 8000) {
            return { error: "body must be text of 1 to 8000 characters." };
        }
        value.body = body.body.trim();
    }
    if (body?.title !== undefined) {
        if (typeof body.title !== "string" || body.title.length > 150) return { error: "title must be at most 150 characters." };
        value.title = body.title.trim();
    }
    if (body?.share !== undefined && body.share !== true && body.share !== false) return { error: "share must be true or false." };
    if (partial && body?.share === false) return { error: "Shared statements stay shared." };
    if (partial && !Object.keys(value).length && body?.share !== true) return { error: "Nothing to update." };
    return { value, share: body?.share === true };
}

export function validateIssueInput(body) {
    if (typeof body?.title !== "string" || !body.title.trim() || body.title.trim().length > 150) return { error: "title is required (up to 150 characters)." };
    if (body.description !== undefined && (typeof body.description !== "string" || body.description.length > 2000)) return { error: "description must be at most 2000 characters." };
    const amount = body.amountBdt ?? null;
    if (amount !== null && !(typeof amount === "number" && Number.isFinite(amount) && amount >= 0)) return { error: "amountBdt must be a positive number." };
    return { value: { title: body.title.trim(), description: (body.description ?? "").trim(), amountBdt: amount } };
}

export async function isEvidenceForAgreement(fileId, agreementId) {
    const agreement = await TenancyAgreement.exists({
        _id: agreementId,
        $or: [
            { documentFile: fileId },
            { "obligations.evidenceFile": fileId },
            { "payments.receiptFile": fileId },
        ],
    });
    if (agreement) return true;

    const [link, condition, maintenance] = await Promise.all([
        TenancyEvidenceLink.exists({ agreement: agreementId, uploadedFile: fileId }),
        ConditionReport.exists({ agreement: agreementId, "entries.photos": fileId }),
        MaintenanceRequest.exists({
            agreement: agreementId,
            $or: [
                { evidenceFiles: fileId },
                { "history.evidenceFiles": fileId },
            ],
        }),
    ]);
    return Boolean(link || condition || maintenance);
}

export async function findCaseForUser(caseId, userId) {
    const tenancyCase = await TenancyCase.findById(caseId);
    if (!tenancyCase) return null;

    const agreement = await TenancyAgreement.findOne({
        _id: tenancyCase.agreement,
        $or: [{ renter: userId }, { landlord: userId }],
    }).select("_id renter landlord");

    if (!resolveTenancyCaseAccessScope({ agreement, userId })) return null;
    return { tenancyCase, agreement };
}

const idOf = (value) => (value?._id ?? value ? String(value?._id ?? value) : null);
const nameOf = (person) => (person && typeof person === "object" ? person.displayName ?? null : null);

// A dispute case report: what one viewer may see of a case, in the order a
// mediator reads it. `tenancyCase` has authors and files populated and its
// statements already filtered with visibleStatements().
export function buildCaseReport({ tenancyCase, viewerId, agreement = null, generatedAt = new Date() }) {
    const evidence = tenancyCase.evidence ?? [];
    const issues = (tenancyCase.issues ?? []).map((issue) => ({
        title: issue.title,
        description: issue.description ?? "",
        amountBdt: issue.amountBdt ?? null,
        addedBy: nameOf(issue.addedBy),
        addedByRole: issue.addedBy?.role ?? null,
        addedAt: issue.addedAt ?? null,
    }));
    const statements = (tenancyCase.statements ?? []).map((statement) => ({
        title: statement.title ?? "",
        body: statement.body,
        authorRole: statement.authorRole,
        author: nameOf(statement.author),
        visibility: statement.visibility,
        ownPrivateDraft: statement.visibility !== "shared" && idOf(statement.author) === String(viewerId),
        sharedAt: statement.sharedAt ?? null,
        createdAt: statement.createdAt ?? null,
        edits: (statement.previousVersions ?? []).length,
    }));
    const files = evidence.map((entry) => ({
        name: entry.file?.originalName ?? "File",
        mimeType: entry.file?.mimeType ?? null,
        sizeBytes: entry.file?.sizeBytes ?? null,
        sha256: entry.file?.sha256 ?? null,
        addedAt: entry.addedAt ?? null,
        removedAt: entry.removedAt ?? null,
    }));
    const reviewEntries = (tenancyCase.reviewEntries ?? []).map((entry) => ({
        kind: entry.kind,
        body: entry.body,
        author: nameOf(entry.author),
        authorRole: entry.authorRole,
        createdAt: entry.createdAt ?? null,
    }));

    const events = [
        { at: tenancyCase.createdAt, text: "Case opened." },
        ...issues.map((issue) => ({ at: issue.addedAt, text: `Issue added: ${issue.title}${issue.addedByRole ? ` (by the ${issue.addedByRole})` : ""}.` })),
        ...files.map((file) => ({ at: file.addedAt, text: `Evidence added: ${file.name}.` })),
        ...files.filter((file) => file.removedAt).map((file) => ({ at: file.removedAt, text: `Evidence withdrawn: ${file.name}.` })),
        ...statements.filter((s) => s.sharedAt).map((s) => ({ at: s.sharedAt, text: `The ${s.authorRole} shared a statement${s.title ? `: ${s.title}` : ""}.` })),
        // Review entries are history: legal reviewers no longer exist, but older cases have their notes.
        ...reviewEntries.map((entry) => ({ at: entry.createdAt, text: `${entry.authorRole === "legal_reviewer" ? "Legal reviewer" : `The ${entry.authorRole}`} added a ${String(entry.kind).replace(/_/g, " ")}.` })),
    ]
        .filter((event) => event.at && Number.isFinite(new Date(event.at).getTime()))
        .sort((a, b) => new Date(a.at) - new Date(b.at));

    const claimed = issues.map((issue) => issue.amountBdt).filter((amount) => typeof amount === "number");
    return {
        generatedAt,
        scope: {
            caseId: idOf(tenancyCase._id),
            agreementId: idOf(tenancyCase.agreement),
            title: tenancyCase.title,
            status: tenancyCase.status,
            summary: tenancyCase.summary ?? "",
            openedBy: nameOf(tenancyCase.createdBy),
            openedByRole: tenancyCase.createdBy?.role ?? null,
            createdAt: tenancyCase.createdAt ?? null,
            viewer: "party",
        },
        agreement: agreement
            ? { title: agreement.title ?? null, propertyTitle: agreement.propertyTitle ?? null, renterName: agreement.renterName ?? null, landlordName: agreement.landlordName ?? null }
            : null,
        totals: {
            issues: issues.length,
            claimedBdt: claimed.length ? claimed.reduce((sum, amount) => sum + amount, 0) : null,
            sharedStatements: statements.filter((s) => s.visibility === "shared").length,
            evidenceFiles: files.filter((file) => !file.removedAt).length,
        },
        issues,
        statements,
        evidence: files,
        reviewEntries,
        chronology: events,
        disclaimer: "This report lists what was recorded on Neve for this case. Neve does not decide who is right, verify claims or give legal advice.",
    };
}
