"use client";

import { useState } from "react";
import { api, openPrivateFile, uploadFile } from "../../lib/api";
import { date, dateTime, label } from "../../lib/format";
import { useApi } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { Badge, Button, Card, Disclaimer, Empty, ErrorBox, Field, Loading, PageHeader, Pagination, StatusBadge, Tabs } from "../../components/ui";

const PAGE_SIZE = 20;
const SOURCE_TYPES = ["act", "ordinance", "rule", "regulation", "court_decision", "official_guidance", "other"];
const TOPICS = ["rent", "deposit", "term", "notice", "maintenance", "utilities", "other"];

// Admins draft, submit, approve, send back, reject, flag and retire sources.
// Nobody approves a source they drafted.
const CFG = {
    base: "/admin/legal-sources",
    transition: (id) => `/admin/legal-sources/${id}/status`,
    create: "/admin/legal-sources",
    update: (id) => `/admin/legal-sources/${id}`,
    flag: (id) => `/admin/legal-sources/${id}/flags`,
    resolveFlag: (id, flagId) => `/admin/legal-sources/${id}/flags/${flagId}`,
    statuses: ["in_review", "approved", "draft", "flagged", "rejected", "retired", "all"],
    initial: "in_review",
    outdated: "/admin/legal-sources/outdated-citations",
};
const FLAG_REASONS = ["questionable_authenticity", "outdated", "incorrect_reference", "wrong_jurisdiction", "misleading_text", "other"];

const DONE_TEXT = {
    submit: "Submitted for review. Another admin can now check and approve it.",
    retire: "Source retired.",
    approve: "Source approved. It can now be cited in agreement explanations.",
    request_changes: "Sent back to the author with your notes.",
    reject: "Source rejected. It won't be used anywhere in Neve.",
};

const EMPTY_SECTION ={ sectionNumber: "", heading: "", text: "", topics: [] };
const APPLICABILITY_SCOPES = ["residential", "commercial", "shared_accommodation", "mixed_use", "all_tenancies"];
const splitList = (value) => [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))];

function blankForm(from) {
    return {
        sourceKey: from?.sourceKey ?? "",
        jurisdiction: from?.jurisdiction ?? "Bangladesh",
        sourceType: from?.sourceType ?? "act",
        title: from?.title ?? "",
        citation: from?.citation ?? "",
        sourceUrl: from?.sourceUrl ?? "",
        language: from?.language ?? "en",
        effectiveFrom: from?.effectiveFrom ? String(from.effectiveFrom).slice(0, 10) : "",
        changeSummary: "",
        applicabilitySummary: from?.applicability?.summary ?? "",
        appliesTo: from?.applicability?.appliesTo ?? [],
        regions: (from?.applicability?.regions ?? []).join(", "),
        exclusions: from?.applicability?.exclusions ?? "",
        sections: from?.sections?.length
            ? from.sections.map((s) => ({ sectionNumber: s.sectionNumber, heading: s.heading ?? "", text: s.text ?? "", topics: s.topics ?? [] }))
            : [{ ...EMPTY_SECTION }],
    };
}

