import { DesignLink } from "@/components/property/sitePotential/DesignLink";
import { ArrowRight, CheckCircle2, MapPinned, SlidersHorizontal } from "lucide-react";
import type { ErfWorkspaceState } from "@/lib/workbench/erfWorkspaceState";
import { localPolygonToWgs84, type BuildEnvelopeResult } from "@/lib/sitePotential/buildEnvelope";
import { SatelliteParcelMap } from "@/components/property/sitePotential/SatelliteParcelMap";
import { StreetSideBuildEnvelope } from "@/components/property/sitePotential/StreetSideBuildEnvelope";
import { cn } from "@/lib/utils";

interface GuidedSitePotentialStepProps {
  workspaceState: ErfWorkspaceState;
  acceptedBuildEnvelope?: BuildEnvelopeResult | null;
  stepSkipped?: boolean;
  onOpenSitePotential: () => void;
  onContinue: () => void;
}

export function GuidedSitePotentialStep({
  workspaceState,
  acceptedBuildEnvelope = null,
  stepSkipped = false,
  onOpenSitePotential,
  onContinue,
}: GuidedSitePotentialStepProps) {
  const site = workspaceState.sitePotential;
  const skipped = stepSkipped || site.skipped || site.progressState === "skipped";
  const complete = Boolean(acceptedBuildEnvelope) || skipped;
  const acceptedRing =
    acceptedBuildEnvelope?.projection && acceptedBuildEnvelope.parcelPolygon.length >= 3
      ? localPolygonToWgs84(acceptedBuildEnvelope.parcelPolygon, acceptedBuildEnvelope.projection)
      : null;

  const statusLabel = skipped
    ? "Skipped for now"
    : acceptedBuildEnvelope
      ? "Build envelope accepted"
      : "Confirm the site inputs";

  return (
    <div className="space-y-4">
      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-[#F8FAFC] p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="text-sm font-semibold text-teal-800">Step 9 · Site Potential</div>
            <h4 className="mt-1 text-2xl font-semibold tracking-tight text-[#0D1B2A]">
              Confirm where a building could potentially fit
            </h4>
            <p className="mt-2 max-w-3xl text-base leading-6 text-[#0D1B2A]/66">
              The build envelope is the space left after you allow for required gaps from the plot
              edges. This is an early check. It does not generate a house or architectural concept.
            </p>
          </div>
          <span
            className={cn(
              "inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold",
              complete ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700",
            )}
          >
            {complete ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <MapPinned className="h-3.5 w-3.5" />
            )}
            {statusLabel}
          </span>
        </div>
      </section>

      {acceptedBuildEnvelope ? (
        <section className="rounded-[1.25rem] border border-emerald-300/40 bg-emerald-50/45 p-4">
          <div className="text-sm font-bold uppercase tracking-[0.14em] text-emerald-800">
            Accepted Site Potential for this erf
          </div>
          <div className="mt-3 grid gap-4 xl:grid-cols-2">
            <article className="overflow-hidden rounded-xl border border-emerald-300/45 bg-white p-3">
              <div className="text-sm font-semibold text-[#0D1B2A]">Accepted building area map</div>
              <p className="mt-1 text-sm leading-5 text-[#0D1B2A]/62">
                The orange envelope comes from the saved boundary, street-facing confirmation and
                current planning controls.
              </p>
              <div className="mt-3 overflow-hidden rounded-xl border border-[#0D1B2A]/10">
                <SatelliteParcelMap ring={acceptedRing} result={acceptedBuildEnvelope} />
              </div>
            </article>

            <StreetSideBuildEnvelope result={acceptedBuildEnvelope} />
          </div>
        </section>
      ) : (
        <section className="grid items-center gap-5 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-[minmax(220px,0.9fr)_1.1fr]">
          <figure className="rounded-xl bg-[#edf4f0] p-3">
            <svg
              className="mx-auto max-h-52 w-full"
              viewBox="0 0 320 192"
              role="img"
              aria-label="Example plot with the street below and possible building area hatched inside"
            >
              <defs>
                <pattern
                  id="example-hatch"
                  width="7"
                  height="7"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(35)"
                >
                  <path d="M0 0V7" stroke="#dc731e" strokeWidth="2" />
                </pattern>
              </defs>
              <path d="M0 162H320V192H0Z" fill="#ced9d6" />
              <path d="M0 177H320" stroke="white" strokeDasharray="12 8" strokeWidth="2" />
              <path d="M56 18H231L270 152H56Z" fill="#fff" stroke="#17635c" strokeWidth="2" />
              <path
                d="M79 38H214L239 121H79Z"
                fill="url(#example-hatch)"
                stroke="#be5b13"
                strokeWidth="2"
              />
              <rect x="86" y="65" width="130" height="30" rx="5" fill="#102638" />
              <text x="151" y="85" fontSize="14" textAnchor="middle" fill="white">
                Possible area
              </text>
              <text x="150" y="143" fontSize="13" textAnchor="middle" fill="#17635c">
                Street setback
              </text>
              <path
                d="M32 125V150M25 133L32 124L39 133"
                stroke="#17635c"
                fill="none"
                strokeWidth="2"
              />
              <text x="32" y="118" fontSize="12" textAnchor="middle" fill="#17635c">
                N
              </text>
            </svg>
            <figcaption className="mt-2 text-center text-sm font-medium text-slate-600">
              Example only · Your plot will differ
            </figcaption>
          </figure>
          <div>
            <h4 className="text-lg font-semibold">No accepted build envelope yet</h4>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-base leading-6 text-slate-700 marker:font-bold marker:text-teal-800">
              <li>Check that the outline matches your plot.</li>
              <li>Tap the sides facing a street.</li>
              <li>
                Check the planning rules before accepting the result. You can skip this if you’re
                unsure.
              </li>
            </ol>
          </div>
        </section>
      )}

      {skipped ? (
        <p className="rounded-xl border border-emerald-300/45 bg-emerald-50 px-3 py-2 text-sm leading-5 text-emerald-950">
          You skipped Site Potential for now. You can return later and confirm the map and
          street-side build lines.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onOpenSitePotential}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-teal-800 px-5 py-3 text-base font-semibold text-white"
        >
          <SlidersHorizontal className="size-4" /> Open Site Potential
        </button>
        <button
          type="button"
          disabled={!complete}
          onClick={onContinue}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-teal-800 px-5 py-3 text-base font-semibold text-teal-900 disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-500"
        >
          Continue to Review report <ArrowRight className="size-4" />
        </button>
      </div>
      <DesignLink />
    </div>
  );
}

export default GuidedSitePotentialStep;
