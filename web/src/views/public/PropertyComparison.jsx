"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "../../lib/api";
import { date, label, money } from "../../lib/format";
import { useApi } from "../../hooks/useApi";
import { useCompare } from "../../lib/compare";
import { PropertyImage } from "../../components/PropertyCard";
import { COST_DISCLAIMER } from "../../components/CostBreakdown";
import { Badge, ButtonLink, Card, Disclaimer, Empty, ErrorBox, Loading } from "../../components/ui";

const CATEGORIES = ["healthcare", "education", "groceries", "transport", "banking", "recreation", "food"];

// Index of the smallest (or largest) known value, if values differ.
function bestIndex(values, { highest = false } = {}) {
    const known = values.map((v, i) => [v, i]).filter(([v]) => v !== null && v !== undefined);
    if (known.length < 2 || new Set(known.map(([v]) => v)).size < 2) return -1;
    return known.reduce((best, cur) => ((highest ? cur[0] > best[0] : cur[0] < best[0]) ? cur : best))[1];
}

// A row whose cells all read the same tells the renter nothing new.
function same(values) {
    return values.length > 1 && new Set(values.map((v) => (v === null || v === undefined ? "—" : String(v)))).size === 1;
}

function Row({ title, hint, cells, best, bestLabel, highlight, values, onlyDifferences }) {
    if (onlyDifferences && same(values ?? cells)) return null;
    return (
        <tr className={highlight ? "bg-sage/40" : ""}>
            <th scope="row" className="sticky left-0 z-10 w-56 bg-panel px-4 py-3 text-left align-top font-normal">
                <p className="font-semibold">{title}</p>
                {hint && <p className="text-xs text-muted">{hint}</p>}
            </th>
            {cells.map((cell, i) => (
                <td key={i} className="px-4 py-3 align-top">
                    {best === i && <Badge className="mb-1">{bestLabel}</Badge>}
                    <div>{cell}</div>
                </td>
            ))}
        </tr>
    );
}

function Group({ title, columns, children }) {
    return (
        <>
            <tr>
                <th colSpan={columns + 1} className="px-4 pb-2 pt-6 text-left text-lg font-normal">
                    <span className="mr-2 text-forest">●</span>
                    {title}
                </th>
            </tr>
            {children}
        </>
    );
}

