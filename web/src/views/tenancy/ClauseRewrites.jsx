"use client";

import { useState } from "react";
import { api } from "../../lib/api";
import { dateTime, idOf } from "../../lib/format";
import { Badge, Button, ErrorBox } from "../../components/ui";
import { ClauseHistory, ProposalForm, Redline, RevisionCheck } from "./ClauseRevisionViews";

const RESPONSE_TEXT = { agree: "agrees", dismiss: "dismissed it" };

function RewriteSuggestion({ suggestion, clause, agreement, agreementId, me, isParticipant, onChanged, onEdit }) {
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState(null);
    const base = `/tenancy/agreements/${agreementId}/clauses/${clause._id}/rewrite-suggestions/${suggestion._id}`;
    const renterId = String(idOf(agreement.renter));
    const landlordId = String(idOf(agreement.landlord));
    const partyName = (userId) => {
        if (String(userId) === renterId) return agreement.renter?.displayName ?? "The renter";
        if (String(userId) === landlordId) return agreement.landlord?.displayName ?? "The landlord";
        return "Someone";
    };
    const responses = suggestion.responses ?? [];
    // Assessments from the retired legal reviewer role, kept as history.
    const assessments = suggestion.reviewerAssessments ?? [];
    const myResponse = responses.find((r) => String(r.user) === String(me))?.response;
    const agreed = new Set(responses.filter((r) => r.response === "agree").map((r) => String(r.user)));
    const fromParty = suggestion.origin === "party";
    const applied = Boolean(suggestion.appliedAt);
    const stale = !applied && (suggestion.basedOnText ? suggestion.basedOnText !== clause.text : (clause.revisions?.length ?? 0) > 0);
    const open = !applied && !stale;
    const bothAgree = agreed.has(renterId) && agreed.has(landlordId);

    async function act(key, fn, message) {
        setBusy(key);
        setError(null);
        try {
            await fn();
            await onChanged(message);
        } catch (err) {
            setError(err);
        } finally {
            setBusy(null);
        }
    }

    return (
        <div className="space-y-3 rounded-xl border border-line p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
                <Badge tone="amber">{fromParty ? `Proposed by ${partyName(suggestion.requestedBy)}` : "AI drafting suggestion · not legal advice"}</Badge>
                {applied && <Badge tone="green">Applied</Badge>}
                {stale && <Badge tone="gray">Out of date: the clause has changed</Badge>}
                {bothAgree && open && <Badge tone="green">Both parties agree</Badge>}
                {assessments.map((a, i) => (
                    <Badge key={i} tone={a.verdict === "endorsed" ? "green" : "rose"}>
                        Legal reviewer: {a.verdict === "endorsed" ? "endorsed" : "has concerns"}
                    </Badge>
                ))}
            </div>
            {open ? (
                <Redline before={clause.text} after={suggestion.text} />
            ) : (
                <blockquote className="whitespace-pre-line rounded-xl bg-sage/40 p-3 leading-relaxed">{suggestion.text}</blockquote>
            )}
            {open && <RevisionCheck path={`${base}/check`} clauseText={clause.text} />}
            {suggestion.rationale && (
                <p>
                    <span className="font-semibold text-ink">Why: </span>
                    {suggestion.rationale}
                </p>
            )}
            {suggestion.changes?.length > 0 && (
                <div>
                    <p className="font-semibold text-ink">What changes</p>
                    <ul className="ml-5 list-disc text-muted">
                        {suggestion.changes.map((c, i) => (
                            <li key={i}>{c}</li>
                        ))}
                    </ul>
                </div>
            )}
            {suggestion.concerns?.length > 0 && (
                <div>
                    <p className="font-semibold text-ink">Things to check</p>
                    <ul className="ml-5 list-disc text-muted">
                        {suggestion.concerns.map((c, i) => (
                            <li key={i}>{c}</li>
                        ))}
                    </ul>
                </div>
            )}
            {suggestion.citations?.length > 0 ? (
                <p className="text-xs text-muted">
                    Based on approved sources:{" "}
                    {suggestion.citations.map((c) => `${c.title}, section ${c.sectionNumber} (version ${c.version})`).join("; ")}
                </p>
            ) : fromParty ? null : (
                <p className="text-xs text-muted">No approved legal source was cited for this suggestion.</p>
            )}
            {assessments
                .filter((a) => a.note)
                .map((a, i) => (
                    <p key={i} className="rounded-lg bg-mist px-3 py-2 text-xs">
                        Legal reviewer note ({dateTime(a.assessedAt)}): {a.note}
                    </p>
                ))}
            {responses.length > 0 && (
                <p className="text-xs text-muted">{responses.map((r) => `${partyName(r.user)} ${RESPONSE_TEXT[r.response]}`).join(" · ")}</p>
            )}
            {isParticipant && open && (
                <div className="flex flex-wrap gap-2">
                    {bothAgree && (
                        <Button
                            className="px-3 py-1 text-xs"
                            disabled={Boolean(busy)}
                            onClick={() => act("apply", () => api.post(`${base}/apply`, {}), "Clause updated. The earlier wording is in its version history.")}
                        >
                            {busy === "apply" ? "Applying…" : "Apply to the clause"}
                        </Button>
                    )}
                    <Button
                        variant={myResponse === "agree" ? "secondary" : "outline"}
                        className="px-3 py-1 text-xs"
                        disabled={Boolean(busy) || myResponse === "agree"}
                        onClick={() => act("agree", () => api.patch(`${base}/response`, { response: "agree" }), "You agreed with the suggested wording.")}
                    >
                        {myResponse === "agree" ? "You agree" : "I agree with this wording"}
                    </Button>
                    <Button
                        variant="ghost"
                        className="px-3 py-1 text-xs"
                        disabled={Boolean(busy) || myResponse === "dismiss"}
                        onClick={() => act("dismiss", () => api.patch(`${base}/response`, { response: "dismiss" }), "Suggestion dismissed.")}
                    >
                        {myResponse === "dismiss" ? "Dismissed" : "Dismiss"}
                    </Button>
                    <Button variant="ghost" className="px-3 py-1 text-xs" disabled={Boolean(busy)} onClick={() => onEdit(suggestion.text)}>
                        Edit and propose
                    </Button>
                </div>
            )}
            <p className="text-xs text-muted">
                {fromParty ? "Proposed" : "Suggested"} {dateTime(suggestion.createdAt)}.
                {open && " The clause changes only after both of you agree and one of you applies it. This updates Neve's record; sign the amendment to change the agreement itself."}
            </p>
            <ErrorBox error={error} />
        </div>
    );
}

