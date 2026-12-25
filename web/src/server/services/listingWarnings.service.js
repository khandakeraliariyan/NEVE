import ListingWarning from "../models/ListingWarning.js";
import Property from "../models/Property.js";
import UploadedFile from "../models/UploadedFile.js";

// Keeps a listing's warnings in step with the latest automatic check.

// What a warning was raised about, as a list of parts.
function details({ type, evidence }) {
    const { structuredValue = null, descriptionValue = null } = evidence ?? {};
    if (type === "amenity_mismatch") return [descriptionValue].flat();
    if (type === "duplicate_photo") {
        return (structuredValue?.matches ?? []).map((match) => `${match.photo} ${match.otherPhoto}`);
    }
    // Comparable rents move as other listings do. Only this listing's rent was judged.
    if (type === "unusual_rent") return [structuredValue];
    return [JSON.stringify([structuredValue, descriptionValue])];
}

// Whether an admin already dismissed a warning about the same details, for
// example by accepting an appeal. It isn't raised again until they change.
export function alreadyDismissed(warning, dismissed) {
    const settled = new Set(dismissed.filter((item) => item.type === warning.type).flatMap(details));
    return settled.size > 0 && details(warning).every((detail) => settled.has(detail));
}

// Saves what a check found and returns the warnings that are new. A warning
// that is open or reviewed is refreshed, and an open one the landlord has since
// corrected is closed.
export async function recordListingWarnings(propertyId, detected) {
    const dismissed = await ListingWarning.find({ property: propertyId, status: "dismissed" })
        .select("type evidence")
        .lean();
    const current = detected.filter((warning) => !alreadyDismissed(warning, dismissed));

    // Copied photos have a check of their own, an admin decides pending
    // appeals, and a public note stays until an admin takes it down.
    await ListingWarning.updateMany(
        {
            property: propertyId,
            type: { $nin: [...current.map((warning) => warning.type), "duplicate_photo"] },
            status: "open",
            "appeal.status": { $ne: "pending" },
            publiclyVisible: { $ne: true },
        },
        { $set: { status: "resolved" } }
    );
    if (!current.length) return [];

    const result = await ListingWarning.bulkWrite(
        current.map(({ type, severity, message, evidence }) => ({
            updateOne: {
                filter: { property: propertyId, type, status: { $in: ["open", "reviewed"] } },
                update: {
                    $set: { severity, message, evidence },
                    $setOnInsert: { property: propertyId, type, status: "open" },
                },
                upsert: true,
            },
        }))
    );
    return Object.keys(result.upsertedIds ?? {}).map((index) => current[Number(index)]);
}

// How many of a listing's photos another published listing shows too, as the
// same file or as a copy uploaded again. Copies left over from a deleted
// listing or a draft don't count.
export async function countPhotosInOtherListings(property, { PropertyModel = Property, UploadedFileModel = UploadedFile } = {}) {
    const images = (property.images ?? []).map(String);
    if (!images.length) return 0;

    const photo = { purpose: "property_image", status: "uploaded" };
    const own = await UploadedFileModel.find({ ...photo, _id: { $in: images } }).select("imageFingerprint").lean();
    const fingerprints = [...new Set(own.map((file) => file.imageFingerprint).filter(Boolean))];
    const copies = fingerprints.length
        ? await UploadedFileModel.find({ ...photo, _id: { $nin: images }, imageFingerprint: { $in: fingerprints } })
              .select("imageFingerprint")
              .lean()
        : [];

    const listings = await PropertyModel.find({
        _id: { $ne: property._id },
        status: "published",
        images: { $in: [...images, ...copies.map((file) => file._id)] },
    })
        .select("images")
        .limit(100)
        .lean();
    const shown = new Set(listings.flatMap((listing) => listing.images.map(String)));
    return new Set([
        ...images.filter((id) => shown.has(id)),
        ...copies.filter((file) => shown.has(String(file._id))).map((file) => file.imageFingerprint),
    ]).size;
}
