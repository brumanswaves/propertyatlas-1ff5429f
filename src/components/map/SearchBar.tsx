import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, LocateFixed, MapPin, Search, X } from "lucide-react";
import {
  mergeOfficialParcelSearchResults,
  parsePropertyQuery,
  searchOfficialParcels,
  type PropertySearchResult,
} from "@/lib/search/propertySearch";
import {
  buildOfficialParcelIndex,
  type IndexedOfficialParcel,
} from "@/lib/search/officialParcelIndex";
import { deriveErfSearchContext } from "@/lib/search/erfSearchContext";
import { searchOfficialPublicParcelsByIdentity } from "@/lib/providers/publicDataClient";
import {
  loadPilotParcelRegistry,
  searchPilotParcelRegistry,
  type PilotParcelRegistry,
} from "@/lib/search/pilotParcelRegistry";
import { AddressLookup } from "./AddressLookup";
import { ParcelSketch } from "./ParcelSketch";
import { stage } from "@/lib/buyerJourney";
export type SearchStart = { lane: "address" | "erf"; value: string; town?: string };
import { selectOfficialErfResult } from "@/components/map/officialSearchResultAction";

interface Props {
  initial?: SearchStart;
  officialParcels?: IndexedOfficialParcel[];
  onOpenOfficialWorkbench?: (result: PropertySearchResult) => void;
  onHighlightOfficialFromSearch?: (result: PropertySearchResult) => void;
  onLocateAddress?: (target: AddressMapTarget) => void;
  onOpenChange?: (open: boolean) => void;
}

export interface AddressMapTarget {
  address: string;
  lat: number;
  lng: number;
}

type SearchLane = "address" | "erf";
function erfText(erf: string, town: string, portion: string, code: string) {
  return (
    code.trim() ||
    (erf.trim()
      ? ["Erf", erf.trim(), portion.trim() ? "portion " + portion.trim() : "", town.trim()]
          .filter(Boolean)
          .join(" ")
      : "")
  );
}
function confidenceLabel(confidence: PropertySearchResult["confidence"]): string {
  switch (confidence) {
    case "exact_official_match":
      return "Exact official match";
    case "address_inside_official_parcel":
      return "Address point inside official parcel";
    case "likely_nearby_parcel":
      return "Check the township and portion";
    case "address_only":
      return "Address text only";
    case "no_match":
      return "No official match";
  }
}

function resultArea(result: PropertySearchResult): string {
  return [result.fields.town, result.fields.municipality, result.fields.province]
    .filter(Boolean)
    .join(", ");
}

function resultTitle(result: PropertySearchResult): string {
  const subject = result.fields.erf ? `Erf ${result.fields.erf}` : result.title;
  return [subject, result.fields.town, result.fields.municipality, result.fields.province]
    .filter(Boolean)
    .join(" • ");
}

function resultMeta(result: PropertySearchResult): string {
  return [
    result.fields.portion ? `Portion ${result.fields.portion}` : "Portion unconfirmed",
    result.fields.lpi ? `LPI ${result.fields.lpi}` : null,
    result.fields.parcelKey ? `Parcel key ${result.fields.parcelKey}` : null,
  ]
    .filter(Boolean)
    .join(" • ");
}

interface OfficialParcelSearchResultRowProps {
  result: PropertySearchResult;
  onSelect: (result: PropertySearchResult) => void;
  onHighlight: (result: PropertySearchResult) => void;
  onOpenWorkbench: (result: PropertySearchResult) => void;
}