export default function PropertyComparison() {
    const compare = useCompare();
    const ids = compare.ids;
    const enough = ids.length >= 2;
    const result = useApi(() => api.post("/properties/compare", { propertyIds: ids }, { auth: false }), [ids.join(",")], { enabled: enough });
    const items = enough ? result.data?.comparison ?? [] : [];
    const [onlyDifferences, setOnlyDifferences] = useState(false);
    const [dropped, setDropped] = useState(0);
    const [copied, setCopied] = useState(false);
    const params = useSearchParams();

    // A shared link (?ids=a,b,c) replaces this device's selection.
    const sharedIds = params.get("ids");
    useEffect(() => {
        if (!sharedIds) return;
        const next = sharedIds.split(",").map((id) => id.trim()).filter((id) => /^[a-f0-9]{24}$/i.test(id));
        if (next.length) compare.replace(next);
        window.history.replaceState(null, "", window.location.pathname);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sharedIds]);

    // A listing that was unpublished since it was picked is dropped, keeping the rest.
    const missing = (result.error?.errors ?? []).map((e) => e.propertyId).filter(Boolean);
    const missingKey = missing.join(",");
    const [countedMissing, setCountedMissing] = useState("");
    if (missingKey && missingKey !== countedMissing) {
        setCountedMissing(missingKey);
        setDropped((n) => n + missing.length);
    }
    useEffect(() => {
        if (!missingKey) return;
        missingKey.split(",").forEach((id) => compare.remove(id));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [missingKey]);

    async function copyLink() {
        const url = `${window.location.origin}/compare?ids=${ids.join(",")}`;
        try {
            if (navigator.share) await navigator.share({ title: "Neve comparison", url });
            else {
                await navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            }
        } catch {
            // Share sheet closed, or clipboard refused.
        }
    }

    const rentPerSqft = items.map((p) => (p.areaSqft ? Math.round(p.pricing.monthlyRent / p.areaSqft) : null));
    const diff = { onlyDifferences };
    const monthlyTotals = items.map((p) => p.rentalCosts.monthly.estimatedTotal);
    const moveInTotals = items.map((p) => p.rentalCosts.moveIn.estimatedTotal);
    const maxMonthly = Math.max(...monthlyTotals.filter((v) => v !== null), 0);
    const amenities = [...new Set(items.flatMap((p) => p.amenities))].sort();

    return (
        <div className="mx-auto max-w-7xl px-4 py-8 md:px-8">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="eyebrow mb-1">Side-by-side</p>
                    <h1 className="text-3xl md:text-4xl">Property comparison</h1>
                    <p className="mt-1 text-sm text-muted">Compare 2 to 4 published listings. Your selection is kept on this device.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {enough && (
                        <button type="button" onClick={copyLink} className="rounded-full border border-line px-4 py-2 text-sm hover:border-moss">
                            {copied ? "✓ Link copied" : "Share comparison"}
                        </button>
                    )}
                    {ids.length < 4 && <ButtonLink to="/properties">+ Add a property</ButtonLink>}
                    {ids.length > 0 && (
                        <button type="button" onClick={compare.clear} className="px-3 text-sm text-muted underline">
                            Clear
                        </button>
                    )}
                </div>
            </div>

            {!enough && (
                <Empty title={ids.length === 1 ? "Add one more property" : "Nothing to compare yet"} action={<ButtonLink to="/properties">Browse listings</ButtonLink>}>
                    Tick “Compare” on at least two listings to see them side by side.
                </Empty>
            )}
            {dropped > 0 && (
                <p role="status" className="mb-4 rounded-xl bg-sage px-4 py-3 text-sm text-forest">
                    {dropped === 1 ? "One listing you picked is" : `${dropped} listings you picked are`} no longer published, so{" "}
                    {dropped === 1 ? "it was" : "they were"} removed from the comparison.
                </p>
            )}
            {enough && result.loading && <Loading text="Building comparison…" />}
            {enough && !missing.length && <ErrorBox error={result.error} onRetry={result.reload} />}

            {items.length > 0 && (
                <>
                    <Card className="mb-6 grid gap-4 py-4 text-sm sm:grid-cols-3">
                        <div>
                            <p className="eyebrow">Properties</p>
                            <p className="font-semibold">{items.length} selected</p>
                        </div>
                        <div>
                            <p className="eyebrow">Monthly rent range</p>
                            <p className="font-semibold">
                                {money(Math.min(...items.map((p) => p.pricing.monthlyRent)))} – {money(Math.max(...items.map((p) => p.pricing.monthlyRent)))}
                            </p>
                        </div>
                        <div>
                            <p className="eyebrow">Complete cost estimates</p>
                            <p className="font-semibold">
                                {monthlyTotals.filter((v) => v !== null).length} of {items.length}
                            </p>
                        </div>
                    </Card>

                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                        <label className="flex items-center gap-2">
                            <input type="checkbox" className="accent-forest" checked={onlyDifferences} onChange={(e) => setOnlyDifferences(e.target.checked)} />
                            Only show differences
                        </label>
                        <span className="text-xs text-muted">Scroll sideways on small screens; the attribute names stay put.</span>
                    </div>

                    <Card className="overflow-x-auto p-0">
                        <table className="w-full min-w-[720px] text-sm">
                            <thead>
                                <tr>
                                    <th className="sticky left-0 z-10 w-56 bg-panel px-4 py-4 text-left align-bottom">
                                        <p className="eyebrow">Attributes</p>
                                    </th>
                                    {items.map((p) => (
                                        <th key={p.id} className="px-4 py-4 text-left align-top font-normal">
                                            <PropertyImage property={{ _id: p.id }} tryPhoto className="mb-3 h-28 rounded-xl">
                                                <button
                                                    type="button"
                                                    onClick={() => compare.remove(String(p.id))}
                                                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-forest"
                                                    aria-label={`Remove ${p.title}`}
                                                >
                                                    ×
                                                </button>
                                            </PropertyImage>
                                            <p className="text-xs text-muted">{[p.address?.area, p.address?.city].filter(Boolean).join(", ")}</p>
                                            <Link href={`/properties/${p.id}`} className="font-semibold hover:text-forest">
                                                {p.title}
                                            </Link>
                                            <p className="text-xl font-semibold text-forest">
                                                {money(p.pricing.monthlyRent)}
                                                <span className="text-xs font-normal text-muted">/mo</span>
                                            </p>
                                            <div className="mt-2 flex flex-wrap gap-2 text-xs">
                                                <Link href={`/properties/${p.id}`} className="rounded-full bg-forest px-3 py-1.5 font-medium text-white">
                                                    View listing
                                                </Link>
                                                <Link href={`/properties/${p.id}#contact`} className="rounded-full border border-line px-3 py-1.5 hover:border-moss">
                                                    Request viewing
                                                </Link>
                                            </div>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                                <Group title="Costs" columns={items.length}>
                                    <Row
                                        {...diff}
                                        title="Monthly rent"
                                        cells={items.map((p) => money(p.pricing.monthlyRent))}
                                        best={bestIndex(items.map((p) => p.pricing.monthlyRent))}
                                        bestLabel="Lowest rent"
                                    />
                                    <Row {...diff} title="Service charge" hint="Per month, from the listing" cells={items.map((p) => money(p.pricing.monthlyServiceCharge))} />
                                    <Row
                                        {...diff}
                                        title="Maintenance charge"
                                        hint="Per month, when charged separately"
                                        cells={items.map((p) => money(p.pricing.monthlyMaintenanceCharge, { unknown: "Not separate" }))}
                                    />
                                    <Row
                                        highlight
                                        title="Estimated monthly total"
                                        values={monthlyTotals}
                                        hint="Rent plus recurring charges"
                                        cells={monthlyTotals.map((v, i) => <strong key={i} className="text-lg">{money(v)}</strong>)}
                                        best={bestIndex(monthlyTotals)}
                                        bestLabel="Lowest monthly"
                                    />
                                    <Row
                                        highlight
                                        title="Estimated move-in total"
                                        values={moveInTotals}
                                        hint="First month, advance rent, deposit"
                                        cells={moveInTotals.map((v, i) => <strong key={i} className="text-lg">{money(v)}</strong>)}
                                        best={bestIndex(moveInTotals)}
                                        bestLabel="Lowest upfront"
                                    />
                                    <Row {...diff} title="Security deposit" cells={items.map((p) => money(p.rentalCosts.pricing.securityDeposit))} />
                                    <Row
                                        {...diff}
                                        title="Undisclosed costs"
                                        values={items.map((p) => (p.rentalCosts.moveIn.complete ? 0 : p.rentalCosts.moveIn.missingComponents.length + p.rentalCosts.unknownCosts.length))}
                                        cells={items.map((p, i) => (p.rentalCosts.moveIn.complete ? "None" : <span key={i} className="text-amber-ink">{p.rentalCosts.moveIn.missingComponents.length + p.rentalCosts.unknownCosts.length} item(s)</span>))} />
                                </Group>
                                <Group title="Home" columns={items.length}>
                                    <Row {...diff} title="Type" cells={items.map((p) => label(p.propertyType))} />
                                    <Row {...diff} title="Bedrooms & bathrooms" cells={items.map((p) => `${p.bedrooms} bed · ${p.bathrooms} bath`)} />
                                    <Row
                                        {...diff}
                                        title="Floor area"
                                        cells={items.map((p) => (p.areaSqft ? `${p.areaSqft} sq ft` : "—"))}
                                        best={bestIndex(items.map((p) => p.areaSqft ?? null), { highest: true })}
                                        bestLabel="Largest"
                                    />
                                    <Row
                                        {...diff}
                                        title="Rent per sq ft"
                                        hint="Monthly rent ÷ floor area"
                                        cells={rentPerSqft.map((v) => (v === null ? "—" : `BDT ${v}`))}
                                        values={rentPerSqft}
                                        best={bestIndex(rentPerSqft)}
                                        bestLabel="Best value"
                                    />
                                    <Row {...diff} title="Floor" cells={items.map((p) => (p.floor === 0 ? "Ground" : p.floor ?? "—"))} />
                                    <Row {...diff} title="Furnishing" cells={items.map((p) => label(p.furnishing))} />
                                    <Row {...diff} title="Lease length" cells={items.map((p) => (p.leaseDurationMonths ? `${p.leaseDurationMonths} months` : "—"))} />
                                    <Row {...diff} title="Available from" cells={items.map((p) => date(p.availabilityDate))} />
                                </Group>
                                {amenities.length > 0 && (
                                    <Group title="Amenities" columns={items.length}>
                                        {amenities.map((amenity) => (
                                            <Row
                                                key={amenity}
                                                {...diff}
                                                title={amenity}
                                                values={items.map((p) => p.amenities.includes(amenity))}
                                                cells={items.map((p, i) => (p.amenities.includes(amenity) ? <span key={i} className="text-forest">✓ Yes</span> : <span key={i} className="text-muted">—</span>))} />
                                        ))}
                                    </Group>
                                )}
                                <Group title="Mapped places nearby" columns={items.length}>
                                    {CATEGORIES.map((category) => (
                                        <Row
                                            key={category}
                                            {...diff}
                                            title={label(category)}
                                            cells={items.map((p) => (p.nearbyPlaces.cacheAvailable ? p.nearbyPlaces[category] : "Not loaded"))}
                                            best={bestIndex(items.map((p) => (p.nearbyPlaces.cacheAvailable ? p.nearbyPlaces[category] : null)), { highest: true })}
                                            bestLabel="Most mapped"
                                        />
                                    ))}
                                </Group>
                            </tbody>
                        </table>
                    </Card>

                    {maxMonthly > 0 && (
                        <Card className="mt-6 grid gap-6 md:grid-cols-[260px_1fr]">
                            <div>
                                <p className="eyebrow mb-1">Estimated monthly total</p>
                                <h2 className="text-xl">Monthly cost side by side</h2>
                                <p className="mt-1 text-xs text-muted">Listings with undisclosed costs have no total and aren't shown.</p>
                            </div>
                            <div className="space-y-3 text-sm">
                                {items.map((p, i) =>
                                    monthlyTotals[i] === null ? null : (
                                        <div key={p.id}>
                                            <div className="mb-1 flex justify-between">
                                                <span>{p.title}</span>
                                                <strong>{money(monthlyTotals[i])}</strong>
                                            </div>
                                            <div className="h-3 rounded-full bg-mist">
                                                <div className="h-3 rounded-full bg-forest" style={{ width: `${(monthlyTotals[i] / maxMonthly) * 100}%` }} />
                                            </div>
                                        </div>
                                    )
                                )}
                            </div>
                        </Card>
                    )}

                    <div className="mt-6 grid gap-4 md:grid-cols-2">
                        <Disclaimer title="Cost figures">{COST_DISCLAIMER}</Disclaimer>
                        <Disclaimer title="Nearby places">
                            Counts are mapped OpenStreetMap places within each listing's loaded radius (straight-line). They may be incomplete and don't describe safety or
                            quality. © OpenStreetMap contributors.
                        </Disclaimer>
                    </div>
                </>
            )}
        </div>
    );
}
