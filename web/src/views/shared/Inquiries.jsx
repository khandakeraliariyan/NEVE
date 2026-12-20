"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { api } from "../../lib/api";
import { useApi } from "../../hooks/useApi";
import { date, dateTime, relativeTime } from "../../lib/format";
import { useAuth } from "../../context/AuthContext";
import { Button, Card, Empty, ErrorBox, Field, Loading, PageHeader, StatusBadge, Tabs } from "../../components/ui";

const OPEN_STATUSES = ["pending", "submitted", "acknowledged", "accepted", "responded"];
const CLOSED_STATUSES = ["declined", "closed"];
const REPORT_REASONS = [
    ["scam_or_fraud", "Scam or fraud"],
    ["off_platform_payment", "Asks for payment outside Neve"],
    ["harassment", "Harassment"],
    ["spam", "Spam"],
    ["threatening_or_abusive", "Threatening or abusive"],
    ["other", "Other"],
];

const idOf = (value) => String(value?._id ?? value ?? "");

// How often the page asks whether anything changed while the tab is visible. Each
// check is one small request (30 per 15 minutes), because the API allows 100 per
// 15 minutes in all; the list and messages are only fetched again after a change.
const REFRESH_MS = 30000;
// Returning to the tab checks at once, but no more often than this.
const MIN_CHECK_GAP_MS = 10000;

// Calls refresh every REFRESH_MS while the page is visible, and once on returning to it.
function useLiveRefresh(refresh) {
    const latest = useRef(refresh);
    useEffect(() => {
        latest.current = refresh;
    });
    useEffect(() => {
        let last = Date.now();
        const tick = () => {
            if (document.visibilityState !== "visible" || Date.now() - last < MIN_CHECK_GAP_MS) return;
            last = Date.now();
            latest.current();
        };
        const timer = setInterval(tick, REFRESH_MS);
        document.addEventListener("visibilitychange", tick);
        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", tick);
        };
    }, []);
}

// The landlord list is paginated (100 a page); gather every page so older
// inquiries aren't cut off. Capped so a runaway count can't loop forever.
async function loadAllLandlordInquiries() {
    const first = await api.get("/inquiries/landlord", { page: 1, limit: 100 });
    const pages = Math.min(first.pagination?.totalPages ?? 1, 20);
    const rest = await Promise.all(
        Array.from({ length: Math.max(0, pages - 1) }, (_, i) => api.get("/inquiries/landlord", { page: i + 2, limit: 100 }))
    );
    return { ...first, data: [...(first.data ?? []), ...rest.flatMap((page) => page.data ?? [])] };
}

// "Today", "Yesterday" or a date, for the separators between days in a thread.
function dayLabel(value) {
    const d = new Date(value);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return "Today";
    if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
    return date(value);
}

function RespondPanel({ inquiry, onDone }) {
    const [responseMessage, setResponseMessage] = useState("");
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState(null);

    async function respond(status) {
        if (status === "declined" && !window.confirm("Decline this inquiry? The renter won't be able to send more messages.")) return;
        setBusy(status);
        setError(null);
        try {
            await api.patch(`/inquiries/${inquiry._id}/respond`, { status, responseMessage: responseMessage.trim() });
            setResponseMessage("");
            await onDone();
        } catch (err) {
            setError(err);
        } finally {
            setBusy(null);
        }
    }

    return (
        <div className="space-y-3 rounded-xl border border-amber bg-amber/30 p-4 text-sm">
            <p className="font-semibold text-amber-ink">This inquiry is waiting for your answer.</p>
            <Field label="Note to the renter (optional)" hint="Shown with your answer. Up to 1000 characters.">
                <textarea className="field min-h-16" maxLength={1000} value={responseMessage} onChange={(e) => setResponseMessage(e.target.value)} />
            </Field>
            <ErrorBox error={error} />
            <div className="flex flex-wrap gap-2">
                <Button disabled={Boolean(busy)} onClick={() => respond("accepted")}>
                    {busy === "accepted" ? "Accepting…" : "Accept"}
                </Button>
                <Button variant="danger" disabled={Boolean(busy)} onClick={() => respond("declined")}>
                    {busy === "declined" ? "Declining…" : "Decline"}
                </Button>
            </div>
        </div>
    );
}

