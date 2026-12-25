"use client";

import Link from "next/link";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Where a contract stands in ContractMind: contract, issues, proposed
// revisions, approval. Shown on each page of the workflow.
export default function ContractSteps({ agreement, current, openIssues = null }) {
    const clauses = (agreement.clauses ?? []).filter((c) => c.reviewStatus !== "rejected");
    const proposals = clauses.reduce((sum, c) => {
        const live = (c.rewriteSuggestions ?? []).filter((s) => !s.appliedAt && (s.basedOnText ? s.basedOnText === c.text : !c.revisions?.length));
        return sum + live.length;
    }, 0);
    const approved = clauses.reduce((sum, c) => sum + (c.revisions?.length ?? 0), 0);
    const base = `/agreements/${agreement._id}`;
    const steps = [
        { id: "contract", title: "Contract", text: clauses.length ? plural(clauses.length, "clause") : "Add its clauses", to: base },
        { id: "issues", title: "Issues", text: openIssues === null ? "Check the terms" : plural(openIssues, "open issue"), to: `${base}/risks` },
        { id: "revisions", title: "Proposed revisions", text: proposals ? `${proposals} to agree` : "Propose fairer wording", to: `${base}/clauses` },
        { id: "approval", title: "Approval", text: approved ? `${plural(approved, "change")} approved` : "Both parties agree", to: `${base}/clauses` },
    ];
    return (
        <nav aria-label="Contract review steps" className="mb-6">
            <ol className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
                {steps.map((step, i) => {
                    const on = step.id === current;
                    return (
                        <li key={step.id} className={on ? "bg-forest text-white" : "bg-panel"}>
                            <Link href={step.to} aria-current={on ? "step" : undefined} className="flex h-full items-center gap-3 p-4 hover:opacity-80">
                                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${on ? "bg-white text-forest" : "bg-sage text-forest"}`}>
                                    {i + 1}
                                </span>
                                <span>
                                    <span className="block font-semibold">{step.title}</span>
                                    <span className={`block text-xs ${on ? "text-white/80" : "text-muted"}`}>{step.text}</span>
                                </span>
                            </Link>
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
