"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";

// Saved-listing state for renters. Other visitors are sent to sign in.
export function useSaved() {
    const { role, status } = useAuth();
    const router = useRouter();
    const [savedIds, setSavedIds] = useState(() => new Set());
    const [error, setError] = useState(null);
    const isRenter = status === "ready" && role === "renter";

    useEffect(() => {
        if (!isRenter) return;
        api.get("/saved-properties/ids")
            .then((payload) => setSavedIds(new Set(payload.ids ?? [])))
            .catch(() => {});
    }, [isRenter]);

    const toggle = useCallback(
        async (property) => {
            if (status !== "ready") {
                // Come back to the same page, filters included, after signing in.
                const here = `${window.location.pathname}${window.location.search}`;
                router.push(`/sign-in?next=${encodeURIComponent(here)}`);
                return;
            }
            if (!isRenter) {
                setError("Only renter accounts can save listings.");
                return;
            }
            const id = property._id;
            const wasSaved = savedIds.has(id);
            setSavedIds((current) => {
                const next = new Set(current);
                if (wasSaved) next.delete(id);
                else next.add(id);
                return next;
            });
            try {
                if (wasSaved) await api.del(`/saved-properties/${id}`);
                else await api.post(`/saved-properties/${id}`);
            } catch (err) {
                setError(err.message);
                setSavedIds((current) => {
                    const next = new Set(current);
                    if (wasSaved) next.add(id);
                    else next.delete(id);
                    return next;
                });
            }
        },
        [isRenter, router, savedIds, status]
    );

    return { isSaved: (id) => savedIds.has(id), toggle, error, clearError: () => setError(null), isRenter };
}
