// Things a description may promise, and the words landlords use for them.
const AMENITIES = {
    parking: { name: "parking", pattern: /\bparking\b|\bcar park\b|\bgarage\b/i },
    elevator: { name: "a lift", pattern: /\b(?:elevators?|lifts?)\b/i },
    // Not a security deposit.
    security: { name: "security", pattern: /\bsecurity\b(?!\s+(?:deposit|money|advance|amount)\b)/i },
    furnished: { name: "furnishing", pattern: /\bfurnished\b/i },
    balcony: { name: "a balcony", pattern: /\bbalcon(?:y|ies)\b/i },
    generator: { name: "a generator", pattern: /\bgenerators?\b/i },
};
// "no car parking", "doesn't have a lift", "semi-furnished"
const RULED_OUT_BEFORE = /(?:\b(?:no|not|non|un|without|lacks?|semi|partly|partially|part)|n't)[\s-]+(?:(?:have|include|an?|any|car|covered)\s+)*$/i;
// "parking space is not available"
const RULED_OUT_AFTER = /^(?:\s+(?:spaces?|facility|facilities|is|are))*\s+(?:not|isn't|aren't|unavailable)\b/i;
// Monthly amounts other than the rent.
const OTHER_CHARGE = /\b(?:service|charges?|bills?|fees?|utilit\w+|gas|water|electric\w*|internet|parking|maintenance|deposit|advance)\b/i;

function findBedroomMismatch(description, bedrooms) {
    if (!description || !Number.isInteger(bedrooms)) return null;

    const match = description.match(
        /\b(\d{1,2})\s*(?:bedroom|bedrooms|bed)\b/i
    );

    if (!match) return null;

    const describedBedrooms = Number(match[1]);

    if (describedBedrooms === bedrooms) return null;

    return {
        type: "bedroom_mismatch",
        severity: "medium",
        message:
            "The bedroom count in the description may differ from the structured listing field.",
        evidence: {
            structuredValue: bedrooms,
            descriptionValue: describedBedrooms,
        },
    };
}

function findRentMismatch(description, rent) {
    if (!description || !Number.isFinite(rent)) return null;

    const amounts = [
        ...description.matchAll(
            /(?:৳|BDT\s*)\s*([\d,]+)\s*(?:\/\s*month|per\s+month|monthly)\b/gi
        ),
    ]
        // "Service charge BDT 4,000 per month" isn't the rent.
        .filter(({ index }) => !OTHER_CHARGE.test(description.slice(Math.max(0, index - 40), index).split(/[.,;\n]/).at(-1)))
        .map((match) => Number(match[1].replace(/,/g, "")))
        .filter(Number.isFinite);

    if (!amounts.length || amounts.includes(rent)) return null;

    return {
        type: "rent_mismatch",
        severity: "high",
        message:
            "A currency amount in the description may conflict with the structured rent field. Please review it.",
        evidence: {
            structuredValue: rent,
            descriptionValue: amounts[0],
        },
    };
}

function promises(description, pattern) {
    return [...description.matchAll(new RegExp(pattern, "gi"))].some(
        ({ 0: words, index }) =>
            !RULED_OUT_BEFORE.test(description.slice(0, index)) &&
            !RULED_OUT_AFTER.test(description.slice(index + words.length))
    );
}

// One warning for everything the description promises but the listing doesn't record.
function findAmenityMismatch(description, { amenities, furnishing }) {
    const missing = Object.keys(AMENITIES).filter((key) => {
        const { pattern } = AMENITIES[key];
        const recorded =
            (amenities ?? []).some((amenity) => pattern.test(amenity)) ||
            (key === "furnished" && furnishing === "furnished");
        return !recorded && promises(description, pattern);
    });
    if (!missing.length) return null;

    const names = new Intl.ListFormat("en-GB").format(missing.map((key) => AMENITIES[key].name));
    return {
        type: "amenity_mismatch",
        severity: "low",
        message: `The description mentions ${names}, but the listing details don't record ${missing.length === 1 ? "it" : "them"}.`,
        evidence: {
            structuredValue: false,
            descriptionValue: missing,
        },
    };
}

function findUnusualRent(rent, comparableRents = []) {
    const validRents = comparableRents
        .filter((amount) => Number.isFinite(amount) && amount > 0)
        .sort((first, second) => first - second);

    if (
        !Number.isFinite(rent) ||
        rent <= 0 ||
        validRents.length < 5
    ) {
        return null;
    }

    const middle = Math.floor(validRents.length / 2);
    const median =
        validRents.length % 2 === 0
            ? (validRents[middle - 1] + validRents[middle]) / 2
            : validRents[middle];

    if (rent >= median * 0.5 && rent <= median * 2) {
        return null;
    }

    return {
        type: "unusual_rent",
        severity: "medium",
        message:
            "The listed rent is substantially different from comparable published listings and should be reviewed.",
        evidence: {
            structuredValue: rent,
            descriptionValue: {
                comparableMedian: median,
                comparableCount: validRents.length,
                lowerReviewThreshold: median * 0.5,
                upperReviewThreshold: median * 2,
            },
        },
    };
}

function findRepeatedImages(reusedImageCount) {
    if (!Number.isInteger(reusedImageCount) || reusedImageCount <= 0) {
        return null;
    }

    return {
        type: "repeated_images",
        severity: "medium",
        message:
            "One or more uploaded photos are also attached to another published listing and should be reviewed.",
        evidence: {
            structuredValue: reusedImageCount,
            descriptionValue: null,
        },
    };
}

export function detectListingInconsistencies(
    property,
    { comparableRents = [], reusedImageCount = 0 } = {}
) {
    const warnings = [];
    const description = property.description || "";
    const rent = property.pricing?.monthlyRent;

    const bedroomWarning = findBedroomMismatch(
        description,
        property.bedrooms
    );

    if (bedroomWarning) warnings.push(bedroomWarning);

    const rentWarning = findRentMismatch(description, rent);

    if (rentWarning) warnings.push(rentWarning);
    const unusualRentWarning = findUnusualRent(rent, comparableRents);

    if (unusualRentWarning) warnings.push(unusualRentWarning);
    const repeatedImagesWarning = findRepeatedImages(reusedImageCount);

    if (repeatedImagesWarning) warnings.push(repeatedImagesWarning);

    const amenityWarning = findAmenityMismatch(description, property);

    if (amenityWarning) warnings.push(amenityWarning);

    if (!description.trim()) {
        warnings.push({
            type: "missing_description",
            severity: "low",
            message: "The property listing has no description.",
            evidence: {
                structuredValue: null,
                descriptionValue: null,
            },
        });
    }

    if (!Number.isFinite(rent) || rent <= 0) {
        warnings.push({
            type: "missing_rent",
            severity: "high",
            message: "The property does not have a valid positive rent amount.",
            evidence: {
                structuredValue: rent ?? null,
                descriptionValue: null,
            },
        });
    }

    const city = property.address?.city;
    const area = property.address?.area;
    if (!city || !area) {
        warnings.push({
            type: "missing_location",
            severity: "medium",
            message: "The property is missing a city or area value.",
            evidence: {
                structuredValue: {
                    city: city ?? null,
                    area: area ?? null,
                },
                descriptionValue: null,
            },
        });
    }

    return warnings;
}