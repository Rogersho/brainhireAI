"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { readCache, readMemoryCache, writeCache } from "@/lib/cache";

interface UseCachedDataOptions {
  enabled?: boolean;
  maxAgeMs?: number;
}

export function useCachedData<T>(
  cacheKey: string | null,
  fetcher: () => Promise<T>,
  options: UseCachedDataOptions = {}
) {
  const { enabled = true, maxAgeMs } = options;

  const [data, setData] = useState<T | null>(() => {
    if (!enabled || !cacheKey) return null;
    return readMemoryCache<T>(cacheKey, maxAgeMs);
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (!enabled || !cacheKey) return false;
    return readMemoryCache<T>(cacheKey, maxAgeMs) === null;
  });
  const [isRevalidating, setIsRevalidating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const refresh = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      if (!cacheKey) return;
      if (opts.silent) {
        setIsRevalidating(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const fresh = await fetcherRef.current();
        setData(fresh);
        await writeCache(cacheKey, fresh);
      } catch (err: any) {
        setError(err?.message || "Failed to load data");
      } finally {
        setLoading(false);
        setIsRevalidating(false);
      }
    },
    [cacheKey]
  );

  useEffect(() => {
    if (!enabled || !cacheKey) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const run = async () => {
      // 1. Check L1/L2 IndexedDB cache immediately
      const cached = await readCache<T>(cacheKey, maxAgeMs);
      if (cancelled) return;

      if (cached !== null) {
        setData(cached);
        setLoading(false);
        setIsRevalidating(true);
      } else {
        setLoading(true);
      }

      // 2. Always revalidate in the background against live API
      try {
        const fresh = await fetcherRef.current();
        if (cancelled) return;
        setData(fresh);
        setError(null);
        await writeCache(cacheKey, fresh);
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || "Failed to load data");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setIsRevalidating(false);
        }
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [cacheKey, enabled, maxAgeMs]);

  return { data, setData, loading, isRevalidating, error, refresh };
}