function Message({ message, mine, onReport }) {
    return (
        <li className={`flex ${mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm ${mine ? "bg-forest text-white" : "bg-mist text-ink"}`}>
                {message.isInitialInquiry && <p className={`mb-1 text-[11px] font-semibold uppercase tracking-wide ${mine ? "text-white/70" : "text-muted"}`}>Original inquiry</p>}
                <p className="whitespace-pre-wrap break-words leading-relaxed">{message.body}</p>
                <div className={`mt-1 flex items-center gap-3 text-[11px] ${mine ? "text-white/70" : "text-muted"}`}>
                    <span>{dateTime(message.createdAt)}</span>
                    {mine && message.readAt && <span>Read</span>}
                    {!mine && !message.isInitialInquiry && (
                        <button type="button" className="underline" onClick={() => onReport(message)}>
                            Report
                        </button>
                    )}
                </div>
            </div>
        </li>
    );
}

function ReportForm({ inquiryId, message, onClose }) {
    const [reason, setReason] = useState("scam_or_fraud");
    const [details, setDetails] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [sent, setSent] = useState(false);

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await api.post(`/inquiries/${inquiryId}/messages/${message._id}/report`, { reason, details: details.trim() });
            setSent(true);
        } catch (err) {
            setError(err);
        } finally {
            setBusy(false);
        }
    }

    if (sent) {
        return (
            <div className="rounded-xl bg-sage px-4 py-3 text-sm text-forest">
                Report sent to Neve moderators.{" "}
                <button type="button" className="underline" onClick={onClose}>
                    Close
                </button>
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-3 rounded-xl bg-rose/40 p-4 text-sm">
            <p className="font-semibold text-rose-ink">Report this message</p>
            <p className="line-clamp-2 text-xs text-muted">“{message.body}”</p>
            <select className="field" value={reason} onChange={(e) => setReason(e.target.value)}>
                {REPORT_REASONS.map(([value, text]) => (
                    <option key={value} value={value}>
                        {text}
                    </option>
                ))}
            </select>
            <textarea className="field min-h-16" maxLength={2000} placeholder="Details (optional)" value={details} onChange={(e) => setDetails(e.target.value)} />
            <ErrorBox error={error} />
            <div className="flex gap-2">
                <Button type="submit" variant="danger" disabled={busy}>
                    {busy ? "Sending…" : "Send report"}
                </Button>
                <Button type="button" variant="ghost" onClick={onClose}>
                    Cancel
                </Button>
            </div>
        </form>
    );
}

