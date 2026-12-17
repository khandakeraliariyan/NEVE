import mongoose from "mongoose";
import SavedProperty from "../models/SavedProperty.js";
import Property from "../models/Property.js";
import { getPagination, buildPagination } from "../utils/pagination.js";

const getUserId = (req) => req.neveUser._id;

export const saveProperty = async (req, res) => {
    try {
        const { propertyId } = req.params;

        if (!mongoose.isValidObjectId(propertyId)) {
            return res.status(400).json({ message: "Invalid property ID." });
        }

        const property = await Property.findOne({
            _id: propertyId,
            status: "published",
        }).select("_id");

        if (!property) {
            return res.status(404).json({
                message: "Property not found or unavailable.",
            });
        }

        const saved = await SavedProperty.findOneAndUpdate(
            {
                renter: getUserId(req),
                property: property._id,
            },
            {
                $setOnInsert: {
                    renter: getUserId(req),
                    property: property._id,
                },
            },
            {
                returnDocument: "after",
                upsert: true,
                runValidators: true,
            }
        );

        return res.status(200).json({
            message: "Property saved successfully.",
            savedProperty: saved,
        });
    } catch (error) {
        // Concurrent requests can race to create the same bookmark.
        if (error.code === 11000) {
            return res.status(200).json({
                message: "Property is already saved.",
            });
        }

        console.error("Save property error:", error);
        return res.status(500).json({
            message: "Could not save property.",
        });
    }
};

export const unsaveProperty = async (req, res) => {
    try {
        const { propertyId } = req.params;

        if (!mongoose.isValidObjectId(propertyId)) {
            return res.status(400).json({ message: "Invalid property ID." });
        }

        const deleted = await SavedProperty.findOneAndDelete({
            renter: getUserId(req),
            property: propertyId,
        });

        if (!deleted) {
            return res.status(404).json({
                message: "Property was not in your saved list.",
            });
        }

        return res.json({ message: "Property removed from saved list." });
    } catch (error) {
        console.error("Unsave property error:", error);
        return res.status(500).json({
            message: "Could not remove saved property.",
        });
    }
};

// Every listing ID the renter has saved, so heart icons are right on any page.
// IDs only; the list itself stays paginated.
const MAX_SAVED_IDS = 5000;

export const getSavedPropertyIds = async (req, res) => {
    try {
        const entries = await SavedProperty.find({ renter: getUserId(req) })
            .sort({ createdAt: -1 })
            .limit(MAX_SAVED_IDS)
            .select("property")
            .lean();
        return res.json({ ids: entries.map((entry) => String(entry.property)) });
    } catch (error) {
        console.error("Get saved property ids error:", error);
        return res.status(500).json({ message: "Could not retrieve saved properties." });
    }
};

const SAVED_SORTS = {
    saved: { createdAt: -1, _id: -1 },
    rent_asc: { "property.pricing.monthlyRent": 1, createdAt: -1, _id: -1 },
    rent_desc: { "property.pricing.monthlyRent": -1, createdAt: -1, _id: -1 },
};

// The renter's saved listings that are still published, sorted and filtered
// across all of them (not only the current page).
export const getSavedProperties = async (req, res) => {
    try {
        const { page, limit, skip } = getPagination(req.validated.query);
        const sort = SAVED_SORTS[req.validated.query.sort] ? req.validated.query.sort : "saved";
        const propertyType = req.validated.query.propertyType;
        const byType = propertyType ? [{ $match: { "property.propertyType": propertyType } }] : [];

        const [result] = await SavedProperty.aggregate([
            { $match: { renter: new mongoose.Types.ObjectId(String(getUserId(req))) } },
            {
                $lookup: {
                    from: Property.collection.name,
                    localField: "property",
                    foreignField: "_id",
                    as: "property",
                },
            },
            { $unwind: "$property" },
            { $match: { "property.status": "published" } },
            {
                $facet: {
                    types: [{ $group: { _id: "$property.propertyType" } }, { $sort: { _id: 1 } }],
                    total: [...byType, { $count: "n" }],
                    page: [...byType, { $sort: SAVED_SORTS[sort] }, { $skip: skip }, { $limit: limit }],
                },
            },
        ]);

        const total = result?.total?.[0]?.n ?? 0;
        const entries = await Property.populate(result?.page ?? [], {
            path: "property.landlord",
            select: "displayName photoURL",
        });

        return res.json({
            results: entries.map((entry) => ({ savedAt: entry.createdAt, property: entry.property })),
            propertyTypes: (result?.types ?? []).map((t) => t._id).filter(Boolean),
            pagination: buildPagination({ page, limit, total }),
        });
    } catch (error) {
        console.error("Get saved properties error:", error);
        return res.status(500).json({
            message: "Could not retrieve saved properties.",
        });
    }
};
