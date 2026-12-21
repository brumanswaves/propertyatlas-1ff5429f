import { useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import { buildSgDocumentUrl } from "@/lib/research/sgDocument";

// This is Lightstone's public one-off Property Report search. It has no
// documented field for passing a cadastral reference from a third-party site.
export const LIGHTSTONE_SEARCH =
  "https://www.lightstoneproperty.co.za/content/avm_search.aspx?pr=1";

export function LightstoneSearch({ parcel }: { parcel?: NormalizedOfficialParcel }) {
  const [feedback, setFeedback] = useState<{ key: string; text: string } | null>(null);
  const ref =
    parcel &&
    buildSgDocumentUrl({
      parcelId: parcel.id,
      lpi: parcel.lpi,
      parcelKey: parcel.parcelKey,
      erfNumber: parcel.erfNumber,
      portion: parcel.portion,
      minorRegion: parcel.suburbOrArea,
    }).reference;
  const area = [
    ...new Set(
      [parcel?.suburbOrArea, parcel?.town, parcel?.municipality, parcel?.province]
        .map((x) => x?.trim())
        .filter(Boolean),
    ),
  ].join(", ");
  const identity =
    ref && area && (parcel?.suburbOrArea?.trim() || parcel?.town?.trim())
      ? "Erf " + ref.erf + " · Portion " + ref.portion + " · " + area
      : "";
  async function copy() {
    if (!identity) return;
    try {
      await navigator.clipboard.writeText(identity);
      setFeedback({
        key: identity,
        text: "Copied. Use these details to check the result on Lightstone.",
      });
    } catch {
      setFeedback({ key: identity, text: "Select the plot details above and copy them manually." });
    }
  }
  return (
    <div className="mt-4 w-full min-w-0 rounded-xl border border-teal-800/20 bg-[#f0f8f7] p-4 text-left text-base leading-6 text-slate-900">
      {identity ? (
        <>
          <p className="text-sm font-semibold text-teal-800">Match this plot on Lightstone</p>
          <p className="mt-1 select-all break-words font-semibold">{identity}</p>
          <button
            type="button"
            onClick={copy}
            className="mt-1 inline-flex min-h-12 items-center gap-2 text-sm font-bold text-teal-900 underline underline-offset-4"
          >
            <Copy className="size-4" />
            Copy plot details
          </button>
          <p role="status" className="text-sm text-teal-900">
            {feedback?.key === identity ? feedback.text : ""}
          </p>
          <p className="mt-1 text-sm leading-6">
            Enter the details on Lightstone. If the area, erf or portion differs, stop before
            paying.
          </p>
        </>
      ) : (
        <p className="text-sm leading-6">
          We can’t confirm this plot’s full reference. Check the erf, portion and area against the
          official record before buying a report.
        </p>
      )}
      <a
        href={LIGHTSTONE_SEARCH}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#102638] px-3 py-3 text-center text-base font-semibold text-white"
      >
        Open Lightstone search <ExternalLink className="size-4 shrink-0" />
      </a>
      <p className="mt-2 text-sm text-slate-600">Opens a new tab. Lightstone charges separately.</p>
    </div>
  );
}