function Thread({ inquiry, isLandlord, me, onChanged, refreshRef }) {
    const thread = useApi(() => api.get(`/inquiries/${inquiry._id}/messages`, { page: 1, limit: 100 }), [inquiry._id]);
    const [draft, setDraft] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);
    const [reporting, setReporting] = useState(null);
    const scroller = useRef(null);

    const messages = [...(thread.data?.data ?? [])].reverse();
    const all = thread.data?.initialMessage ? [thread.data.initialMessage, ...messages] : messages;

    // Keep the newest message in view, scrolling only the conversation, not the page.
    useEffect(() => {
        const box = scroller.current;
        if (box) box.scrollTop = box.scrollHeight;
    }, [all.length]);

    // Lets the page refresh this conversation when its check finds new messages.
    const { refresh } = thread;
    useEffect(() => {
        refreshRef.current = refresh;
        return () => {
            refreshRef.current = null;
        };
    }, [refreshRef, refresh]);

    const closed = CLOSED_STATUSES.includes(inquiry.status);
    const other = isLandlord ? inquiry.renter : inquiry.landlord;

    async function send(event) {
        event.preventDefault();
        setSending(true);
        setError(null);
        try {
            await api.post(`/inquiries/${inquiry._id}/messages`, { message: draft.trim() });
            setDraft("");
            await thread.reload();
        } catch (err) {
            setError(err);
        } finally {
            setSending(false);
        }
    }

    return (
        <Card className="flex min-h-[32rem] flex-col">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                <div className="min-w-0">
                    <p className="text-lg font-semibold">{other?.displayName ?? (isLandlord ? "Renter" : "Landlord")}</p>
                    <p className="text-sm text-muted">
                        About{" "}
                        {inquiry.property?._id ? (
                            <Link href={`/properties/${inquiry.property._id}`} className="text-forest underline">
                                {inquiry.property.title}
                            </Link>
                        ) : (
                            "a listing that's no longer available"
                        )}
                    </p>
                </div>
                <StatusBadge status={inquiry.status} />
            </div>

            {isLandlord && inquiry.status === "pending" && (
                <div className="mb-4">
                    <RespondPanel inquiry={inquiry} onDone={onChanged} />
                </div>
            )}
            {inquiry.landlordResponse && (
                <p className="mb-4 rounded-xl bg-sage/60 px-4 py-2 text-sm">
                    <span className="font-semibold text-forest">Landlord's note: </span>
                    {inquiry.landlordResponse}
                </p>
            )}

            <div ref={scroller} className="max-h-[55vh] min-h-[16rem] flex-1 overflow-y-auto pr-1">
                {thread.loading && !thread.data && <Loading text="Loading messages…" />}
                <ErrorBox error={thread.error} onRetry={thread.reload} />
                <ul className="space-y-3">
                    {all.map((message, i) => {
                        const day = dayLabel(message.createdAt);
                        const newDay = i === 0 || day !== dayLabel(all[i - 1].createdAt);
                        return (
                            <Fragment key={message._id ?? message.id}>
                                {newDay && (
                                    <li className="flex items-center gap-3 py-1 text-[11px] uppercase tracking-wide text-muted" aria-hidden="true">
                                        <span className="h-px flex-1 bg-line" />
                                        {day}
                                        <span className="h-px flex-1 bg-line" />
                                    </li>
                                )}
                                <Message message={message} mine={idOf(message.sender) === me} onReport={setReporting} />
                            </Fragment>
                        );
                    })}
                </ul>
            </div>

            {reporting && (
                <div className="mt-4">
                    <ReportForm inquiryId={inquiry._id} message={reporting} onClose={() => setReporting(null)} />
                </div>
            )}

            <div className="mt-4 border-t border-line pt-4">
                {closed ? (
                    <p className="text-sm text-muted">This conversation is {inquiry.status}. No new messages can be sent.</p>
                ) : (
                    <form onSubmit={send} className="space-y-2">
                        <textarea
                            className="field min-h-20"
                            maxLength={4000}
                            placeholder="Write a message…"
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && draft.trim()) send(e);
                            }}
                        />
                        <ErrorBox error={error} />
                        <div className="flex items-center justify-between gap-3">
                            <p className="text-xs text-muted">Never pay outside Neve or share bank details in chat. Ctrl+Enter to send.</p>
                            <Button type="submit" disabled={sending || !draft.trim()}>
                                {sending ? "Sending…" : "Send"}
                            </Button>
                        </div>
                    </form>
                )}
            </div>
        </Card>
    );
}

