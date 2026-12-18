import { useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  validEntry,
  withWarnings,
  type SavedComparison,
  useSavedComparison,
  readComparison,
  writeComparison,
} from "./savedComparison";

type Fields = {
  parcel_a: string;
  parcel_b: string;
  saved_a: string;
  saved_b: string;
  price_a: number | null;
  price_b: number | null;
  check_a: boolean;
  check_b: boolean;
};
type Row = Fields & { user_id: string; revision: string };
type ComparisonDB = {
  public: {
    Tables: {
      plot_comparisons: {
        Row: Row;
        Insert: Fields & { user_id: string };
        Update: Fields;
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: Record<never, never>;
  };
};
type AccountPair = { value: SavedComparison; revision: string };
const columns =
  "user_id,revision,parcel_a,parcel_b,saved_a,saved_b,price_a,price_b,check_a,check_b";

export function decodeComparison(owner: string, row: Row): AccountPair {
  const entry = (side: "a" | "b") => {
    const check = row[`check_${side}`];
    const item: SavedComparison["entries"][number] = {
      id: row[`parcel_${side}`],
      createdAt: row[`saved_${side}`],
      price: row[`price_${side}`],
    };
    if (typeof check !== "boolean" || !validEntry(item)) throw new Error("Invalid saved plot");
    if (check) item.checkSize = true;
    return item;
  };
  if (
    !owner ||
    row.user_id !== owner ||
    row.parcel_a === row.parcel_b ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.revision)
  )
    throw new Error("Invalid comparison");
  return { revision: row.revision, value: { owner, entries: [entry("a"), entry("b")] } };
}

export function comparisonFields(owner: string, pair: SavedComparison): Fields {
  const [a, b] = pair.entries;
  if (
    !owner ||
    owner !== pair.owner ||
    pair.entries.length !== 2 ||
    !validEntry(a) ||
    !validEntry(b) ||
    a.id === b.id
  )
    throw new Error("Invalid comparison");
  return {
    parcel_a: a.id,
    parcel_b: b.id,
    saved_a: a.createdAt,
    saved_b: b.createdAt,
    price_a: a.price,
    price_b: b.price,
    check_a: !!a.checkSize,
    check_b: !!b.checkSize,
  };
}

export class ComparisonConflict extends Error {}
// No upsert. The first writer inserts, subsequent edits and clears require the
// precise version that was displayed. Pin every dispatch to the verified owner.
export async function accountRequest(
  owner: string,
  signal: AbortSignal,
  change?: { expected: AccountPair | null; next: SavedComparison | null },
  client = supabase,
): Promise<AccountPair | null> {
  async function session() {
    signal.throwIfAborted();
    const { data, error } = await client.auth.getSession();
    signal.throwIfAborted();
    if (error || !owner || !data.session?.access_token || data.session.user.id !== owner)
      throw new Error("Account changed");
    return data.session.access_token;
  }
  const token = await session();
  const table = (client as unknown as SupabaseClient<ComparisonDB>).from("plot_comparisons");
  const previous = change?.expected;
  if (previous && previous.value.owner !== owner) throw new Error("Account changed");
  const values = change?.next ? comparisonFields(owner, change.next) : null;
  if (change && !previous && !values) throw new Error("No comparison to clear");
  const query = !change
    ? table.select(columns).eq("user_id", owner)
    : previous
      ? (values ? table.update(values) : table.delete())
          .eq("user_id", owner)
          .eq("revision", previous.revision)
          .select(columns)
      : table.insert({ user_id: owner, ...values! }).select(columns);
  signal.throwIfAborted();
  const timeout = new AbortController();
  const stop = () => timeout.abort();
  signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, 15000);
  const dispatch = async () => {
    try {
      return await query.setHeader("Authorization", "Bearer " + token).abortSignal(timeout.signal);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
  };
  const { data, error } = await dispatch().catch(() => {
    throw new Error("Account request unconfirmed");
  });
  await session();
  if (error) {
    if (["23505", "23503", "40001"].includes(error.code)) throw new ComparisonConflict();
    throw new Error("Account comparison unavailable");
  }
  if (!Array.isArray(data) || data.length > 1) throw new Error("Unconfirmed response");
  if (!data.length) {
    if (change) throw new ComparisonConflict();
    return null;
  }
  const received = decodeComparison(owner, data[0]);
  if (!change) return received;
  if (!values) {
    if (received.revision !== previous?.revision) throw new Error("Clear unconfirmed");
    return null;
  }
  if (
    received.revision === previous?.revision ||
    JSON.stringify(comparisonFields(owner, received.value)) !== JSON.stringify(values)
  )
    throw new Error("Save unconfirmed");
  return received;
}

type State = { owner: string; pair: AccountPair | null; status: "ready" | "failed" | "saving" };
export function useAccountComparison(owner?: string | null) {
  const local = useSavedComparison(owner);
  const [state, setState] = useState<State | null>(null);
  const [refresh, setRefresh] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const active = owner && state?.owner === owner ? state : null;
  const remote = active?.pair ?? null;
  const status = owner ? (active?.status ?? "loading") : "disabled";
  function reload() {
    if (pending.current) return;
    setState(null);
    setRefresh((x) => x + 1);
  }
  useEffect(() => {
    setState(null);
    if (!owner) return;
    const request = new AbortController();
    pending.current = request;
    void accountRequest(owner, request.signal)
      .then((pair) => {
        if (!request.signal.aborted) setState({ owner, pair, status: "ready" });
      })
      .catch(() => {
        if (!request.signal.aborted) setState({ owner, pair: null, status: "failed" });
      })
      .finally(() => {
        if (pending.current === request) pending.current = null;
      });
    function restored(event: PageTransitionEvent) {
      if (event.persisted) reload();
    }
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pageshow", restored);
      pending.current?.abort();
      pending.current = null;
    };
  }, [owner, refresh]);

  async function persist(next: SavedComparison | null) {
    if (!owner || !active || status !== "ready" || pending.current)
      throw new Error("Comparison not loaded");
    const request = new AbortController();
    pending.current = request;
    setState({ ...active, status: "saving" });
    try {
      const pair = await accountRequest(owner, request.signal, { expected: remote, next });
      request.signal.throwIfAborted();
      setState({ owner, pair, status: "ready" });
      // Retire a device-only copy only after its confirmed transfer. Never
      // remove a different draft created on this device or in another tab.
      if (
        !remote &&
        local &&
        next &&
        local.entries.every((entry) =>
          next.entries.some((e) => e.id === entry.id && e.createdAt === entry.createdAt),
        ) &&
        JSON.stringify(readComparison(owner)) === JSON.stringify(local)
      ) {
        writeComparison(owner, null);
      }
      return pair;
    } catch (e) {
      if (!request.signal.aborted) setState(active);
      throw e;
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }
  const saved = useMemo(() => (remote ? withWarnings(remote.value) : local), [remote, local]);
  return { saved, remote, status, reload, persist };
}
export type ComparisonAccount = ReturnType<typeof useAccountComparison>;
