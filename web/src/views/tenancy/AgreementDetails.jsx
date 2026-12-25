"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api, downloadAuthenticated, openPrivateFile, uploadFile } from "../../lib/api";
import { useApi } from "../../hooks/useApi";
import { date, dateTime, label, money } from "../../lib/format";
import { paymentsTotal } from "../../lib/payments";
import { useAgreement } from "./useAgreement";
import IntegrityCheck from "./IntegrityCheck";
import LegalChecks from "./LegalChecks";
import ObligationsPanel from "./ObligationsPanel";
import { Badge, Button, Card, Disclaimer, Empty, ErrorBox, Field, Loading, StatusBadge, Tabs } from "../../components/ui";
import NotFound from "../NotFound";

const AGREEMENT_STATUSES = ["draft", "shared", "under_review", "disputed", "archived"];
const PAYMENT_TYPES = ["rent", "deposit", "advance", "utilities", "fee", "other"];
const TABS = [
    { value: "overview", label: "Overview" },
    { value: "legal", label: "Legal checks" },
    { value: "obligations", label: "Obligations" },
    { value: "payments", label: "Payments" },
    { value: "activity", label: "Activity" },
];

function useAction(reload) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    async function run(action) {
        setBusy(true);
        setError(null);
        try {
            await action();
            await reload();
            return true;
        } catch (err) {
            setError(err);
            return false;
        } finally {
            setBusy(false);
        }
    }
    return { busy, error, run };
}

function Party({ title, user, note }) {
    return (
        <div className="rounded-xl border border-line p-4">
            <p className="eyebrow mb-2">{title}</p>
            {user ? (
                <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-forest text-sm text-white">{user.displayName?.slice(0, 2).toUpperCase()}</span>
                    <div>
                        <p className="font-semibold">{user.displayName}</p>
                        <p className="text-xs text-muted">{note ?? label(user.role)}</p>
                    </div>
                </div>
            ) : (
                <p className="text-sm text-muted">Not assigned</p>
            )}
        </div>
    );
}

function ReportCard({ agreementId }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    async function download() {
        setBusy(true);
        setError(null);
        try {
            await downloadAuthenticated(`/tenancy/agreements/${agreementId}/evidence-report?format=pdf`, `neve-dispute-report-${agreementId}.pdf`);
        } catch (err) {
            setError(err);
        } finally {
            setBusy(false);
        }
    }
    return (
        <Card>
            <h2 className="mb-1 text-xl">Dispute report</h2>
            <p className="mb-3 text-sm text-muted">
                A PDF with the chronology, clauses and the legal sources they cite, payments, evidence, messages, conflicts, gaps and limitations, to take to a
                mediator, lawyer or authority. It doesn't decide who is right.
            </p>
            <ErrorBox error={error} />
            <Button variant="secondary" disabled={busy} onClick={download}>
                {busy ? "Preparing PDF…" : "Download PDF report"}
            </Button>
        </Card>
    );
}

function AttachDocument({ agreementId, action }) {
    const [file, setFile] = useState(null);
    return (
        <form
            className="mt-2 flex flex-wrap items-end gap-3 rounded-xl bg-mist p-4 text-sm"
            onSubmit={async (event) => {
                event.preventDefault();
                if (!file) return;
                await action.run(async () => {
                    const fileId = await uploadFile(file, { purpose: "tenancy_evidence" });
                    await api.patch(`/tenancy/agreements/${agreementId}/document`, { fileId });
                });
            }}
        >
            <Field label="Add the signed agreement" hint="PDF, a photo or a text file. Once added it can't be replaced.">
                <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp,text/plain" className="field" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
            <Button type="submit" disabled={!file || action.busy}>
                {action.busy ? "Uploading…" : "Add document"}
            </Button>
        </form>
    );
}

