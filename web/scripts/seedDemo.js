// Seeds one invented tenancy dispute for demonstrations: a listing, an
// agreement with clauses, obligations and payments, a disputed maintenance
// request and a move-in condition record. The titles read like real ones, so the
// listing's description says it is a sample, and the agreement's audit trail
// starts with "demo_scenario_seeded", which is how --reset finds it.
//
// The agreement is built to show each JusticeSphere challenge: three months'
// advance, a salami clause, rent raised at the landlord's discretion, an
// eviction-at-will clause and rent paid without receipts (legal checks in
// ComplianceOS, ContractMind, Risk Sentinel and Legal Copilot), plus a
// disputed leak and conflicting payment records (evidence graph).
//
//   npm run seed-demo -- --dry-run
//   npm run seed-demo -- --renter renter@example.com --landlord landlord@example.com --confirm
//   npm run seed-demo -- --renter ... --landlord ... --confirm --reset   (replace an earlier demo)
//
// The renter and landlord must already have Neve accounts (they sign in with
// Firebase, so the script can't create them). No files are created: the demo
// shows "no photo attached" flags until someone uploads a photo live.
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

import ConditionReport from "../src/server/models/ConditionReport.js";
import ContractRiskAnalysis from "../src/server/models/ContractRiskAnalysis.js";
import Inquiry from "../src/server/models/Inquiry.js";
import MaintenanceRequest from "../src/server/models/MaintenanceRequest.js";
import Property from "../src/server/models/Property.js";
import TenancyAgreement from "../src/server/models/TenancyAgreement.js";
import User from "../src/server/models/User.js";
import { appendAuditEvent } from "../src/server/services/tenancyAgreement.service.js";

const SEEDED = "demo_scenario_seeded";
// Find a seeded agreement and its listing, whatever their titles say.
export const DEMO_AGREEMENT = { "auditTrail.action": SEEDED };
export const DEMO_LISTING = { description: { $regex: "Neve demonstration" } };
const args = process.argv.slice(2);
const valueOf = (name) => {
    const index = args.indexOf(`--${name}`);
    return index === -1 ? undefined : args[index + 1]?.trim().toLowerCase();
};
const day = (value) => new Date(`${value}T00:00:00.000Z`);

