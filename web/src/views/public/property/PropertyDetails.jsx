"use client";
import { LandlordSummary } from "../PublicProfile";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "../../../lib/api";
import { date, label, money } from "../../../lib/format";
import { useApi } from "../../../hooks/useApi";
import { useSaved } from "../../../hooks/useSaved";
import { useCompare } from "../../../lib/compare";
import { useAuth } from "../../../context/AuthContext";
import LazySection from "../../../components/LazySection";
import MapView from "../../../components/MapView";
import { PropertyImage } from "../../../components/PropertyCard";
import { COST_DISCLAIMER, MissingList } from "../../../components/CostBreakdown";
import { Badge, Button, Card, Disclaimer, ErrorBox, Loading } from "../../../components/ui";
import Reviews from "./Reviews";
import NotFound from "../../NotFound";

const REPORT_REASONS = ["duplicate_listing", "inaccurate_details", "suspicious_payment", "misleading_photos", "unavailable_property", "other"];
const CATEGORIES = ["healthcare", "education", "groceries", "transport", "banking", "recreation", "food"];

// Full-screen photo viewer: arrow keys move between photos, Escape closes it.
function Lightbox({ images, index, onIndex, onClose, title }) {
    const count = images.length;
    const go = useCallback((step) => onIndex((index + step + count) % count), [index, count, onIndex]);
    const dialog = useRef(null);
    const closeButton = useRef(null);

    // Focus moves into the viewer, stays there while it's open, and goes back
    // to what opened it when it closes.
    useEffect(() => {
        const opener = document.activeElement;
        closeButton.current?.focus();
        return () => opener?.focus?.();
    }, []);

    useEffect(() => {
        const onKey = (event) => {
            if (event.key === "Escape") onClose();
            else if (event.key === "ArrowRight") go(1);
            else if (event.key === "ArrowLeft") go(-1);
            else if (event.key === "Tab") {
                const focusable = [...(dialog.current?.querySelectorAll("button") ?? [])];
                if (!focusable.length) return;
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                } else if (!dialog.current.contains(document.activeElement)) {
                    event.preventDefault();
                    first.focus();
                }
            }
        };
        window.addEventListener("keydown", onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = overflow;
        };
    }, [go, onClose]);

    const image = images[index];
    return (
        <div ref={dialog} role="dialog" aria-modal="true" aria-label={`Photos of ${title}`} className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white" onClick={onClose}>
            <div className="flex items-center justify-between p-4 text-sm">
                <span>
                    {index + 1} / {count}
                </span>
                <button ref={closeButton} type="button" className="rounded-full px-3 py-1.5 hover:bg-white/10" onClick={onClose} aria-label="Close photos">
                    ✕ Close
                </button>
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6" onClick={(e) => e.stopPropagation()}>
                <img src={image.url} alt={image.name ?? title} className="max-h-full max-w-full rounded-lg object-contain" />
                {count > 1 && (
                    <>
                        <button type="button" aria-label="Previous photo" onClick={() => go(-1)} className="absolute left-4 top-1/2 h-12 w-12 -translate-y-1/2 rounded-full bg-white/10 text-2xl hover:bg-white/20">
                            ‹
                        </button>
                        <button type="button" aria-label="Next photo" onClick={() => go(1)} className="absolute right-4 top-1/2 h-12 w-12 -translate-y-1/2 rounded-full bg-white/10 text-2xl hover:bg-white/20">
                            ›
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}

function Gallery({ property }) {
    const [active, setActive] = useState(0);
    const [viewer, setViewer] = useState(false);
    // The listing holds file IDs; the media endpoint turns them into short-lived image links.
    const media = useApi(() => api.get(`/property-images/${property.id}`, null, { auth: false }), [property.id]);
    const images = media.data?.images ?? [];
    if (!images.length) {
        return <PropertyImage property={{ _id: property.id }} className="h-80 rounded-2xl md:h-[420px]" />;
    }
    const step = (n) => setActive((i) => (i + n + images.length) % images.length);
    return (
        <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
            <div className="group relative">
                <button type="button" className="block w-full" onClick={() => setViewer(true)} aria-label="Open photo viewer">
                    <img src={images[active].url} alt={images[active].name ?? property.title} className="h-80 w-full cursor-zoom-in rounded-2xl object-cover md:h-[420px]" />
                </button>
                {images.length > 1 && (
                    <>
                        <button type="button" aria-label="Previous photo" onClick={() => step(-1)} className="absolute left-3 top-1/2 h-10 w-10 -translate-y-1/2 rounded-full bg-white/90 text-xl text-ink opacity-0 shadow transition group-hover:opacity-100 focus:opacity-100">
                            ‹
                        </button>
                        <button type="button" aria-label="Next photo" onClick={() => step(1)} className="absolute right-3 top-1/2 h-10 w-10 -translate-y-1/2 rounded-full bg-white/90 text-xl text-ink opacity-0 shadow transition group-hover:opacity-100 focus:opacity-100">
                            ›
                        </button>
                    </>
                )}
                <button type="button" onClick={() => setViewer(true)} className="absolute bottom-3 right-3 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-ink shadow hover:bg-white">
                    {active + 1} / {images.length} · View all photos
                </button>
            </div>
            <div className="grid grid-cols-2 content-start gap-3 md:grid-cols-2">
                {images.slice(0, 4).map((image, index) => (
                    <button key={image.id} type="button" onClick={() => setActive(index)} className={`overflow-hidden rounded-xl ${index === active ? "ring-2 ring-forest" : ""}`}>
                        <img loading="lazy" decoding="async" src={image.url} alt={image.name ?? ""} className="h-32 w-full object-cover md:h-[202px]" />
                    </button>
                ))}
            </div>
            {images.length > 4 && (
                <div className="flex gap-2 overflow-x-auto md:col-span-2">
                    {images.slice(4).map((image, i) => (
                        <button key={image.id} type="button" onClick={() => setActive(i + 4)} className={`shrink-0 overflow-hidden rounded-lg ${i + 4 === active ? "ring-2 ring-forest" : ""}`}>
                            <img loading="lazy" decoding="async" src={image.url} alt="" className="h-16 w-24 object-cover" />
                        </button>
                    ))}
                </div>
            )}
            {viewer && <Lightbox images={images} index={active} onIndex={setActive} onClose={() => setViewer(false)} title={property.title} />}
        </div>
    );
}

// Uses the device's share sheet where there is one, otherwise copies the link.
function ShareButton({ title }) {
    const [copied, setCopied] = useState(false);
    async function share() {
        const url = window.location.href;
        try {
            if (navigator.share) {
                await navigator.share({ title, url });
                return;
            }
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // The person closed the share sheet, or the clipboard was refused.
        }
    }
    return (
        <Button variant="outline" onClick={share}>
            {copied ? "✓ Link copied" : "Share"}
        </Button>
    );
}

function Fact({ title, value }) {
    return (
        <div className="rounded-xl bg-mist px-3 py-2">
            <p className="eyebrow">{title}</p>
            <p className="mt-1 font-semibold">{value ?? "—"}</p>
        </div>
    );
}

function TrustPanel({ propertyId }) {
    const trust = useApi(() => api.get(`/property-trust/${propertyId}`, null, { auth: false }), [propertyId]);
    const data = trust.data?.data;
    return (
        <Card>
            <p className="eyebrow mb-1">Listing trust</p>
            <h2 className="text-2xl">Reviewed trust summaries</h2>
            {trust.loading && <Loading />}
            <ErrorBox error={trust.error} onRetry={trust.reload} />
            {data && (
                <div className="mt-4 space-y-4">
                    {data.claims.length === 0 && data.warnings.length === 0 && (
                        <p className="text-sm text-muted">No reviewed claims or warnings have been published for this listing.</p>
                    )}
                    {data.claims.map((claim) => (
                        <div key={claim._id} className="rounded-xl border border-line p-3 text-sm">
                            <div className="mb-1 flex items-center gap-2">
                                <Badge tone={claim.status === "supported" ? "green" : claim.status === "contradicted" ? "rose" : "gray"}>{label(claim.status)}</Badge>
                                <span className="text-muted">{label(claim.claimType)} claim · reviewed {date(claim.reviewedAt)}</span>
                            </div>
                            <p>{claim.publicSummary}</p>
                        </div>
                    ))}
                    {data.warnings.map((warning) => (
                        <div key={warning._id} className="rounded-xl border border-amber bg-amber/20 p-3 text-sm">
                            <div className="mb-1 flex items-center gap-2">
                                <Badge tone="amber">{label(warning.severity)} warning</Badge>
                                <span className="text-muted">{label(warning.type)} · reviewed {date(warning.reviewedAt)}</span>
                            </div>
                            <p>{warning.publicSummary}</p>
                        </div>
                    ))}
                    <Disclaimer title="What these mean">
                        {data.disclaimer} Signals prompt human review; they don't prove fraud or verify ownership.
                    </Disclaimer>
                    <Disclaimer title="Before you pay a deposit">{data.depositSafety}</Disclaimer>
                </div>
            )}
        </Card>
    );
}

function ActionForm({ title, children, onSubmit, busy, submitLabel, note }) {
    return (
        <form onSubmit={onSubmit} className="space-y-2 rounded-xl border border-line p-3 text-sm">
            <p className="font-semibold">{title}</p>
            {children}
            <Button type="submit" className="w-full" disabled={busy}>
                {submitLabel}
            </Button>
            {note && <p className="text-xs text-muted">{note}</p>}
        </form>
    );
}

function RenterActions({ propertyId }) {
    const [inquiry, setInquiry] = useState("");
    const [inquiryViewing, setInquiryViewing] = useState("");
    const [viewing, setViewing] = useState({ requestedDate: "", message: "" });
    const [state, setState] = useState({ busy: false, error: null, notice: null });
    // Viewings can't be booked in the past; datetime-local wants local time without seconds.
    const [minViewingTime] = useState(() => {
        const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
        return d.toISOString().slice(0, 16);
    });

    async function run(action, notice, reset) {
        setState({ busy: true, error: null, notice: null });
        try {
            await action();
            reset();
            setState({ busy: false, error: null, notice });
        } catch (err) {
            setState({ busy: false, error: err, notice: null });
        }
    }

    return (
        <div id="contact" className="scroll-mt-24 space-y-3">
            <ActionForm
                title="Request a viewing"
                busy={state.busy}
                submitLabel="Request viewing"
                onSubmit={(e) => {
                    e.preventDefault();
                    run(
                        () => api.post("/viewings", { propertyId, requestedDate: new Date(viewing.requestedDate).toISOString(), message: viewing.message.trim() }),
                        "Viewing requested. The landlord will confirm or decline.",
                        () => setViewing({ requestedDate: "", message: "" })
                    );
                }}
            >
                <input type="datetime-local" required min={minViewingTime} className="field" value={viewing.requestedDate} onChange={(e) => setViewing({ ...viewing, requestedDate: e.target.value })} />
                <input className="field" maxLength={500} placeholder="Message (optional)" value={viewing.message} onChange={(e) => setViewing({ ...viewing, message: e.target.value })} />
            </ActionForm>
            <ActionForm
                title="Send an inquiry"
                busy={state.busy}
                submitLabel="Send inquiry"
                note="Keep payments on the record. Be cautious if asked to pay outside the platform."
                onSubmit={(e) => {
                    e.preventDefault();
                    run(
                        () =>
                            api.post("/inquiries", {
                                propertyId,
                                message: inquiry.trim(),
                                ...(inquiryViewing ? { requestedViewingDate: new Date(inquiryViewing).toISOString() } : {}),
                            }),
                        "Inquiry sent. The landlord has been emailed, and we've sent you a copy.",
                        () => {
                            setInquiry("");
                            setInquiryViewing("");
                        }
                    );
                }}
            >
                <textarea required maxLength={2000} className="field min-h-20" placeholder="Ask about availability, costs or the lease" value={inquiry} onChange={(e) => setInquiry(e.target.value)} />
                <label className="block text-xs text-muted">
                    Preferred viewing time (optional)
                    <input type="datetime-local" min={minViewingTime} className="field mt-1" value={inquiryViewing} onChange={(e) => setInquiryViewing(e.target.value)} />
                </label>
            </ActionForm>
            <ErrorBox error={state.error} />
            {state.notice && <p className="rounded-lg bg-sage px-3 py-2 text-sm text-forest">{state.notice}</p>}
        </div>
    );
}

function ReportListing({ propertyId }) {
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({ reason: "inaccurate_details", details: "" });
    const [state, setState] = useState({ busy: false, error: null, done: false });
    if (state.done) return <p className="text-xs text-forest">Thanks. Your report was sent for review.</p>;
    if (!open) {
        return (
            <button type="button" className="text-xs text-muted underline" onClick={() => setOpen(true)}>
                Report this listing
            </button>
        );
    }
    return (
        <form
            className="space-y-2 text-sm"
            onSubmit={async (e) => {
                e.preventDefault();
                setState({ busy: true, error: null, done: false });
                try {
                    await api.post("/property-reports", { propertyId, ...form, details: form.details.trim() });
                    setState({ busy: false, error: null, done: true });
                } catch (err) {
                    setState({ busy: false, error: err, done: false });
                }
            }}
        >
            <select className="field" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}>
                {REPORT_REASONS.map((r) => (
                    <option key={r} value={r}>
                        {label(r)}
                    </option>
                ))}
            </select>
            <textarea className="field" maxLength={1000} placeholder="What's wrong? (optional)" value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} />
            <ErrorBox error={state.error} />
            <div className="flex gap-2">
                <Button type="submit" variant="danger" disabled={state.busy}>
                    Send report
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                    Cancel
                </Button>
            </div>
        </form>
    );
}

