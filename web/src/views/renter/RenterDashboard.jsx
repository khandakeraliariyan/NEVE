"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "../../lib/api";
import { dateTime, money, relativeTime } from "../../lib/format";
import { useApi } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { PropertyImage } from "../../components/PropertyCard";
import { ButtonLink, Card, Disclaimer, Empty, ErrorBox, Loading, StatusBadge } from "../../components/ui";

function StatTile({ title, value, caption, to }) {
    return (
        <Link href={to} className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-5 shadow-sm transition hover:border-moss">
            <p className="eyebrow">{title}</p>
            <p className="text-3xl font-semibold">{value}</p>
            <p className="text-xs text-muted">{caption}</p>
        </Link>
    );
}

const DAY_MS = 24 * 60 * 60 * 1000;

// "today", "tomorrow" or "in 3 days", counted in calendar days.
function untilText(value, now) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const days = Math.floor((new Date(value).getTime() - start.getTime()) / DAY_MS);
    if (days <= 0) return "today";
    if (days === 1) return "tomorrow";
    return `in ${days} days`;
}

// Shortcuts to the tools a renter reaches for before and during a tenancy.
const TOOLS = [
    { title: "Check an agreement", text: "Flag risky or missing terms before you sign", to: "/agreements" },
    { title: "Ask Legal Copilot", text: "Questions on rent, advances and repairs, with citations", to: "/copilot" },
    { title: "Saved searches", text: "Get alerted when new homes match", to: "/saved-searches" },
    { title: "Compare homes", text: "Up to 4 listings side by side", to: "/compare" },
];