// Builds the scenario's documents (unsaved) for the given user IDs.
export function buildDemoScenario({ renterId, landlordId }) {
    const property = new Property({
        landlord: landlordId,
        title: "2-bedroom flat, Road 12, Dhanmondi",
        description: "Bright flat on the third floor with a balcony, a short walk from Dhanmondi Lake. Suits a small family. This is a sample listing for a Neve demonstration, not a real property.",
        propertyType: "apartment",
        address: { area: "Dhanmondi", city: "Dhaka" },
        bedrooms: 2,
        bathrooms: 2,
        areaSqft: 1150,
        floor: 3,
        furnishing: "unfurnished",
        amenities: ["Lift", "Generator backup", "Gas line", "24/7 security"],
        pricing: { monthlyRent: 22000, securityDeposit: 44000, advanceRent: null },
        status: "paused",
    });
    const inquiry = new Inquiry({
        property: property._id,
        renter: renterId,
        landlord: landlordId,
        message: "Hello, we are a family of three looking for a 2-bedroom flat in Dhanmondi from 1 October. Is yours still available?",
        status: "accepted",
    });
    const clause = (category, heading, text) => ({ category, heading, text, origin: "user", reviewStatus: "confirmed", createdBy: landlordId, updatedBy: landlordId });
    // Marked as already reminded, so the demo never sends a reminder.
    const obligation = (createdBy, responsibleParty, category, description, { dueAt = null, ...rest } = {}) => ({ responsibleParty, category, description, dueAt, dueReminderFor: dueAt, overdueNotifiedFor: dueAt, createdBy, updatedBy: createdBy, ...rest });
    const agreement = new TenancyAgreement({
        property: property._id,
        inquiry: inquiry._id,
        renter: renterId,
        landlord: landlordId,
        createdBy: landlordId,
        title: "Dhanmondi flat rental agreement",
        jurisdiction: "Bangladesh",
        status: "shared",
        startAt: day("2026-10-01"),
        endAt: day("2027-09-30"),
        monthlyRentBdt: 25000,
        depositBdt: 50000,
        advanceRentBdt: 75000,
        clauses: [
            clause("term", "Term", "This tenancy runs from 1 October 2026 to 30 September 2027."),
            clause("rent", "Rent", "The tenant shall pay a monthly rent of Tk 25,000 by the 5th day of each month by bank transfer. The landlord may increase the rent at any time at the landlord's discretion."),
            clause("deposit", "Advance", "The tenant has paid three months' rent, Tk 75,000, as advance, to be adjusted against the last three months of the tenancy."),
            clause("other", "Salami", "The tenant shall also pay a salami of Tk 30,000 at signing, which is not refundable."),
            clause("deposit", "Security deposit", "The tenant has paid a security deposit of Tk 50,000. The landlord may deduct any amount for damage from the deposit."),
            clause("maintenance", "Repairs", "The landlord is responsible for structural repairs and plumbing. Minor repairs are the tenant's responsibility."),
            clause("notice", "Ending the tenancy", "Either party may end this agreement by giving two months' written notice."),
            clause("term", "Vacating the flat", "The landlord may ask the tenant to vacate the flat at any time at the landlord's sole discretion."),
        ],
        obligations: [
            obligation(landlordId, "renter", "payment", "Pay the monthly rent of Tk 25,000 by bank transfer.", { dueAt: day("2027-01-05"), amountBdt: 25000, recurrence: { frequency: "monthly", until: day("2027-09-30"), dayOfMonth: 5 } }),
            obligation(renterId, "landlord", "maintenance", "Have a plumber inspect the leak above the bathroom ceiling.", { dueAt: day("2026-12-31") }),
            obligation(landlordId, "shared", "notice", "Give two months' written notice before ending the tenancy."),
        ],
        payments: [
            { paymentType: "deposit", amountBdt: 50000, paidAt: day("2026-09-28"), payer: "renter", recordedBy: renterId },
            { paymentType: "advance", amountBdt: 75000, paidAt: day("2026-09-28"), payer: "renter", recordedBy: renterId },
            { paymentType: "rent", amountBdt: 25000, paidAt: day("2026-10-04"), payer: "renter", recordedBy: renterId },
            { paymentType: "rent", amountBdt: 25000, paidAt: day("2026-11-05"), payer: "renter", recordedBy: renterId },
            { paymentType: "rent", amountBdt: 25000, paidAt: day("2026-12-05"), payer: "renter", recordedBy: renterId },
            { paymentType: "rent", amountBdt: 20000, paidAt: day("2026-12-05"), payer: "renter", recordedBy: landlordId },
        ],
    });
    // Wording the renter has proposed and agreed to, waiting for the landlord:
    // the landlord agrees and applies it live, and the legal check then passes.
    const vacating = agreement.clauses.find((c) => c.heading === "Vacating the flat");
    vacating.rewriteSuggestions.push({
        text: "The landlord may ask the tenant to vacate the flat only for a reason allowed by section 18 of the Premises Rent Control Act, 1991, and by giving two months' written notice that states the reason.",
        rationale: "The current wording lets the tenancy end at any time without a reason. This keeps the landlord's right to ask, with a reason and notice.",
        origin: "party",
        basedOnText: vacating.text,
        requestedBy: renterId,
        responses: [{ user: renterId, response: "agree" }],
    });
    appendAuditEvent(agreement, landlordId, SEEDED);
    const leak = new MaintenanceRequest({
        agreement: agreement._id,
        property: property._id,
        title: "Water leak from the bathroom ceiling",
        description: "Water has been dripping from the bathroom ceiling since 10 December. The stain is spreading and the light fitting is wet.",
        location: "Bathroom",
        category: "plumbing",
        priority: "high",
        status: "disputed",
        submittedBy: renterId,
        createdAt: day("2026-12-10"),
        history: [
            { actor: renterId, status: "submitted", message: "Reported the leak. Photos to follow.", createdAt: day("2026-12-10") },
            { actor: landlordId, status: "disputed", responsibility: "renter", message: "The leak was caused by misuse of the bathroom, so the tenant should pay for it.", createdAt: day("2026-12-12") },
            { actor: renterId, responsibility: "landlord", message: "The pipe above the ceiling is old; the leak started without any use of the bathroom.", createdAt: day("2026-12-13") },
        ],
    });
    const moveIn = new ConditionReport({
        agreement: agreement._id,
        property: property._id,
        stage: "move_in",
        createdBy: renterId,
        entries: [
            { recordKey: "room:bathroom:ceiling", kind: "room_condition", room: "Bathroom", item: "Ceiling", condition: "good", notes: "No stains or damp at move-in.", recordedBy: renterId, recordedAt: day("2026-10-01") },
            { recordKey: "meter:electricity", kind: "meter_reading", meterType: "electricity", reading: 5400, unit: "kWh", recordedBy: renterId, recordedAt: day("2026-10-01") },
        ],
    });
    return { property, inquiry, agreement, leak, moveIn };
}

