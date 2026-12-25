"use client";

import { useMemo, useState } from "react";
import { Badge, ButtonLink } from "../../components/ui";
import { EXAMPLE_CLAUSES } from "../../lib/exampleClauses";
import { checkLegalCompliance } from "../../server/services/legalRules.service.js";
import { Redline } from "../tenancy/ClauseRevisionViews";

const RESULT = { may_conflict: ["May conflict", "rose"], needs_review: ["Needs review", "amber"] };

// The legal checks that flag this wording itself. The rules are plain code
// with no network or AI, so they run in the browser and nothing is sent.
export function clauseIssues(text) {
    if (!text.trim()) return [];
    const { checks } = checkLegalCompliance({ clauses: [{ _id: "example", category: "other", text }] });
    return checks.filter((c) => RESULT[c.result] && c.clauseIds.includes("example"));
}

export default function ClauseChecker() {
    const [text, setText] = useState(EXAMPLE_CLAUSES[0].text);
    const [showFix, setShowFix] = useState(false);
    const issues = useMemo(() => clauseIssues(text), [text]);
    const example = EXAMPLE_CLAUSES.find((e) => e.text === text);

    function change(value) {
        setText(value);
        setShowFix(false);
    }

    return (
        <div className="grid gap-6 rounded-3xl border border-line bg-panel p-5 shadow-soft md:p-8 lg:grid-cols-2">
            <div className="space-y-4">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Example clauses">
                    {EXAMPLE_CLAUSES.map((e) => (
                        <button
                            key={e.id}
                            type="button"
                            aria-pressed={example?.id === e.id}
                            onClick={() => change(e.text)}
                            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${example?.id === e.id ? "bg-forest text-white" : "bg-sage text-forest"}`}
                        >
                            {e.name}
                        </button>
                    ))}
                </div>
                <label className="block text-sm">
                    <span className="mb-1 block font-semibold">Contract clause</span>
                    <textarea
                        className="field min-h-40"
                        maxLength={6000}
                        value={text}
                        onChange={(e) => change(e.target.value)}
                        placeholder="Paste a clause from a tenancy agreement, in English"
                    />
                </label>
                <p className="text-xs text-muted">Checked in your browser by fixed rules. Your text isn&apos;t sent or saved.</p>
            </div>
            <div className="space-y-4 text-sm" aria-live="polite">
                {!text.trim() && <p className="text-muted">Choose an example or paste a clause to check it.</p>}
                {text.trim() && issues.length === 0 && (
                    <p>
                        <Badge>No issue found</Badge> These rules look for known wordings, so they can miss a problem written another way. This isn&apos;t a legal opinion.
                    </p>
                )}
                {issues.map((issue) => (
                    <div key={issue.ruleId} className="space-y-1 rounded-xl border border-line p-4">
                        <Badge tone={RESULT[issue.result][1]}>{RESULT[issue.result][0]}</Badge>
                        <p className="font-semibold">{issue.summary}</p>
                        <p className="text-xs text-muted">{issue.references.map((r) => `${r.act}, section ${r.provision}`).join(" · ")}</p>
                    </div>
                ))}
                {example && issues.length > 0 && !showFix && (
                    <button type="button" onClick={() => setShowFix(true)} className="rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white">
                        Show fairer wording
                    </button>
                )}
                {example && showFix && (
                    <div className="space-y-2">
                        <p className="font-semibold">Proposed revision</p>
                        <Redline before={example.text} after={example.fairer} />
                        {clauseIssues(example.fairer).length === 0 && (
                            <p>
                                <Badge>No issue found</Badge> The new wording passes the same checks. In Neve, it replaces the clause only after both parties agree.
                            </p>
                        )}
                        <ButtonLink to="/sign-up">Check a full contract</ButtonLink>
                    </div>
                )}
            </div>
        </div>
    );
}
