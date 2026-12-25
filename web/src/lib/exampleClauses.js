// Sample clauses for the home page's clause checker: common one-sided wording
// and a fairer version. test/exampleClauses.test.js holds each pair to the
// legal rules: the first is flagged, the second isn't.
export const EXAMPLE_CLAUSES = [
    {
        id: "eviction",
        name: "Eviction at will",
        text: "The landlord may ask the tenant to vacate the flat at any time at the landlord's sole discretion.",
        fairer: "The landlord may ask the tenant to vacate the flat only for a reason allowed by section 18 of the Premises Rent Control Act, 1991, and by giving two months' written notice that states the reason.",
    },
    {
        id: "salami",
        name: "Salami",
        text: "The tenant shall also pay a salami of Tk 30,000 at signing, which is not refundable.",
        fairer: "No salami shall be charged. The tenant pays only the monthly rent and the charges listed in this agreement.",
    },
    {
        id: "advance",
        name: "Three months' advance",
        text: "The tenant shall pay three months' rent as advance before moving in.",
        fairer: "The tenant shall pay one month's rent as advance before moving in, and the landlord shall give a signed receipt for it.",
    },
    {
        id: "increase",
        name: "Rent raised any time",
        text: "The landlord may increase the rent at any time at the landlord's discretion.",
        fairer: "The rent stays the same for the full term of this agreement. Any new rent after that must be agreed in writing by both parties.",
    },
];