async function removeEarlierDemo(renterId, landlordId) {
    const agreements = await TenancyAgreement.find({ renter: renterId, landlord: landlordId, ...DEMO_AGREEMENT }).select("_id property inquiry");
    for (const agreement of agreements) {
        await Promise.all([
            MaintenanceRequest.deleteMany({ agreement: agreement._id }),
            ConditionReport.deleteMany({ agreement: agreement._id }),
            ContractRiskAnalysis.deleteMany({ agreement: agreement._id }),
            Inquiry.deleteOne({ _id: agreement.inquiry, property: agreement.property }),
            Property.deleteOne({ _id: agreement.property, landlord: landlordId, ...DEMO_LISTING }),
        ]);
        await TenancyAgreement.deleteOne({ _id: agreement._id });
    }
    return agreements.length;
}

async function main() {
    if (args.includes("--dry-run")) {
        const docs = buildDemoScenario({ renterId: new mongoose.Types.ObjectId(), landlordId: new mongoose.Types.ObjectId() });
        for (const [name, doc] of Object.entries(docs)) {
            await doc.validate().catch((error) => {
                throw new Error(`${name}: ${error.message}`);
            });
            console.log(`✓ ${name} is valid`);
        }
        return;
    }
    const renterEmail = valueOf("renter");
    const landlordEmail = valueOf("landlord");
    if (!renterEmail || !landlordEmail || !args.includes("--confirm")) {
        throw new Error("Usage: npm run seed-demo -- --renter renter@example.com --landlord landlord@example.com --confirm [--reset]");
    }
    const { connectDatabase } = await import("../src/server/config/database.js");
    await connectDatabase();
    try {
        const [renter, landlord] = await Promise.all([
            User.findOne({ email: renterEmail, role: "renter", isActive: true }).select("_id"),
            User.findOne({ email: landlordEmail, role: "landlord", isActive: true }).select("_id"),
        ]);
        if (!renter) throw new Error(`No active renter account has the email ${renterEmail}.`);
        if (!landlord) throw new Error(`No active landlord account has the email ${landlordEmail}.`);
        const existing = await TenancyAgreement.exists({ renter: renter._id, landlord: landlord._id, ...DEMO_AGREEMENT });
        if (existing && !args.includes("--reset")) throw new Error("A demo scenario already exists for these accounts. Re-run with --reset to replace it.");
        if (existing) console.log(`Removed ${await removeEarlierDemo(renter._id, landlord._id)} earlier demo scenario(s).`);
        const docs = buildDemoScenario({ renterId: renter._id, landlordId: landlord._id });
        for (const doc of [docs.property, docs.inquiry, docs.agreement, docs.leak, docs.moveIn]) await doc.save();
        console.log(`Created the demo agreement ${docs.agreement._id}: open /agreements/${docs.agreement._id} as either account.`);
    } finally {
        await mongoose.disconnect();
    }
}

// Run only when executed directly, so tests can import buildDemoScenario.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        console.error(error.message ?? error);
        process.exit(1);
    });
}