// Create a source (or a new version of one), or edit a draft.
function SourceForm({ initial, editing, onCancel, onSaved }) {
    const cfg = CFG;
    const [form, setForm] = useState(initial);
    const [documentFile, setDocumentFile] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
    const setSection = (i, key, value) =>
        setForm((f) => ({ ...f, sections: f.sections.map((s, j) => (j === i ? { ...s, [key]: value } : s)) }));
    const toggleTopic = (i, topic) => {
        const topics = form.sections[i].topics;
        setSection(i, "topics", topics.includes(topic) ? topics.filter((t) => t !== topic) : [...topics, topic]);
    };

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        const body = {
            jurisdiction: form.jurisdiction.trim(),
            sourceType: form.sourceType,
            title: form.title.trim(),
            citation: form.citation.trim(),
            sourceUrl: form.sourceUrl.trim(),
            language: form.language.trim(),
            effectiveFrom: form.effectiveFrom || null,
            changeSummary: form.changeSummary.trim(),
            applicability: {
                summary: form.applicabilitySummary.trim(),
                appliesTo: form.appliesTo,
                regions: splitList(form.regions),
                exclusions: form.exclusions.trim(),
            },
            sections: form.sections.map((s) => ({ ...s, sectionNumber: s.sectionNumber.trim(), heading: s.heading.trim(), text: s.text.trim() })),
        };
        try {
            if (documentFile) body.documentFileId = await uploadFile(documentFile, { purpose: "legal_source_document" });
            const payload = editing
                ? await api.patch(cfg.update(editing), body)
                : await api.post(cfg.create, { ...body, sourceKey: form.sourceKey.trim().toLowerCase() });
            onSaved(payload.data);
        } catch (err) {
            setError(err);
        } finally {
            setBusy(false);
        }
    }

    return (
        <Card>
            <h2 className="mb-4 text-xl">{editing ? "Edit draft" : initial.sourceKey ? "New version" : "New legal source"}</h2>
            <form onSubmit={submit} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                    <Field label="Source key" hint="Stays the same across versions, e.g. premises-rent-control-act-1991">
                        <input className="field" value={form.sourceKey} disabled={!!editing || !!initial.sourceKey} onChange={(e) => set("sourceKey", e.target.value)} required pattern="[a-z0-9][a-z0-9-]{1,119}" />
                    </Field>
                    <Field label="Title">
                        <input className="field" maxLength={300} value={form.title} onChange={(e) => set("title", e.target.value)} required />
                    </Field>
                    <Field label="Jurisdiction">
                        <input className="field" maxLength={100} value={form.jurisdiction} onChange={(e) => set("jurisdiction", e.target.value)} required />
                    </Field>
                    <Field label="Type">
                        <select className="field" value={form.sourceType} onChange={(e) => set("sourceType", e.target.value)}>
                            {SOURCE_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
                        </select>
                    </Field>
                    <Field label="Citation">
                        <input className="field" maxLength={300} value={form.citation} onChange={(e) => set("citation", e.target.value)} />
                    </Field>
                    <Field label="Official URL" hint="https only">
                        <input className="field" type="url" pattern="https://.*" value={form.sourceUrl} onChange={(e) => set("sourceUrl", e.target.value)} />
                    </Field>
                    <Field label="Effective from">
                        <input className="field" type="date" value={form.effectiveFrom} onChange={(e) => set("effectiveFrom", e.target.value)} />
                    </Field>
                    <Field label="Language">
                        <input className="field" maxLength={40} value={form.language} onChange={(e) => set("language", e.target.value)} />
                    </Field>
                    <Field label="Official document (optional)" hint="PDF or text of the original, so the approving admin can check authenticity" className="md:col-span-2">
                        <input className="field" type="file" accept="application/pdf,text/plain" onChange={(e) => setDocumentFile(e.target.files?.[0] ?? null)} />
                    </Field>
                    <Field label="What changed in this version" className="md:col-span-2">
                        <textarea className="field min-h-16" maxLength={2000} value={form.changeSummary} onChange={(e) => set("changeSummary", e.target.value)} />
                    </Field>
                </div>

                <div className="rounded-xl border border-line p-4">
                    <p className="eyebrow mb-1">Applicability</p>
                    <p className="mb-3 text-xs text-muted">Who and what this source covers, so explanations aren't applied outside its scope.</p>
                    <div className="mb-3 flex flex-wrap gap-3 text-sm">
                        <span className="text-muted">Applies to:</span>
                        {APPLICABILITY_SCOPES.map((scope) => (
                            <label key={scope} className="flex items-center gap-1">
                                <input
                                    type="checkbox"
                                    className="accent-forest"
                                    checked={form.appliesTo.includes(scope)}
                                    onChange={() => set("appliesTo", form.appliesTo.includes(scope) ? form.appliesTo.filter((x) => x !== scope) : [...form.appliesTo, scope])}
                                />
                                {label(scope)}
                            </label>
                        ))}
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                        <Field label="Summary" className="md:col-span-2">
                            <textarea className="field min-h-16" maxLength={2000} value={form.applicabilitySummary} onChange={(e) => set("applicabilitySummary", e.target.value)} />
                        </Field>
                        <Field label="Regions" hint="Comma-separated, e.g. Dhaka City Corporation. Leave empty for the whole jurisdiction.">
                            <input className="field" value={form.regions} onChange={(e) => set("regions", e.target.value)} />
                        </Field>
                        <Field label="Exclusions" hint="What the source does not cover.">
                            <input className="field" maxLength={2000} value={form.exclusions} onChange={(e) => set("exclusions", e.target.value)} />
                        </Field>
                    </div>
                </div>

                <div>
                    <p className="eyebrow mb-2">Sections</p>
                    <div className="space-y-3">
                        {form.sections.map((s, i) => (
                            <div key={i} className="rounded-xl border border-line bg-mist p-3">
                                <div className="grid gap-3 md:grid-cols-[8rem_1fr_auto]">
                                    <input className="field" placeholder="Section no." maxLength={40} value={s.sectionNumber} onChange={(e) => setSection(i, "sectionNumber", e.target.value)} required />
                                    <input className="field" placeholder="Heading (optional)" maxLength={300} value={s.heading} onChange={(e) => setSection(i, "heading", e.target.value)} />
                                    <button
                                        type="button"
                                        disabled={form.sections.length === 1}
                                        onClick={() => set("sections", form.sections.filter((_, j) => j !== i))}
                                        className="text-xs text-rose-ink disabled:opacity-40"
                                    >
                                        Remove
                                    </button>
                                </div>
                                <textarea className="field mt-2 min-h-24" placeholder="Exact text of the section" maxLength={20000} value={s.text} onChange={(e) => setSection(i, "text", e.target.value)} required />
                                <div className="mt-2 flex flex-wrap gap-3 text-xs">
                                    <span className="text-muted">Relevant to:</span>
                                    {TOPICS.map((t) => (
                                        <label key={t} className="flex items-center gap-1">
                                            <input type="checkbox" className="accent-forest" checked={s.topics.includes(t)} onChange={() => toggleTopic(i, t)} />
                                            {label(t)}
                                        </label>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                    <Button type="button" variant="ghost" className="mt-2" onClick={() => set("sections", [...form.sections, { ...EMPTY_SECTION }])}>
                        + Add section
                    </Button>
                </div>

                <ErrorBox error={error} />
                <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save draft" : "Create draft"}</Button>
                    <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
                </div>
            </form>
        </Card>
    );
}

function Flags({ source, onChanged }) {
    const cfg = CFG;
    const [form, setForm] = useState({ reason: "outdated", sectionId: "", note: "" });
    const [resolution, setResolution] = useState({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const flags = source.flags ?? [];
    const sectionNumber = new Map((source.sections ?? []).map((s) => [String(s._id), s.sectionNumber]));

    async function act(fn) {
        setBusy(true);
        setError(null);
        try {
            await fn();
            await onChanged();
        } catch (err) {
            setError(err);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="space-y-3 border-t border-line pt-4">
            <p className="eyebrow">Flags ({flags.filter((f) => !f.resolvedAt).length} open)</p>
            {flags.length === 0 && <p className="text-xs text-muted">No concerns raised.</p>}
            <ul className="space-y-2">
                {[...flags].reverse().map((f) => (
                    <li key={f._id} className={`rounded-xl border px-3 py-2 ${f.resolvedAt ? "border-line opacity-70" : "border-amber"}`}>
                        <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={f.resolvedAt ? "gray" : "amber"}>{label(f.reason)}</Badge>
                            {f.sectionId && <Badge tone="gray">§ {sectionNumber.get(String(f.sectionId)) ?? "?"}</Badge>}
                            <span className="text-xs text-muted">{dateTime(f.createdAt)}</span>
                        </div>
                        <p className="mt-1">{f.note}</p>
                        {f.resolvedAt ? (
                            <p className="mt-1 text-xs text-muted">Resolved {dateTime(f.resolvedAt)}: {f.resolution}</p>
                        ) : (
                            <div className="mt-2 flex gap-2">
                                <input className="field text-xs" maxLength={2000} placeholder="How was it handled?" value={resolution[f._id] ?? ""} onChange={(e) => setResolution({ ...resolution, [f._id]: e.target.value })} />
                                <Button variant="secondary" className="px-3 py-1 text-xs" disabled={busy || !(resolution[f._id] ?? "").trim()} onClick={() => act(() => api.patch(cfg.resolveFlag(source._id, f._id), { resolution: resolution[f._id].trim() }))}>
                                    Resolve
                                </Button>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
            {(
                <div className="space-y-2 rounded-xl bg-mist p-3">
                    <p className="text-xs font-semibold">Flag a concern</p>
                    <div className="grid gap-2 md:grid-cols-2">
                        <select className="field text-xs" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}>
                            {FLAG_REASONS.map((r) => <option key={r} value={r}>{label(r)}</option>)}
                        </select>
                        <select className="field text-xs" value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })}>
                            <option value="">Whole source</option>
                            {(source.sections ?? []).map((s) => <option key={s._id} value={s._id}>§ {s.sectionNumber}</option>)}
                        </select>
                    </div>
                    <textarea className="field min-h-14 text-xs" maxLength={2000} placeholder="What's wrong, and where can it be checked?" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                    <Button
                        variant="outline"
                        className="px-3 py-1 text-xs"
                        disabled={busy || !form.note.trim()}
                        onClick={() =>
                            act(async () => {
                                await api.post(cfg.flag(source._id), { reason: form.reason, note: form.note.trim(), sectionId: form.sectionId || null });
                                setForm({ reason: "outdated", sectionId: "", note: "" });
                            })
                        }
                    >
                        Raise flag
                    </Button>
                </div>
            )}
            <ErrorBox error={error} />
        </div>
    );
}

function Applicability({ applicability }) {
    if (!applicability || (!applicability.summary && !applicability.appliesTo?.length && !applicability.regions?.length && !applicability.exclusions)) return null;
    return (
        <div className="rounded-xl bg-mist px-3 py-2">
            <p className="eyebrow mb-1">Applicability</p>
            {applicability.appliesTo?.length > 0 && (
                <div className="mb-1 flex flex-wrap gap-1">{applicability.appliesTo.map((scope) => <Badge key={scope} tone="gray">{label(scope)}</Badge>)}</div>
            )}
            {applicability.summary && <p>{applicability.summary}</p>}
            {applicability.regions?.length > 0 && <p className="text-xs text-muted">Regions: {applicability.regions.join(", ")}</p>}
            {applicability.exclusions && <p className="text-xs text-muted">Not covered: {applicability.exclusions}</p>}
        </div>
    );
}

function SourceDetail({ id, onClose, onChanged, onEdit, onNewVersion }) {
    const cfg = CFG;
    const { profile } = useAuth();
    const detail = useApi(() => api.get(`${cfg.base}/${id}`), [id]);
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const s = detail.data?.data;

    async function transition(action, confirmText) {
        if (confirmText && !window.confirm(confirmText)) return;
        if (action === "request_changes" && !note.trim()) return setError("Explain the changes needed.");
        if (action === "reject" && !note.trim()) return setError("Explain why the source is rejected.");
        setBusy(true);
        setError(null);
        try {
            await api.patch(cfg.transition(id), { action, ...(note.trim() ? { note: note.trim() } : {}) });
            setNote("");
            detail.reload();
            onChanged(DONE_TEXT[action]);
        } catch (err) {
            setError(err);
        } finally {
            setBusy(false);
        }
    }

    const actions = [];
    if (s) {
        if (s.status === "draft") {
            actions.push(<Button key="edit" variant="outline" onClick={() => onEdit(s)}>Edit</Button>);
            actions.push(<Button key="submit" disabled={busy} onClick={() => transition("submit")}>Submit for review</Button>);
        }
        if (s.status === "approved") actions.push(<Button key="ver" variant="outline" onClick={() => onNewVersion(s)}>New version</Button>);
        if (["approved", "draft"].includes(s.status)) {
            actions.push(
                <Button key="retire" variant="danger" disabled={busy} onClick={() => transition("retire", "Retire this source? It will no longer be used for agreement explanations.")}>
                    {s.status === "approved" ? "Mark outdated" : "Retire"}
                </Button>
            );
        }
    }
    // The approving admin must be someone other than the source's author.
    const ownSource = s && String(s.createdBy?._id ?? s.createdBy) === String(profile?._id);
    if (s && s.status === "in_review" && !ownSource) {
        actions.push(<Button key="approve" disabled={busy} onClick={() => transition("approve")}>Approve</Button>);
        actions.push(<Button key="changes" variant="outline" disabled={busy} onClick={() => transition("request_changes")}>Request changes</Button>);
        actions.push(<Button key="reject" variant="danger" disabled={busy} onClick={() => transition("reject", "Reject this source? It will be excluded from the knowledge base.")}>Reject</Button>);
    }

    return (
        <Card>
            <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                    <h2 className="text-xl">{s?.title ?? "Legal source"}</h2>
                    {s && (
                        <p className="text-xs text-muted">
                            {s.sourceKey} · v{s.version} · {label(s.sourceType)} · {s.jurisdiction}
                        </p>
                    )}
                </div>
                <button type="button" onClick={onClose} className="text-sm text-muted hover:text-ink">Close ✕</button>
            </div>
            {detail.loading && <Loading />}
            <ErrorBox error={detail.error} onRetry={detail.reload} />
            {s && (
                <div className="space-y-4 text-sm">
                    <div className="flex flex-wrap gap-2">
                        <StatusBadge status={s.status} />
                        {s.effectiveFrom && <Badge tone="gray">Effective {date(s.effectiveFrom)}</Badge>}
                        {s.reviewedAt && <Badge tone="gray">Reviewed {date(s.reviewedAt)}</Badge>}
                    </div>
                    {s.citation && <p><span className="text-muted">Citation:</span> {s.citation}</p>}
                    {s.documentFile && (
                        <button type="button" className="mr-3 text-forest underline" onClick={() => openPrivateFile(s.documentFile)}>
                            Uploaded original document
                        </button>
                    )}
                    {s.sourceUrl && (
                        <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-forest underline">Official text ↗</a>
                    )}
                    {s.changeSummary && <p className="rounded-xl bg-mist px-3 py-2 text-muted">{s.changeSummary}</p>}
                    {s.reviewNote && <p className="rounded-xl border border-amber px-3 py-2"><span className="font-medium">Review note:</span> {s.reviewNote}</p>}
                    <Applicability applicability={s.applicability} />
                    {s.status === "in_review" && ownSource && (
                        <p className="rounded-xl bg-sage/60 px-3 py-2">You drafted this source, so another admin must approve, reject or request changes.</p>
                    )}

                    <div>
                        <p className="eyebrow mb-2">Sections ({s.sections?.length ?? 0})</p>
                        <div className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
                            {s.sections?.map((sec) => (
                                <div key={sec.sectionNumber} className="rounded-xl border border-line p-3">
                                    <p className="font-medium">
                                        § {sec.sectionNumber} {sec.heading && `· ${sec.heading}`}
                                    </p>
                                    <p className="mt-1 whitespace-pre-line text-muted">{sec.text}</p>
                                    {sec.topics?.length > 0 && (
                                        <div className="mt-2 flex flex-wrap gap-1">
                                            {sec.topics.map((t) => <Badge key={t} tone="gray">{label(t)}</Badge>)}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {actions.length > 0 && (
                        <div className="space-y-3 border-t border-line pt-4">
                            <Field label="Note (required to request changes, reject, or mark outdated)">
                                <textarea className="field min-h-16" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
                            </Field>
                            <ErrorBox error={error} />
                            <div className="flex flex-wrap gap-2">{actions}</div>
                        </div>
                    )}

                    <Flags source={s} onChanged={detail.reload} />

                    {s.history?.length > 0 && (
                        <div>
                            <p className="eyebrow mb-2">History</p>
                            <ol className="space-y-1 text-xs">
                                {[...s.history].reverse().map((h, i) => (
                                    <li key={i}>
                                        <span className="text-muted">{dateTime(h.createdAt)}</span> · {label(h.action)}
                                        {h.note && <span className="text-muted"> — {h.note}</span>}
                                    </li>
                                ))}
                            </ol>
                        </div>
                    )}
                </div>
            )}
        </Card>
    );
}

function OutdatedCitations() {
    const outdated = useApi(() => api.get(CFG.outdated, { limit: 100 }), []);
    const rows = outdated.data?.data ?? [];
    return (
        <div>
            <p className="mb-4 text-sm text-muted">
                Retired source versions that Legal Copilot answers or agreements still cite. Check that the cited guidance still holds under the current version. Users see these citations marked as outdated.
            </p>
            <ErrorBox error={outdated.error} onRetry={outdated.reload} />
            {outdated.loading && <Loading />}
            {!outdated.loading && !outdated.error && rows.length === 0 && <Empty title="No outdated citations">Nothing cites a retired source version.</Empty>}
            {rows.length > 0 && (
                <Card className="overflow-x-auto p-0">
                    <table className="w-full min-w-[560px] text-sm">
                        <thead className="bg-mist text-left">
                            <tr>
                                {["Source version", "Now", "Copilot answers", "Agreements", "Retired"].map((h) => (
                                    <th key={h} className="px-4 py-3 text-xs uppercase tracking-wide text-muted">{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                            {rows.map((row) => (
                                <tr key={row._id}>
                                    <td className="px-4 py-3">
                                        <p className="font-medium">{row.title}</p>
                                        <p className="text-xs text-muted">{row.sourceKey} · v{row.version}{row.citation ? ` · ${row.citation}` : ""}</p>
                                    </td>
                                    <td className="px-4 py-3">
                                        {row.currency?.status === "superseded" ? <Badge tone="amber">Replaced by v{row.currency.currentVersion}</Badge> : <Badge tone="rose">Withdrawn</Badge>}
                                    </td>
                                    <td className="px-4 py-3">{row.citingAnswers}</td>
                                    <td className="px-4 py-3">{row.citingAgreements}</td>
                                    <td className="px-4 py-3 text-xs text-muted">{date(row.retiredAt)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            )}
        </div>
    );
}

export default function LegalSources() {
    const cfg = CFG;
    const [view, setView] = useState("sources");
    const [status, setStatus] = useState(cfg.initial);
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState(null);
    const [form, setForm] = useState(null); // { initial, editing }
    const [message, setMessage] = useState(null);
    const list = useApi(
        () =>
            api.get(cfg.base, {
                status: status === "all" || status === "flagged" ? undefined : status,
                flagged: status === "flagged" ? "true" : undefined,
                page,
                limit: PAGE_SIZE,
            }),
        [status, page]
    );
    const items = list.data?.data ?? [];

    return (
        <div>
            <PageHeader
                eyebrow="Legal-source pack"
                title="Legal sources"
                description="Draft official legal texts and submit them for review. Another admin checks each section, version and effective date against the official text, then approves it, sends it back, or rejects it. Only approved sources are cited by Legal Copilot and agreement analysis."
                actions={!form && (
                    <Button onClick={() => { setForm({ initial: blankForm(), editing: null }); setSelected(null); setMessage(null); }}>New source</Button>
                )}
            />
            {message && <p className="mb-4 rounded-xl bg-sage/60 px-4 py-3 text-sm text-forest">{message}</p>}

            {!form && (
                <Tabs
                    tabs={[
                        { value: "sources", label: "Sources" },
                        { value: "outdated", label: "Outdated citations" },
                    ]}
                    active={view}
                    onChange={setView}
                />
            )}

            {!form && view === "outdated" ? (
                <OutdatedCitations />
            ) : form ? (
                <SourceForm
                    key={form.editing ?? form.initial.sourceKey ?? "new"}
                    initial={form.initial}
                    editing={form.editing}
                    onCancel={() => setForm(null)}
                    onSaved={(saved) => {
                        setForm(null);
                        setMessage("Draft saved. Submit it for review when it's ready.");
                        setSelected(saved?._id ?? null);
                        list.reload();
                    }}
                />
            ) : (
                <>
                    <Tabs
                        tabs={cfg.statuses.map((s) => ({ value: s, label: s === "in_review" ? "Waiting for review" : label(s) }))}
                        active={status}
                        onChange={(v) => { setStatus(v); setPage(1); setSelected(null); }}
                    />
                    <div className={`grid gap-6 ${selected ? "lg:grid-cols-[1fr_32rem]" : ""}`}>
                        <div>
                            {list.loading && <Loading text="Loading sources…" />}
                            <ErrorBox error={list.error} onRetry={list.reload} />
                            {!list.loading && !list.error && items.length === 0 && (
                                <Empty title={status === "in_review" ? "Nothing waiting for review" : "No sources here"}>
                                    {status === "in_review" ? "Admins are notified when a source is submitted or flagged." : "Create a source to start the legal-source pack."}
                                </Empty>
                            )}
                            {items.length > 0 && (
                                <Card className="overflow-x-auto p-0">
                                    <table className="w-full min-w-[560px] text-sm">
                                        <thead className="bg-mist text-left">
                                            <tr>
                                                {["Source", "Version", "Jurisdiction", "Status", "Updated"].map((h) => (
                                                    <th key={h} className="px-4 py-3 text-xs uppercase tracking-wide text-muted">{h}</th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-line">
                                            {items.map((s) => (
                                                <tr key={s._id} onClick={() => setSelected(s._id)} className={`cursor-pointer hover:bg-sage/40 ${selected === s._id ? "bg-sage/60" : ""}`}>
                                                    <td className="px-4 py-3">
                                                        <p className="font-medium">{s.title}</p>
                                                        <p className="text-xs text-muted">{label(s.sourceType)} · {s.sections?.length ?? 0} sections</p>
                                                    </td>
                                                    <td className="px-4 py-3">v{s.version}</td>
                                                    <td className="px-4 py-3 text-xs">{s.jurisdiction}</td>
                                                    <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                                                    <td className="px-4 py-3 text-xs text-muted">{date(s.updatedAt)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </Card>
                            )}
                            <Pagination page={page} totalPages={list.data?.pagination?.totalPages} onChange={setPage} />
                        </div>
                        {selected && (
                            <SourceDetail
                                key={selected}
                                id={selected}
                                onClose={() => setSelected(null)}
                                onChanged={(text) => { setMessage(text); list.reload(); }}
                                onEdit={(s) => setForm({ initial: blankForm(s), editing: s._id })}
                                onNewVersion={(s) => setForm({ initial: blankForm(s), editing: null })}
                            />
                        )}
                    </div>
                </>
            )}
            <Disclaimer className="mt-6" title="Review rules">
                A source can&apos;t be approved by the admin who drafted it; another admin must. Approved sources can&apos;t be edited; create a new version instead. Rejected and retired sources are never cited.
            </Disclaimer>
        </div>
    );
}
