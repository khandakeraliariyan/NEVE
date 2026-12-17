"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "../../lib/api";
import { label, money, relativeTime } from "../../lib/format";
import { useApi } from "../../hooks/useApi";
import { useCompare } from "../../lib/compare";
import PropertyCard from "../../components/PropertyCard";
import CompareBar from "../../components/CompareBar";
import { ButtonLink, Card, Empty, ErrorBox, Loading, PageHeader, Pagination } from "../../components/ui";

const PAGE_SIZE = 12;

export default function MyFavorites() {
    const [page, setPage] = useState(1);
    const [type, setType] = useState("");
    const [sort, setSort] = useState("saved");
    const [error, setError] = useState(null);
    const [removed, setRemoved] = useState(null);
    const compare = useCompare();
    // Sorting and the type filter run on the server, across every saved home.
    const saved = useApi(
        () => api.get("/saved-properties", { page, limit: PAGE_SIZE, sort, propertyType: type || undefined }),
        [page, sort, type]
    );

    const entries = saved.data?.results ?? [];
    const total = saved.data?.pagination?.total ?? 0;
    const types = saved.data?.propertyTypes ?? [];
    const rents = entries.map((e) => e.property.pricing?.monthlyRent).filter((r) => Number.isFinite(r));
    const comparing = entries.filter((e) => compare.has(e.property._id)).length;

    // The undo offer disappears after a few seconds.
    useEffect(() => {
        if (!removed) return;
        const timer = setTimeout(() => setRemoved(null), 6000);
        return () => clearTimeout(timer);
    }, [removed]);

    async function remove(property) {
        setError(null);
        const previous = saved.data;
        const entry = previous.results.find((e) => e.property._id === property._id);
        const results = previous.results.filter((e) => e.property._id !== property._id);
        saved.setData({ ...previous, results, pagination: { ...previous.pagination, total: Math.max(0, (previous.pagination?.total ?? 1) - 1) } });
        try {
            await api.del(`/saved-properties/${property._id}`);
            compare.remove(property._id);
            setRemoved(entry ?? { property });
            // An emptied page shows the one before it.
            if (results.length === 0 && page > 1) setPage(page - 1);
        } catch (err) {
            saved.setData(previous);
            setError(err);
        }
    }

    async function undoRemove() {
        const entry = removed;
        setRemoved(null);
        try {
            await api.post(`/saved-properties/${entry.property._id}`);
            saved.reload();
        } catch (err) {
            setError(err);
        }
    }

    return (
        <div>
            <PageHeader
                eyebrow="Discovery & saved"
                title="My favorites"
                description={`${total} saved home${total === 1 ? "" : "s"}. Listings that are no longer published drop off this list.`}
                actions={
                    <ButtonLink to="/compare" variant={compare.ids.length >= 2 ? "primary" : "outline"}>
                        Compare selected ({compare.ids.length})
                    </ButtonLink>
                }
            />

            {entries.length > 0 && (
                <div className="mb-4 grid gap-3 sm:grid-cols-3">
                    <Card className="py-4">
                        <p className="eyebrow">{type ? `Saved ${label(type).toLowerCase()}s` : "Saved homes"}</p>
                        <p className="mt-1 text-2xl font-semibold">{total}</p>
                    </Card>
                    <Card className="py-4">
                        <p className="eyebrow">Rent range{total > entries.length ? " (this page)" : ""}</p>
                        <p className="mt-1 text-2xl font-semibold">
                            {rents.length ? (Math.min(...rents) === Math.max(...rents) ? money(rents[0]) : `${money(Math.min(...rents))} – ${money(Math.max(...rents))}`) : "—"}
                        </p>
                    </Card>
                    <Card className="py-4">
                        <p className="eyebrow">Picked to compare</p>
                        <p className="mt-1 text-2xl font-semibold">
                            {compare.ids.length}
                            <span className="text-sm font-normal text-muted"> / 4</span>
                        </p>
                        <p className="text-xs text-muted">
                            {compare.ids.length >= 2 ? (
                                <Link href="/compare" className="text-forest underline">
                                    Compare them side by side →
                                </Link>
                            ) : (
                                "Pick 2 or more with “+ Compare” on a card"
                            )}
                            {comparing < compare.ids.length && compare.ids.length > 0 ? ` · ${compare.ids.length - comparing} from elsewhere` : ""}
                        </p>
                    </Card>
                </div>
            )}

            <Card className="mb-6 flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex flex-wrap gap-2">
                    {["", ...types].map((value) => (
                        <button
                            key={value || "all"}
                            type="button"
                            onClick={() => {
                                setType(value);
                                setPage(1);
                            }}
                            className={`rounded-full px-3 py-1 text-sm ${type === value ? "bg-sage font-semibold text-forest" : "bg-mist text-muted"}`}
                        >
                            {value ? label(value) : "All saved"}
                        </button>
                    ))}
                </div>
                <label className="flex items-center gap-2 text-sm text-muted">
                    Sort by
                    <select
                        className="field w-auto py-1.5"
                        value={sort}
                        onChange={(e) => {
                            setSort(e.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="saved">Saved date</option>
                        <option value="rent_asc">Lowest rent</option>
                        <option value="rent_desc">Highest rent</option>
                    </select>
                </label>
            </Card>

            <ErrorBox error={error} />
            {removed && (
                <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-night px-4 py-3 text-sm text-white">
                    <span>
                        Removed <strong>{removed.property.title ?? "listing"}</strong> from your favorites.
                    </span>
                    <button type="button" onClick={undoRemove} className="font-semibold underline">
                        Undo
                    </button>
                </div>
            )}
            {saved.loading && <Loading text="Loading your favorites…" />}
            <ErrorBox error={saved.error} onRetry={saved.reload} />
            {!saved.loading && !saved.error && entries.length === 0 && !type && (
                <Empty title="No saved homes yet" action={<ButtonLink to="/properties">Find homes</ButtonLink>}>
                    Tap the heart on any listing to keep it here.
                </Empty>
            )}

            {!saved.loading && !saved.error && entries.length === 0 && type && (
                <p className="py-6 text-sm text-muted">
                    No saved {label(type).toLowerCase()}s.{" "}
                    <button
                        type="button"
                        className="text-forest underline"
                        onClick={() => {
                            setType("");
                            setPage(1);
                        }}
                    >
                        Show all
                    </button>
                </p>
            )}

            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {entries.map(({ property, savedAt }) => (
                    <PropertyCard
                        key={property._id}
                        property={property}
                        saved
                        onSaveToggle={remove}
                        badge={`Saved ${relativeTime(savedAt)}`}
                        footer={
                            <div className="flex gap-2 text-sm">
                                <Link href={`/properties/${property._id}#contact`} className="flex-1 rounded-full bg-forest px-4 py-2 text-center font-medium text-white">
                                    Request viewing
                                </Link>
                                <Link href={`/properties/${property._id}/true-cost`} className="flex-1 rounded-lg bg-mist px-3 py-2 text-center text-forest">
                                    True cost
                                </Link>
                            </div>
                        }
                    />
                ))}
            </div>
            <Pagination page={page} totalPages={saved.data?.pagination?.totalPages} onChange={setPage} />
            <CompareBar />
        </div>
    );
}
