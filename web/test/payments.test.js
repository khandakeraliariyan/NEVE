import assert from "node:assert/strict";
import test from "node:test";

import { paymentsTotal, recordedTotal, totalsBySide } from "../src/lib/payments.js";

const renter = "507f1f77bcf86cd799439001";
const landlord = "507f1f77bcf86cd799439002";
const payment = (paymentType, amountBdt, recordedBy, paidAt = "2027-01-05T00:00:00.000Z") => ({ paymentType, amountBdt, recordedBy, paidAt });

test("each side's records add up on their own", () => {
    const records = [payment("rent", 10000, renter), payment("rent", 15000, { _id: renter }), payment("rent", 25000, landlord)];
    assert.deepEqual(totalsBySide(records), [25000, 25000]);
});

test("one payment logged by both sides counts once", () => {
    assert.equal(recordedTotal([payment("rent", 25000, renter), payment("rent", 25000, landlord)], 25000), 25000);
    // The payer logged two instalments, the receiver the whole amount.
    assert.equal(recordedTotal([payment("deposit", 30000, renter), payment("deposit", 20000, renter), payment("deposit", 50000, landlord)], 50000), 50000);
});

test("two part-payments that make up the agreed amount are both counted", () => {
    assert.equal(recordedTotal([payment("deposit", 25000, renter), payment("deposit", 25000, landlord)], 50000), 50000);
    assert.equal(recordedTotal([payment("deposit", 30000, renter), payment("deposit", 20000, landlord)], 50000), 50000);
});

test("the total shown doesn't count a payment twice", () => {
    const payments = [
        payment("rent", 25000, renter, "2027-01-05T00:00:00.000Z"),
        payment("rent", 25000, landlord, "2027-01-06T00:00:00.000Z"),
        payment("rent", 25000, renter, "2027-02-05T00:00:00.000Z"),
        payment("deposit", 50000, renter),
        payment("deposit", 50000, landlord),
        // Other payments have nothing in common, so each one counts.
        payment("utility", 1200, renter),
        payment("utility", 1200, landlord),
    ];
    assert.equal(paymentsTotal(payments), 25000 + 25000 + 50000 + 2400);
    // Given back at the end, so it isn't one more payment.
    assert.equal(paymentsTotal([...payments, { ...payment("deposit", 50000, landlord), payer: "landlord" }]), 25000 + 25000 + 50000 + 2400);
    assert.equal(paymentsTotal([]), 0);
    assert.equal(paymentsTotal(), 0);
});
