"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { callApi } from "@/lib/admin/api";
import { tokenStorageKey } from "@/lib/admin/storage";

export type AdminRequest<T> = {
  /** The last successful answer. Kept while the next one loads, so a table does not blank on every keystroke. */
  data: T | null;
  error: string | null;
  isLoading: boolean;
  reload: () => void;
};

/**
 * GET an admin API path with the administrator's token.
 *
 * A slow answer to an old query can never overwrite the answer to a newer one: every load is numbered, and a result is
 * dropped unless it is still the latest. Passing `null` leaves the hook idle (for a drawer that is closed).
 */
export function useAdminRequest<T>(path: string | null): AdminRequest<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(path !== null);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    if (path === null) {
      sequence.current += 1;
      setIsLoading(false);
      return;
    }

    const mine = ++sequence.current;
    const token = typeof window === "undefined" ? null : window.localStorage.getItem(tokenStorageKey);
    if (!token) {
      setError("Session token unavailable. Sign in again.");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const result = await callApi<T>(path, { method: "GET" }, token);
      if (mine !== sequence.current) return;
      setData(result);
    } catch (failure) {
      if (mine !== sequence.current) return;
      setError(failure instanceof Error ? failure.message : "Request failed");
    } finally {
      if (mine === sequence.current) setIsLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void load();
    return () => {
      // Invalidate whatever is still in flight for the old path (or after unmount).
      sequence.current += 1;
    };
  }, [load]);

  return { data, error, isLoading, reload: load };
}

/** The value, once it has stopped changing for `delayMs` — so typing in a search box is one request, not one per key. */
export function useDebouncedValue<T>(value: T, delayMs = 350): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
