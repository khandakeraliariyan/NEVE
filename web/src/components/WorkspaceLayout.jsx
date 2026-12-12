"use client";
import Announcement from "./Announcement";
import CopilotLauncher from "./CopilotLauncher";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import NavLink from "./NavLink";
import Logo from "./Logo";
import { useAuth } from "../context/AuthContext";
import { ROLE_LABELS, workspaceNav } from "../nav";
import { api } from "../lib/api";

const UNREAD_POLL_MS = 5 * 60 * 1000;

function NotificationBell() {
    const [count, setCount] = useState(0);

    useEffect(() => {
        let cancelled = false;
        const load = () =>
            api
                .get("/notifications/unread-count")
                .then((payload) => !cancelled && setCount(payload.unreadCount ?? payload.data?.unreadCount ?? 0))
                .catch(() => {});
        load();
        const timer = setInterval(load, UNREAD_POLL_MS);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, []);

    return (
        <Link href="/notifications" className="relative flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-forest hover:bg-sage" title={`${count} unread notifications`} aria-label={`Notifications, ${count} unread`}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
            {count > 0 && (
                <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-taupe px-1 text-center text-[0.6rem] font-bold text-white">
                    {count > 99 ? "99+" : count}
                </span>
            )}
        </Link>
    );
}

export default function WorkspaceLayout({ children }) {
    const { profile, role, signOut } = useAuth();
    const router = useRouter();
    const [menuOpen, setMenuOpen] = useState(false);
    const groups = workspaceNav(role);

    const sidebar = (
        <div className="flex h-full flex-col gap-6 overflow-y-auto px-4 py-6">
            <div>
                <Logo subtitle={ROLE_LABELS[role]} />
            </div>
            <nav className="flex flex-col gap-5 text-sm">
                {groups.map((group) => (
                    <div key={group.title}>
                        <p className="eyebrow mb-2 px-3">{group.title}</p>
                        <ul className="flex flex-col gap-0.5">
                            {group.items.map((item) => (
                                <li key={item.to}>
                                    <NavLink
                                        href={item.to}
                                        end={item.end}
                                        onClick={() => setMenuOpen(false)}
                                        className={({ isActive }) =>
                                            `flex items-center justify-between rounded-full px-4 py-2 ${
                                                isActive ? "bg-forest text-white shadow-soft" : "text-ink/80 hover:bg-white hover:text-ink"
                                            }`
                                        }
                                    >
                                        {item.label}
                                    </NavLink>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </nav>
            <div className="mt-auto rounded-2xl bg-night p-4 text-xs text-white/60">
                <p className="font-medium text-white">Your records stay private</p>
                <p className="mt-1">Files open through short-lived links. Only people you share with can see tenancy records.</p>
            </div>
        </div>
    );

    return (
        <div className="flex min-h-screen">
            <aside className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-hidden bg-gradient-to-b from-taupe to-[#b4a99e] lg:block">{sidebar}</aside>

            {menuOpen && (
                <div className="fixed inset-0 z-40 lg:hidden">
                    <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/30" onClick={() => setMenuOpen(false)} />
                    <aside className="relative h-full w-72 bg-gradient-to-b from-taupe to-[#b4a99e] shadow-xl">{sidebar}</aside>
                </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col">
                <header className="sticky top-0 z-30 flex items-center justify-between gap-4 glass border-b border-line/70 px-4 py-3 md:px-8">
                    <div className="flex items-center gap-3">
                        <button type="button" className="rounded-full border border-line bg-white px-4 py-1.5 text-sm lg:hidden" onClick={() => setMenuOpen(true)}>
                            Menu
                        </button>
                        <Link href="/properties" className="hidden rounded-full bg-forest px-5 py-2 text-sm font-medium text-white hover:bg-forest-hover sm:inline-flex">
                            Find Properties
                        </Link>
                    </div>
                    <div className="flex items-center gap-4">
                        <NotificationBell />
                        <Link href="/settings" className="rounded-full px-3 py-1 text-right text-sm leading-tight hover:bg-sage" title="Account settings">
                            <p className="font-medium">{profile?.displayName}</p>
                            <p className="text-xs text-muted">{ROLE_LABELS[role]}</p>
                        </Link>
                        <button
                            type="button"
                            onClick={async () => {
                                const wasAdmin = role === "admin";
                                await signOut();
                                router.push(wasAdmin ? "/admin/sign-in" : "/");
                            }}
                            className="rounded-full border border-line bg-white px-4 py-1.5 text-xs text-muted hover:bg-sage hover:text-ink"
                        >
                            Sign out
                        </button>
                    </div>
                </header>
                <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 md:px-8">
                    <Announcement className="mb-6" />
                    {children}
                </main>
            </div>
            <CopilotLauncher />
        </div>
    );
}
