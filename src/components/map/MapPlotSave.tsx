import { Link } from "@tanstack/react-router";
import { compareFromMap } from "@/lib/workbench/compareSavedPlots";
import { useEffect, useRef, useState } from "react";
import { Bookmark, BookmarkCheck, LoaderCircle } from "lucide-react";
import { buildSavedParcelMapHref } from "@/lib/parcels/officialParcelId";
import type { IndexedOfficialParcel } from "@/lib/search/officialParcelIndex";
import { saveMapPlot } from "@/lib/workbench/saveMapPlot";
import { PropertySessionError } from "@/lib/workbench/propertySession";

export function MapPlotSave({
  owner,
  parcel,
}: {
  owner: string | null;
  parcel: IndexedOfficialParcel;
}) {
  const [state, setState] = useState<"idle" | "busy" | "saved" | "existing" | "confirmed" | "unknown" | "signin">(
    "idle",
  );
  const request = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      request.current?.abort();
    },
    [],
  );
  async function save() {
    if (!owner || request.current || state !== "idle") return;
    const controller = new AbortController();
    request.current = controller;
    setState("busy");
    try {
      const result = await saveMapPlot(owner, parcel, controller.signal);
      if (!controller.signal.aborted) setState(result);
    } catch (error) {
      if (!controller.signal.aborted)
        setState(error instanceof PropertySessionError ? "signin" : "unknown");
    }
  }
  const action =
    "inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-slate-300 bg-white px-2 text-xs font-bold text-[#102d3e] hover:bg-slate-50 sm:text-sm";
  if (!owner) {
    const target = buildSavedParcelMapHref(parcel.id, {
      ...parcel.centroid,
      erf: parcel.erf,
      portion: parcel.portion,
      zoom: 18,
    });
    return (
      <a className={action} href={"/auth?redirect=" + encodeURIComponent(target)}>
        Sign in to save
      </a>
    );
  }
  if (state === "signin")
    return (
      <div role="alert" className="text-xs">
        Sign out and sign back in with the same account. Check My Properties before saving again.
      </div>
    );
  if (state === "unknown")
    return (
      <div role="alert" className="text-xs">
        Save unconfirmed.{" "}
        <a href="/dashboard" className="font-bold underline">
          Check My Properties
        </a>
      </div>
    );
  if (state === "saved" || state === "existing" || state === "confirmed")
    return (
      <Link
        to="/dashboard"
        hash="compare-plot"
        onClick={(event) => {
          if (
            event.button === 0 &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey &&
            !event.shiftKey
          )
            compareFromMap(owner, parcel.id);
        }}
        className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#def5ec] px-1 text-xs font-semibold leading-tight text-[#085b46]"
      >
        <BookmarkCheck size={17} />
        <span role="status">
          {state === "confirmed" ? "Plot details updated" : state === "existing" ? "Already saved" : "Saved"}
          <span className="block underline underline-offset-2">Compare in My Properties</span>
        </span>
      </Link>
    );
  return (
    <button type="button" className={action} onClick={save} disabled={state === "busy"}>
      {state === "busy" ? (
        <>
          <LoaderCircle size={15} className="animate-spin" />
          Saving…
        </>
      ) : (
        <>
          <Bookmark size={16} />
          Save plot
        </>
      )}
    </button>
  );
}
