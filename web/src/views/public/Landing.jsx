"use client";

import Image from "next/image";
import Link from "next/link";
import { ButtonLink, Card } from "../../components/ui";
import { AccordionItem, RollText, WordReveal } from "../../components/motion";
import ClauseChecker from "./ClauseChecker";

const STEPS = [
    {
        title: "Contract",
        text: "Upload a tenancy agreement in English, as a file or a scan. Neve extracts its clauses and who owes what, and quotes the source for each.",
    },
    {
        title: "Issues",
        text: "See unclear, missing, one-sided and contradictory terms, and terms that may conflict with the rent law, with the clause quoted and the section cited.",
    },
    {
        title: "Proposed revisions",
        text: "Get fairer wording from AI or write your own. Changes show as a redline, and fixed legal rules check the new wording before anyone agrees.",
    },
    {
        title: "Approval",
        text: "A clause changes only when both parties agree. Earlier versions are kept, and the changes download as an amendment to sign.",
    },
];

const TRUST = [
    ["AI never marks its own work", "AI can draft wording. Separate fixed rules check it, and the same contract always gets the same legal result."],
    ["Every finding has a source", "Findings quote the clause and name the section of the law. Two admins review each legal source before Neve uses it."],
    ["People sign off", "Neve doesn't decide who is right. Both parties approve each change, and the record shows who approved it and when."],
    ["Private by default", "National ID, phone, passport and email details are masked in contract text before it goes to an AI model. Files open through short-lived links."],
];

const FAQS = [
    ["Is this legal advice?", "No. Neve points out terms to check and shows the law behind each one. It can be wrong, so have a lawyer review a contract before you act on it."],
    [
        "Which laws does it check?",
        "The Premises Rent Control Act, 1991 and Chapter V (leases) of the Transfer of Property Act, 1882. The checks cover advance rent, salami and deposits, receipts, rent increases, eviction and notice.",
    ],
    [
        "Does applying a change alter the signed contract?",
        "No. It updates the record in Neve. Download the amendment, have it reviewed, and sign it to change the contract itself.",
    ],
    ["Can the other party change a clause without me?", "No. New wording replaces a clause in Neve only after both the renter and the landlord agree to it."],
    ["Does it work without AI?", "The legal rules, contract checks, proposals, approvals and amendments do. Reading a contract file and drafting suggestions use AI."],
];

const delay = (ms) => ({ "--reveal-delay": `${ms}ms` });

export default function Landing() {
    return (
        <div>
            {/* Hero, pulled up beneath the floating glass navbar */}
            <section className="px-3 pt-3 md:px-6">
                <div className="relative mx-auto flex min-h-[600px] max-w-[1600px] flex-col justify-end overflow-hidden rounded-3xl px-5 pb-10 pt-32 text-white md:min-h-[680px] md:px-12 md:pb-14 lg:-mt-[84px]">
                    <div className="hero-zoom absolute inset-0">
                        <Image src="/images/landing/home-8.webp" alt="" fill priority sizes="100vw" className="object-cover" />
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-night/90 via-night/50 to-night/20" aria-hidden="true" />
                    <div className="relative">
                        <span data-reveal="up" style={delay(200)} className="glass-dark inline-flex rounded-full border border-white/15 px-4 py-1.5 text-xs text-white/85">
                            ContractMind for tenancy agreements in Bangladesh
                        </span>
                        <h1 className="mt-6 max-w-4xl text-5xl text-white md:text-7xl">
                            <WordReveal text="Find the unfair clause." delay={300} />
                            <br />
                            <WordReveal text="Agree a better one." delay={520} className="text-taupe-soft" />
                        </h1>
                        <p data-reveal="up" style={delay(800)} className="mt-5 max-w-2xl text-white/75">
                            Neve checks a tenancy agreement against the rent law, shows what to fix, and helps both sides approve fairer wording, ready to sign.
                        </p>
                        <div data-reveal="up" style={delay(900)} className="mt-7 flex flex-wrap gap-3">
                            <a href="#try" className="inline-flex rounded-full bg-white px-6 py-3 text-sm font-medium text-night hover:bg-canvas">
                                <RollText>Try a clause →</RollText>
                            </a>
                            <Link href="/agreements" className="inline-flex rounded-full border border-white/30 px-6 py-3 text-sm font-medium text-white hover:bg-white/10">
                                Check a full contract
                            </Link>
                        </div>
                    </div>
                </div>
            </section>

            <section id="try" className="mx-auto max-w-7xl scroll-mt-24 px-4 pt-24 md:px-8">
                <p data-reveal="up" className="eyebrow">Try it now, no account needed</p>
                <h2 data-reveal="up" style={delay(100)} className="mb-10 mt-4 max-w-3xl text-4xl leading-tight md:text-5xl">
                    Is this clause fair?
                </h2>
                <ClauseChecker />
            </section>

            <section id="how-it-works" className="mx-auto max-w-7xl scroll-mt-24 px-4 pt-24 md:px-8">
                <p data-reveal="up" className="eyebrow">How it works</p>
                <h2 data-reveal="up" style={delay(100)} className="mt-4 max-w-3xl text-4xl leading-tight md:text-5xl">
                    From contract to approved change
                </h2>
                <ol className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
                    {STEPS.map((step, i) => (
                        <li key={step.title} data-reveal="up" style={delay(i * 100)} className="bg-canvas p-7">
                            <span className="font-display text-4xl font-medium tracking-tight text-taupe-deep">{i + 1}</span>
                            <h3 className="mt-5 text-xl">{step.title}</h3>
                            <p className="mt-2 text-sm leading-relaxed text-muted">{step.text}</p>
                        </li>
                    ))}
                </ol>
            </section>

            <section className="mx-auto max-w-7xl px-4 py-24 md:px-8">
                <h2 data-reveal="up" className="max-w-3xl text-4xl leading-tight md:text-5xl">
                    Built to be checked
                </h2>
                <div className="mt-12 grid gap-4 sm:grid-cols-2">
                    {TRUST.map(([title, text], i) => (
                        <Card key={title} style={delay(i * 100)}>
                            <h3 className="text-xl">{title}</h3>
                            <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
                        </Card>
                    ))}
                </div>
            </section>

            <section className="taupe-band mx-3 mb-24 rounded-3xl px-4 py-20 md:mx-6 md:px-8">
                <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1fr_1.6fr]">
                    <div>
                        <h2 data-reveal="up" className="text-4xl md:text-5xl">Questions, answered plainly</h2>
                        <ButtonLink to="/sign-up" className="mt-8">Create a free account</ButtonLink>
                    </div>
                    <div data-reveal="up" style={delay(100)} className="border-t border-line">
                        {FAQS.map(([question, answer], i) => (
                            <AccordionItem key={question} question={question} defaultOpen={i === 0}>
                                {answer}
                            </AccordionItem>
                        ))}
                    </div>
                </div>
            </section>
        </div>
    );
}
