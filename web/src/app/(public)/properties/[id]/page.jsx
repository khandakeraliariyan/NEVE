import mongoose from "mongoose";
import PropertyDetails from "@/views/public/property/PropertyDetails";
import { connectDatabase } from "@/server/config/database";
import { env } from "@/server/config/env";
import Property from "@/server/models/Property";

const FALLBACK = { title: "Property details" };

function rent(amount) {
    return Number.isFinite(amount) ? `BDT ${amount.toLocaleString("en-US")}` : null;
}

function plural(n, word) {
    return Number.isFinite(n) ? `${n} ${word}${n === 1 ? "" : "s"}` : null;
}

// Gives shared links and search results the listing's own title, summary and
// photo. The page itself still loads its data in the browser.
export async function generateMetadata({ params }) {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return FALLBACK;
    try {
        await connectDatabase();
        const property = await Property.findOne({ _id: id, status: "published" })
            .select("title description propertyType bedrooms bathrooms address pricing images")
            .lean();
        if (!property) return FALLBACK;

        const where = [property.address?.area, property.address?.city].filter(Boolean).join(", ");
        const price = rent(property.pricing?.monthlyRent);
        const summary = [
            price && `${price}/month`,
            plural(property.bedrooms, "bed"),
            plural(property.bathrooms, "bath"),
            [property.propertyType, where && `in ${where}`].filter(Boolean).join(" "),
        ]
            .filter(Boolean)
            .join(" · ");
        const about = (property.description ?? "").replace(/\s+/g, " ").trim();
        const description = [summary, about].filter(Boolean).join(". ").slice(0, 200);
        const path = `/properties/${id}`;
        // A stable link that redirects to a fresh, short-lived photo URL.
        const image = property.images?.length ? `/api/v1/property-images/${id}/thumbnail` : null;

        return {
            metadataBase: new URL(env.CLIENT_URL),
            title: property.title,
            description,
            alternates: { canonical: path },
            openGraph: {
                type: "website",
                siteName: "Neve",
                title: property.title,
                description,
                url: path,
                ...(image ? { images: [{ url: image, alt: property.title }] } : {}),
            },
            twitter: {
                card: image ? "summary_large_image" : "summary",
                title: property.title,
                description,
                ...(image ? { images: [image] } : {}),
            },
        };
    } catch {
        return FALLBACK;
    }
}

export default function Page() {
    return <PropertyDetails />;
}
