// One-off migration for the removal of the legal reviewer role.
//
//   npm run remove-legal-reviewers              (preview: counts only)
//   npm run remove-legal-reviewers -- --confirm (writes the changes)
//
// It:
// - turns every legal_reviewer account into a renter account;
// - cancels their pending credential verification requests;
// - ends any reviewer access still recorded on agreements and dispute cases;
// - clears reviewer assignments on legal sources;
// - removes the role and the reviewer-only switches from platform settings.
//
// Older review notes, rewrite assessments and case review entries are kept
// as history. Safe to run more than once.
import mongoose from "mongoose";

const confirm = process.argv.includes("--confirm");

async function main() {
    const [
        { connectDatabase },
        { default: User },
        { default: VerificationRequest },
        { default: TenancyAgreement },
        { default: TenancyCase },
        { default: LegalSource },
        { default: PlatformSetting },
    ] = await Promise.all([
        import("../src/server/config/database.js"),
        import("../src/server/models/User.js"),
        import("../src/server/models/VerificationRequest.js"),
        import("../src/server/models/TenancyAgreement.js"),
        import("../src/server/models/TenancyCase.js"),
        import("../src/server/models/LegalSource.js"),
        import("../src/server/models/PlatformSetting.js"),
    ]);
    await connectDatabase();
    try {
        // Raw collections: the models no longer accept the old role value.
        const users = User.collection;
        const reviewers = await users.find({ role: "legal_reviewer" }).project({ _id: 1, email: 1 }).toArray();
        const reviewerIds = reviewers.map((user) => user._id);
        const activeShare = { sharedWith: { $elemMatch: { revokedAt: null } } };
        const counts = {
            reviewerAccounts: reviewers.length,
            pendingCredentialRequests: await VerificationRequest.collection.countDocuments({ type: "credential", status: "pending" }),
            agreementsWithReviewerAccess: await TenancyAgreement.collection.countDocuments(activeShare),
            casesWithReviewerAccess: await TenancyCase.collection.countDocuments(activeShare),
            legalSourcesWithAssignment: await LegalSource.collection.countDocuments({ assignedReviewer: { $exists: true } }),
        };
        console.table(counts);
        for (const user of reviewers) console.log(`- ${user.email} becomes a renter`);

        if (!confirm) {
            console.log("Preview only. Add --confirm to write these changes.");
            return;
        }

        const now = new Date();
        const results = {
            accountsChanged: (await users.updateMany(
                { _id: { $in: reviewerIds }, role: "legal_reviewer" },
                { $set: { role: "renter", updatedAt: now } }
            )).modifiedCount,
            credentialRequestsCancelled: (await VerificationRequest.collection.updateMany(
                { type: "credential", status: "pending" },
                { $set: { status: "cancelled", reviewNote: "Cancelled because Neve no longer has legal reviewer accounts.", updatedAt: now } }
            )).modifiedCount,
            agreementAccessEnded: (await TenancyAgreement.collection.updateMany(
                activeShare,
                { $set: { "sharedWith.$[share].revokedAt": now } },
                { arrayFilters: [{ "share.revokedAt": null }] }
            )).modifiedCount,
            caseAccessEnded: (await TenancyCase.collection.updateMany(
                activeShare,
                { $set: { "sharedWith.$[share].revokedAt": now } },
                { arrayFilters: [{ "share.revokedAt": null }] }
            )).modifiedCount,
            legalSourceAssignmentsCleared: (await LegalSource.collection.updateMany(
                { assignedReviewer: { $exists: true } },
                { $unset: { assignedReviewer: "" } }
            )).modifiedCount,
            settingsUpdated: (await PlatformSetting.collection.updateMany(
                {},
                {
                    $pull: { "rolePermissions.copilotRoles": "legal_reviewer" },
                    $unset: {
                        "rolePermissions.reviewersCanDraftSources": "",
                        "rolePermissions.reviewersCanSeeAiEvaluations": "",
                    },
                }
            )).modifiedCount,
        };
        console.table(results);
        console.log("Done. Former reviewers now sign in as renters.");
    } finally {
        await mongoose.disconnect();
    }
}

main().catch((error) => {
    console.error(error.message ?? error);
    process.exit(1);
});
