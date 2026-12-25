// Fills the admin area with invented, realistic SAMPLE records: people,
// paused listings, tenancies, and items waiting in the moderation,
// verification and appeal queues. Everything belongs to accounts whose
// Firebase UID starts with "seed-admin-demo-", so --remove deletes exactly
// these records. The accounts have no email address (nothing can be sent to
// them) and can't sign in. Audit logs, AI usage, security incidents and
// evaluation scores are never seeded: those pages show only real activity.
//
//   node scripts/seedAdminDemo.js --dry-run
//   node scripts/seedAdminDemo.js --confirm
//   node scripts/seedAdminDemo.js --confirm --remove
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

import AccountAppeal from "../src/server/models/AccountAppeal.js";
import CommunicationReport from "../src/server/models/CommunicationReport.js";
import Inquiry from "../src/server/models/Inquiry.js";
import InquiryMessage from "../src/server/models/InquiryMessage.js";
import ListingWarning from "../src/server/models/ListingWarning.js";
import MaintenanceRequest from "../src/server/models/MaintenanceRequest.js";
import Property from "../src/server/models/Property.js";
import PropertyClaim from "../src/server/models/PropertyClaim.js";
import PropertyReport from "../src/server/models/PropertyReport.js";
import Review from "../src/server/models/Review.js";
import ReviewReport from "../src/server/models/ReviewReport.js";
import TenancyAgreement from "../src/server/models/TenancyAgreement.js";
import User from "../src/server/models/User.js";
import VerificationRequest from "../src/server/models/VerificationRequest.js";
import ViewingRequest from "../src/server/models/ViewingRequest.js";
import { buildProperty } from "./seedListings.js";

export const UID_PREFIX = "seed-admin-demo-";
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const DAY = 24 * 60 * 60 * 1000;
const ago = (days, hours = 0) => new Date(Date.now() - days * DAY - hours * 60 * 60 * 1000);
const NO_FILE = "Sample request: no document file is attached.";

const LANDLORDS = ["Mahbub Alam", "Shirin Akter", "Kamrul Hasan", "Nasreen Jahan", "Rafiqul Islam", "Tahmina Begum", "Anwar Hossain", "Farzana Haque"];
const RENTERS = ["Sabbir Ahmed", "Nusrat Jahan", "Imran Khan", "Tasnim Rahman", "Arif Chowdhury", "Mim Akter", "Rakib Hasan", "Sadia Islam", "Tanvir Mahmud", "Farhana Yasmin", "Shakil Ahmed", "Ruma Khatun", "Nayeem Uddin", "Lamia Sultana", "Jahid Hasan", "Priya Das"];
// [title, area, city, lat, lng, beds, baths, sqft, floor, rent, service]
const HOMES = [
    ["South-facing 3-bedroom flat near Dhanmondi Lake", "Dhanmondi", "Dhaka", 23.7461, 90.3742, 3, 3, 1450, 4, 45000, 5000],
    ["2-bedroom family flat, Mirpur 10", "Mirpur", "Dhaka", 23.8069, 90.3687, 2, 2, 900, 3, 18000, 2500],
    ["Compact flat close to Uttara Sector 7 park", "Uttara", "Dhaka", 23.8687, 90.3987, 2, 2, 1050, 5, 26000, 3500],
    ["3-bedroom flat with generator, Bashundhara Block D", "Bashundhara", "Dhaka", 23.8191, 90.4343, 3, 3, 1600, 6, 42000, 6000],
    ["Quiet 2-bedroom flat, Mohammadpur", "Mohammadpur", "Dhaka", 23.7658, 90.3584, 2, 2, 850, 2, 20000, 2000],
    ["Furnished flat for a small family, Banani", "Banani", "Dhaka", 23.7937, 90.4066, 2, 2, 1200, 7, 65000, 8000],
    ["Budget 1-bedroom flat, Badda", "Badda", "Dhaka", 23.7805, 90.4267, 1, 1, 520, 3, 12000, 1000],
    ["4-bedroom duplex, Khulshi", "Khulshi", "Chattogram", 22.3629, 91.8067, 4, 4, 2400, 2, 60000, 7000],
    ["2-bedroom flat near GEC Circle", "GEC", "Chattogram", 22.3591, 91.8217, 2, 2, 950, 4, 22000, 2500],
    ["Airy 3-bedroom flat, Zindabazar", "Zindabazar", "Sylhet", 24.8949, 91.8687, 3, 2, 1300, 3, 24000, 2000],
    ["Family flat with parking, Lalmatia", "Lalmatia", "Dhaka", 23.7552, 90.3687, 3, 3, 1500, 5, 40000, 5000],
    ["2-bedroom flat near Farmgate", "Farmgate", "Dhaka", 23.7577, 90.3897, 2, 1, 780, 6, 19000, 1500],
];