function Overview({ agreement, canEdit, action }) {
    const [status, setStatus] = useState(agreement.status);
    const id = agreement._id;
    return (
        <div className="space-y-6">
            <Card>
                <h2 className="mb-4 text-xl">Contracting parties</h2>
                <div className="grid gap-3 md:grid-cols-2">
                    <Party title="Renter" user={agreement.renter} />
                    <Party title="Landlord" user={agreement.landlord} />
                </div>
            </Card>
            <Card>
                <h2 className="mb-3 text-xl">Agreement document</h2>
                {agreement.documentFile ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-mist p-4 text-sm">
                        <div>
                            <p className="font-semibold">{agreement.documentFile.originalName}</p>
                            <p className="text-xs text-muted">{agreement.documentFile.mimeType} · {Math.round((agreement.documentFile.sizeBytes ?? 0) / 1024)} KB</p>
                        </div>
                        <Button variant="secondary" onClick={() => openPrivateFile(agreement.documentFile._id)}>
                            Open document
                        </Button>
                    </div>
                ) : (
                    <>
                        <p className="text-sm text-muted">No document is attached yet.</p>
                        {canEdit && <AttachDocument agreementId={id} action={action} />}
                    </>
                )}
                <p className="mt-2 text-xs text-muted">Links are private and expire after a few minutes. Opening a file is recorded in the access log.</p>
            </Card>
            <ReportCard agreementId={id} />
            {canEdit && (
                <Card>
                    <h2 className="mb-3 text-xl">Agreement status</h2>
                    <div className="flex flex-wrap gap-2">
                        <select className="field max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
                            {AGREEMENT_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                    {label(s)}
                                </option>
                            ))}
                        </select>
                        <Button disabled={action.busy || status === agreement.status} onClick={() => action.run(() => api.patch(`/tenancy/agreements/${id}/status`, { status }))}>
                            Update status
                        </Button>
                    </div>
                </Card>
            )}
        </div>
    );
}

// Attaches a receipt to a payment recorded without one.
function AttachReceipt({ agreementId, paymentId, action }) {
    return (
        <label className="ml-2 cursor-pointer text-xs text-forest underline">
            Attach receipt
            <input
                type="file"
                className="sr-only"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                disabled={action.busy}
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    action.run(async () => {
                        const receiptFileId = await uploadFile(file, { purpose: "tenancy_evidence" });
                        await api.patch(`/tenancy/agreements/${agreementId}/payments/${paymentId}`, { receiptFileId });
                    });
                }}
            />
        </label>
    );
}

