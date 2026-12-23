import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, FileText } from "lucide-react";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import {
  capeTownOpenData,
  capeTownSg26,
  capeTownTerms,
  retrieveCapeTownContext,
  type MunicipalLookup,
  type MunicipalPropertyContext,
} from "@/lib/providers/capeTownPublicContext";
import { buildSgDocumentUrl } from "@/lib/research/sgDocument";
import { printDeliveredReport } from "@/lib/reports/printDeliveredReport";
import type { PropertyFirstReadModel } from "./PropertyFirstRead";

const labels = {
  address: "Municipal street address",
  zoning: "Mapped municipal zoning",
  legalStatus: "Municipal cadastral status",
  ward: "Municipal ward",
} as const;

const municipalPortals = [
  {
    names: /johannesburg|joburg/i,
    name: "Johannesburg online maps",
    url: "https://eservices.joburg.org.za/onlinemaps",
  },
  {
    names: /ethekwini|durban/i,
    name: "eThekwini open data catalogue",
    url: "https://gis-ethekwini.opendata.arcgis.com/",
  },
  {
    names: /george/i,
    name: "George municipal GIS public viewer",
    url: "https://www.george.gov.za/notices/public-notice-unlock-the-power-of-spatial-information-with-george-municipalitys-gis-public-viewer/",
  },
  {
    names: /nelson mandela bay/i,
    name: "Nelson Mandela Bay zoning lookup instructions",
    url: "https://www.nelsonmandelabay.gov.za/DataRepository/Documents/nmbm-land-use-scheme-and-zoning-lookup-v6-19-january-2023_fKO5b.pdf",
  },
  {
    names: /tshwane|pretoria/i,
    name: "Tshwane Open Data Platform",
    url: "https://opendata.tshwane.gov.za/",
  },
  {
    names: /stellenbosch/i,
    name: "Stellenbosch municipal GIS",
    url: "https://stellenbosch.gov.za/geographic-information-systems-gis/",
  },
];

function LookupRow({
  label,
  result,
  pointCheck = false,
}: {
  label: string;
  result: MunicipalLookup;
  pointCheck?: boolean;
}) {
  return (
    <div className="min-w-0 border-b border-slate-200 p-3">
      <dt className="text-sm font-medium text-slate-600">{label}</dt>
      <dd className="mt-1 whitespace-pre-line break-words font-semibold text-[#102638]">
        {result.status === "found"
          ? result.values.join("\n")
          : result.status === "conflicting"
            ? "Multiple or incomplete records — verify"
            : result.status === "missing"
              ? pointCheck
                ? "No mapped intersection at the selected point"
                : "No matching value returned"
              : "Source temporarily unavailable"}
      </dd>
      {result.status === "conflicting" && (
        <p className="text-sm text-amber-800">{result.values.join(" / ")}</p>
      )}
      <a
        href={result.source}
        target="_blank"
        rel="noreferrer"
        className="mt-1 inline-flex items-center gap-1 text-xs underline text-teal-800"
      >
        City of Cape Town open data <ExternalLink size={12} />
      </a>
      <p className="text-xs text-slate-500">
        Retrieved{" "}
        {new Date(result.retrievedAt).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}{" "}
        SAST
      </p>
    </div>
  );
}