export function buildAdminDemo() {
    const user = (name, role, i, extra = {}) =>
        new User({
            firebaseUid: `${UID_PREFIX}${role}-${i + 1}`,
            email: null,
            displayName: name,
            role,
            profile: { bio: "Sample account for demonstrations." },
            notificationPreferences: { email: false },
            createdAt: ago(75 - i * 4 - (role === "renter" ? 5 : 0), i),
            ...extra,
        });
    const identity = (status, days) => ({ verification: { identity: { status, verifiedAt: status === "verified" ? ago(days) : null } } });
    const landlords = LANDLORDS.map((name, i) => user(name, "landlord", i, i === 6 ? { isActive: false, suspension: { reason: "Several listings asked for payment before a viewing.", suspendedAt: ago(9) } } : i < 4 ? identity("verified", 40 - i * 5) : i === 4 ? identity("pending") : {}));
    const renters = RENTERS.map((name, i) => user(name, "renter", i, i === 14 ? { isActive: false, suspension: { reason: "Repeated abusive messages to landlords.", suspendedAt: ago(6) } } : i < 5 ? identity("verified", 30 - i * 3) : [5, 6, 7].includes(i) ? identity("pending") : i === 8 ? identity("rejected") : {}));
    const [L, R] = [landlords, renters];

    const properties = HOMES.map(([title, area, city, lat, lng, bed, bath, sqft, floor, rent, service], i) => {
        const doc = buildProperty(
            { title, area, city, ll: [lat, lng], bed, bath, sqft, floor, rent, service, maint: 0, utils: [], amenities: [], type: "apartment", furn: title.startsWith("Furnished") ? "furnished" : "unfurnished", desc: `${title}. ${bed} bedroom${bed > 1 ? "s" : ""} and ${bath} bathroom${bath > 1 ? "s" : ""} on floor ${floor}, about ${sqft} sq ft. Sample listing for demonstrations.` },
            L[i % L.length]._id,
            i
        );
        doc.status = "paused"; // never shown in public search
        doc.createdAt = ago(60 - i * 4);
        return doc;
    });
    const P = properties;
    const owner = (i) => P[i].landlord;

    const QUESTIONS = ["Is the flat still available from next month? We are a family of three.", "Can the advance be limited to one month's rent?", "Is gas supplied by line or by cylinder?", "Could I visit on Friday afternoon?", "Is parking included in the rent?", "Is the service charge fixed for the year?"];
    const inquiries = P.map((p, i) => new Inquiry({ property: p._id, renter: R[i]._id, landlord: p.landlord, message: QUESTIONS[i % QUESTIONS.length], status: i < 9 ? "accepted" : "responded", landlordResponse: "Thank you for your message. Yes, please suggest a time to talk.", respondedAt: ago(48 - i * 3), firstLandlordReplyAt: ago(48 - i * 3), createdAt: ago(49 - i * 3) }));

    const clause = (category, heading, text, by) => ({ category, heading, text, origin: "user", reviewStatus: "confirmed", createdBy: by, updatedBy: by });
    const STATUSES = ["shared", "shared", "shared", "under_review", "shared", "disputed", "under_review", "archived", "draft"];
    const agreements = STATUSES.map((status, i) => {
        const rent = HOMES[i][9];
        const money = `Tk ${rent.toLocaleString("en-US")}`;
        const by = owner(i);
        const start = new Date(Date.UTC(2026, status === "archived" ? 0 : 6 + (i % 5), 1));
        const months = status === "archived" ? 6 : 12;
        return new TenancyAgreement({
            property: P[i]._id, inquiry: inquiries[i]._id, renter: R[i]._id, landlord: by, createdBy: by,
            title: `${HOMES[i][1]} flat tenancy`, jurisdiction: "Bangladesh", status,
            startAt: start, endAt: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 0)),
            monthlyRentBdt: rent, advanceRentBdt: i === 5 ? rent * 3 : rent, depositBdt: 0,
            clauses: [
                clause("rent", "Rent", `The tenant shall pay a monthly rent of ${money} by the 5th day of each month.${i === 3 ? " The landlord may increase the rent at any time." : ""}`, by),
                clause("deposit", "Advance", i === 5 ? "The tenant has paid three months' rent as advance." : "The tenant has paid one month's rent as advance, to be adjusted against the last month.", by),
                clause("maintenance", "Repairs", "The landlord is responsible for structural repairs and plumbing. The tenant repairs damage they cause.", by),
                clause("notice", "Ending the tenancy", i === 6 ? "The landlord may ask the tenant to vacate at any time." : "Either party may end this agreement by giving two months' written notice.", by),
            ],
            payments: status === "draft" ? [] : [0, 1, 2].map((m) => ({ paymentType: "rent", amountBdt: rent, paidAt: new Date(Math.min(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + m, 4), Date.now() - DAY)), payer: "renter", recordedBy: R[i]._id })),
            createdAt: ago(44 - i * 4),
        });
    });

    const repair = (i, title, description, location, category, priority, status, days) => new MaintenanceRequest({ agreement: agreements[i]._id, property: P[i]._id, title, description, location, category, priority, status, submittedBy: R[i]._id, completedAt: status === "completed" ? ago(days - 3) : null, history: [{ actor: R[i]._id, status: "submitted", message: "Reported the problem.", createdAt: ago(days) }], createdAt: ago(days) });
    const maintenance = [
        repair(0, "Kitchen tap is leaking", "The kitchen tap drips all day, even when it is fully closed.", "Kitchen", "plumbing", "normal", "completed", 25),
        repair(1, "Power trips when the water pump starts", "The main breaker trips most evenings when the pump runs.", "Main panel", "electrical", "high", "in_progress", 8),
        repair(2, "Bathroom door lock is stuck", "The lock jams and the door can't be opened from inside.", "Bathroom", "structure", "urgent", "acknowledged", 3),
        repair(5, "Damp patch on the bedroom wall", "A damp patch has spread since the rain in October. We disagree about who should pay.", "Bedroom", "structure", "high", "disputed", 18),
    ];

    const viewings = [9, 10, 11].map((i, n) => new ViewingRequest({ property: P[i]._id, renter: R[i]._id, landlord: owner(i), requestedDate: ago(12 - n * 3), status: ["completed", "completed", "declined"][n], completedAt: n < 2 ? ago(12 - n * 3) : null, message: "I would like to see the flat, please.", createdAt: ago(16 - n * 3) }));

    const say = (i, from, body, days) => new InquiryMessage({ inquiry: inquiries[i]._id, sender: from === "renter" ? R[i]._id : owner(i), recipient: from === "renter" ? owner(i) : R[i]._id, body, readAt: ago(days, -1), createdAt: ago(days) });
    const messages = [
        say(0, "renter", "Thank you. Could you share the service charge details?", 40),
        say(0, "landlord", "It is Tk 5,000 a month and covers the lift, guard and generator.", 39),
        say(6, "landlord", "Send Tk 10,000 by mobile banking today and I will hold the flat. No visit is needed.", 10),
        say(9, "landlord", "Many people want this flat. Pay the full advance now or I will give it to someone else.", 5),
        say(11, "landlord", "Visit my other page for cheaper flats and special offers.", 2),
        say(4, "renter", "Is there a separate meter for electricity?", 28),
        say(4, "landlord", "Yes, each flat has its own prepaid meter.", 28),
    ];
    const messageReport = (m, i, reason, details, status, days) => new CommunicationReport({ inquiry: messages[m].inquiry, message: messages[m]._id, reporter: R[i]._id, reportedUser: owner(i), reason, details, status, createdAt: ago(days) });
    const communicationReports = [
        messageReport(2, 6, "off_platform_payment", "They asked for money before I had seen the flat.", "in_review", 9),
        messageReport(3, 9, "scam_or_fraud", "They are pressing me to pay the advance without an agreement.", "pending", 4),
        messageReport(4, 11, "spam", "This has nothing to do with my question.", "pending", 1),
    ];

    const listingReport = (p, r, reason, details, status, days, reviewNote = "") => new PropertyReport({ property: P[p]._id, reporter: R[r]._id, reason, details, status, reviewNote, createdAt: ago(days) });
    const propertyReports = [
        listingReport(6, 12, "suspicious_payment", "The owner asked for Tk 10,000 before a visit.", "in_review", 8),
        listingReport(5, 10, "misleading_photos", "The photos show a newer kitchen than the one I saw.", "pending", 6),
        listingReport(11, 13, "unavailable_property", "I called and the flat was let two weeks ago.", "pending", 4),
        listingReport(1, 15, "inaccurate_details", "The listing says two bathrooms, but one is shared with the next flat.", "pending", 2),
        listingReport(2, 9, "duplicate_listing", "The same flat is listed twice with different rents.", "pending", 1),
        listingReport(8, 3, "inaccurate_details", "The floor number was wrong.", "resolved", 22, "The landlord corrected the floor number."),
        listingReport(3, 7, "other", "The landlord was slow to reply.", "dismissed", 19, "A slow reply isn't a listing problem."),
    ];

    const claim = (p, claimType, statement, claimedValue, days, status = "unreviewed", reviewNote = "") => new PropertyClaim({ property: P[p]._id, claimType, statement, claimedValue, source: "landlord", status, reviewNote, createdBy: owner(p), createdAt: ago(days) });
    const claims = [
        claim(0, "amenity", "The building has a generator that covers the lift and one light in each room.", "generator", 12),
        claim(3, "bedrooms", "All three bedrooms have a window.", 3, 7),
        claim(7, "ownership", "I am the registered owner of this duplex.", null, 5),
        claim(10, "amenity", "One covered parking space is included in the rent.", "parking", 3),
        claim(8, "rent", "The rent includes water.", 22000, 21, "supported", "The water bill is in the landlord's name."),
    ];

    const warning = (p, type, severity, message, days, extra = {}) => new ListingWarning({ property: P[p]._id, type, severity, message, createdAt: ago(days), ...extra });
    const warnings = [
        warning(6, "unusual_rent", "medium", "The rent is well below similar flats in Badda.", 11),
        warning(1, "bedroom_mismatch", "medium", "The description and the listing give different bathroom counts.", 6),
        warning(5, "repeated_images", "high", "Two photos also appear on another listing.", 5, { appeal: { status: "pending", text: "Both flats are in my building and share the same entrance, so I used the same photo.", submittedBy: owner(5), submittedAt: ago(3) } }),
    ];

    const review = (p, r, rating, comment, days) => new Review({ property: P[p]._id, renter: R[r]._id, rating, comment, createdAt: ago(days) });
    const reviews = [
        review(0, 0, 5, "Clear agreement and quick repairs. The area is quiet at night.", 14),
        review(1, 1, 3, "Good location, but the power trips often and repairs take time.", 9),
        review(4, 4, 4, "The landlord explained every charge before we signed.", 11),
        review(5, 5, 1, "The landlord kept three months' advance and will not repair the damp wall.", 7),
        review(7, 7, 2, "Call this number for better flats at half the price.", 4),
    ];
    const reviewReports = [
        new ReviewReport({ review: reviews[3]._id, reporter: owner(5), reason: "fake", details: "This is one side of an open dispute.", createdAt: ago(6) }),
        new ReviewReport({ review: reviews[4]._id, reporter: owner(7), reason: "spam", details: "This is an advertisement, not a review.", createdAt: ago(3) }),
    ];

    const check = (person, type, documentType, status, days, property = null, reviewNote = "") => new VerificationRequest({ user: person._id, type, property, documentType, documents: [new mongoose.Types.ObjectId()], note: NO_FILE, status, reviewNote, reviewedAt: status === "pending" ? null : ago(days - 1), createdAt: ago(days) });
    const verifications = [
        check(L[4], "identity", "national_id", "pending", 5),
        check(R[5], "identity", "national_id", "pending", 4),
        check(R[6], "identity", "passport", "pending", 2),
        check(R[7], "identity", "driving_licence", "pending", 1),
        check(L[7], "ownership", "holding_tax_receipt", "pending", 5, P[7]._id),
        check(L[2], "ownership", "utility_bill", "pending", 3, P[10]._id),
        check(L[0], "ownership", "title_deed", "approved", 24, P[0]._id),
        check(R[2], "identity", "national_id", "approved", 25),
        check(R[8], "identity", "national_id", "rejected", 13, null, "The photo of the document is too blurred to read."),
    ];

    const appeals = [
        new AccountAppeal({ user: L[6]._id, type: "account_suspension", message: "The payment request came from a broker using my name. I have stopped working with them and can show our messages.", suspensionReason: L[6].suspension.reason, createdAt: ago(7) }),
        new AccountAppeal({ user: R[14]._id, type: "account_suspension", message: "I was upset about losing an advance payment and wrote badly. I apologise and will keep my messages polite.", suspensionReason: R[14].suspension.reason, createdAt: ago(4) }),
        new AccountAppeal({ user: R[8]._id, type: "verification_decision", verificationRequest: verifications[8]._id, message: "My ID card is old and the print has faded. Can I send my passport instead?", createdAt: ago(10) }),
    ];
    return { landlords, renters, properties, inquiries, agreements, maintenance, viewings, messages, communicationReports, propertyReports, claims, warnings, reviews, reviewReports, verifications, appeals };
}

