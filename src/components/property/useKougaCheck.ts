import { useState, useRef, useEffect } from "react";
import { checkKouga, extentDiffers, type KougaLead } from "@/lib/providers/kougaParcelCheck";

export interface CheckTarget {
  code: string | null;
  title: string;
  area: number | null;
  missingShape?: boolean;
}
export function useKougaCheck(targets: CheckTarget[], onConflict?: (indexes: number[]) => void) {
  const codes = targets.flatMap((t) => (t.code ? [t.code] : []));
  const [state, setState] = useState<{
    status: "idle" | "loading" | "done" | "failed";
    leads: Record<string, KougaLead>;
  }>({ status: "idle", leads: {} });
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );
  async function load() {
    if (pending.current || !codes.length) return;
    const c = new AbortController();
    pending.current = c;
    const timeout = setTimeout(() => c.abort(), 9000);
    setState({ status: "loading", leads: {} });
    try {
      const leads = await checkKouga(
        codes,
        c.signal,
        targets.some((t) => t.code && t.missingShape),
      );
      if (pending.current === c) {
        const differences = targets.flatMap(({ code, area }, i) =>
          code && extentDiffers(area, leads[code]) ? [i] : [],
        );
        if (differences.length) onConflict?.(differences);
        setState({ status: "done", leads });
      }
    } catch {
      if (pending.current === c) setState({ status: "failed", leads: {} });
    } finally {
      clearTimeout(timeout);
      c.abort();
      if (pending.current === c) pending.current = null;
    }
  }
  return { ...state, targets, codes, load };
}
