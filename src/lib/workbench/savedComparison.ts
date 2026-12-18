import { useMemo, useSyncExternalStore } from "react";
import { askingPrice, type ComparePlot } from "./compareSavedPlots";
import { browserScopedParcelKey, type BrowserStorage } from "./erfWorkspaceState";

// Local copy from the original device-only feature. Never persist areas, status, documents or links.
// Match the bookmark's creation time too, so removing and re-saving the same
// parcel can't quietly reconnect an old price to a different investigation.
type Entry = { id: string; createdAt: string; price: number | null; checkSize?: true };
export type SavedComparison = { owner: string; entries: [Entry, Entry] };

function key(owner: string) {
  if (!owner.trim()) throw new Error("A signed-in account is required");
  return browserScopedParcelKey("comparison.v1", "pair", owner);
}

export function validEntry(entry: Entry) {
  return (
    entry &&
    typeof entry.id === "string" &&
    entry.id.startsWith("csg:") &&
    typeof entry.createdAt === "string" &&
    Number.isFinite(Date.parse(entry.createdAt)) &&
    (entry.checkSize === undefined || entry.checkSize === true) &&
    (entry.price === null || (Number.isSafeInteger(entry.price) && entry.price > 0))
  );
}

function snapshot(owner: string, storage?: BrowserStorage) {
  try {
    return (storage ?? window.localStorage).getItem(key(owner));
  } catch {
    return null;
  }
}
function parse(owner: string, raw: string | null): SavedComparison | null {
  try {
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (
      value?.owner !== owner ||
      !Array.isArray(value.entries) ||
      value.entries.length !== 2 ||
      !value.entries.every(validEntry) ||
      value.entries[0].id === value.entries[1].id
    )
      return null;
    return value;
  } catch {
    return null;
  }
}

export function readComparison(owner: string, storage?: BrowserStorage) {
  return parse(owner, snapshot(owner, storage));
}

// A same-tab update does not emit a storage event. Recheck on browser Back as well.
const change = "easyerf:comparison";
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("pageshow", callback);
  window.addEventListener(change, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("pageshow", callback);
    window.removeEventListener(change, callback);
  };
}
export function useSavedComparison(owner?: string | null) {
  const raw = useSyncExternalStore(
    subscribe,
    () => (owner ? snapshot(owner) : null),
    () => null,
  );
  return useMemo(() => (owner ? parse(owner, raw) : null), [owner, raw]);
}

export function makeComparison(
  owner: string,
  pair: readonly [ComparePlot, ComparePlot],
  prices: Record<string, string>,
  previous?: SavedComparison | null,
): SavedComparison | null {
  function line(plot: ComparePlot): Entry | null {
    const raw = prices[plot.id]?.trim() ?? "";
    const price = askingPrice(raw);
    const entry: Entry = { id: plot.id, createdAt: plot.createdAt ?? "", price };
    if (previous?.owner === owner && needsSizeCheck(previous, plot)) entry.checkSize = true;
    return (raw && price === null) || !validEntry(entry) ? null : entry;
  }
  const a = line(pair[0]),
    b = line(pair[1]);
  if (!owner.trim() || !a || !b || a.id === b.id) return null;
  return { owner, entries: [a, b] };
}

export function matchComparison(
  saved: SavedComparison | null,
  owner: string,
  plots: ComparePlot[],
) {
  if (!saved || saved.owner !== owner) return null;
  const [a, b] = saved.entries;
  const match = (e: Entry) =>
    plots.filter((p) => p.id === e.id && p.createdAt === e.createdAt).length === 1;
  if (!match(a) || !match(b)) return null;
  return {
    ids: [a.id, b.id],
    prices: { [a.id]: String(a.price ?? ""), [b.id]: String(b.price ?? "") },
  };
}

export function writeComparison(
  owner: string,
  next: SavedComparison | null,
  storage?: BrowserStorage,
) {
  try {
    const store = storage ?? window.localStorage;
    const name = key(owner);
    if (next === null) {
      store.removeItem(name);
      if (store.getItem(name) !== null) return false;
      if (!storage) window.dispatchEvent(new Event(change));
      return true;
    }
    if (
      next.owner !== owner ||
      next.entries.length !== 2 ||
      !next.entries.every(validEntry) ||
      next.entries[0].id === next.entries[1].id
    )
      return false;
    const data = JSON.stringify({
      owner,
      entries: next.entries.map(({ id, createdAt, price, checkSize }) => ({
        id,
        createdAt,
        price,
        checkSize,
      })),
    });
    store.setItem(name, data);
    if (store.getItem(name) !== data) return false;
    if (!storage) window.dispatchEvent(new Event(change));
    return true;
  } catch {
    return false;
  }
}

export function forgetComparisonWithPlot(owner: string, parcelId: string) {
  const saved = readComparison(owner);
  if (!saved?.entries.some((e) => e.id === parcelId)) return true;
  return writeComparison(owner, null);
}

export function needsSizeCheck(
  saved: SavedComparison | null,
  plot: Pick<ComparePlot, "id" | "createdAt">,
) {
  return !!saved?.entries.some(
    (entry) => entry.id === plot.id && entry.createdAt === plot.createdAt && entry.checkSize,
  );
}

// Keep only a caution on the original pair. Never copy either measurement to browser storage.
export function flagSizeCheck(
  owner: string,
  id: string,
  createdAt: string,
  storage?: BrowserStorage,
) {
  const saved = readComparison(owner, storage);
  const entry = saved?.entries.find((e) => e.id === id && e.createdAt === createdAt);
  if (!saved || !entry) return false;
  if (entry.checkSize) return true;
  entry.checkSize = true;
  return writeComparison(owner, saved, storage);
}

// Keep a newly detected map discrepancy even on browser Back. The plot
// screen never writes to the account just because a user viewed it.
function warningKey(owner: string, id: string, createdAt: string) {
  return browserScopedParcelKey("comparison.warning.v1", JSON.stringify([id, createdAt]), owner);
}
export function rememberWarning(owner: string, id: string, createdAt: string) {
  try {
    const name = warningKey(owner, id, createdAt);
    window.localStorage.setItem(name, "1");
    return window.localStorage.getItem(name) === "1";
  } catch {
    return false;
  }
}
export function withWarnings(saved: SavedComparison) {
  const result = structuredClone(saved);
  for (const entry of result.entries) {
    try {
      if (window.localStorage.getItem(warningKey(saved.owner, entry.id, entry.createdAt)) === "1")
        entry.checkSize = true;
    } catch {
      // Unable to check for previously reported conflicts.
      entry.checkSize = true;
    }
  }
  return result;
}