// Negotiating one clause: wording drafted by AI or written by a party, checked
// against the rent law, agreed by both and then applied as a new version.
export default function ClauseRewrites({ clause, agreement, agreementId, me, isParticipant, onChanged }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [draft, setDraft] = useState(null);
    const list = clause.rewriteSuggestions ?? [];
    const aiCount = list.filter((s) => s.origin !== "party").length;
    const waiting = list.some(
        (s) =>
            s.origin === "party" &&
            !s.appliedAt &&
            s.basedOnText === clause.text &&
            !(s.responses ?? []).some((r) => String(r.user) === String(me))
    );
    const partyName = (userId) => {
        if (String(userId) === String(idOf(agreement.renter))) return agreement.renter?.displayName ?? "the renter";
        if (String(userId) === String(idOf(agreement.landlord))) return agreement.landlord?.displayName ?? "the landlord";
        return "a participant";
    };
    if (!isParticipant) return null;

    async function suggest() {
        setBusy(true);
        setError(null);
        try {
            await api.post(`/tenancy/agreements/${agreementId}/clauses/${clause._id}/rewrite-suggestions`, {});
            setOpen(true);
            await onChanged("New wording suggested. Review it under the clause.");
        } catch (err) {
            setError(err);
        } finally {
            setBusy(false);
        }
    }

    async function propose(body) {
        await api.post(`/tenancy/agreements/${agreementId}/clauses/${clause._id}/rewrite-proposals`, body);
        setDraft(null);
        setOpen(true);
        await onChanged("Wording proposed. The other party has been asked to agree or dismiss it.");
    }

    return (
        <div className="space-y-2">
            <ClauseHistory clause={clause} partyName={partyName} />
            <div className="flex flex-wrap items-center gap-2">
                {waiting && <Badge tone="amber">Waiting for your answer</Badge>}
                {list.length > 0 && (
                    <Button variant="ghost" className="px-3 py-1 text-xs" onClick={() => setOpen(!open)}>
                        {open ? "Hide" : "Show"} {list.length} proposed wording{list.length === 1 ? "" : "s"}
                    </Button>
                )}
                {isParticipant && aiCount < 10 && (
                    <Button variant="outline" className="px-3 py-1 text-xs" disabled={busy} onClick={suggest}>
                        {busy ? "Writing a suggestion…" : "Suggest balanced wording"}
                    </Button>
                )}
                {draft === null && (clause.reviewStatus ?? "confirmed") === "confirmed" && (
                    <Button variant="outline" className="px-3 py-1 text-xs" onClick={() => setDraft(clause.text)}>
                        Propose your own wording
                    </Button>
                )}
            </div>
            {draft !== null && <ProposalForm key={draft} initialText={draft} onSubmit={propose} onCancel={() => setDraft(null)} />}
            <ErrorBox error={error} />
            {open &&
                [...list].reverse().map((s) => (
                    <RewriteSuggestion
                        key={s._id}
                        suggestion={s}
                        clause={clause}
                        agreement={agreement}
                        agreementId={agreementId}
                        me={me}
                        isParticipant={isParticipant}
                        onChanged={onChanged}
                        onEdit={setDraft}
                    />
                ))}
        </div>
    );
}
