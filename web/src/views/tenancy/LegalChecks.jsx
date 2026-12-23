"use client";

import Link from "next/link";
import { useState } from "react";
import { date, label, money } from "../../lib/format";
import { Badge, Button, ButtonLink, Card, Disclaimer, Empty, ErrorBox, Loading } from "../../components/ui";

// Opens Legal Copilot on this agreement with a question filled in, not sent.
export const copilotLink = (agreementId, question) => `/copilot?agreementId=${agreementId}&q=${encodeURIComponent(question)}`;

export const RESULT_BADGE = {
    may_conflict: { tone: "rose", text: "May conflict with the law" },
    needs_review: { tone: "amber", text: "Needs review" },
    unknown: { tone: "gray", text: "Can't check yet" },
    pass: { tone: "green", text: "Passes" },
};

const COUNT_TEXT = [
    ["may_conflict", (n) => `${n} may conflict`],
    ["needs_review", (n) => `${n} need${n === 1 ? "s" : ""} review`],
    ["unknown", (n) => `${n} can't be checked yet`],
    ["pass", (n) => `${n} pass${n === 1 ? "es" : ""}`],
];

// "1 may conflict · 2 need review · 3 pass": counts, never a single score,
// so no one reads the checks as a verdict on the whole agreement.
export function legalSummaryText(summary) {
    if (!summary?.total) return "No checks yet";
    return COUNT_TEXT.filter(([key]) => summary[key])
        .map(([key, text]) => text(summary[key]))
        .join(" · ");
}

function Reference({ reference }) {
    const [open, setOpen] = useState(false);
    return (
        <li className="rounded-xl bg-mist p-3">
            <p className="font-medium">
                {reference.act}, section {reference.provision}
            </p>
            <p className="text-xs text-muted">{reference.says}</p>
            {reference.approved ? (
                <>
                    <button type="button" className="mt-1 text-xs text-forest underline" onClick={() => setOpen(!open)}>
                        {open ? "Hide the section" : `Read section ${reference.sectionNumber} (approved text, version ${reference.version})`}
                    </button>
                    {open && (
                        <p lang={/[\u0980-\u09FF]/u.test(reference.text) ? "bn" : "en"} className="mt-2 whitespace-pre-line border-l-2 border-forest pl-3 text-xs">
                            {reference.text}
                        </p>
                    )}
                </>
            ) : (
                <p className="mt-1 text-xs text-muted">Neve's admins haven't approved this source yet, so its text isn't shown here.</p>
            )}
        </li>
    );
}

