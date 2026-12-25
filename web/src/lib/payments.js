// Totals of payment records, used by the pages and the API alike. Either side
// can log a payment, so one payment may be there twice: from the person who
// paid it and from the person who received it.

const TOLERANCE_BDT = 0.5;
// Paid once at the start, and settled or given back at the end.
const RETURNABLE = ["deposit", "advance"];

export const sameAmount = (a, b) => Math.abs(a - b) <= TOLERANCE_BDT;

// Each side's own total for the given records.
export function totalsBySide(records) {
    const totals = new Map();
    for (const record of records) {
        const side = String(record.recordedBy?._id ?? record.recordedBy ?? "");
        totals.set(side, (totals.get(side) ?? 0) + Number(record.amountBdt || 0));
    }
    return [...totals.values()];
}

// What a set of records for the same thing (a month's rent, the deposit) says
// was paid. When both sides logged the same total it counts once, unless
// together they make up the agreed amount (two part-payments).
export function recordedTotal(records, agreed = null) {
    const totals = totalsBySide(records);
    const sum = totals.reduce((all, total) => all + total, 0);
    if (Number.isFinite(agreed) && sameAmount(sum, agreed)) return sum;
    return totals.length > 1 && totals.every((total) => sameAmount(total, totals[0])) ? totals[0] : sum;
}

// The deposit or advance the renter paid, without what the landlord gave back.
// Records made before payments said who paid name whoever logged them, so a
// landlord's record counts when there's none of the renter paying.
export function paidByRenter(records) {
    const fromRenter = records.filter((record) => record.payer !== "landlord");
    return fromRenter.length ? fromRenter : records;
}

// The total of all the given payments, for display. A returned deposit isn't
// one more payment.
export function paymentsTotal(payments = []) {
    const groups = new Map();
    payments.forEach((payment, index) => {
        let key = index;
        if (RETURNABLE.includes(payment.paymentType)) key = payment.paymentType;
        if (payment.paymentType === "rent") key = `rent ${new Date(payment.paidAt).toISOString().slice(0, 7)}`;
        groups.set(key, [...(groups.get(key) ?? []), payment]);
    });
    return [...groups].reduce(
        (sum, [key, records]) => sum + recordedTotal(RETURNABLE.includes(key) ? paidByRenter(records) : records),
        0
    );
}
