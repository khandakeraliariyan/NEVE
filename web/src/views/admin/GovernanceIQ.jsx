"use client";

import Link from "next/link";
import { useState } from "react";
import { api, downloadAuthenticated } from "../../lib/api";
import { date, label } from "../../lib/format";
import { useApi } from "../../hooks/useApi";
import { Badge, Button, Card, Disclaimer, ErrorBox, Loading, PageHeader, Stat, Tabs } from "../../components/ui";

const WINDOWS = [
    { value: 7, label: "7 days" },
    { value: 30, label: "30 days" },
    { value: 90, label: "90 days" },
];

const STATUS_BADGE = {
    pass: { tone: "green", text: "Pass" },
    attention: { tone: "amber", text: "Needs attention" },
    fail: { tone: "rose", text: "Fails" },
    unknown: { tone: "gray", text: "Not enough records" },
};

// Where each control's records can be looked at or acted on.
const CONTROL_LINKS = {
    ai_evaluated: "/admin/ai-evaluations",
    ai_no_regression: "/admin/ai-evaluations",
    ai_reports_reviewed: "/admin/ai-oversight",
    ai_reliability: "/admin/ai-usage",
    legal_sources_approved: "/admin/legal-sources",
    legal_two_person: "/admin/legal-sources",
    legal_review_backlog: "/admin/legal-sources",
    legal_citations_current: "/admin/legal-sources",
    data_admin_trail: "/admin/audit-logs",
    data_access_log: "/admin/audit-logs",
    data_retention: "/admin/data-retention",
    data_backup: "/admin/system",
    data_incidents: "/admin/security",
};

const METHOD_NAME = { ai: "AI review", rule: "Rule checks", legal: "Legal rules" };
const score = (value) => (value === null || value === undefined ? "—" : `${Math.round(value * 100)}%`);

function Control({ control }) {
    const badge = STATUS_BADGE[control.status];
    const link = CONTROL_LINKS[control.id];
    return (
        <li className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
                <p className="font-semibold">{control.title}</p>
                <p className="text-muted">{control.evidence}</p>
                {control.action && control.status !== "pass" && <p className="mt-1 text-xs">What to do: {control.action}</p>}
            </div>
            <div className="flex flex-col items-end gap-1">
                <Badge tone={badge.tone}>{badge.text}</Badge>
                {link && (
                    <Link className="text-xs text-forest underline" href={link}>
                        Open the records
                    </Link>
                )}
            </div>
        </li>
    );
}

