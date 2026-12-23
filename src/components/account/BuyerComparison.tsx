import { useOrdersOpen } from "@/lib/buyerJourney";
import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  areaText,
  compareFigures,
  rand,
  type ComparePlot,
} from "@/lib/workbench/compareSavedPlots";
import {
  budgetDifference,
  loadComparisonEvidence,
  type PlotEvidence,
} from "@/lib/workbench/comparisonEvidence";
import { kougaCode, extentDiffers } from "@/lib/providers/kougaParcelCheck";
import { BuyerQuestions, KougaSection } from "@/components/property/KougaParcelCheck";
import { useKougaCheck } from "@/components/property/useKougaCheck";
import { shareMappedEdge, type ComparisonOutline } from "@/lib/search/parcelOutline";
import { ArrowDown, LandPlot } from "lucide-react";

type Pair = readonly [ComparePlot, ComparePlot];
type Evidence = PlotEvidence | null | undefined;
function Outline({
  plot,
  outline,
  neighbour,
  loading,
  scale,
  i,
}: {
  plot: ComparePlot;
  loading: boolean;
  outline: ComparisonOutline | null | undefined;
  neighbour?: ComparisonOutline | null;
  scale: number;
  i: number;
}) {
  const ink = i ? "#155687" : "#066d5b";
  if (!outline)
    return (
      <div className="flex aspect-[300/168] items-center justify-center gap-1 rounded-xl bg-slate-100 p-2 text-center text-xs text-slate-600">
        <LandPlot className="shrink-0" size={16} />
        {loading ? "Loading outline…" : "No matched outline"}
      </div>
    );
  const coords = outline.xy.map(({ x, y }) => [
    150 + ((x - 150) * scale) / outline.scale,
    84 + ((y - 84) * scale) / outline.scale,
  ]);
  return (
    <svg
      viewBox="0 0 300 168"
      role="img"
      aria-label={"Approximate outline of " + plot.title}
      style={{
        color: ink,
        backgroundImage:
          "linear-gradient(#133b4f0d 1px, transparent 1px),linear-gradient(90deg,#133b4f0d 1px, transparent 1px)",
        backgroundSize: "100% " + (scale * 10) / 1.68 + "%, " + (scale * 10) / 3 + "% 100%",
      }}
      className={"w-full rounded-xl " + (i ? "bg-[#eef5fc]" : "bg-[#edf8f4]")}
    >
      <polygon
        points={coords.map((point) => point.join(",")).join(" ")}
        fill={ink}
        fillOpacity={0.16}
        stroke={ink}
        strokeLinejoin="round"
        strokeWidth={3}
      />
      {neighbour &&
        outline.edges.map((edge, k) => {
          if (outline.lengths[k] < 1 || !neighbour.edges.includes(edge)) return null;
          const next = coords[(k + 1) % coords.length];
          return (
            <line
              key={edge}
              x1={coords[k][0]}
              y1={coords[k][1]}
              x2={next[0]}
              y2={next[1]}
              stroke="#d35400"
              strokeWidth={5}
              strokeLinecap="round"
            />
          );
        })}
      {coords.map(([x, y], k) => (
        <circle key={k} cx={x} cy={y} r={3.4} fill={ink} />
      ))}
      <path d="M 22 34 L 22 10 M 15 20 L22 10 L29 20" fill="none" stroke={ink} strokeWidth="2.5" />
      <text x="22" y="53" fill={ink} fontWeight={700} textAnchor="middle" fontSize={17}>
        N
      </text>
    </svg>
  );
}

function stage(file: Evidence, plot: ComparePlot) {
  const summary = plot.summary;
  if (file === null) return "Saved details unavailable";
  if (!file) return "Reading saved checks…";
  if (!summary?.started) return "Start with the plot match";
  const step = summary.currentStepIndex;
  return (
    (step ? "Step " + step + " · " : "") +
    plot.progress +
    (file.skipped ? " · " + file.skipped + " skipped" : "")
  );
}
function listings(file: Evidence) {
  const comps = file?.nearby ?? [];
  if (!comps.length) return "No matched asking prices";
  return (
    String(comps.length) +
    " saved · " +
    rand(comps[0]) +
    (comps.length > 1 ? " to " + rand(comps[comps.length - 1]) : "")
  );
}

