"use client";

import { useMemo, useState } from "react";
import { api } from "../../lib/api";
import { useApi } from "../../hooks/useApi";
import { dateTime } from "../../lib/format";
import { redline } from "../../lib/redline";
import { Badge, Button, ErrorBox } from "../../components/ui";

const RESULT = {
    may_conflict: { text: "May conflict", tone: "rose" },
    needs_review: { text: "Needs review", tone: "amber" },
    unknown: { text: "Can't be checked", tone: "gray" },
    pass: { text: "Passes", tone: "green" },
};

// Removed words struck through, added words underlined.
export function Redline({ before, after }) {
    const parts = useMemo(() => redline(before, after), [before, after]);
    return (
        <blockquote className="whitespace-pre-line rounded-xl bg-mist p-3 leading-relaxed">
            {parts.map((part, i) =>
                part.type === "removed" ? (
                    <del key={i} className="bg-rose text-rose-ink">{part.text}</del>
                ) : part.type === "added" ? (
                    <ins key={i} className="bg-sage-strong font-semibold text-ink">{part.text}</ins>
                ) : (
                    <span key={i}>{part.text}</span>
                )
            )}
        </blockquote>
    );
}

// The fixed rules run on the agreement with the proposed wording in place.
export function RevisionCheck({ path, clauseText }) {
    const { data, loading, error, reload } = useApi(() => api.get(path), [path, clauseText]);
    if (loading && !data) return <p className="text-xs text-muted">Checking this wording against the rent law…</p>;
    if (error) return <ErrorBox error={error} onRetry={reload} />;
    const check = data?.data;
    if (!check) return null;
    const { legal, contract, blocked } = check;
    const nothing = !legal.length && !contract.resolved.length && !contract.introduced.length;
    return (
        <div className="space-y-2 rounded-xl border border-line p-3">
            <p className="font-semibold text-ink">If you apply this wording</p>
            {nothing && <p className="text-muted">No legal check or contract finding changes.</p>}
            <ul className="space-y-2">
                {legal.map((item) => (
                    <li key={item.ruleId}>
                        <span className="flex flex-wrap items-center gap-2">
                            <span>{item.title}:</span>
                            <Badge tone={RESULT[item.before].tone}>{RESULT[item.before].text}</Badge>
                            <span aria-label="becomes">→</span>
                            <Badge tone={RESULT[item.after].tone}>{RESULT[item.after].text}</Badge>
                        </span>
                        <span className="block text-xs text-muted">
                            {item.summary}
                            {item.otherCause && " This is because of other clauses or recorded amounts and payments, which this wording doesn't change."} ({item.provisions.join("; ")})
                        </span>
                    </li>
                ))}
                {contract.resolved.map((f) => (
                    <li key={f.key}>
                        <Badge>Resolved</Badge> {f.title}
                    </li>
                ))}
                {contract.introduced.map((f) => (
                    <li key={f.key}>
                        <Badge tone="rose">New issue</Badge> {f.title}
                    </li>
                ))}
            </ul>
            <p className="text-xs text-muted">Checked by fixed rules, not AI. A pass means these rules found nothing; it isn&apos;t a legal opinion.</p>
            {blocked && <p className="rounded-lg bg-amber px-3 py-2 text-xs text-amber-ink">{blocked}</p>}
        </div>
    );
}

export function ProposalForm({ initialText, onSubmit, onCancel }) {
    const [text, setText] = useState(initialText);
    const [rationale, setRationale] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await onSubmit({ text: text.trim(), rationale: rationale.trim() });
        } catch (err) {
            setError(err);
            setBusy(false);
        }
    }

    return (
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-line p-4 text-sm">
            <label className="block">
                <span className="mb-1 block font-semibold text-ink">Proposed wording</span>
                <textarea required maxLength={6000} className="field min-h-28" value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <label className="block">
                <span className="mb-1 block font-semibold text-ink">Why (optional)</span>
                <textarea maxLength={2000} className="field min-h-16" value={rationale} onChange={(e) => setRationale(e.target.value)} />
            </label>
            <p className="text-xs text-muted">Proposing counts as your agreement. The other party is asked to agree or dismiss it.</p>
            <ErrorBox error={error} />
            <div className="flex gap-2">
                <Button type="submit" className="px-3 py-1 text-xs" disabled={busy || !text.trim()}>
                    {busy ? "Sending…" : "Propose this wording"}
                </Button>
                <Button type="button" variant="ghost" className="px-3 py-1 text-xs" onClick={onCancel}>
                    Cancel
                </Button>
            </div>
        </form>
    );
}

// Every approved change to a clause, newest first, with who approved it.
export function ClauseHistory({ clause, partyName }) {
    const [open, setOpen] = useState(false);
    const revisions = clause.revisions ?? [];
    if (!revisions.length) return null;
    return (
        <div className="space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
                <Badge>Version {revisions.length + 1}</Badge>
                <Button variant="ghost" className="px-3 py-1 text-xs" aria-expanded={open} onClick={() => setOpen(!open)}>
                    {open ? "Hide" : "Show"} version history
                </Button>
            </div>
            {open &&
                [...revisions].reverse().map((r) => (
                    <div key={r._id} className="space-y-2 rounded-xl border border-line p-3">
                        <p className="font-semibold text-ink">
                            Version {r.version} · {r.origin === "ai" ? "AI suggestion" : `Proposed by ${partyName(r.proposedBy)}`}
                        </p>
                        <Redline before={r.previousText} after={r.text} />
                        <p className="text-xs text-muted">
                            {r.approvals.map((a) => `${partyName(a.user)} approved ${dateTime(a.approvedAt)}`).join(" · ")} · Applied by {partyName(r.appliedBy)}{" "}
                            {dateTime(r.appliedAt)}
                        </p>
                    </div>
                ))}
        </div>
    );
}