function Evaluations({ trends }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                    <tr>
                        <th className="py-1 pr-4">Task</th>
                        <th className="pr-4">Latest</th>
                        <th className="pr-4">Previous</th>
                        <th>Last run</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-line">
                    {trends.map((t) => (
                        <tr key={t.task}>
                            <td className="py-1.5 pr-4 font-medium">{t.name}</td>
                            <td className="pr-4">
                                {score(t.latest?.score)} <span className="text-xs text-muted">{t.metric === "recall" ? "recall" : "F1"}</span>
                                {t.regressed && (
                                    <Badge tone="rose" className="ml-2">
                                        Dropped
                                    </Badge>
                                )}
                            </td>
                            <td className="pr-4">{score(t.previous?.score)}</td>
                            <td>{t.latest ? date(t.latest.createdAt) : "Never"}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function Decisions({ rates }) {
    return (
        <ul className="space-y-3 text-sm">
            {rates.map((r) => (
                <li key={r.method}>
                    <div className="flex justify-between">
                        <span className="font-medium">{METHOD_NAME[r.method]}</span>
                        <span className="text-xs text-muted">
                            {r.open} open · {r.accepted} accepted · {r.dismissed} dismissed
                        </span>
                    </div>
                    {r.decided > 0 && (
                        <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-sage" aria-hidden="true">
                            <div className="h-full bg-forest" style={{ width: `${(r.accepted / r.decided) * 100}%` }} />
                            <div className="h-full bg-rose-ink" style={{ width: `${(r.dismissed / r.decided) * 100}%` }} />
                        </div>
                    )}
                </li>
            ))}
        </ul>
    );
}

// GovernanceIQ: the controls over Neve's AI, legal sources and data, each
// with the evidence behind it, plain-language alerts and a PDF report.
export default function GovernanceIQ() {
    const [days, setDays] = useState(30);
    const [downloading, setDownloading] = useState(false);
    const [downloadError, setDownloadError] = useState(null);
    const governance = useApi(() => api.get("/admin/governance", { days }), [days]);
    const report = governance.data?.data;

    async function download() {
        setDownloading(true);
        setDownloadError(null);
        try {
            await downloadAuthenticated(`/admin/governance/report?days=${days}`, `neve-governance-report-${new Date().toISOString().slice(0, 10)}.pdf`);
        } catch (error) {
            setDownloadError(error);
        } finally {
            setDownloading(false);
        }
    }

    return (
        <div>
            <PageHeader
                eyebrow="System governance"
                title="GovernanceIQ"
                description="Whether Neve's AI features are tested and overruled by people, whether legal sources pass the two-person review, and whether the audit logs, retention, backups and incident handling hold up. Every control shows the records behind it."
                actions={
                    <div className="flex flex-wrap gap-2">
                        <Button variant="outline" disabled={governance.loading} onClick={governance.reload}>
                            Check again
                        </Button>
                        <Button disabled={downloading || !report} onClick={download}>
                            {downloading ? "Preparing…" : "Download PDF report"}
                        </Button>
                    </div>
                }
            />
            <Tabs tabs={WINDOWS} active={days} onChange={setDays} />
            <ErrorBox error={governance.error || downloadError} onRetry={governance.error ? governance.reload : undefined} />
            {governance.loading && !report && <Loading text="Checking controls, including the audit-log hash chains…" />}
            {report && (
                <>
                    <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Stat label="Controls passing" value={report.summary.pass} hint={`of ${report.summary.total} controls`} />
                        <Stat label="Need attention" value={report.summary.attention} hint="Worth acting on soon" />
                        <Stat label="Failing" value={report.summary.fail} hint="Act on these first" />
                        <Stat label="Not enough records" value={report.summary.unknown} hint="Nothing to check yet" />
                    </div>

                    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
                        <div className="space-y-6">
                            <Card>
                                <p className="eyebrow mb-3">Alerts</p>
                                {report.alerts.length === 0 ? (
                                    <p className="text-sm text-muted">No control needs attention.</p>
                                ) : (
                                    <ul className="space-y-2 text-sm">
                                        {report.alerts.map((alert) => (
                                            <li key={alert.controlId} className={`rounded-xl p-3 ${alert.severity === "high" ? "bg-rose text-rose-ink" : "bg-amber text-amber-ink"}`}>
                                                <p className="font-semibold">
                                                    {alert.severity === "high" ? "High" : "Medium"} · {report.areas[alert.area]}
                                                </p>
                                                <p>{alert.message}</p>
                                                {alert.action && <p className="mt-1 text-xs">What to do: {alert.action}</p>}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </Card>
                            {Object.entries(report.areas).map(([area, name]) => (
                                <Card key={area}>
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h2 className="text-xl">{name}</h2>
                                        <Badge tone={STATUS_BADGE[report.summary.byArea[area].status].tone}>
                                            {report.summary.byArea[area].pass} of {report.summary.byArea[area].total} pass
                                        </Badge>
                                    </div>
                                    <ul className="divide-y divide-line">
                                        {report.controls
                                            .filter((c) => c.area === area)
                                            .map((c) => (
                                                <Control key={c.id} control={c} />
                                            ))}
                                    </ul>
                                </Card>
                            ))}
                            <Card>
                                <h2 className="mb-3 text-xl">AI evaluation scores</h2>
                                <Evaluations trends={report.details.evaluations} />
                                <p className="mt-2 text-xs text-muted">A drop of more than 2 points from the previous run counts as a regression.</p>
                            </Card>
                        </div>
                        <aside className="space-y-4">
                            <Card>
                                <p className="eyebrow mb-3">People&apos;s responses to findings</p>
                                <Decisions rates={report.details.decisions} />
                                <p className="mt-3 text-xs text-muted">Accepted means acknowledged or resolved. Legal rules never come from the AI model.</p>
                            </Card>
                            <Card className="text-sm">
                                <p className="eyebrow mb-3">Legal sources</p>
                                <ul className="space-y-1">
                                    {Object.entries(report.details.legalSources.counts).map(([status, n]) => (
                                        <li key={status} className="flex justify-between">
                                            <span>{label(status)}</span>
                                            <span>{n}</span>
                                        </li>
                                    ))}
                                    {Object.keys(report.details.legalSources.counts).length === 0 && <li className="text-muted">No legal sources yet.</li>}
                                </ul>
                            </Card>
                            <Card className="text-sm">
                                <p className="eyebrow mb-3">Last {report.days} days</p>
                                <ul className="space-y-1">
                                    <li className="flex justify-between">
                                        <span>Copilot answers</span>
                                        <span>{report.details.copilot?.answers ?? 0}</span>
                                    </li>
                                    <li className="flex justify-between">
                                        <span>Answers not covered by the law</span>
                                        <span>{report.details.copilot?.notCovered ?? 0}</span>
                                    </li>
                                    <li className="flex justify-between">
                                        <span>Sensitive-record accesses logged</span>
                                        <span>{report.details.accessLog?.total ?? 0}</span>
                                    </li>
                                    <li className="flex justify-between">
                                        <span>Access refused</span>
                                        <span>{report.details.accessLog?.denied ?? 0}</span>
                                    </li>
                                    <li className="flex justify-between">
                                        <span>Open security incidents</span>
                                        <span>{report.details.incidents.length}</span>
                                    </li>
                                </ul>
                            </Card>
                            <Disclaimer title="What a passing control means">{report.disclaimer}</Disclaimer>
                        </aside>
                    </div>
                </>
            )}
        </div>
    );
}