export function BuyerComparison({
  owner,
  pair,
  prices,
  setPrices,
  busy,
  children,
  sizeChecks,
  onConflict,
}: {
  owner?: string;
  pair: Pair;
  prices: Record<string, string>;
  setPrices: (v: Record<string, string>) => void;
  busy: boolean;
  children: ReactNode;
  sizeChecks: string[];
  onConflict: (ids: string[]) => void;
}) {
  const openForOrders = useOrdersOpen();
  // This component is keyed by owner + both bookmark identities and timestamps.
  const initial = useRef(pair);
  const [files, setFiles] = useState<Evidence[]>([undefined, undefined]);
  const [extras, setExtras] = useState(["", ""]);
  const [attempt, setAttempt] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const costs = useRef<HTMLDivElement>(null);
  const checks = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => {
      c.abort();
      setFiles((old) => old.map((v) => v ?? null));
    }, 10000);
    initial.current.forEach((plot, i) => {
      const finish = (data: Evidence) => {
        if (!c.signal.aborted) setFiles((old) => old.map((v, k) => (k === i ? data : v)));
      };
      if (!owner || !plot.createdAt || plot.identity === "Uncertain") return finish(null);
      loadComparisonEvidence(plot, owner, c.signal).then(finish, () => finish(null));
    });
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [owner, attempt]);
  const targets = pair.map((p, i) => ({
    missingShape: !files[i]?.outline,
    title: p.title,
    area: p.area,
    code: kougaCode(p.publicCode, p.portion, p.erf),
  }));
  const municipal = useKougaCheck(targets, (idx) => onConflict(idx.map((i) => pair[i].id)));
  const leads = targets.map((t) => (t.code ? municipal.leads[t.code] : undefined));
  const conflicts = pair.map(
    (p, i) => !!p.sizeDisputed || sizeChecks.includes(p.id) || extentDiffers(p.area, leads[i]),
  );
  const safe = pair.map((p, i) => (conflicts[i] ? { ...p, area: null } : p));
  const values = compareFigures(safe[0], safe[1], prices);
  const budget = budgetDifference(
    values.figures.map((f) => f.amount),
    extras,
  );
  const shapes = files.map((f, i) => f?.outline ?? leads[i]?.outline);
  const municipalShapes = leads.some((lead, i) => lead?.outline && !files[i]?.outline);
  const shared = shareMappedEdge(shapes[0], shapes[1]);
  const scale = Math.min(...shapes.map((s) => s?.scale ?? Infinity));
  const questions = pair
    .map((p, i) => {
      const lead = leads[i];
      const address = lead?.addresses.length ? lead.addresses.join(" / ") : null;
      const issue = conflicts[i] ? "The size needs verification. " : "";
      return [
        (p.erf != null && /^\d+$/.test(String(p.erf)) ? "Erf " + p.erf : "Property") +
          (p.portion != null && /^\d+$/.test(p.portion) ? ", portion " + p.portion : ""),
        "Parcel reference " + p.id,
        issue +
          "Please provide the registered extent, survey diagram and title conditions, including servitudes.",
        address
          ? "Which entrance has registered access for " + address + "?"
          : "Where is the legal access point?",
        "Can you provide written confirmation of " +
          (lead?.zone ? "the mapped " + lead.zone + " zoning and " : "") +
          "permitted uses, building lines, service connections and outstanding connection costs?",
        ...(shared && i === 1
          ? ["If purchased together, what approvals would be required to combine the two plots?"]
          : []),
      ].join("\n");
    })
    .join("\n\n");
  function row(label: string, render: (plot: ComparePlot, i: number) => ReactNode) {
    return (
      <div className="border-t border-slate-200 py-2.5">
        <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          {label}
        </h3>
        <div className="grid grid-cols-2 gap-x-4">
          {pair.map((plot, i) => (
            <div key={plot.id} className="min-w-0 text-sm leading-snug [overflow-wrap:anywhere]">
              <span className="sr-only">
                {i === 0 ? "A" : "B"} · {plot.title}{" "}
              </span>
              {render(plot, i)}
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <>
      <nav
        aria-label="Comparison sections"
        className="flex shrink-0 justify-evenly gap-1 border-b bg-white px-2 text-[13px] font-semibold text-teal-900"
      >
        {(
          [
            ["Land", top],
            ["Costs", costs],
            ["Before you buy", checks],
          ] as const
        ).map(([name, ref]) => (
          <button
            type="button"
            key={name}
            onClick={() => {
              const el = ref.current,
                root = el?.parentElement;
              if (el && root)
                root.scrollTop += el.getBoundingClientRect().top - root.getBoundingClientRect().top;
              ref.current?.focus({ preventScroll: true });
            }}
            className="inline-flex min-h-11 items-center gap-1 rounded-md px-1 hover:bg-teal-50"
          >
            {name}
            <ArrowDown size={13} />
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6">
        <div tabIndex={-1} ref={top} className="pt-3 outline-none">
          <div className="grid grid-cols-2 gap-x-4">
            {pair.map((plot, i) => (
              <div
                key={plot.id}
                className="min-w-0 text-xs text-slate-600 [overflow-wrap:anywhere]"
              >
                <Outline
                  outline={shapes[i]}
                  neighbour={shared ? shapes[1 - i] : null}
                  loading={files[i] === undefined}
                  plot={plot}
                  scale={scale}
                  i={i}
                />
                <strong className="mt-2 block text-xl tracking-tight text-[#102839] tabular-nums">
                  {plot.area == null ? "Check size" : areaText(plot.area)}
                </strong>
                <p>{plot.areaLabel}</p>
                {conflicts[i] && (
                  <p className="mt-1 font-semibold text-amber-900">Size differs · check diagram</p>
                )}
                <p className="mt-1 font-semibold text-slate-900">
                  {plot.portion != null ? "Portion " + plot.portion : "Portion unknown"}
                  {plot.address ? " · " + plot.address : ""}
                </p>
                {files[i]?.workingAddress && files[i]?.workingAddress !== plot.address && (
                  <p className="mt-1">Your working address · {files[i]?.workingAddress}</p>
                )}
                <p className="mt-0.5">{plot.place}</p>
              </div>
            ))}
          </div>
          {Number.isFinite(scale) && (
            <>
              <p className="my-2 text-xs text-slate-600">
                {municipalShapes
                  ? files.some((f) => f?.outline)
                    ? "Kouga map and saved outlines"
                    : "Kouga map outlines"
                  : "Saved outlines"}{" "}
                · {shapes.every(Boolean) ? "same scale, north up" : "north up"}. Approximate edges
                only.
              </p>
              {shared && (
                <p className="mb-2 rounded-lg bg-teal-50 p-2 text-sm text-teal-950">
                  <b>These plots share a mapped edge.</b> Look for the orange line. Check legal
                  access and whether the plots can be combined before planning across it.
                </p>
              )}
              {row("Boundary length", (_, i) => {
                const lengths = shapes[i]?.lengths;
                if (shapes[i] && !shapes[i]?.measurable)
                  return "Short map edge. Check diagram for lengths.";
                return lengths ? (
                  <>
                    <strong>≈ {Math.round(lengths.reduce((s, x) => s + x, 0))} m around</strong>
                    <p className="text-xs text-slate-600">
                      Longest edge ≈ {Math.round(Math.max(...lengths))} m
                    </p>
                  </>
                ) : (
                  "Unknown"
                );
              })}
            </>
          )}
          {owner && files.some((f, i) => f === null && pair[i].identity !== "Uncertain") && (
            <p role="status" className="mt-2 text-xs text-amber-900">
              Some saved details could not be matched.{" "}
              <button
                type="button"
                className="min-h-11 font-bold underline"
                onClick={() => {
                  setFiles([undefined, undefined]);
                  setAttempt((x) => x + 1);
                }}
              >
                Retry details
              </button>
            </p>
          )}
          {values.delta != null && (
            <p className="my-2 rounded-xl bg-[#e7f5ef] px-3 py-2.5 text-sm font-semibold text-[#104b40]">
              {values.delta === 0
                ? "Same recorded size."
                : (values.delta > 0 ? "A" : "B") +
                  " has " +
                  areaText(Math.abs(values.delta)) +
                  " more land on record."}
            </p>
          )}
          <KougaSection check={municipal} />
        </div>
        <div ref={costs} tabIndex={-1} className="pt-2 outline-none">
          <h3 className="mb-2 text-lg font-bold">What would you pay?</h3>
          {values.difference != null && (
            <div
              role="status"
              className="my-2 rounded-xl bg-[#e7f5ef] px-3 py-2.5 text-sm font-semibold leading-5 text-[#104b40]"
            >
              <p>
                {values.difference === 0
                  ? "Same asking price."
                  : (values.difference > 0 ? "B" : "A") +
                    " is " +
                    rand(Math.abs(values.difference)) +
                    " cheaper at the asking price."}
              </p>
              {values.rateDifference !== null && (
                <p>
                  {values.rateDifference === 0
                    ? "Same asking price per m²."
                    : (values.rateDifference > 0 ? "B" : "A") +
                      " costs " +
                      rand(Math.abs(values.rateDifference)) +
                      " less per m²."}
                </p>
              )}
            </div>
          )}
          {row("Asking price · rand", (plot, i) => (
            <>
              <label className="flex min-h-11 items-center rounded-lg border border-slate-300 bg-slate-50 px-2 focus-within:ring-2 focus-within:ring-teal-700">
                <span className="text-sm text-slate-500">R</span>
                <input
                  disabled={busy}
                  aria-label={"Asking price for plot " + (i ? "B" : "A")}
                  aria-invalid={values.figures[i].invalid}
                  inputMode="numeric"
                  autoComplete="off"
                  value={prices[plot.id] ?? ""}
                  placeholder="Enter price"
                  maxLength={18}
                  onChange={(e) => setPrices({ ...prices, [plot.id]: e.currentTarget.value })}
                  className="w-full min-w-0 bg-transparent pl-1.5 text-base font-semibold tabular-nums outline-none placeholder:text-sm placeholder:font-normal"
                />
              </label>
              {files[i]?.listing && (
                <div className="mt-1.5 text-xs text-slate-600">
                  Saved listing · {rand(files[i]!.listing!.price)}
                  {files[i]!.listing!.date ? " · " + files[i]!.listing!.date : ""}
                  {values.figures[i].amount !== files[i]!.listing!.price && (
                    <button
                      type="button"
                      className="block min-h-11 font-bold text-teal-800 underline"
                      disabled={busy}
                      onClick={() =>
                        setPrices({ ...prices, [plot.id]: String(files[i]!.listing!.price) })
                      }
                    >
                      {prices[plot.id] ? "Replace with listing" : "Use listing price"}
                    </button>
                  )}
                </div>
              )}
              {files[i]?.multiple && (
                <p className="mt-1 text-xs text-amber-900">
                  Several listings. Check the current price.
                </p>
              )}
              {values.figures[i].invalid && (
                <span role="alert" className="text-xs text-red-800">
                  Use whole rand, e.g. 950000.
                </span>
              )}
            </>
          ))}
          {row("Asking price per m²", (_, i) => (
            <strong className="text-base tabular-nums">
              {values.figures[i].rate == null
                ? safe[i].area == null
                  ? "Check land size"
                  : "Enter a price"
                : rand(values.figures[i].rate!)}
            </strong>
          ))}

          {conflicts.some(Boolean) && (
            <p className="mb-2 text-xs font-semibold text-amber-900">
              Rates withheld where size figures differ. Verify the registered size first.
            </p>
          )}
          {children}
          {row("Other asking prices in your investigation", (_, i) => listings(files[i]))}
          <p className="mb-3 text-xs leading-5 text-slate-600">
            These are asking prices. They do not establish sale prices or value. Check the dates and
            property types.{" "}
            {files.some((f) => f?.partial) &&
              "First five entries only. Check all listings in Market."}
          </p>
          <details className="mb-4 rounded-xl bg-slate-50 px-3">
            <summary className="cursor-pointer py-3 text-sm font-bold">
              Could site costs change your choice?
            </summary>
            <p className="pb-2 text-xs leading-5 text-slate-600">
              {values.difference != null && values.difference !== 0 && (
                <strong className="mb-2 block text-sm text-teal-900">
                  {values.difference > 0 ? "B" : "A"} loses its price advantage if the site work
                  costs more than {rand(Math.abs(values.difference))} extra compared with{" "}
                  {values.difference > 0 ? "A" : "B"}.
                </strong>
              )}
              Estimate clearing, access and service connections for each plot. Enter 0 if none.
              These estimates clear on exit and exclude transfer and finance costs.
            </p>
            {row("Extra site costs · rand", (_, i) => (
              <input
                className="min-h-11 w-full rounded-lg border bg-white p-2 text-base"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Estimate"
                aria-label={"Site costs for plot " + (i ? "B" : "A")}
                maxLength={18}
                value={extras[i]}
                onChange={(e) => setExtras(extras.map((v, j) => (i === j ? e.target.value : v)))}
              />
            ))}
            {row("Asking price + site costs", (_, i) => (
              <strong>
                {budget.totals[i] != null ? rand(budget.totals[i]!) : "Enter both amounts"}
              </strong>
            ))}
            {budget.delta != null && (
              <p role="status" className="pb-3 text-sm font-bold text-teal-900">
                {!budget.delta
                  ? "Same estimated total."
                  : (budget.delta > 0 ? "B" : "A") +
                    " comes to " +
                    rand(Math.abs(budget.delta)) +
                    " less including site costs."}
              </p>
            )}
          </details>
        </div>
        <div tabIndex={-1} ref={checks} className="pt-1 outline-none">
          <h3 className="mb-2 text-lg font-bold">Before you make an offer</h3>
          {row("First question to resolve", (p, i) => {
            const f = files[i];
            const lead = leads[i];
            if (p.identity === "Uncertain") return p.nextCheck;
            if (lead?.flagged)
              return "Kouga flagged this parcel. Ask for written zoning and any split zones.";
            if (lead && lead.addresses.length > 1)
              return "Which street has registered access? Ask for the access plan.";
            if (conflicts[i] || !p.area)
              return "Which size is registered? Ask for the survey diagram.";
            if (shared && i === 1)
              return "If you buy both, can the municipality confirm whether consolidation is possible?";
            if (f?.skipped) return "Review the checks you skipped before relying on your findings.";
            if (!f?.diagrams)
              return "Can the seller provide the survey diagram and title conditions?";
            if (!f.confirmedZone) return "Will the municipality confirm permitted use in writing?";
            return "What will water, sewer and power connections cost? Ask for quotes.";
          })}
          {row("Plot match", (p) => p.identity)}
          {row("Survey diagram", (_, i) =>
            files[i]?.diagrams
              ? files[i]!.diagrams + " attached · check extent"
              : "No attachment confirmed",
          )}
          {row("Zoning in your file", (_, i) => {
            const f = files[i];
            return f?.confirmedZone ? (
              <>
                {f.confirmedZone} · your entry
                {f.zone && f.zone !== f.confirmedZone && (
                  <p className="text-amber-900">Also recorded as {f.zone}. Reconcile both.</p>
                )}
              </>
            ) : f?.zone ? (
              f.zone + " · unconfirmed"
            ) : (
              "Needs confirmation"
            );
          })}
          {row("Investigation", (p, i) => stage(files[i], p))}
          {row("Planning progress", (p) => (
            <>
              {p.summary?.strategyScenarioCount
                ? p.summary.strategyScenarioCount + " scenarios"
                : "No scenario recorded"}
              <p className="text-xs text-slate-600">
                {p.summary?.sitePotentialState === "design_selected"
                  ? "Concept selected"
                  : p.summary?.sitePotentialState === "concepts_ready"
                    ? "Concepts ready"
                    : "Site potential not established"}
              </p>
            </>
          ))}
          <p className="mb-3 rounded-xl bg-slate-50 p-3 text-sm leading-5">
            Want help checking the evidence? Choose <b>Investigate A</b> or <b>Investigate B</b> to
            see the R999 human review option or continue yourself.
            {openForOrders === false && " Paid orders are closed."}
          </p>
          <BuyerQuestions key={questions} text={questions} />
          {row("Parcel reference", (p) => (
            <span className="text-xs text-slate-600">{p.id}</span>
          ))}
        </div>
      </div>
    </>
  );
}
