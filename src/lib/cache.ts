"use client";

const DB_NAME = "hoobe_hr_idb_v1";
const STORE_NAME = "cache";
const DB_VERSION = 1;
const DEFAULT_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes

interface CacheEntry<T = unknown> {
  key: string;
  data: T;
  updatedAt: number;
}

const memoryCache = new Map<string, CacheEntry>();
let currentUserScope = "anon";
let dbPromise: Promise<IDBDatabase | null> | null = null;

function scopedKey(rawKey: string): string {
  return `${currentUserScope}::${rawKey}`;
}

export function setCacheUserScope(userId: string | null | undefined): void {
  const nextScope = userId || "anon";
  if (currentUserScope !== nextScope) {
    // Prevent any cross-account memory visibility when switching accounts
    if (currentUserScope !== "anon" && nextScope !== currentUserScope) {
      memoryCache.clear();
    }
    currentUserScope = nextScope;
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "key" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

export function readMemoryCache<T>(rawKey: string, maxAgeMs = DEFAULT_MAX_AGE_MS): T | null {
  const entry = memoryCache.get(scopedKey(rawKey));
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    memoryCache.delete(scopedKey(rawKey));
    return null;
  }
  return entry.data as T;
}

export async function readCache<T>(rawKey: string, maxAgeMs = DEFAULT_MAX_AGE_MS): Promise<T | null> {
  const mem = readMemoryCache<T>(rawKey, maxAgeMs);
  if (mem !== null) return mem;

  const db = await openDb();
  if (!db) return null;

  const fullKey = scopedKey(rawKey);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(fullKey);
      req.onsuccess = () => {
        const entry = req.result as CacheEntry<T> | undefined;
        if (!entry || Date.now() - entry.updatedAt > maxAgeMs) {
          resolve(null);
          return;
        }
        memoryCache.set(fullKey, entry);
        resolve(entry.data);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeCache<T>(rawKey: string, data: T): Promise<void> {
  const fullKey = scopedKey(rawKey);
  const entry: CacheEntry<T> = { key: fullKey, data, updatedAt: Date.now() };
  memoryCache.set(fullKey, entry);

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function invalidateCache(prefixes?: string[]): Promise<void> {
  if (!prefixes || prefixes.length === 0) {
    memoryCache.clear();
  } else {
    for (const k of Array.from(memoryCache.keys())) {
      if (prefixes.some((p) => k.includes(p))) {
        memoryCache.delete(k);
      }
    }
  }

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      if (!prefixes || prefixes.length === 0) {
        store.clear();
      } else {
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const key = String(cursor.key);
          if (prefixes.some((p) => key.includes(p))) {
            cursor.delete();
          }
          cursor.continue();
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllCache(): Promise<void> {
  await invalidateCache();
}
