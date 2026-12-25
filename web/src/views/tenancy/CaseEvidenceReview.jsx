"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api, downloadAuthenticated } from "../../lib/api";
import { dateTime, label } from "../../lib/format";
import { useApi } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { Badge, Button, Card, Disclaimer, Empty, ErrorBox, Loading, StatusBadge } from "../../components/ui";
import NotFound from "../NotFound";
import { CaseIssues, CaseStatementsPanel } from "./CaseStatements";

function kindOf(file) {
    const type = file?.mimeType ?? "";
    if (type.startsWith("image/")) return "Image";
    if (type === "application/pdf") return "PDF";
    if (type.startsWith("text/")) return "Text";
    return "File";
}

function Viewer({ entry }) {
    const [url, setUrl] = useState(null);
    const [error, setError] = useState(null);
    const file = entry.file;

    // Access links are short-lived, so fetch one when the file is opened, never store it.
    useEffect(() => {
        let cancelled = false;
        api.get(`/uploads/${file._id}/access-url`)
            .then((payload) => !cancelled && setUrl(payload.url ?? payload.data?.url ?? null))
            .catch((err) => !cancelled && setError(err));
        return () => {
            cancelled = true;
        };
    }, [file._id]);

    return (
        <Card className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <Badge tone="dark">{kindOf(file)}</Badge>
                    <h2 className="mt-2 text-xl">{file.originalName}</h2>
                    <p className="text-xs text-muted">
                        {file.mimeType} · {Math.round((file.sizeBytes ?? 0) / 1024)} KB · added {dateTime(entry.addedAt)}
                    </p>
                </div>
                {url && (
                    <a href={url} target="_blank" rel="noreferrer" className="rounded-full bg-forest px-5 py-2.5 text-sm font-medium text-white">
                        Open in new tab
                    </a>
                )}
            </div>
            <ErrorBox error={error} />
            <div className="flex min-h-80 items-center justify-center overflow-hidden rounded-xl border border-line bg-mist">
                {!url && !error && <Loading text="Getting a private link…" />}
                {url && kindOf(file) === "Image" && <img src={url} alt={file.originalName} className="max-h-[560px] w-full object-contain" />}
                {url && kindOf(file) === "PDF" && <iframe title={file.originalName} src={url} className="h-[560px] w-full" />}
                {url && !["Image", "PDF"].includes(kindOf(file)) && <p className="text-sm text-muted">Preview isn't available. Open the file in a new tab.</p>}
            </div>
            <p className="text-xs text-muted">This link expires after a few minutes and opening it is logged.</p>
        </Card>
    );
}

function AddEvidence({ agreementId, caseId, current, onDone }) {
    const graph = useApi(() => api.get(`/tenancy/agreements/${agreementId}/evidence-graph`), [agreementId]);
    const [fileId, setFileId] = useState("");
    const [error, setError] = useState(null);
    const files = (graph.data?.nodes ?? []).filter((n) => n.type === "file" && !current.includes(n.id));
    return (
        <Card className="space-y-3 text-sm">
            <p className="font-semibold">Add evidence</p>
            <p className="text-xs text-muted">Only files already linked to this agreement can be added.</p>
            <select className="field" value={fileId} onChange={(e) => setFileId(e.target.value)}>
                <option value="">{graph.loading ? "Loading files…" : "Choose a file"}</option>
                {files.map((f) => (
                    <option key={f.id} value={f.id}>
                        {f.name}
                    </option>
                ))}
            </select>
            <ErrorBox error={error ?? graph.error} />
            <Button
                disabled={!fileId}
                onClick={async () => {
                    setError(null);
                    try {
                        await api.post(`/tenancy/cases/${caseId}/evidence`, { fileId });
                        setFileId("");
                        onDone();
                    } catch (err) {
                        setError(err);
                    }
                }}
            >
                Add to case
            </Button>
        </Card>
    );
}

const ENTRY_KINDS = {
    note: { title: "Note", tone: "gray" },
    question: { title: "Question for the parties", tone: "amber" },
    opinion: { title: "Written opinion", tone: "dark" },
    response: { title: "Reply", tone: "green" },
};

// Older cases may hold notes from legal reviewers, a role Neve no longer has.
// They stay readable as part of the case history.
function ReviewHistory({ entries }) {
    if (!entries.length) return null;
    return (
        <Card className="mt-6 space-y-4">
            <div>
                <p className="eyebrow">Case history</p>
                <h2 className="text-xl">Earlier review discussion</h2>
                <p className="text-sm text-muted">Entries posted before independent review was retired. They can't be edited or deleted.</p>
            </div>
            <ol className="space-y-3">
                {entries.map((entry) => {
                    const meta = ENTRY_KINDS[entry.kind] ?? ENTRY_KINDS.note;
                    return (
                        <li
                            key={entry._id}
                            className={`rounded-xl border p-4 text-sm ${entry.kind === "opinion" ? "border-forest bg-sage/40" : "border-line bg-panel"}`}
                        >
                            <div className="mb-2 flex flex-wrap items-center gap-2">
                                <Badge tone={meta.tone}>{meta.title}</Badge>
                                <span className="font-semibold">{entry.author?.displayName ?? "Former participant"}</span>
                                <span className="text-xs text-muted">
                                    {entry.authorRole === "legal_reviewer" ? "Legal reviewer" : label(entry.authorRole)} · {dateTime(entry.createdAt)}
                                </span>
                            </div>
                            <p className="whitespace-pre-line">{entry.body}</p>
                        </li>
                    );
                })}
            </ol>
        </Card>
    );
}

export default function CaseEvidenceReview() {
    const { caseId } = useParams();
    const { role, profile } = useAuth();
    const detail = useApi(() => api.get(`/tenancy/cases/${caseId}`), [caseId]);
    const [selectedId, setSelectedId] = useState(null);
    const [error, setError] = useState(null);
    const [downloading, setDownloading] = useState(false);
    const canManage = ["renter", "landlord"].includes(role);

    if (detail.loading && !detail.data) return <Loading text="Loading case…" />;
    if (detail.error?.status === 404 || detail.error?.status === 400) return <NotFound />;
    if (detail.error) return <ErrorBox error={detail.error} onRetry={detail.reload} />;

    const c = detail.data.data;
    // A closed case is read-only, evidence included.
    const canEditEvidence = canManage && c.status !== "closed";
    const current = c.evidence.filter((e) => !e.removedAt);
    const removed = c.evidence.filter((e) => e.removedAt);
    const selected = current.find((e) => String(e.file?._id) === selectedId) ?? current[0];

    async function downloadReport() {
        setDownloading(true);
        setError(null);
        try {
            await downloadAuthenticated(`/tenancy/cases/${caseId}/report?format=pdf`, `neve-dispute-case-${caseId}.pdf`);
        } catch (err) {
            setError(err);
        } finally {
            setDownloading(false);
        }
    }

    async function remove(fileId) {
        if (!window.confirm("Remove this file from the case? The removal stays in the case history.")) return;
        setError(null);
        try {
            await api.del(`/tenancy/cases/${caseId}/evidence/${fileId}`);
            detail.reload();
        } catch (err) {
            setError(err);
        }
    }

    return (
        <div>
            <nav className="mb-2 text-xs text-muted">
                <Link href={`/agreements/${c.agreement}/cases`} className="hover:text-forest">Dispute cases</Link>{" "}
                / Evidence review
            </nav>
            <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 bg-sage/40">
                <div>
                    <div className="mb-2 flex gap-2">
                        <Badge tone="dark">Evidence review</Badge>
                        <StatusBadge status={c.status} />
                    </div>
                    <h1 className="text-3xl">{c.title}</h1>
                    <p className="mt-1 text-sm text-muted">
                        Case #{String(c._id).slice(-6).toUpperCase()} · opened by {c.createdBy?.displayName} ({label(c.createdBy?.role)}) · {dateTime(c.createdAt)}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Button variant="outline" disabled={downloading} onClick={downloadReport}>
                        {downloading ? "Preparing PDF…" : "Download case report (PDF)"}
                    </Button>
                    <div className="rounded-xl bg-panel px-5 py-3 text-center">
                        <p className="text-3xl font-semibold text-forest">{current.length}</p>
                        <p className="text-xs text-muted">selected file{current.length === 1 ? "" : "s"}</p>
                    </div>
                </div>
            </Card>
            <ErrorBox error={error} />

            <div className="grid gap-6 lg:grid-cols-[260px_1fr_280px]">
                <aside className="space-y-3">
                    <p className="font-semibold">Evidence manifest</p>
                    {current.length === 0 && <Empty title="No files selected">{canEditEvidence ? "Add files linked to the agreement." : "No files were added to this case."}</Empty>}
                    {current.map((e) => {
                        const active = selected && String(e.file?._id) === String(selected.file?._id);
                        return (
                            <div key={String(e.file?._id)} className={`rounded-xl border p-3 text-sm ${active ? "border-forest bg-sage/40" : "border-line bg-panel"}`}>
                                <button type="button" className="w-full text-left" onClick={() => setSelectedId(String(e.file?._id))}>
                                    <Badge tone={active ? "dark" : "green"}>{kindOf(e.file)}</Badge>
                                    <p className="mt-1 font-semibold">{e.file?.originalName}</p>
                                    <p className="text-xs text-muted">Added {dateTime(e.addedAt)}</p>
                                </button>
                                {canEditEvidence && String(e.addedBy) === String(profile?._id) && (
                                    <button type="button" className="mt-1 text-xs text-rose-ink underline" onClick={() => remove(e.file?._id)}>
                                        Remove from case
                                    </button>
                                )}
                            </div>
                        );
                    })}
                    {canManage && removed.length > 0 && (
                        <div className="rounded-xl bg-mist p-3 text-xs text-muted">
                            <p className="mb-1 font-semibold">Removed (kept for history)</p>
                            {removed.map((e, i) => (
                                <p key={i}>
                                    {e.file?.originalName} · removed {dateTime(e.removedAt)}
                                </p>
                            ))}
                        </div>
                    )}
                </aside>

                <section>{selected ? <Viewer key={String(selected.file?._id)} entry={selected} /> : <Card className="text-sm text-muted">Select a file to review it.</Card>}</section>

                <aside className="space-y-4">
                    <Card className="text-sm">
                        <p className="eyebrow mb-1">Matter summary</p>
                        <p className="whitespace-pre-line">{c.summary || "No summary provided."}</p>
                    </Card>
                    {canEditEvidence && <AddEvidence agreementId={c.agreement} caseId={c._id} current={current.map((e) => String(e.file?._id))} onDone={detail.reload} />}
                    <Disclaimer title="Review aid only">
                        Files are shown as the parties uploaded them. Neve doesn't verify, score or rule on evidence.
                    </Disclaimer>
                </aside>
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <CaseIssues caseData={c} canEdit={canManage} onChanged={detail.reload} />
                <CaseStatementsPanel caseData={c} canEdit={canManage} onChanged={detail.reload} />
            </div>
            <ReviewHistory entries={c.reviewEntries ?? []} />
        </div>
    );
}