export function InstantPropertyReport({
  parcel,
  model,
  identityUncertain,
  onInvestigate,
}: {
  parcel: NormalizedOfficialParcel;
  model: PropertyFirstReadModel;
  identityUncertain: boolean;
  onInvestigate: () => void;
}) {
  const code = !identityUncertain ? capeTownSg26(parcel) : null;
  const lng = parcel.coordinates?.lng;
  const lat = parcel.coordinates?.lat;
  const lookupKey = code ? [code, lng, lat].join(":") : null;
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{
    key: string;
    revision: number;
    context: MunicipalPropertyContext;
  } | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const report = useRef<HTMLDivElement>(null);
  const lifetime = useRef<AbortController | null>(null);
  const details =
    loaded?.key === lookupKey && loaded?.revision === revision ? loaded.context : null;
  const loading = Boolean(code && !details);
  const municipalPortal =
    !identityUncertain &&
    municipalPortals.find((portal) => portal.names.test(parcel.municipality ?? ""));

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    setPrinting(false);
    setPrintError(null);
    return () => controller.abort();
  }, [parcel.id, lookupKey]);

  useEffect(() => {
    if (!code || !lookupKey) return;
    const controller = new AbortController();
    const point = lng !== undefined && lat !== undefined ? { lng, lat } : undefined;
    void retrieveCapeTownContext(code, controller.signal, fetch, point).then((context) => {
      if (!controller.signal.aborted) setLoaded({ key: lookupKey, revision, context });
    });
    return () => controller.abort();
  }, [code, lookupKey, lng, lat, revision]);

  const sg = buildSgDocumentUrl({
    parcelId: parcel.id,
    lpi: parcel.lpi,
    parcelKey: parcel.parcelKey,
    erfNumber: parcel.erfNumber,
    portion: parcel.portion,
    province: parcel.province,
  });
  const facts = model.facts.filter(
    (fact) => fact.label !== "Coordinates" || parcel.source !== "manual",
  );
  return (
    <section
      id="instant-property-report"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 report-no-print">
        <div className="flex items-center gap-2">
          <FileText className="text-teal-800" />
          <span className="font-semibold text-teal-900">Free report</span>
        </div>
        <button
          type="button"
          disabled={loading || printing || identityUncertain}
          onClick={() => {
            const root = report.current;
            const signal = lifetime.current?.signal;
            if (!root || !signal || signal.aborted) return;
            setPrinting(true);
            setPrintError(null);
            void printDeliveredReport(root, { signal })
              .catch(() => {
                if (!signal.aborted)
                  setPrintError("Could not prepare the report. Please try again.");
              })
              .finally(() => {
                if (!signal.aborted) setPrinting(false);
              });
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#102638] px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Download size={16} />
          {printing ? "Preparing…" : "Print / save PDF"}
        </button>
      </div>
      {printError && (
        <p role="alert" className="mt-2 text-sm text-rose-700">
          {printError}
        </p>
      )}
      <div ref={report} className="report-page mt-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-teal-800">
          Easy Erf · Public-data snapshot
        </p>
        <h2 className="mt-1 text-xl font-bold text-[#102638]">Instant property report</h2>
        <p className="mt-2 text-base font-semibold">
          {model.title} {model.placeLine && "· " + model.placeLine}
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Preliminary property information. Check the exact parcel and obtain the relevant official
          records before making a purchase or development decision.
        </p>
        {identityUncertain && (
          <p className="mt-3 rounded-xl bg-amber-50 p-3 font-medium">
            Parcel identity needs checking before this report can be exported.
          </p>
        )}
        <h3 id="property-facts-heading" className="mt-5 font-semibold">
          Property facts
        </h3>
        <dl className="mt-2 grid rounded-xl border border-slate-200 sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0 border-b border-slate-200 p-3">
              <dt className="text-xs text-slate-600">{fact.label}</dt>
              <dd className="break-words font-medium">{fact.value}</dd>
              {fact.note && <p className="text-xs text-slate-500">{fact.note}</p>}
            </div>
          ))}
        </dl>
        {model.area?.warning && (
          <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {model.area.warning}
          </p>
        )}
        <h3 className="mt-5 font-semibold">Municipal records</h3>
        {loading ? (
          <p role="status" className="mt-2 rounded-xl bg-slate-50 p-3 text-sm">
            Checking the official open-data catalogue for this exact parcel…
          </p>
        ) : details ? (
          <>
            <dl className="mt-2 grid rounded-xl border border-slate-200 sm:grid-cols-2">
              {Object.entries(labels).map(([key, label]) => (
                <LookupRow key={key} label={label} result={details[key as keyof typeof labels]} />
              ))}
            </dl>
            {details.planningContext && (
              <>
                <h3 className="mt-5 font-semibold">Mapped heritage and environmental context</h3>
                <dl className="mt-2 grid rounded-xl border border-slate-200 sm:grid-cols-2">
                  <LookupRow
                    label="Formal heritage protection"
                    result={details.planningContext.heritage}
                    pointCheck
                  />
                  <LookupRow
                    label="Environmental focus areas (2023 district framework)"
                    result={details.planningContext.environmental}
                    pointCheck
                  />
                </dl>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  These layers check the approximate selected map point only. A match warrants
                  further investigation. An empty result cannot rule out restrictions elsewhere on
                  the parcel, other heritage protections, flooding or environmental requirements.
                </p>
              </>
            )}
            <h3 className="mt-5 font-semibold">Neighbourhood valuation context</h3>
            <dl className="mt-2 rounded-xl border border-slate-200">
              <LookupRow
                label="Residential freehold properties in the official suburb"
                result={details.suburbValuation}
              />
            </dl>
            <p className="mt-2 text-xs leading-5 text-slate-600">
              These city valuation-roll medians describe the suburb as a whole. They do not
              establish this property's valuation, asking price, comparable sales or market value.
            </p>
            <p className="mt-2 text-xs text-slate-600">
              Map records cannot establish title ownership, a zoning certificate or an approved
              right. Split zoning and additional restrictions require confirmation.{" "}
              <a className="underline" href={capeTownOpenData} target="_blank" rel="noreferrer">
                Open Data Portal
              </a>{" "}
              ·{" "}
              <a className="underline" href={capeTownTerms} target="_blank" rel="noreferrer">
                Source terms
              </a>
              .
            </p>
            <button
              type="button"
              className="report-no-print my-2 min-h-11 text-sm font-semibold text-teal-800 underline"
              disabled={printing}
              onClick={() => setRevision((n) => n + 1)}
            >
              Refresh municipal records
            </button>
          </>
        ) : (
          <div className="mt-2 rounded-xl bg-slate-50 p-3 text-sm">
            Automatic municipal address and zoning enrichment currently supports matching Cape Town
            cadastral parcels. For other locations, use the available parcel facts and the guided
            checks.
            {municipalPortal && (
              <p className="mt-2">
                <a
                  href={municipalPortal.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-teal-800 underline"
                >
                  {municipalPortal.name} <ExternalLink size={14} />
                </a>
                <span className="block text-xs text-slate-600">
                  Check this municipality's records directly using the parcel details above.
                </span>
              </p>
            )}
          </div>
        )}
        <h3 className="mt-5 font-semibold">Existing investigation evidence</h3>
        <dl className="mt-2 grid rounded-xl border border-slate-200 sm:grid-cols-2">
          {model.evidenceStatuses
            .filter((item) =>
              ["sg", "ownership", "zoning", "buildings", "market"].includes(item.id),
            )
            .map((item) => (
              <div className="border-b border-slate-200 p-3" key={item.id}>
                <dt className="text-xs text-slate-600">
                  {item.id === "zoning" ? "Zoning confirmation / planning rights" : item.label}
                </dt>
                <dd className="font-medium">{item.status}</dd>
                <p className="text-xs text-slate-600">{item.detail}</p>
              </div>
            ))}
        </dl>
        <h3 className="mt-5 font-semibold">What still needs checking</h3>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate-700">
          <li>
            Title, legal ownership, survey diagram and servitudes.{" "}
            {!identityUncertain && (
              <a
                className="underline text-teal-800"
                href={sg.shown ? sg.url : sg.fallbackUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open official SG document search
              </a>
            )}
          </li>
          <li>Applicable zoning certificate, permitted use, setbacks and building approvals.</li>
          <li>Flooding, ground conditions, services, market value and recent comparable sales.</li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          This snapshot uses selected public parcel data, returned open municipal records and the
          existing investigation evidence status. It is an instant preliminary report with limited
          coverage.
        </p>
      </div>
      <div className="report-no-print mt-5 rounded-xl bg-teal-50 p-4 text-sm">
        <p className="font-semibold text-teal-950">Need a more complete investigation?</p>
        <p className="mt-1 text-slate-700">
          Review the remaining evidence in Guided Investigation, or choose the existing R999
          human-reviewed service above.
        </p>
        <button
          type="button"
          onClick={onInvestigate}
          className="mt-2 min-h-11 font-semibold text-teal-900 underline"
        >
          Continue to guided investigation
        </button>
      </div>
    </section>
  );
}