export default function Inquiries() {
    const { role, profile } = useAuth();
    const isLandlord = role === "landlord";
    const me = String(profile?._id ?? "");
    const params = useSearchParams();
    const router = useRouter();
    const pathname = usePathname();
    const [tab, setTab] = useState("open");
    const [search, setSearch] = useState("");

    const list = useApi(
        () => (isLandlord ? loadAllLandlordInquiries() : api.get("/inquiries/mine")),
        [isLandlord]
    );
    const inquiries = list.data?.data ?? list.data?.inquiries ?? [];
    const inTab = (i, t) => (t === "open" ? OPEN_STATUSES.includes(i.status) : t === "closed" ? CLOSED_STATUSES.includes(i.status) : true);
    const query = search.trim().toLowerCase();
    const matches = (i) =>
        !query ||
        [(isLandlord ? i.renter : i.landlord)?.displayName, i.property?.title, i.message].some((text) => text?.toLowerCase().includes(query));
    const filtered = inquiries
        .filter((i) => inTab(i, tab) && matches(i))
        // Landlords see the ones waiting for an answer first; then newest first.
        .sort((a, b) => (isLandlord ? (b.status === "pending") - (a.status === "pending") : 0) || new Date(b.createdAt) - new Date(a.createdAt));
    const countIn = (t) => inquiries.filter((i) => inTab(i, t)).length;
    const pendingCount = inquiries.filter((i) => i.status === "pending").length;

    const selectedId = params.get("id");
    const selected = inquiries.find((i) => i._id === selectedId) ?? null;

    // New inquiries, status changes and messages show up without reloading. A
    // version is only remembered once its data has been fetched, so a failed or
    // dropped refresh is tried again at the next check.
    const seen = useRef({ list: null, thread: null });
    const refreshThread = useRef(null);
    useLiveRefresh(async () => {
        try {
            const inquiryId = selected?._id;
            const { data: version } = await api.get("/inquiries/updates", inquiryId ? { inquiryId } : {});
            if (version.inquiries !== seen.current.list && (await list.refresh())) {
                seen.current.list = version.inquiries;
            }
            const threadVersion = `${inquiryId}:${version.messages}`;
            if (version.messages && threadVersion !== seen.current.thread && (await refreshThread.current?.())) {
                seen.current.thread = threadVersion;
            }
        } catch {
            // The next check will try again.
        }
    });

    function select(id) {
        router.replace(id ? `${pathname}?id=${encodeURIComponent(id)}` : pathname, { scroll: false });
    }

    return (
        <div>
            <PageHeader
                eyebrow={isLandlord ? "Tenants & engagement" : "Communications"}
                title="Inquiries"
                description={
                    isLandlord
                        ? "Questions renters sent about your listings. Accept or decline new inquiries and reply in the thread."
                        : "Your conversations with landlords about their listings."
                }
            />
            {isLandlord && pendingCount > 0 && (
                <p className="mb-4 rounded-xl bg-amber/50 px-4 py-3 text-sm text-amber-ink">
                    {pendingCount} inquir{pendingCount === 1 ? "y is" : "ies are"} waiting for your answer.
                </p>
            )}
            <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
                <div className={selected ? "hidden lg:block" : ""}>
                    <Tabs
                        tabs={[
                            { value: "open", label: `Open (${countIn("open")})` },
                            { value: "closed", label: `Closed (${countIn("closed")})` },
                            { value: "all", label: `All (${countIn("all")})` },
                        ]}
                        active={tab}
                        onChange={setTab}
                    />
                    <input
                        type="search"
                        className="field mt-3"
                        placeholder={isLandlord ? "Search renter, listing or message" : "Search landlord, listing or message"}
                        aria-label="Search inquiries"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                    <div className="mt-4">
                        {list.loading && !list.data && <Loading />}
                        <ErrorBox error={list.error} onRetry={list.reload} />
                        {!list.loading && !list.error && filtered.length === 0 && (
                            <Empty title={query ? "No matching inquiries" : "No inquiries here"}>
                                {query
                                    ? "Try another name, listing or word, or check the other tabs."
                                    : isLandlord
                                      ? "When renters ask about your listings, their inquiries appear here."
                                      : "Ask a landlord a question from any listing page."}
                            </Empty>
                        )}
                        <ul className="space-y-2">
                            {filtered.map((inquiry) => {
                                const other = isLandlord ? inquiry.renter : inquiry.landlord;
                                const active = inquiry._id === selectedId;
                                return (
                                    <li key={inquiry._id}>
                                        <button
                                            type="button"
                                            onClick={() => select(inquiry._id)}
                                            aria-current={active ? "true" : undefined}
                                            className={`w-full rounded-xl border p-3 text-left text-sm transition ${
                                                active ? "border-forest bg-sage" : isLandlord && inquiry.status === "pending" ? "border-amber bg-amber/10 hover:border-moss" : "border-line bg-panel hover:border-moss"
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="truncate font-semibold">{other?.displayName ?? (isLandlord ? "Renter" : "Landlord")}</span>
                                                <StatusBadge status={inquiry.status} />
                                            </div>
                                            <p className="truncate text-xs text-muted">{inquiry.property?.title ?? "Listing removed"}</p>
                                            <p className="mt-1 line-clamp-2 text-xs text-muted">{inquiry.message}</p>
                                            <p className="mt-1 text-[11px] text-muted">{relativeTime(inquiry.createdAt)}</p>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </div>
                <div className={selected ? "" : "hidden lg:block"}>
                    {selected ? (
                        <>
                            <button type="button" className="mb-3 text-sm text-forest underline lg:hidden" onClick={() => select(null)}>
                                ← All inquiries
                            </button>
                            <Thread key={selected._id} inquiry={selected} isLandlord={isLandlord} me={me} onChanged={list.reload} refreshRef={refreshThread} />
                        </>
                    ) : selectedId && list.data ? (
                        <Card className="flex min-h-[20rem] flex-col items-center justify-center gap-2 text-sm text-muted">
                            This conversation isn&apos;t in your inquiries.
                            <button type="button" className="text-forest underline" onClick={() => select(null)}>
                                Show all inquiries
                            </button>
                        </Card>
                    ) : (
                        <Card className="flex min-h-[20rem] items-center justify-center text-sm text-muted">Select an inquiry to read the conversation.</Card>
                    )}
                </div>
            </div>
        </div>
    );
}
