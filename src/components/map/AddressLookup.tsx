import { useEffect, useRef, useState } from "react";
import { locatorEnabled, locateOnMap, type MapPinResult } from "@/lib/search/mapLocator";
import { stage } from "@/lib/buyerJourney";

export function AddressLookup({
  initial,
  locate,
  byErf,
}: {
  initial: string;
  locate: (target: MapPinResult) => void;
  byErf: () => void;
}) {
  const [query, setQuery] = useState(initial);
  const [submitted, setSubmitted] = useState(initial);
  const [pins, setPins] = useState<MapPinResult[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error" | "done">("idle");
  const active = useRef<AbortController | null>(null);
  const enabled = locatorEnabled();
  useEffect(() => {
    if (!enabled || submitted.trim().length < 3) return;
    const controller = new AbortController();
    active.current = controller;
    setState("loading");
    const timeout = window.setTimeout(() => {
      controller.abort();
      setState("error");
      stage("unavailable");
    }, 10000);
    const start = window.setTimeout(() => {
      locateOnMap(submitted, controller.signal)
        .then((rows) => {
          if (controller.signal.aborted) return;
          setPins(rows);
          setState("done");
          stage(rows.length ? "candidates" : "no_results");
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setState("error");
            stage("unavailable");
          }
        })
        .finally(() => window.clearTimeout(timeout));
    }, 0);
    return () => {
      controller.abort();
      window.clearTimeout(start);
      window.clearTimeout(timeout);
    };
  }, [enabled, submitted]);
  return (
    <div className="p-4 text-sm text-[#132b3c]">
      <p className="mb-3 text-sm leading-5">
        An address pin helps you find the street. Check the erf number, township and portion against
        the seller’s records.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (state !== "loading") {
            setSubmitted(query.trim());
            stage("address_search");
          }
        }}
      >
        <label className="font-semibold">
          Street address and town
          <input
            className="mt-1 block w-full rounded-lg border border-slate-400 px-3 py-3 text-base"
            autoFocus={!initial}
            autoComplete="off"
            maxLength={180}
            value={query}
            placeholder="Enter street address or place name"
            onChange={(e) => {
              active.current?.abort();
              setSubmitted("");
              setPins([]);
              setState("idle");
              setQuery(e.target.value);
            }}
          />
        </label>
        {enabled && (
          <>
            <p className="my-2 text-xs">
              Search sends this address to Mapbox to place a temporary pin.
            </p>
            <button
              className="min-h-11 rounded-lg bg-[#112d40] px-4 text-white disabled:opacity-60"
              disabled={
                state === "loading" || query.trim().length < 3 || submitted === query.trim()
              }
            >
              {state === "loading" ? "Finding addresses…" : "Find address"}
            </button>
          </>
        )}
      </form>
      <div role="status" className="mt-3">
        {!enabled
          ? "Address lookup is paused. You can still use the map or search by erf number."
          : query.trim().length > 0 && query.trim().length < 3
            ? "Type at least 3 characters to search addresses."
            : state === "error"
              ? "Address lookup is unavailable. Check the town or try an erf number."
              : state === "done" && !pins.length
                ? "No address found. Check the street and town."
                : pins.length
                  ? "Select a location to see it on the map."
                  : ""}
      </div>
      {pins.map((pin, i) => (
        <button
          type="button"
          className="mt-2 block min-h-12 w-full rounded-lg border border-slate-300 p-3 text-left font-medium hover:bg-slate-50"
          key={i}
          onClick={() => locate(pin)}
        >
          {pin.address}
        </button>
      ))}
      {state === "error" && (
        <button
          type="button"
          className="min-h-11 underline"
          onClick={() => {
            setSubmitted("");
            setState("idle");
          }}
        >
          Edit and try again
        </button>
      )}
      <details className="mt-3 rounded-xl bg-slate-50 p-3">
        <summary className="cursor-pointer font-semibold">Only know the street address?</summary>
        <p className="mt-2 select-all leading-6">
          Please send me the registered township, erf number and portion for{" "}
          {query.trim() || "this property"}, and the survey diagram if available. If it’s a
          sectional title unit, please confirm the scheme and section number too.
        </p>
        <p className="mt-2 text-xs">
          Copy this question for the agent. The underlying erf alone cannot identify a unit.
        </p>
      </details>
      <button type="button" className="mt-1 min-h-11 font-semibold underline" onClick={byErf}>
        Search by erf number
      </button>
    </div>
  );
}