export default function PropertyDetails() {
    const { id } = useParams();
    const { status, role } = useAuth();
    const saved = useSaved();
    const compare = useCompare();
    const detail = useApi(() => api.get(`/properties/${id}/detail`, null, { auth: false }), [id]);
    const isRenter = status === "ready" && role === "renter";
    const canReport = status === "ready" && ["renter", "landlord"].includes(role);

    // Record the view for renters (dashboard analytics and recently viewed).
    useEffect(() => {
        if (!isRenter || !detail.data) return;
        api.post(`/properties/${id}/view-event`).catch(() => {});
        api.post(`/users/me/recently-viewed/${id}`).catch(() => {});
    }, [isRenter, id, detail.data]);

    // The page loads after arriving, so a #contact link (e.g. "Request viewing" from favorites) is scrolled to here.
    useEffect(() => {
        if (!detail.data || window.location.hash !== "#contact") return;
        requestAnimationFrame(() => document.getElementById("contact")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }, [detail.data, isRenter]);

    if (detail.loading) return <div className="mx-auto max-w-7xl px-4 md:px-8"><Loading text="Loading property…" /></div>;
    if (detail.error?.status === 404 || detail.error?.status === 400) return <NotFound />;
    if (detail.error) return <div className="mx-auto max-w-7xl px-4 py-8 md:px-8"><ErrorBox error={detail.error} onRetry={detail.reload} /></div>;

    const { property, landlord, rentalCosts: costs, nearbyPlaces } = detail.data;
    const asCard = { _id: property.id };

    return (
        <div className="mx-auto max-w-7xl px-4 py-6 md:px-8">
            <nav className="mb-4 text-xs text-muted">
                <Link href="/properties" className="hover:text-forest">Properties</Link> /{" "}
                {property.address.city && (
                    <>
                        <Link href={`/properties?city=${encodeURIComponent(property.address.city)}`} className="hover:text-forest">{property.address.city}</Link> /{" "}
                    </>
                )}
                {property.address.area && (
                    <>
                        <Link href={`/properties?${new URLSearchParams({ city: property.address.city ?? "", area: property.address.area })}`} className="hover:text-forest">{property.address.area}</Link> /{" "}
                    </>
                )}
                <span className="text-ink">{property.title}</span>
            </nav>

            <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
                <div>
                    <div className="mb-2 flex flex-wrap gap-2">
                        <Badge tone="dark">{label(property.propertyType)}</Badge>
                        <Badge tone="gray">{label(property.furnishing)}</Badge>
                    </div>
                    <h1 className="text-3xl md:text-4xl">{property.title}</h1>
                    <p className="mt-1 text-sm text-muted">
                        {[property.address.area, property.address.city, property.address.country].filter(Boolean).join(", ")}
                        {property.availabilityDate && ` · Available ${date(property.availabilityDate)}`}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <ShareButton title={property.title} />
                    <Button variant="outline" onClick={() => saved.toggle(asCard)}>
                        {saved.isSaved(property.id) ? "♥ Saved" : "♡ Save"}
                    </Button>
                    <Button variant="outline" onClick={() => compare.toggle(property.id)} disabled={!compare.has(property.id) && compare.full}>
                        {compare.has(property.id) ? "✓ In compare" : "+ Compare"}
                    </Button>
                </div>
            </div>
            <ErrorBox error={saved.error} />

            <Gallery property={property} />

            {property.floorPlans.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                    {property.floorPlans.map((plan) => (
                        <a key={plan.id} href={plan.url} target="_blank" rel="noreferrer" className="rounded-lg bg-panel px-3 py-1.5 text-forest">
                            Floor plan: {plan.name ?? "Download"}
                        </a>
                    ))}
                    <span className="self-center text-xs text-muted">Media links expire after 5 minutes. Reload the page to refresh them.</span>
                </div>
            )}

            <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
                <div className="space-y-6">
                    <Card className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
                        <Fact title="Bedrooms" value={property.bedrooms} />
                        <Fact title="Bathrooms" value={property.bathrooms} />
                        <Fact title="Floor area" value={property.areaSqft ? `${property.areaSqft} sq ft` : null} />
                        <Fact title="Floor" value={property.floor === 0 ? "Ground" : property.floor} />
                        <Fact title="Furnishing" value={label(property.furnishing)} />
                        <Fact title="Lease" value={property.leaseDurationMonths ? `${property.leaseDurationMonths} months` : null} />
                    </Card>

                    {landlord && (
                        <Card className="flex flex-wrap items-center gap-4">
                            {landlord.photoURL ? (
                                <img src={landlord.photoURL} alt="" className="h-14 w-14 rounded-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sage text-lg font-semibold text-forest">
                                    {landlord.displayName?.slice(0, 2).toUpperCase()}
                                </span>
                            )}
                            <div>
                                <p className="eyebrow">Listed by</p>
                                <p className="text-lg">{landlord.displayName}</p>
                                <p className="text-xs text-muted">
                                    {label(landlord.role)} · on Neve since {date(landlord.memberSince, { month: "short", year: "numeric" })}
                                </p>
                            </div>
                            <p className="ml-auto max-w-xs text-xs text-muted">Contact details stay private: messages and viewings go through Neve.</p>
                            {landlord.id && <LandlordSummary landlordId={landlord.id} />}
                        </Card>
                    )}

                    <Card>
                        <p className="eyebrow mb-1">About this home</p>
                        <h2 className="mb-3 text-2xl">Description</h2>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-muted">{property.description}</p>
                    </Card>

                    {(property.amenities.length > 0 || property.houseRules.length > 0) && (
                        <Card className="grid gap-6 md:grid-cols-2">
                            <div>
                                <h2 className="mb-3 text-xl">Amenities</h2>
                                {property.amenities.length ? (
                                    <ul className="grid grid-cols-2 gap-2 text-sm">
                                        {property.amenities.map((a) => (
                                            <li key={a} className="rounded-lg bg-mist px-3 py-2">{a}</li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-sm text-muted">None listed.</p>
                                )}
                            </div>
                            <div>
                                <h2 className="mb-3 text-xl">House rules</h2>
                                {property.houseRules.length ? (
                                    <ol className="space-y-2 text-sm">
                                        {property.houseRules.map((rule, i) => (
                                            <li key={rule} className="flex gap-3">
                                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sage text-xs text-forest">{i + 1}</span>
                                                {rule}
                                            </li>
                                        ))}
                                    </ol>
                                ) : (
                                    <p className="text-sm text-muted">None listed.</p>
                                )}
                            </div>
                        </Card>
                    )}

                    <TrustPanel propertyId={property.id} />

                    <Card>
                        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                            <div>
                                <p className="eyebrow mb-1">Local connectivity</p>
                                <h2 className="text-2xl">What's nearby</h2>
                            </div>
                            <Link href={`/properties/${property.id}/neighborhood`} className="text-sm font-semibold text-forest hover:underline">
                                Full neighborhood report →
                            </Link>
                        </div>
                        {property.coordinates && (
                            <MapView
                                className="mb-4 h-64"
                                zoom={15}
                                markers={[{ id: "listing", position: [property.coordinates.latitude, property.coordinates.longitude], popup: property.title }]}
                            />
                        )}
                        {nearbyPlaces.available ? (
                            <>
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                    {CATEGORIES.map((category) => (
                                        <div key={category} className="rounded-xl bg-mist px-3 py-2">
                                            <p className="eyebrow">{label(category)}</p>
                                            <p className="text-xl font-semibold">{nearbyPlaces.counts[category] ?? 0}</p>
                                        </div>
                                    ))}
                                </div>
                                <p className="mt-3 text-xs text-muted">
                                    Within {nearbyPlaces.radiusMeters} m (straight line). {nearbyPlaces.attribution}. Data may be incomplete
                                    {nearbyPlaces.cacheFresh ? "" : " and may be out of date"}.
                                </p>
                            </>
                        ) : (
                            <p className="text-sm text-muted">Nearby places haven't been loaded for this listing yet.</p>
                        )}
                    </Card>

                    <LazySection>
                        <Reviews propertyId={property.id} landlordId={landlord?.id} />
                    </LazySection>
                </div>

                <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
                    <Card>
                        <p className="text-3xl font-semibold text-forest">
                            {money(costs.pricing.monthlyRent)}
                            <span className="text-sm font-normal text-muted"> / month rent</span>
                        </p>
                        <div className="mt-4 space-y-2 text-sm">
                            <p className="eyebrow">Estimated cost</p>
                            <div className="flex justify-between">
                                <span>Monthly total</span>
                                <strong>{money(costs.monthly.estimatedTotal)}</strong>
                            </div>
                            <div className="flex justify-between">
                                <span>Move-in total</span>
                                <strong>{money(costs.moveIn.estimatedTotal)}</strong>
                            </div>
                            {costs.moveIn.breakdown.map((item) => (
                                <div key={`${item.type}-${item.name}`} className="flex justify-between text-xs text-muted">
                                    <span>{item.name}</span>
                                    <span>{money(item.amount)}</span>
                                </div>
                            ))}
                        </div>
                        <MissingList items={costs.moveIn.missingComponents} unknownCosts={costs.unknownCosts} />
                        <p className="mt-3 text-xs text-muted">{COST_DISCLAIMER}</p>
                        <Link href={`/properties/${property.id}/true-cost`} className="mt-3 block text-sm font-semibold text-forest hover:underline">
                            See full cost breakdown →
                        </Link>
                    </Card>

                    {isRenter ? (
                        <RenterActions propertyId={property.id} />
                    ) : status !== "ready" ? (
                        <Card className="text-sm">
                            <p className="mb-3">Sign in as a renter to request a viewing or message the landlord.</p>
                            <Link href={`/sign-in?next=${encodeURIComponent(`/properties/${property.id}`)}`} className="font-semibold text-forest underline">
                                Sign in
                            </Link>
                        </Card>
                    ) : null}

                    {canReport && (
                        <Card>
                            <ReportListing propertyId={property.id} />
                        </Card>
                    )}
                </aside>
            </div>

            {/* Phones: the price and the next step stay in reach while scrolling. */}
            <div className="h-20 lg:hidden" aria-hidden="true" />
            <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-line bg-panel/95 px-4 py-3 backdrop-blur lg:hidden">
                <div>
                    <p className="text-lg font-semibold text-forest">
                        {money(costs.pricing.monthlyRent)}
                        <span className="text-xs font-normal text-muted"> /month</span>
                    </p>
                    <p className="text-xs text-muted">Move-in est. {money(costs.moveIn.estimatedTotal)}</p>
                </div>
                {isRenter ? (
                    <a href="#contact" className="rounded-full bg-forest px-5 py-2.5 text-sm font-medium text-white">
                        Request viewing
                    </a>
                ) : status !== "ready" ? (
                    <Link href={`/sign-in?next=${encodeURIComponent(`/properties/${property.id}`)}`} className="rounded-full bg-forest px-5 py-2.5 text-sm font-medium text-white">
                        Sign in to contact
                    </Link>
                ) : null}
            </div>
        </div>
    );
}
