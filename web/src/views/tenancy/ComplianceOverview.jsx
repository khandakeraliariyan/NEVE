"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "../../lib/api";
import { useApi } from "../../hooks/useApi";
import { date, label, money } from "../../lib/format";
import { Badge, Card, Disclaimer, Empty, ErrorBox, Loading, PageHeader, Stat, Tabs } from "../../components/ui";
import { RESULT_BADGE, legalSummaryText } from "./LegalChecks";
import { STATE_BADGE } from "./ObligationsPanel";

const FILTERS = [
    ["attention", "Needs attention"],
    ["mine", "My responsibilities"],
    ["overdue", "Overdue"],
    ["due_soon", "Due soon"],
    ["upcoming", "Upcoming"],
    ["completed", "Completed"],
    ["all", "All"],
];

const VIEWS = [
    { value: "legal", label: "Legal checks" },
    { value: "obligations", label: "Obligations" },
];

// Legal checks across agreements: which terms may conflict with the Rent
// Control Act or the Transfer of Property Act, most serious first.
function LegalView({ legal, disclaimer }) {
    const totals = legal?.totals ?? {};
    const items = legal?.items ?? [];
    const agreements = legal?.agreements ?? [];
    return (
        <>
            <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="May conflict" value={totals.may_conflict ?? 0} hint="Terms that appear to go against a section of the law" />
                <Stat label="Needs review" value={totals.needs_review ?? 0} hint="Rules that apply, with details to check" />
                <Stat label="Can't check yet" value={totals.unknown ?? 0} hint="Records Neve needs, such as the rent or payments" />
                <Stat label="Passing" value={totals.pass ?? 0} hint="Recorded terms consistent with the rule" />
            </div>
            <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
                <Card className="p-0">
                    {items.length === 0 ? (
                        <div className="p-6">
                            <Empty title={agreements.length ? "Nothing needs attention" : "No agreements yet"}>
                                {agreements.length
                                    ? "No recorded term appears to conflict with the rules Neve checks. Add clauses and payments to keep the checks complete."
                                    : "Legal checks appear here once you have an agreement."}
                            </Empty>
                        </div>
                    ) : (
                        <ul className="divide-y divide-line">
                            {items.map((item) => (
                                <li key={`${item.agreementId}:${item.ruleId}`} className="px-5 py-4 text-sm">
                                    <div className="mb-1 flex flex-wrap items-center gap-2">
                                        <Badge tone={RESULT_BADGE[item.result].tone}>{RESULT_BADGE[item.result].text}</Badge>
                                        <Badge tone={item.severity === "high" ? "rose" : "gray"}>{label(item.severity)} priority</Badge>
                                        <span className="text-xs text-muted">{item.provisions.map((p) => `${p.act} s.${p.provision}`).join("; ")}</span>
                                    </div>
                                    <p className="font-semibold">{item.title}</p>
                                    <p className="text-muted">{item.summary}</p>
                                    <Link className="mt-1 inline-block text-xs text-forest underline" href={`/agreements/${item.agreementId}?tab=legal`}>
                                        {item.agreementTitle}: see the details and the law
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
                <aside className="space-y-4">
                    <Card>
                        <p className="eyebrow mb-3">By agreement</p>
                        {agreements.length === 0 && <p className="text-sm text-muted">No agreements yet.</p>}
                        <ul className="space-y-3 text-sm">
                            {agreements.map((a) => (
                                <li key={a.agreementId}>
                                    <Link className="font-medium text-forest underline" href={`/agreements/${a.agreementId}?tab=legal`}>
                                        {a.title}
                                    </Link>
                                    <p className="text-xs text-muted">{legalSummaryText(a)}</p>
                                    {a.total > 0 && (
                                        <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-sage" aria-hidden="true">
                                            <div className="h-full bg-rose-ink" style={{ width: `${(a.may_conflict / a.total) * 100}%` }} />
                                            <div className="h-full bg-amber-ink" style={{ width: `${(a.needs_review / a.total) * 100}%` }} />
                                            <div className="h-full bg-forest" style={{ width: `${(a.pass / a.total) * 100}%` }} />
                                        </div>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </Card>
                    <Disclaimer title="Not legal advice">{disclaimer}</Disclaimer>
                </aside>
            </div>
        </>
    );
}

// ComplianceOS: each agreement checked against Bangladesh's rental law, and
// every obligation across the user's agreements, what is overdue or coming
// up, and how each agreement is doing.
export default function ComplianceOverview() {
    const compliance = useApi(() => api.get("/tenancy/compliance"), []);
    const [view, setView] = useState("legal");
    const [filter, setFilter] = useState("attention");
    const data = compliance.data?.data;

    if (compliance.loading && !data) return <Loading text="Checking your agreements…" />;
    if (compliance.error && !data) return <ErrorBox error={compliance.error} onRetry={compliance.reload} />;

    const items = (data?.items ?? []).filter((item) => {
        if (filter === "attention") return ["overdue", "due_soon", "disputed"].includes(item.state);
        if (filter === "mine") return item.mine && !["completed"].includes(item.state);
        if (filter === "all") return true;
        return item.state === filter;
    });
    const totals = data?.totals ?? {};

    return (
        <div>
            <PageHeader
                eyebrow="ComplianceOS"
                title="Compliance"
                description="Whether your agreements follow Bangladesh's rental law, and the payments, repairs and notices they require, with what is overdue and coming up."
            />
            <Tabs tabs={VIEWS} active={view} onChange={setView} />
            {view === "legal" && <LegalView legal={data?.legal} disclaimer={compliance.data?.legalDisclaimer} />}
            {view === "obligations" && (
                <>
                    <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Stat label="Overdue" value={totals.overdue ?? 0} hint={`${data?.mine?.overdue ?? 0} are yours`} />
                        <Stat label="Due in 7 days" value={totals.due_soon ?? 0} hint={`${data?.mine?.due_soon ?? 0} are yours`} />
                        <Stat label="Recurring" value={totals.recurring ?? 0} hint="Rent, bills and other repeating duties" />
                        <Stat label="To confirm" value={totals.proposed ?? 0} hint="Obligations found in agreements" />
                    </div>
                    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
                        <div>
                            <div className="mb-4 flex flex-wrap gap-2">
                                {FILTERS.map(([value, text]) => (
                                    <button key={value} type="button" className={`rounded-full px-3 py-1 text-xs ${filter === value ? "bg-forest text-white" : "bg-sage text-forest"}`} onClick={() => setFilter(value)}>
                                        {text}
                                    </button>
                                ))}
                            </div>
                            <Card className="p-0">
                                {items.length === 0 ? (
                                    <div className="p-6">
                                        <Empty title={filter === "attention" ? "Nothing needs attention" : "No obligations here"}>
                                            {filter === "attention" ? "Nothing is overdue or due in the next 7 days." : "Try another filter, or add obligations on an agreement."}
                                        </Empty>
                                    </div>
                                ) : (
                                    <ul className="divide-y divide-line">
                                        {items.map((item) => {
                                            const badge = STATE_BADGE[item.state];
                                            return (
                                                <li key={`${item.agreementId}:${item.obligationId}`} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 text-sm">
                                                    <div>
                                                        <p className="font-semibold">{item.description}</p>
                                                        <p className="text-xs text-muted">
                                                            <Link className="text-forest underline" href={`/agreements/${item.agreementId}`}>
                                                                {item.agreementTitle}
                                                            </Link>{" "}
                                                            · {label(item.responsibleParty)}
                                                            {item.mine ? " (you)" : ""} · {label(item.category)}
                                                            {item.amountBdt !== null ? ` · ${money(item.amountBdt)}` : ""}
                                                            {item.recurrence !== "none" ? ` · repeats ${item.recurrence}` : ""}
                                                        </p>
                                                    </div>
                                                    <div className="text-right">
                                                        <Badge tone={badge.tone}>{item.state === "overdue" ? `Overdue ${item.daysOverdue} day${item.daysOverdue === 1 ? "" : "s"}` : badge.text}</Badge>
                                                        <p className="mt-1 text-xs text-muted">{item.dueAt ? `Due ${date(item.dueAt)}` : "No due date"}</p>
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </Card>
                        </div>
                        <aside className="space-y-4">
                            <Card>
                                <p className="eyebrow mb-3">By agreement</p>
                                {(data?.agreements ?? []).length === 0 && <p className="text-sm text-muted">No agreements yet.</p>}
                                <ul className="space-y-3 text-sm">
                                    {(data?.agreements ?? []).map((a) => (
                                        <li key={a.agreementId}>
                                            <Link className="font-medium text-forest underline" href={`/agreements/${a.agreementId}`}>
                                                {a.title}
                                            </Link>
                                            <p className="text-xs text-muted">
                                                {a.open} open · {a.overdue} overdue · {a.completed} completed
                                                {a.proposed ? ` · ${a.proposed} to confirm` : ""}
                                            </p>
                                            {a.onTrackPercent !== null && (
                                                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sage">
                                                    <div className={`h-full ${a.overdue ? "bg-rose-ink" : "bg-forest"}`} style={{ width: `${a.onTrackPercent}%` }} />
                                                </div>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </Card>
                            <Disclaimer title="Recorded by the parties">{compliance.data?.disclaimer}</Disclaimer>
                        </aside>
                    </div>
                </>
            )}
        </div>
    );
}