export function OfficialParcelSearchResultRow({
  result,
  onSelect,
  onHighlight,
  onOpenWorkbench,
}: OfficialParcelSearchResultRowProps) {
  const title = resultTitle(result);
  return (
    <div
      role="group"
      aria-label={`${title} official search result`}
      className="border-t border-[#0D1B2A]/8 [overflow-wrap:anywhere]"
    >
      <button
        type="button"
        onClick={() => onSelect(result)}
        aria-label={`Open ${title}`}
        className="block w-full px-4 pt-3 text-left hover:bg-[#f8f3ea]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-semibold text-[#0D1B2A]">{title}</div>
            <div className="text-xs text-[#0D1B2A]/62">
              {resultMeta(result) || resultArea(result) || result.subtitle}
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-[#174634]/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#174634]">
            Official
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-[#344956]">
          <span>
            {result.exactMatchBasis === "erf_portion_area"
              ? "Erf, portion and place match. Confirm the outline."
              : confidenceLabel(result.confidence)}
          </span>
          <span aria-hidden="true">-</span>
          <span>{result.matchReason}</span>
          <span aria-hidden="true">-</span>
          <span>Source: {result.sourceLabel}</span>
        </div>
      </button>
      {result.parcel && <ParcelSketch parcel={result.parcel} />}
      <div className="flex flex-wrap gap-2 px-4 pb-3 pt-3">
        <button
          type="button"
          onClick={() => onHighlight(result)}
          className="rounded-full bg-[#0D1B2A] min-h-11 px-4 py-2 text-xs font-bold text-white hover:bg-[#142941]"
        >
          Highlight erf on map
        </button>
        <button
          type="button"
          onClick={() => onOpenWorkbench(result)}
          className="rounded-full border border-[#0D1B2A]/12 bg-white min-h-11 px-4 py-2 text-xs font-bold text-[#0D1B2A] hover:bg-[#fbf8f1]"
        >
          View property
        </button>
      </div>
    </div>
  );
}

export function SearchBar({
  initial,
  officialParcels = [],
  onOpenOfficialWorkbench,
  onHighlightOfficialFromSearch,
  onLocateAddress,
  onOpenChange,
}: Props) {
  const [open, setOpen] = useState(!!initial);
  const [lane, setLane] = useState<SearchLane | null>(initial?.lane ?? null);
  const [erf, setErf] = useState(initial?.lane === "erf" ? initial.value : "");
  const [town, setTown] = useState(initial?.town ?? "");
  const [portion, setPortion] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState(initial?.lane === "address" ? initial.value : "");
  const query = erfText(erf, town, portion, code);
  const [submittedErfQuery, setSubmittedErfQuery] = useState(query);
  const summary = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [lookupFailed, setLookupFailed] = useState(false);
  const [registryPending, setRegistryPending] = useState(!!query);
  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);
  const [providerErfResults, setProviderErfResults] = useState<PropertySearchResult[]>([]);
  const [providerErfLoading, setProviderErfLoading] = useState(!!query);
  const [providerErfMessage, setProviderErfMessage] = useState<string | null>(null);
  const [pilotRegistry, setPilotRegistry] = useState<PilotParcelRegistry | null>(null);
  const [pilotRegistryMessage, setPilotRegistryMessage] = useState<string | null>(null);

  useEffect(() => {
    const openSelfReview = () => {
      setAddress("");
      setSubmittedErfQuery("");
      setProviderErfLoading(false);
      setProviderErfResults([]);
      setLane(null);
      setOpen(true);
    };
    window.addEventListener("easy-erf:start-self-review", openSelfReview);
    return () => window.removeEventListener("easy-erf:start-self-review", openSelfReview);
  }, []);

  useEffect(() => {
    if (lane !== "erf" || !open || pilotRegistry || pilotRegistryMessage) return;
    let cancelled = false;
    setRegistryPending(true);
    loadPilotParcelRegistry()
      .then((registry) => {
        if (cancelled) return;
        setRegistryPending(false);
        setPilotRegistry(registry);
        setPilotRegistryMessage(null);
      })
      .catch(() => {
        if (cancelled) return;
        setRegistryPending(false);
        setPilotRegistry(null);
        setPilotRegistryMessage("The local index is unavailable. Results may be incomplete.");
      })
      .finally(() => {
        if (!cancelled) setRegistryPending(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lane, open, pilotRegistry, pilotRegistryMessage]);

  const searchablePilotParcels = useMemo(() => pilotRegistry?.parcels ?? [], [pilotRegistry]);
  const context = useMemo(
    () => deriveErfSearchContext([...searchablePilotParcels, ...officialParcels]),
    [officialParcels, searchablePilotParcels],
  );

  const erfResults = useMemo(() => {
    if (!submittedErfQuery.trim()) return [];
    const parsed = parsePropertyQuery(submittedErfQuery);
    const pilot = searchPilotParcelRegistry(submittedErfQuery, searchablePilotParcels);
    const loaded = searchOfficialParcels(
      submittedErfQuery,
      officialParcels.filter(
        (p) =>
          p.layer === "csg-parcels" &&
          !p.properties.propertyatlas_test_geometry &&
          p.properties.propertyatlas_fallback !== "test",
      ),
      {
        loadedAreaTerms: context.loadedAreaTerms,
      },
    );
    const ordered = mergeOfficialParcelSearchResults(submittedErfQuery, [
      providerErfResults,
      loaded,
      pilot,
    ]);
    if (parsed.lpi || parsed.parcelKey) return ordered.slice(0, 8);
    return ordered.slice(0, 12);
  }, [
    context.loadedAreaTerms,
    officialParcels,
    providerErfResults,
    searchablePilotParcels,
    submittedErfQuery,
  ]);

  function invalidate() {
    setSubmittedErfQuery("");
    setProviderErfLoading(false);
    setProviderErfResults([]);
    setProviderErfMessage(null);
    setLookupFailed(false);
  }
  function clearAll() {
    invalidate();
    setOpen(false);
    setLane(null);
    setAddress("");
    setErf("");
    setTown("");
    setPortion("");
    setCode("");
  }
  function chooseLane(next: SearchLane | null) {
    invalidate();
    setAddress("");
    setLane(next);
    setOpen(true);
  }
  function openOfficialWorkbench(result: PropertySearchResult) {
    onOpenOfficialWorkbench?.(result);
    clearAll();
  }
  const pending = providerErfLoading || registryPending;
  useEffect(() => {
    if (!open || lane !== "erf" || !submittedErfQuery) return;
    const parsed = parsePropertyQuery(submittedErfQuery);
    if (!parsed.erfNumber && !parsed.lpi && !parsed.parcelKey) return;
    let cancelled = false;
    const controller = new AbortController();
    setProviderErfLoading(true);
    setLookupFailed(false);
    setProviderErfMessage(null);
    setProviderErfResults([]);
    const deadline = window.setTimeout(() => controller.abort(), 12000);
    const start = window.setTimeout(() => {
      searchOfficialPublicParcelsByIdentity(
        {
          erfNumber: parsed.erfNumber,
          portion: parsed.portion,
          lpi: parsed.lpi?.toUpperCase(),
          parcelKey: parsed.parcelKey?.toUpperCase(),
          areaText: parsed.areaText,
          limit: 25,
        },
        { signal: controller.signal },
      )
        .then((result) => {
          if (cancelled) return;
          if (controller.signal.aborted) throw new Error("Timed out");
          if (!result.features.length && result.attempts.some((a) => !a.ok))
            throw new Error("Incomplete public search");
          const index = buildOfficialParcelIndex(
            result.features.map((feature) => ({ layer: "csg-parcels" as const, feature })),
          );
          const matches = searchOfficialParcels(submittedErfQuery, index);
          setProviderErfResults(matches);
          if (!matches.length && result.message)
            setProviderErfMessage(
              "The wider search returned no usable match. Coverage varies by area.",
            );
        })
        .catch(() => {
          if (cancelled) return;
          setLookupFailed(true);
          setProviderErfMessage(
            "The wider search is unavailable. Any results below are from the local index or map.",
          );
        })
        .finally(() => {
          window.clearTimeout(deadline);
          if (!cancelled) setProviderErfLoading(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(start);
      window.clearTimeout(deadline);
    };
  }, [lane, open, submittedErfQuery, attempt]);
  useEffect(() => {
    if (
      open &&
      lane === "erf" &&
      submittedErfQuery &&
      !pending &&
      (pilotRegistry || pilotRegistryMessage)
    )
      stage(
        erfResults.length
          ? "candidates"
          : lookupFailed || pilotRegistryMessage
            ? "unavailable"
            : "no_results",
      );
  }, [
    open,
    lane,
    submittedErfQuery,
    pending,
    pilotRegistry,
    pilotRegistryMessage,
    erfResults.length,
    lookupFailed,
  ]);
  useEffect(() => {
    if (open && submittedErfQuery && !pending && (pilotRegistry || pilotRegistryMessage))
      summary.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [open, submittedErfQuery, pending, pilotRegistry, pilotRegistryMessage]);
  const field =
    "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base font-normal focus:outline-2 focus:outline-[#14545d]";
  const invalid = code.trim()
    ? !parsePropertyQuery(code).lpi && !parsePropertyQuery(code).parcelKey
    : !/^\d{1,7}$/.test(erf.trim()) || !/^\d{0,5}$/.test(portion.trim());
  function highlightResult(result: PropertySearchResult) {
    onHighlightOfficialFromSearch?.(result);
    clearAll();
  }

  return (
    <div
      className="relative w-full max-w-2xl"
      onKeyDown={(e) => {
        if (e.key === "Escape") clearAll();
      }}
    >
      <div className="group flex items-center gap-2.5 rounded-2xl bg-white/[0.06] px-3 py-2.5 ring-1 ring-white/10 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.6)] backdrop-blur-md transition focus-within:bg-white/[0.09] focus-within:ring-[#FF6A00]/45 md:px-4 md:py-3">
        <Search className="h-4 w-4 shrink-0 text-white/50" />
        <button
          type="button"
          aria-label={
            lane === "address" && address
              ? address
              : lane === "erf" && (erf || code)
                ? code || erf
                : "Search address, erf number, suburb, LPI, or parcel key"
          }
          onClick={() => setOpen(true)}
          className="w-full truncate bg-transparent text-left text-[14px] font-medium text-white/90 placeholder:text-white/45 outline-none"
        >
          {lane === "address" && address
            ? address
            : lane === "erf" && (erf || code)
              ? code || erf
              : "Search by address, erf or town"}
        </button>
        {(lane || address || erf || code) && (
          <button
            type="button"
            onClick={clearAll}
            className="text-white/50 hover:text-white"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full z-[90] mt-2 max-h-[calc(100dvh-8.5rem)] md:[@media(max-height:500px)]:max-h-[calc(100dvh-4.5rem)] overscroll-contain overflow-y-auto rounded-2xl border md:[@media(min-height:501px)]:max-h-[min(74vh,34rem)] border-[#0D1B2A]/10 bg-white shadow-[0_24px_70px_-30px_rgba(13,27,42,0.36)]">
          <div className="sticky top-0 z-10 flex justify-end border-b border-[#0D1B2A]/10 bg-white px-2 py-1 ">
            <button
              type="button"
              onClick={clearAll}
              aria-label="Close property search"
              className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-xs font-semibold text-[#0D1B2A]"
            >
              <X className="h-4 w-4" /> Close search
            </button>
          </div>
          {!lane && (
            <div className="grid gap-2 p-2 sm:grid-cols-2 sm:gap-3 sm:p-3">
              <button
                type="button"
                onClick={() => chooseLane("address")}
                className="flex min-h-16 items-center gap-3 rounded-xl border border-[#FF6A00]/20 bg-[#fff8ec] p-3 text-left transition hover:border-[#FF6A00]/45 hover:bg-[#fff3df] sm:[@media(min-height:501px)]:block sm:rounded-2xl sm:[@media(min-height:501px)]:p-4"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF6A00]/12 text-[#9A4A09]">
                  <MapPin className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0D1B2A] sm:[@media(min-height:501px)]:mt-3">
                    Address Search
                  </div>
                  <p className="mt-0.5 text-xs leading-4 text-[#0D1B2A]/64 sm:[@media(min-height:501px)]:mt-1 sm:[@media(min-height:501px)]:leading-5">
                    Search by street address or place name.
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => chooseLane("erf")}
                className="flex min-h-16 items-center gap-3 rounded-xl border border-[#0D1B2A]/10 bg-[#fbf8f1] p-3 text-left transition hover:border-[#0D1B2A]/25 hover:bg-[#f8f3ea] sm:[@media(min-height:501px)]:block sm:rounded-2xl sm:[@media(min-height:501px)]:p-4"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0D1B2A]/8 text-[#0D1B2A]">
                  <LocateFixed className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0D1B2A] sm:[@media(min-height:501px)]:mt-3">
                    Erf Search
                  </div>
                  <p className="mt-0.5 text-xs leading-4 text-[#0D1B2A]/64 sm:[@media(min-height:501px)]:mt-1 sm:[@media(min-height:501px)]:leading-5">
                    Search by erf number and town, or use a parcel code.
                  </p>
                </div>
              </button>
            </div>
          )}
          {lane && (
            <button
              type="button"
              onClick={() => chooseLane(null)}
              className="flex min-h-11 items-center gap-1 px-4 text-sm font-medium text-slate-700"
            >
              <ArrowLeft size={16} /> Change search type
            </button>
          )}
          {lane === "address" && (
            <AddressLookup
              initial={address}
              locate={(pin) => {
                onLocateAddress?.(pin);
                clearAll();
              }}
              byErf={() => chooseLane("erf")}
            />
          )}
          {lane === "erf" && (
            <div className="text-sm text-slate-800">
              <form
                className="grid gap-3 px-4 pb-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (invalid || (submittedErfQuery && pending)) return;
                  setAttempt((v) => v + 1);
                  setSubmittedErfQuery(query);
                  setProviderErfLoading(true);
                  setPilotRegistryMessage(null);
                  stage("erf_search");
                }}
                onChange={invalidate}
              >
                <p>
                  Erf numbers repeat across South Africa. Check the township and portion before
                  choosing.
                </p>
                <div className="grid grid-cols-[2fr_3fr] gap-2">
                  <label className="min-w-0 font-semibold">
                    Erf number
                    <input
                      className={field}
                      disabled={!!code}
                      inputMode="numeric"
                      value={erf}
                      placeholder="Erf number"
                      aria-label="Erf number"
                      maxLength={7}
                      onChange={(e) => setErf(e.target.value)}
                    />
                  </label>
                  <label className="min-w-0 font-semibold">
                    Township / area
                    <input
                      className={field}
                      disabled={!!code}
                      value={town}
                      maxLength={80}
                      placeholder="Town or suburb"
                      list="erf-search-townships"
                      onChange={(e) => setTown(e.target.value)}
                    />
                  </label>
                  <datalist id="erf-search-townships">
                    {context.townshipOptions.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </div>
                <details>
                  <summary className="cursor-pointer py-1 font-medium text-[#20546b]">
                    Portion number or official code
                  </summary>
                  <label>
                    Portion number
                    <input
                      className={field}
                      value={portion}
                      aria-label="Portion number"
                      inputMode="numeric"
                      maxLength={5}
                      disabled={!!code}
                      placeholder="Leave blank if unknown"
                      onChange={(e) => setPortion(e.target.value)}
                    />
                  </label>
                  <label>
                    Use an LPI or parcel key instead
                    <input
                      className={field}
                      value={code}
                      aria-label="LPI or parcel key"
                      maxLength={40}
                      placeholder="LPI or parcel key"
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </label>
                </details>
                {code && <span>Using the code only. Clear it to search by number.</span>}
                {invalid && (erf || portion || code) && (
                  <span role="alert">Check the digits or enter the full property code.</span>
                )}
                <button
                  type="submit"
                  className="min-h-11 rounded-xl bg-[#0D1B2A] px-4 font-semibold text-white disabled:opacity-60"
                  disabled={invalid || !!(submittedErfQuery && pending)}
                >
                  {submittedErfQuery && pending
                    ? "Searching…"
                    : lookupFailed
                      ? "Try search again"
                      : "Find erf"}
                </button>
              </form>
              <div
                ref={summary}
                className="mb-2 scroll-mt-14 space-y-1 px-4 text-sm leading-5 text-slate-600"
                role="status"
              >
                {pilotRegistryMessage && <p>{pilotRegistryMessage}</p>}
                {providerErfMessage && <p>{providerErfMessage}</p>}
                {submittedErfQuery &&
                  !pending &&
                  !lookupFailed &&
                  !pilotRegistryMessage &&
                  erfResults.length === 0 && (
                    <p>
                      No match in the available records. Check the number and township, or pick the
                      property on the map.
                    </p>
                  )}
                {submittedErfQuery && !pending && erfResults.length > 0 && (
                  <p>
                    {erfResults.length} possible{" "}
                    {erfResults.length === 1 ? "property" : "properties"} shown. Check the details
                    with the seller. Coverage varies by area.
                  </p>
                )}
              </div>
              {!pending &&
                erfResults.map((result) => (
                  <OfficialParcelSearchResultRow
                    key={result.id}
                    result={result}
                    onSelect={(selectedResult) =>
                      selectOfficialErfResult(selectedResult, {
                        openOfficialWorkbench,
                        highlightResult,
                      })
                    }
                    onHighlight={highlightResult}
                    onOpenWorkbench={openOfficialWorkbench}
                  />
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