// The few things that need the renter now, each linking to where it's handled.
function AttentionStrip({ items, loading }) {
    if (loading) return null;
    const open = items.filter((item) => item.show);
    return (
        <div data-reveal="up" className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-panel px-5 py-4 text-sm">
            <span className="mr-2 font-semibold">Needs your attention</span>
            {open.length === 0 && <span className="text-muted">You&apos;re all caught up.</span>}
            {open.map((item) => (
                <Link
                    key={item.label}
                    href={item.to}
                    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 transition hover:opacity-80 ${
                        item.urgent ? "bg-forest text-white" : "bg-sage text-forest"
                    }`}
                >
                    {item.label} →
                </Link>
            ))}
        </div>
    );
}

export default function RenterDashboard() {
    const { profile } = useAuth();
    const saved = useApi(() => api.get("/saved-properties", { page: 1, limit: 1 }), []);
    const inquiries = useApi(() => api.get("/inquiries/mine"), []);
    const viewings = useApi(() => api.get("/viewings/my-requests", { page: 1, limit: 20 }), []);
    const recommendations = useApi(() => api.get("/recommendations", { page: 1, limit: 2 }), []);
    const notifications = useApi(() => api.get("/notifications", { page: 1, limit: 5 }), []);

    const inquiryList = inquiries.data?.inquiries ?? [];
    const pendingInquiries = inquiryList.filter((i) => ["pending", "submitted", "acknowledged"].includes(i.status)).length;
    const viewingList = viewings.data?.data ?? [];
    const [now] = useState(() => Date.now());
    const upcoming = viewingList
        .filter((v) => ["requested", "confirmed"].includes(v.status) && new Date(v.requestedDate).getTime() >= now)
        .sort((a, b) => new Date(a.requestedDate) - new Date(b.requestedDate));
    const nextConfirmed = upcoming.find((v) => v.status === "confirmed");
    const recs = recommendations.data?.results ?? [];
    const firstName = profile?.displayName?.trim().split(/\s+/)[0];
    const unread = notifications.data?.unreadCount ?? 0;
    const soonConfirmed = upcoming.filter((v) => v.status === "confirmed" && new Date(v.requestedDate).getTime() - now < 2 * DAY_MS);
    const attention = [
        ...soonConfirmed.map((v) => ({
            label: `Viewing ${untilText(v.requestedDate, now)}: ${v.property?.title ?? "listing"}`,
            to: "/viewings",
            urgent: true,
            show: true,
        })),
        { label: `${unread} unread update${unread === 1 ? "" : "s"}`, to: "/notifications", show: unread > 0 },
        { label: "Set your preferences to get matches", to: "/recommendations", show: recommendations.data?.hasPreferences === false },
    ];

    return (
        <div>
            <Card className="mb-6 flex flex-wrap items-center justify-between gap-6 p-8">
                <div className="max-w-2xl">
                    <span className="rounded-full bg-sage px-3 py-1 text-xs font-semibold text-forest">● Renter workspace</span>
                    <h1 className="mt-4 text-3xl md:text-4xl">{firstName ? `Welcome back, ${firstName}.` : "Welcome back."}</h1>
                    <p className="mt-2 text-sm text-muted">Your saved homes, inquiries and viewings in one place.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <ButtonLink to="/agreements" variant="outline">
                        Check an agreement
                    </ButtonLink>
                    <ButtonLink to="/properties">New search</ButtonLink>
                </div>
            </Card>

            <AttentionStrip items={attention} loading={viewings.loading || notifications.loading || recommendations.loading} />

            <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile title="Saved properties" to="/saved" value={saved.loading ? "…" : `${saved.data?.pagination?.total ?? 0}`} caption="Listings on your shortlist" />
                <StatTile title="Open inquiries" to="/inquiries" value={inquiries.loading ? "…" : pendingInquiries} caption={`${inquiryList.length} sent in total`} />
                <StatTile
                    title="Upcoming viewings"
                    to="/viewings"
                    value={viewings.loading ? "…" : upcoming.length}
                    caption={nextConfirmed ? `Next confirmed: ${dateTime(nextConfirmed.requestedDate)}` : "No confirmed viewings yet"}
                />
                <StatTile
                    title="Unread notifications"
                    to="/notifications"
                    value={notifications.loading ? "…" : unread}
                    caption="Viewing updates, messages and alerts"
                />
            </div>

            <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
                <div className="space-y-6">
                    <section>
                        <div className="mb-3 flex items-end justify-between">
                            <div>
                                <h2 className="text-2xl">Recommended for you</h2>
                                <p className="text-sm text-muted">Ranked against your saved preferences.</p>
                            </div>
                            <Link href="/recommendations" className="text-sm font-semibold text-forest hover:underline">
                                Explore all matches →
                            </Link>
                        </div>
                        {recommendations.loading && <Loading />}
                        <ErrorBox error={recommendations.error} onRetry={recommendations.reload} />
                        {recommendations.data && !recommendations.data.hasPreferences && (
                            <Empty title="Set your preferences to get matches" action={<ButtonLink to="/recommendations">Set preferences</ButtonLink>}>
                                Tell us your budget, areas and needs, and we'll rank listings against them.
                            </Empty>
                        )}
                        {recommendations.data?.hasPreferences && recs.length === 0 && <Empty title="No matches yet">New listings that fit your preferences will appear here.</Empty>}
                        <div className="grid gap-4 md:grid-cols-2">
                            {recs.map(({ property, matchScore, reasons }) => (
                                <Card key={property._id} className="overflow-hidden p-0">
                                    <PropertyImage property={property} className="h-36">
                                        <span className="relative m-3 self-start rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-forest">
                                            {matchScore === null ? "Score unknown" : `${matchScore}% match`}
                                        </span>
                                    </PropertyImage>
                                    <div className="space-y-2 p-4">
                                        <Link href={`/properties/${property._id}`} className="text-lg hover:text-forest">
                                            {property.title}
                                        </Link>
                                        <p className="text-sm text-muted">
                                            {[property.address?.area, property.address?.city].filter(Boolean).join(", ")} · {property.bedrooms} Bed ·{" "}
                                            {money(property.pricing?.monthlyRent)}/mo
                                        </p>
                                        <div className="flex flex-wrap gap-1">
                                            {reasons.slice(0, 2).map((r) => (
                                                <span key={r} className="rounded-md bg-sage px-2 py-0.5 text-xs text-forest">
                                                    {r}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    </section>

                    <Card>
                        <div className="mb-3 flex items-end justify-between">
                            <h2 className="text-2xl">Recent activity</h2>
                            <Link href="/notifications" className="text-sm font-semibold text-forest hover:underline">
                                All notifications →
                            </Link>
                        </div>
                        {notifications.loading && <Loading />}
                        <ErrorBox error={notifications.error} onRetry={notifications.reload} />
                        {notifications.data?.data?.length === 0 && <p className="text-sm text-muted">No activity yet.</p>}
                        <ul className="space-y-4">
                            {(notifications.data?.data ?? []).map((n) => (
                                <li key={n._id} className="flex gap-3">
                                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.isRead ? "bg-sage-strong" : "bg-forest"}`} />
                                    <div className="text-sm">
                                        <p className="font-semibold">{n.title}</p>
                                        <p className="text-muted">{n.message}</p>
                                        <p className="mt-1 text-xs text-muted">
                                            {relativeTime(n.createdAt)}
                                            {n.relatedProperty && (
                                                <>
                                                    {" · "}
                                                    <Link href={`/properties/${n.relatedProperty._id}`} className="text-forest underline">
                                                        {n.relatedProperty.title}
                                                    </Link>
                                                </>
                                            )}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </Card>
                </div>

                <aside className="space-y-4">
                    <Card>
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-lg">Viewing schedule</h2>
                            <Link href="/viewings" className="text-xs text-forest underline">
                                All viewings
                            </Link>
                        </div>
                        {viewings.loading && <Loading />}
                        <ErrorBox error={viewings.error} onRetry={viewings.reload} />
                        {!viewings.loading && upcoming.length === 0 && <p className="text-sm text-muted">No upcoming viewings.</p>}
                        <ul className="space-y-3">
                            {upcoming.slice(0, 4).map((v) => (
                                <li key={v._id}>
                                    <Link href="/viewings" className="block rounded-xl bg-mist p-3 text-sm transition hover:bg-sage">
                                        <div className="mb-1 flex items-center justify-between gap-2">
                                            <StatusBadge status={v.status} />
                                            <span className="text-xs font-semibold text-forest">{untilText(v.requestedDate, now)}</span>
                                        </div>
                                        <p className="truncate font-semibold">{v.property?.title ?? "Listing"}</p>
                                        <p className="text-xs text-muted">
                                            {dateTime(v.requestedDate)}
                                            {v.property?.address?.area ? ` · ${[v.property.address.area, v.property.address.city].filter(Boolean).join(", ")}` : ""}
                                        </p>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </Card>

                    <Card>
                        <h2 className="mb-3 text-lg">Your inquiries</h2>
                        {inquiries.loading && <Loading />}
                        <ErrorBox error={inquiries.error} onRetry={inquiries.reload} />
                        {!inquiries.loading && inquiryList.length === 0 && <p className="text-sm text-muted">You haven't contacted a landlord yet.</p>}
                        <ul className="divide-y divide-line">
                            {inquiryList.slice(0, 5).map((inquiry) => (
                                <li key={inquiry._id} className="py-2 text-sm">
                                    <div className="flex items-center justify-between gap-2">
                                        <Link href={`/inquiries?id=${inquiry._id}`} className="font-semibold text-forest hover:underline">
                                            {inquiry.property?.title ?? "Listing"}
                                        </Link>
                                        <StatusBadge status={inquiry.status} />
                                    </div>
                                    <p className="text-xs text-muted">
                                        {inquiry.landlord?.displayName} · {relativeTime(inquiry.createdAt)}
                                    </p>
                                    {inquiry.landlordResponse && <p className="mt-1 text-xs">“{inquiry.landlordResponse}”</p>}
                                </li>
                            ))}
                        </ul>
                    </Card>

                    <Card>
                        <h2 className="mb-3 text-lg">Tools for renters</h2>
                        <ul className="space-y-2">
                            {TOOLS.map((tool) => (
                                <li key={tool.to}>
                                    <Link href={tool.to} className="group flex items-center justify-between gap-3 rounded-xl border border-line p-3 transition hover:border-moss">
                                        <span>
                                            <span className="block text-sm font-semibold">{tool.title}</span>
                                            <span className="block text-xs text-muted">{tool.text}</span>
                                        </span>
                                        <span className="text-forest transition group-hover:translate-x-0.5">→</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </Card>

                    <Disclaimer title="Before you pay">
                        A verification badge means an admin checked the documents a landlord gave; it isn't a guarantee. Inspect the property, keep payments documented and be cautious of requests to pay outside
                        the platform. Tip: keep your conversations on Neve so they stay on the record.
                    </Disclaimer>
                </aside>
            </div>
        </div>
    );
}