function CheckItem({ agreementId, check, clauseName, paymentsById, defaultOpen, onShowPayments }) {
    const [open, setOpen] = useState(defaultOpen);
    const badge = RESULT_BADGE[check.result];
    const payments = check.paymentIds.map((id) => paymentsById.get(id)).filter(Boolean);
    return (
        <li className="rounded-2xl border border-line p-4 text-sm">
            <button type="button" className="flex w-full flex-wrap items-start justify-between gap-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
                <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                        <Badge tone={badge.tone}>{badge.text}</Badge>
                        {check.result !== "pass" && check.result !== "unknown" && <Badge tone={check.severity === "high" ? "rose" : "gray"}>{label(check.severity)} priority</Badge>}
                        <span className="text-xs text-muted">{check.references.map((r) => `s.${r.provision}`).join(", ")}</span>
                    </div>
                    <p className="font-semibold">{check.title}</p>
                    <p className="text-muted">{check.summary}</p>
                </div>
                <span className="text-xs text-forest underline">{open ? "Hide" : "Details"}</span>
            </button>
            {open && (
                <div className="mt-4 space-y-4 border-t border-line pt-4">
                    <p>{check.explanation}</p>
                    {check.values.length > 0 && (
                        <div>
                            <p className="eyebrow mb-2">What Neve checked</p>
                            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[180px_1fr]">
                                {check.values.map((v, i) => (
                                    <div key={`${v.label}-${i}`} className="contents">
                                        <dt className="text-muted">{v.label}</dt>
                                        <dd>{v.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>
                    )}
                    {check.clauseIds.length > 0 && (
                        <div>
                            <p className="eyebrow mb-2">Clauses</p>
                            <ul className="space-y-1">
                                {check.clauseIds.map((id) => (
                                    <li key={id}>{clauseName(id)}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {payments.length > 0 && (
                        <div>
                            <p className="eyebrow mb-2">Payments</p>
                            <ul className="space-y-1">
                                {payments.map((p) => (
                                    <li key={p._id}>
                                        {date(p.paidAt)} · {label(p.paymentType)} · {money(p.amountBdt)}
                                        {p.reference ? ` · ${p.reference}` : ""}
                                    </li>
                                ))}
                            </ul>
                            {check.ruleId === "rent_receipts" && onShowPayments && (
                                <Button className="mt-2" variant="outline" onClick={onShowPayments}>
                                    Attach receipts
                                </Button>
                            )}
                        </div>
                    )}
                    {check.suggestedAction && (
                        <div className="rounded-xl bg-sage p-3">
                            <p className="eyebrow mb-1">What you can do</p>
                            <p>{check.suggestedAction}</p>
                            {(check.result === "may_conflict" || check.result === "needs_review") && (
                                <Link
                                    className="mt-2 inline-block text-xs text-forest underline"
                                    href={copilotLink(agreementId, `My agreement's legal check "${check.title}" says: ${check.summary} What does the law say, and what are my options?`)}
                                >
                                    Ask Legal Copilot about this
                                </Link>
                            )}
                        </div>
                    )}
                    <div>
                        <p className="eyebrow mb-2">The law</p>
                        <ul className="space-y-2">
                            {check.references.map((r) => (
                                <Reference key={`${r.sourceKey}-${r.provision}`} reference={r} />
                            ))}
                        </ul>
                    </div>
                </div>
            )}
        </li>
    );
}

// ComplianceOS legal checks for one agreement: each rule of the Rent Control
// Act or the Transfer of Property Act, its result, the values Neve used and
// the section it rests on.
export default function LegalChecks({ agreement, legal, onShowPayments }) {
    const data = legal.data?.data;
    if (legal.loading && !data) return <Loading text="Checking the agreement against the law…" />;
    if (legal.error && !data) return <ErrorBox error={legal.error} onRetry={legal.reload} />;
    if (!data) return null;

    const clauses = agreement.clauses ?? [];
    const clauseName = (id) => {
        const index = clauses.findIndex((c) => String(c._id) === String(id));
        if (index < 0) return "A clause that has since been removed";
        const c = clauses[index];
        return `Clause ${index + 1}${c.heading ? ` (${c.heading})` : ""}: "${c.text.slice(0, 160)}${c.text.length > 160 ? "…" : ""}"`;
    };
    const paymentsById = new Map((agreement.payments ?? []).map((p) => [String(p._id), p]));
    const firstAttention = data.checks.findIndex((c) => c.result === "may_conflict" || c.result === "needs_review");

    return (
        <div className="space-y-4">
            <Card>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className="eyebrow">ComplianceOS legal checks</p>
                        <h2 className="text-xl">{legalSummaryText(data.summary)}</h2>
                        <p className="text-xs text-muted">
                            Checked against the Premises Rent Control Act, 1991 and the Transfer of Property Act, 1882. No AI is used: the same records always give
                            the same result.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <ButtonLink variant="secondary" to={copilotLink(agreement._id, "Is my agreement legal under the rent law?")}>
                            Ask Legal Copilot
                        </ButtonLink>
                        <Button variant="outline" disabled={legal.loading} onClick={legal.reload}>
                            Check again
                        </Button>
                    </div>
                </div>
            </Card>
            {data.checks.length === 0 ? (
                <Card>
                    <Empty title="No checks">There are no legal checks for this agreement.</Empty>
                </Card>
            ) : (
                <ul className="space-y-3">
                    {data.checks.map((check, i) => (
                        <CheckItem key={check.ruleId} agreementId={agreement._id} check={check} clauseName={clauseName} paymentsById={paymentsById} defaultOpen={i === firstAttention} onShowPayments={onShowPayments} />
                    ))}
                </ul>
            )}
            <Disclaimer title="Not legal advice">{legal.data?.disclaimer}</Disclaimer>
        </div>
    );
}