function Payments({ agreement, canEdit, action }) {
    const blank = { paymentType: "rent", amountBdt: "", paidAt: "", payer: "renter", reference: "" };
    const [form, setForm] = useState(blank);
    const [file, setFile] = useState(null);
    const id = agreement._id;
    const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
    const payments = [...(agreement.payments ?? [])].sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));

    async function add(event) {
        event.preventDefault();
        const ok = await action.run(async () => {
            const receiptFileId = file ? await uploadFile(file, { purpose: "tenancy_evidence" }) : null;
            await api.post(`/tenancy/agreements/${id}/payments`, {
                paymentType: form.paymentType,
                amountBdt: Number(form.amountBdt),
                paidAt: new Date(form.paidAt).toISOString(),
                payer: form.payer,
                reference: form.reference.trim(),
                receiptFileId,
            });
        });
        if (ok) {
            setForm(blank);
            setFile(null);
        }
    }

    return (
        <div className="space-y-6">
            <Card className="overflow-x-auto p-0">
                <table className="w-full min-w-[640px] text-sm">
                    <thead className="bg-mist text-left">
                        <tr>
                            {["Date", "Type", "Amount", "Paid by", "Reference", "Status", ""].map((h) => (
                                <th key={h} className="px-4 py-3 text-xs uppercase tracking-wide text-muted">
                                    {h}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                        {payments.length === 0 && (
                            <tr>
                                <td colSpan={7} className="px-4 py-6 text-center text-muted">
                                    No payments recorded.
                                </td>
                            </tr>
                        )}
                        {payments.map((p) => (
                            <tr key={p._id}>
                                <td className="px-4 py-3">{date(p.paidAt)}</td>
                                <td className="px-4 py-3">{label(p.paymentType)}</td>
                                <td className="px-4 py-3 font-semibold">{money(p.amountBdt)}</td>
                                <td className="px-4 py-3">{label(p.payer)}</td>
                                <td className="px-4 py-3">
                                    {p.reference || "—"}
                                    {p.receiptFile && (
                                        <button type="button" className="ml-2 text-forest underline" onClick={() => openPrivateFile(p.receiptFile._id ?? p.receiptFile)}>
                                            Receipt
                                        </button>
                                    )}
                                    {!p.receiptFile && p.paymentType === "rent" && (
                                        <>
                                            <Badge tone="amber" className="ml-2">No receipt</Badge>
                                            {canEdit && <AttachReceipt agreementId={id} paymentId={p._id} action={action} />}
                                        </>
                                    )}
                                </td>
                                <td className="px-4 py-3">
                                    <StatusBadge status={p.status} />
                                </td>
                                <td className="px-4 py-3 text-right">
                                    {canEdit && (
                                        <button
                                            type="button"
                                            className="text-xs text-forest underline"
                                            disabled={action.busy}
                                            onClick={() =>
                                                action.run(() =>
                                                    api.patch(`/tenancy/agreements/${id}/payments/${p._id}`, { status: p.status === "disputed" ? "recorded" : "disputed" })
                                                )
                                            }
                                        >
                                            {p.status === "disputed" ? "Mark recorded" : "Dispute"}
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Card>
            {canEdit && (
                <Card>
                    <h2 className="mb-4 text-xl">Record a payment</h2>
                    <form onSubmit={add} className="grid gap-4 text-sm md:grid-cols-2">
                        <Field label="Type">
                            <select className="field" value={form.paymentType} onChange={set("paymentType")}>
                                {PAYMENT_TYPES.map((t) => (
                                    <option key={t} value={t}>
                                        {label(t)}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Amount (BDT) *">
                            <input type="number" min="0.01" step="0.01" required className="field" value={form.amountBdt} onChange={set("amountBdt")} />
                        </Field>
                        <Field label="Paid on *">
                            <input type="date" required className="field" value={form.paidAt} onChange={set("paidAt")} />
                        </Field>
                        <Field label="Paid by">
                            <select className="field" value={form.payer} onChange={set("payer")}>
                                <option value="renter">The renter</option>
                                <option value="landlord">The landlord</option>
                            </select>
                        </Field>
                        <Field label="Reference" className="md:col-span-2">
                            <input className="field" maxLength={200} placeholder="bKash / bank reference" value={form.reference} onChange={set("reference")} />
                        </Field>
                        <Field
                            label="Receipt (optional)"
                            className="md:col-span-2"
                            hint={
                                form.paymentType === "rent"
                                    ? "Section 13 of the Premises Rent Control Act says the landlord must give a signed receipt for every rent payment. Attach it if you have one."
                                    : undefined
                            }
                        >
                            <input type="file" className="field" accept="application/pdf,image/jpeg,image/png,image/webp,text/plain" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                        </Field>
                        <div className="md:col-span-2">
                            <Button type="submit" disabled={action.busy}>
                                Record payment
                            </Button>
                        </div>
                    </form>
                    <p className="mt-3 text-xs text-muted">Payment records are user-entered and aren't verified by Neve.</p>
                </Card>
            )}
        </div>
    );
}

function Activity({ agreement }) {
    const events = [...(agreement.auditTrail ?? [])].reverse().slice(0, 100);
    return (
        <Card>
            <h2 className="mb-3 text-xl">Activity</h2>
            {events.length === 0 && <p className="text-sm text-muted">No activity yet.</p>}
            <ul className="space-y-2 text-sm">
                {events.map((e, i) => (
                    <li key={e._id ?? i} className="flex justify-between gap-3 border-b border-line pb-2">
                        <span>
                            {label(e.action)} <span className="text-xs text-muted">· {label(e.targetType)}</span>
                        </span>
                        <span className="whitespace-nowrap text-xs text-muted">{dateTime(e.createdAt)}</span>
                    </li>
                ))}
            </ul>
        </Card>
    );
}

export default function AgreementDetails() {
    const { agreementId } = useParams();
    // A link such as /agreements/<id>?tab=legal opens that tab. The first render
    // shows the loading state on server and client alike, so reading the URL
    // here can't cause a hydration mismatch.
    const [tab, setTab] = useState(() => {
        const requested = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("tab");
        return TABS.some((t) => t.value === requested) ? requested : "overview";
    });
    const { agreement, loading, error, reload, isParticipant, readOnly } = useAgreement(agreementId);
    const legal = useApi(() => api.get(`/tenancy/agreements/${agreementId}/legal-compliance`), [agreementId]);
    // Payments, clauses and receipts change the legal checks, so both reload.
    const action = useAction(async () => {
        await reload();
        legal.reload();
    });

    if (loading && !agreement) return <Loading text="Loading agreement…" />;
    if (error?.status === 404 || error?.status === 400) return <NotFound />;
    if (error && !agreement) return <ErrorBox error={error} onRetry={reload} />;

    const openObligations = (agreement.obligations ?? []).filter((o) => o.status === "open").length;
    const recorded = paymentsTotal((agreement.payments ?? []).filter((p) => p.status === "recorded"));
    const legalSummary = legal.data?.data?.summary;
    const legalAttention = (legalSummary?.may_conflict ?? 0) + (legalSummary?.needs_review ?? 0);
    const tabs = TABS.map((t) => (t.value === "legal" && legalAttention ? { ...t, label: `Legal checks (${legalAttention})` } : t));

    return (
        <div>
            <nav className="mb-2 text-xs text-muted">
                <Link href="/agreements" className="hover:text-forest">Tenancy dashboard</Link> / {agreement.title}
            </nav>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <div className="mb-2 flex flex-wrap gap-2">
                        <StatusBadge status={agreement.status} />
                        <Badge tone="gray">{agreement.jurisdiction ?? "Bangladesh"}</Badge>
                        {readOnly && <Badge tone="amber">Read-only access</Badge>}
                    </div>
                    <h1 className="text-3xl md:text-4xl">{agreement.title}</h1>
                    <p className="mt-1 text-sm text-muted">{agreement.property?.title} · {[agreement.property?.address?.area, agreement.property?.address?.city].filter(Boolean).join(", ")}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button as={Link} href={`/agreements/${agreement._id}/clauses`} variant="outline">Clauses</Button>
                    <Button as={Link} href={`/agreements/${agreement._id}/risks`} variant="outline">Risk check</Button>
                    <Button as={Link} href={`/agreements/${agreement._id}/documents`} variant="outline">Documents</Button>
                    <Button as={Link} href={`/agreements/${agreement._id}/evidence`} variant="outline">Evidence graph</Button>
                    <Button as={Link} href={`/agreements/${agreement._id}/condition`} variant="outline">Condition reports</Button>
                    <Button as={Link} href={`/agreements/${agreement._id}/maintenance`} variant="outline">Maintenance</Button>
                    <Button as={Link} href={`/copilot?agreementId=${agreement._id}`} variant="outline">Ask Legal Copilot</Button>
                    {isParticipant && <Button as={Link} href={`/agreements/${agreement._id}/cases`}>Dispute cases</Button>}
                </div>
            </div>

            <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                    <p className="eyebrow">Term</p>
                    <p className="mt-1 text-lg">{agreement.startAt ? `${date(agreement.startAt)} – ${date(agreement.endAt)}` : "Not recorded"}</p>
                </Card>
                <Card>
                    <p className="eyebrow">Monthly rent</p>
                    <p className="mt-1 text-2xl font-semibold">{money(agreement.monthlyRentBdt, { unknown: "Not recorded" })}</p>
                    <p className="text-xs text-muted">Advance {money(agreement.advanceRentBdt, { unknown: "not recorded" })}</p>
                </Card>
                <Card>
                    <p className="eyebrow">Deposit</p>
                    <p className="mt-1 text-2xl font-semibold">{money(agreement.depositBdt, { unknown: "Not recorded" })}</p>
                </Card>
                <Card>
                    <p className="eyebrow">Records</p>
                    <p className="mt-1 text-sm">
                        {agreement.clauses?.length ?? 0} clauses · {openObligations} open obligations · {money(recorded)} payments recorded
                    </p>
                </Card>
            </div>

            <Tabs tabs={tabs} active={tab} onChange={setTab} />
            <div className="mb-4">
                <ErrorBox error={action.error} />
            </div>

            <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
                <div>
                    {tab === "overview" && <Overview agreement={agreement} canEdit={isParticipant} action={action} />}
                    {tab === "legal" && <LegalChecks agreement={agreement} legal={legal} onShowPayments={() => setTab("payments")} />}
                    {tab === "obligations" && <ObligationsPanel agreement={agreement} canAdd={isParticipant} canUpdate={isParticipant} action={action} />}
                    {tab === "payments" && <Payments agreement={agreement} canEdit={isParticipant} action={action} />}
                    {tab === "activity" && (
                        <div className="space-y-6">
                            <IntegrityCheck agreementId={agreement._id} />
                            <Activity agreement={agreement} />
                        </div>
                    )}
                </div>
                <aside className="space-y-4">
                    <Disclaimer title="Not legal advice">
                        Clauses, obligations and payments are entered by the people on this agreement. Neve doesn't read the document, verify payments or decide
                        who is responsible.
                    </Disclaimer>
                    <Card className="text-sm">
                        <p className="eyebrow mb-2">Created</p>
                        <p>{dateTime(agreement.createdAt)}</p>
                        <p className="eyebrow mb-2 mt-3">Last updated</p>
                        <p>{dateTime(agreement.updatedAt)}</p>
                    </Card>
                </aside>
            </div>
        </div>
    );
}