async function removeDemo() {
    const ids = (await User.find({ firebaseUid: new RegExp(`^${UID_PREFIX}`) }).select("_id")).map((u) => u._id);
    if (!ids.length) return console.log("No sample admin records to remove.");
    const homes = (await Property.find({ landlord: { $in: ids } }, null, { includeDeleted: true }).select("_id")).map((p) => p._id);
    const reviews = (await Review.find({ property: { $in: homes } }).select("_id")).map((r) => r._id);
    const inquiries = (await Inquiry.find({ property: { $in: homes } }).select("_id")).map((r) => r._id);
    await ReviewReport.deleteMany({ review: { $in: reviews } });
    await CommunicationReport.deleteMany({ inquiry: { $in: inquiries } });
    await InquiryMessage.deleteMany({ inquiry: { $in: inquiries } });
    for (const Model of [Review, PropertyReport, PropertyClaim, ListingWarning, MaintenanceRequest, ViewingRequest, TenancyAgreement, Inquiry]) await Model.deleteMany({ property: { $in: homes } });
    await VerificationRequest.deleteMany({ user: { $in: ids } });
    await AccountAppeal.deleteMany({ user: { $in: ids } });
    await Property.deleteMany({ _id: { $in: homes } }, { includeDeleted: true });
    await User.deleteMany({ _id: { $in: ids } });
    console.log(`Removed ${ids.length} sample accounts, ${homes.length} sample listings and their records.`);
}

async function main() {
    const groups = flag("remove") ? {} : buildAdminDemo();
    for (const [name, docs] of Object.entries(groups)) {
        for (const doc of docs) await doc.validate().catch((error) => { throw new Error(`${name}: ${error.message}`); });
        console.log(`✓ ${name}: ${docs.length} valid`);
    }
    if (flag("dry-run") || !flag("confirm")) return console.log("Nothing was written. Add --confirm to write.");
    const { connectDatabase } = await import("../src/server/config/database.js");
    await connectDatabase();
    try {
        if (flag("remove")) return await removeDemo();
        if (await User.exists({ firebaseUid: new RegExp(`^${UID_PREFIX}`) })) throw new Error("The sample records already exist. Remove them first with --confirm --remove.");
        try {
            for (const docs of Object.values(groups)) await docs[0].constructor.insertMany(docs);
        } catch (error) {
            await removeDemo();
            throw error;
        }
        console.log("Sample admin records added.");
    } finally {
        await mongoose.disconnect();
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        console.error(error.message ?? error);
        process.exit(1);
    });
}
