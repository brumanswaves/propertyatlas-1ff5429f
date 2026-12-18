import { areaText } from "@/lib/workbench/compareSavedPlots";
import { useState } from "react";
import { Landmark, Check, Copy } from "lucide-react";
import { extentDiffers } from "@/lib/providers/kougaParcelCheck";
import type { useKougaCheck } from "./useKougaCheck";
export function KougaSection({
  check,
  actionLabel,
}: {
  check: ReturnType<typeof useKougaCheck>;
  actionLabel?: string;
}) {
  const { status, codes, targets, leads } = check;
  if (!codes.length) return null;
  return (
    <section className="my-3 rounded-2xl border border-teal-800/20 bg-teal-50/60 p-3 text-sm text-[#133c3c]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 font-bold">
          <Landmark size={17} /> Kouga municipal map
        </h3>
        {status !== "done" && (
          <button
            type="button"
            disabled={status === "loading"}
            onClick={() => void check.load()}
            className="min-h-11 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {status === "loading"
              ? "Checking…"
              : status === "failed"
                ? "Retry Kouga check"
                : (actionLabel ?? "Check Kouga records")}
          </button>
        )}
      </div>
      <div aria-live="polite">
        {status === "failed" && (
          <p className="mt-2 font-semibold">
            Kouga could not be reached. Your saved information is unchanged.
          </p>
        )}
        {status !== "done" ? (
          <p className="mt-1 text-xs leading-5">
            Check addresses, zoning
            {targets.some((t) => t.code && t.missingShape)
              ? ", size and missing outlines"
              : " and size"}
            . Sends {codes.length === 1 ? "one public parcel code" : "two public parcel codes"} to
            Kouga’s ArcGIS service. No prices or account details.
          </p>
        ) : (
          <>
            <div
              className={
                "mt-2 grid gap-3 " + (targets.length === 2 ? "grid-cols-2" : "grid-cols-1")
              }
            >
              {targets.map(({ code, title, area }, i) => {
                const lead = code ? leads[code] : null;
                return (
                  <div
                    key={i}
                    className="min-w-0 space-y-1.5 text-[13px] leading-5 [overflow-wrap:anywhere]"
                  >
                    <strong>{title}</strong>
                    {!lead ? (
                      <p>
                        {code
                          ? "No unique parcel match. Verify with Kouga."
                          : "Outside this check."}
                      </p>
                    ) : (
                      <>
                        {lead.addresses.length ? (
                          lead.addresses.map((a) => (
                            <p key={a} className="text-xs font-semibold">
                              {a}
                            </p>
                          ))
                        ) : (
                          <p>No street match</p>
                        )}
                        {lead.addressUnavailable && <p>Street layer unavailable</p>}
                        {lead.addresses.length > 1 && (
                          <p className="font-semibold text-amber-900">
                            Multiple addresses. Check the entrance.
                          </p>
                        )}
                        <p>
                          {lead.flagged
                            ? "Zoning flag. Request written confirmation."
                            : lead.zone
                              ? "Mapped zoning · " + lead.zone
                              : "Zone unavailable"}
                        </p>
                        <p>
                          Municipal extent <b>{lead.extent ?? "unknown"}</b>
                        </p>
                        {lead.mapArea != null && <p>Map area {areaText(lead.mapArea)}</p>}
                        {extentDiffers(area, lead) && (
                          <p className="font-semibold text-amber-900">
                            Figures differ. Check the survey diagram.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-3 border-t border-teal-800/20 pt-2 text-xs leading-5">
              Kouga GIS property and street layers. Leads only. The extent field has no stated unit.
              Confirm registered size, legal access and permitted use in writing. Results clear when
              you leave.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

export function BuyerQuestions({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  return (
    <details className="mb-4 rounded-xl border border-slate-200 px-3 text-sm">
      <summary className="cursor-pointer py-3 font-semibold">
        Questions to take to the agent
      </summary>
      <textarea
        className="w-full rounded-lg bg-slate-50 p-2 text-base leading-6"
        aria-label="Questions for the agent"
        readOnly
        rows={6}
        onFocus={(e) => e.currentTarget.select()}
        value={text}
      />
      <button
        type="button"
        className="my-2 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#102839] px-3 font-bold text-white"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState("copied");
          } catch {
            setState("manual");
          }
        }}
      >
        {state === "copied" ? <Check size={16} /> : <Copy size={16} />}
        {state === "copied" ? "Copied" : "Copy questions"}
      </button>
      <p className="pb-3 text-xs text-slate-600" role="status">
        {state === "manual"
          ? "Select the questions and copy them manually."
          : "No prices included. Nothing is sent."}
      </p>
    </details>
  );
}
