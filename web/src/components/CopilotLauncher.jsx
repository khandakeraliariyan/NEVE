"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { ROLES } from "../lib/roles";
import { Button, ErrorBox } from "./ui";
import { Conversation, startersFor } from "../views/legal/LegalCopilot";

// The agreement a page is about, from /agreements/<id>/...
const AGREEMENT_PATH = /^\/agreements\/([a-f0-9]{24})(?:\/|$)/i;
const storageKey = (agreementId) => `neve.copilotPanel.${agreementId ?? "general"}`;

function readStored(agreementId) {
    try {
        return sessionStorage.getItem(storageKey(agreementId));
    } catch {
        return null;
    }
}

function writeStored(agreementId, conversationId) {
    try {
        if (conversationId) sessionStorage.setItem(storageKey(agreementId), conversationId);
        else sessionStorage.removeItem(storageKey(agreementId));
    } catch {
        // Private browsing can refuse storage; the panel then starts fresh each time.
    }
}

// Shown before the first question: starter questions and a box to type one.
function StartPanel({ agreementId, onStarted }) {
    const [question, setQuestion] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    async function start(text) {
        const value = (text ?? question).trim();
        if (!value || busy) return;
        setBusy(true);
        setError(null);
        try {
            const payload = await api.post("/copilot/conversations", agreementId ? { agreementId } : {});
            onStarted(payload.data._id, value);
        } catch (err) {
            setError(err);
            setBusy(false);
        }
    }

    return (
        <div className="space-y-4">
            <p className="text-sm text-muted">
                {agreementId
                    ? "Ask about this agreement, your obligations, or a legal term. Answers cite the approved legal sources and your agreement's clauses."
                    : "Ask about Bangladesh rental law or a legal term. Answers cite the approved legal sources."}
            </p>
            <div className="flex flex-wrap gap-2">
                {startersFor(agreementId).map((q) => (
                    <button key={q} type="button" disabled={busy} className="rounded-full bg-sage px-3 py-1 text-left text-xs text-forest hover:bg-sage-strong" onClick={() => start(q)}>
                        {q}
                    </button>
                ))}
            </div>
            <form
                className="flex flex-col gap-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    start();
                }}
            >
                <textarea
                    className="field min-h-12"
                    maxLength={2000}
                    placeholder="Ask a question in English…"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            start();
                        }
                    }}
                />
                <Button type="submit" disabled={busy || !question.trim()}>
                    {busy ? "Starting…" : "Ask"}
                </Button>
            </form>
            <ErrorBox error={error} />
        </div>
    );
}

// A Legal Copilot button on every workspace page. On an agreement's pages the
// chat is about that agreement; elsewhere it's a general question. The
// conversation is remembered per agreement for the browser tab's session.
export default function CopilotLauncher() {
    const { role } = useAuth();
    const pathname = usePathname() ?? "";
    const [open, setOpen] = useState(false);
    const agreementId = pathname.match(AGREEMENT_PATH)?.[1] ?? null;
    const [conversation, setConversation] = useState({ key: null, id: null, firstQuestion: null });

    // Pick up the remembered conversation whenever the page's agreement changes.
    const key = storageKey(agreementId);
    if (conversation.key !== key) {
        setConversation({ key, id: typeof window === "undefined" ? null : readStored(agreementId), firstQuestion: null });
    }

    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => e.key === "Escape" && setOpen(false);
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open]);

    if (!ROLES.TENANCY.includes(role) || pathname.startsWith("/copilot")) return null;

    const started = (id, firstQuestion) => {
        writeStored(agreementId, id);
        setConversation({ key, id, firstQuestion });
    };
    const reset = () => {
        writeStored(agreementId, null);
        setConversation({ key, id: null, firstQuestion: null });
    };
    const fullPage = conversation.id
        ? `/copilot?conversation=${conversation.id}`
        : agreementId
          ? `/copilot?agreementId=${agreementId}`
          : "/copilot";

    return (
        <>
            {open && (
                <section
                    role="dialog"
                    aria-label="Legal Copilot"
                    className="fixed bottom-24 right-4 z-50 flex max-h-[min(680px,calc(100vh-8rem))] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-xl md:right-8"
                >
                    <header className="flex items-start justify-between gap-3 border-b border-line bg-panel px-4 py-3">
                        <div>
                            <p className="font-display text-lg leading-tight">Legal Copilot</p>
                            <p className="text-xs text-muted">{agreementId ? "About this agreement" : "General question"} · legal information, not advice</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                            {conversation.id && (
                                <button type="button" className="rounded-full px-2 py-1 text-xs text-forest hover:bg-sage" onClick={reset}>
                                    New chat
                                </button>
                            )}
                            <Link href={fullPage} className="rounded-full px-2 py-1 text-xs text-forest hover:bg-sage" onClick={() => setOpen(false)}>
                                Full page
                            </Link>
                            <button type="button" aria-label="Close Legal Copilot" className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-sage hover:text-ink" onClick={() => setOpen(false)}>
                                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M6 6l12 12M18 6L6 18" />
                                </svg>
                            </button>
                        </div>
                    </header>
                    <div className="flex-1 overflow-y-auto p-4">
                        {conversation.id ? (
                            <Conversation
                                key={conversation.id}
                                conversationId={conversation.id}
                                compact
                                initialQuestion={conversation.firstQuestion}
                                onInitialAsked={() => setConversation((c) => ({ ...c, firstQuestion: null }))}
                            />
                        ) : (
                            <StartPanel agreementId={agreementId} onStarted={started} />
                        )}
                    </div>
                </section>
            )}
            <button
                type="button"
                aria-expanded={open}
                aria-label={open ? "Close Legal Copilot" : "Ask Legal Copilot"}
                title="Ask Legal Copilot"
                className="fixed bottom-6 right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-forest text-white shadow-xl transition hover:-translate-y-0.5 hover:bg-forest-hover md:right-8"
                onClick={() => setOpen(!open)}
            >
                {open ? (
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                ) : (
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z" />
                        <path d="M8.5 10.5h7M8.5 13.5h4.5" />
                    </svg>
                )}
            </button>
        </>
    );
}
