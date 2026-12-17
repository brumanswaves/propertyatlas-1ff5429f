import type { ReactNode } from "react";
import { ArrowRight, X } from "lucide-react";
import { formatAreaM2WithUnit, resolveParcelArea } from "@/lib/evidence/parcelArea";
import type { IndexedOfficialParcel } from "@/lib/search/officialParcelIndex";

export function PlotCard({
  parcel,
  onClose,
  onContinue,
  example = false,
  saveAction,
}: {
  parcel: Pick<
    IndexedOfficialParcel,
    "erf" | "portion" | "town" | "municipality" | "province" | "lpi" | "parcelKey" | "properties"
  >;
  onClose: () => void;
  onContinue: () => void;
  example?: boolean;
  saveAction?: ReactNode;
}) {
  const area = resolveParcelArea(parcel.properties);
  return (
    <section
      aria-label="Selected plot"
      className="relative rounded-2xl border border-white/70 bg-white p-3.5 text-[#0d1b2a] shadow-2xl sm:p-4"
    >
      <div aria-live="polite" className="pr-9">
        <div className="flex items-center gap-2 text-[10px] font-bold tracking-widest uppercase text-[#266350]">
          <span className="h-2 w-2 rounded-sm bg-[#fa6a12]" />
          {example
            ? "Fictional plot"
            : parcel.properties.propertyatlas_fallback === "static"
              ? "Imported CSG outline"
              : "CSG parcel outline"}
        </div>
        <h2 className="mt-1 flex flex-wrap items-baseline gap-x-2 text-[1.4rem] font-bold leading-tight tracking-tight">
          Erf {parcel.erf}
          <span className="text-sm font-medium text-slate-600">
            {parcel.portion ? "Portion " + parcel.portion : "Portion unknown"}
          </span>
          {area && (
            <span className="text-sm font-medium text-slate-600">
              {area.approximate ? "Approx. map area" : example ? "Sample area" : "Source area"}{" "}
              {formatAreaM2WithUnit(area.areaM2)}
            </span>
          )}
        </h2>
        <p className="text-sm font-medium">
          {[parcel.town || "Township unknown", parcel.municipality, parcel.province]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <button
        aria-label="Clear plot"
        onClick={onClose}
        className="absolute right-1 top-1 grid size-11 place-items-center rounded-full hover:bg-slate-100"
      >
        <X size={19} />
      </button>
      <p className="mt-1 text-xs leading-5 text-slate-600 [overflow-wrap:anywhere]">
        {parcel.lpi ? "LPI " + parcel.lpi.toUpperCase() : "Parcel key " + parcel.parcelKey}
      </p>
      <div className="mt-2 flex items-center justify-between gap-2 [@media(max-height:500px)]:flex-wrap">
        {saveAction ? (
          <div className="min-w-0 flex-1 [@media(max-height:500px)]:basis-full">{saveAction}</div>
        ) : (
          <p className="max-w-56 text-xs [@media(max-height:500px)]:hidden leading-snug text-slate-600">
            Check the outline against the street and neighbouring plots.
          </p>
        )}
        <button
          type="button"
          onClick={onContinue}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full [@media(max-height:500px)]:w-full bg-[#0d2335] px-3 text-xs sm:text-sm font-semibold text-white hover:bg-[#17475b]"
        >
          Check this plot <ArrowRight size={16} className="text-[#ff8a42]" />
        </button>
      </div>
    </section>
  );
}
