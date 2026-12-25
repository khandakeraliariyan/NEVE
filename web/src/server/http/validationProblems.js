// Turns what a form check found into sentences people can read. For a Mongoose
// validation or cast error, that's the list the forms use:
// [{ path: "pricing.monthlyRent", message: "Monthly rent must be at least 1." }]

const NAMES = {
    areaSqft: "Floor area",
    leaseDurationMonths: "Lease length",
    availabilityDate: "Available from",
    displayName: "Name",
    propertyId: "Property",
    fileId: "File",
    startAt: "Start date",
    endAt: "End date",
    monthlyRentBdt: "Monthly rent",
    depositBdt: "Deposit",
    advanceRentBdt: "Advance rent",
};

// "pricing.otherFees.0.amount" -> "Amount"
function fieldName(path) {
    const last = String(path).split(".").filter((part) => !/^\d+$/.test(part)).at(-1) ?? "This field";
    if (NAMES[last]) return NAMES[last];
    const words = last.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

function describe({ kind, name, properties, message }) {
    if (name === "CastError") return "has the wrong format";
    if (kind === "required") return "is required";
    if (kind === "min") return `must be at least ${properties.min}`;
    if (kind === "max") return `can be at most ${properties.max}`;
    if (kind === "maxlength") return `can have at most ${properties.maxlength} characters`;
    if (kind === "enum") return "has a value that isn't supported";
    // With a reason, the check itself failed on a value it didn't expect.
    return properties?.reason || message.startsWith("Validator failed") ? "isn't valid" : null;
}

export function validationProblems(error) {
    const problems = error.name === "ValidationError" ? Object.values(error.errors) : [error];
    return problems
        // A subdocument's own error only repeats what its fields already say.
        .filter((problem) => problem.name !== "ValidationError" || problems.length === 1)
        .map((problem) => {
            const what = describe(problem);
            return { path: problem.path ?? "", message: what ? `${fieldName(problem.path)} ${what}.` : `${problem.message.replace(/\.$/, "")}.` };
        });
}

function describeZod({ code, origin, minimum, maximum, message }) {
    if (code === "invalid_type") return message.endsWith("received undefined") ? "is required" : "has the wrong format";
    if (code === "invalid_value") return "has a value that isn't supported";
    if (code === "too_small" && origin === "string") return minimum === 1 ? "is required" : `needs at least ${minimum} characters`;
    if (code === "too_big" && origin === "string") return `can have at most ${maximum} characters`;
    if (code === "too_small" && origin === "number") return `must be at least ${minimum}`;
    if (code === "too_big" && origin === "number") return `can be at most ${maximum}`;
    return code === "custom" ? message : "isn't valid";
}

// One Zod issue as a sentence. A check's own message is used as it is when
// it's already a sentence.
export function zodProblem(issue) {
    if (issue.code === "unrecognized_keys") return `Unknown field: ${issue.keys.join(", ")}.`;
    const what = describeZod(issue).replace(/\.$/, "");
    if (/^[A-Z]/.test(what)) return `${what}.`;
    return `${issue.path.length ? fieldName(issue.path.join(".")) : "The request"} ${what}.`;
}

export const firstZodProblem = (error) => zodProblem(error.issues[0]);
