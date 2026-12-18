import {
  useCallback,
  useImperativeHandle,
  type Ref,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ArrowRight, Columns2, ChevronDown, Search, Check, MapPin, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  areaText,
  compareFigures,
  rand,
  type ComparePlot,
} from "@/lib/workbench/compareSavedPlots";

import {
  readComparison,
  writeComparison,
  makeComparison,
  matchComparison,
  needsSizeCheck,
} from "@/lib/workbench/savedComparison";

import { ComparisonConflict, type ComparisonAccount } from "@/lib/workbench/accountComparison";
export function PlotComparison({
  account,
  owner,
  plots,
  savedCount,
  onOpen,
  startFromCard,
}: {
  account: ComparisonAccount;
  owner?: string;
  plots: ComparePlot[];
  savedCount: number;
  onOpen?: (plot: ComparePlot) => void;
  startFromCard?: Ref<(id: string) => void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState<0 | 1 | null>(null);
  const [filter, setFilter] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const { saved, remote, status } = account;
  const busy = status === "saving";
  const [uncertain, setUncertain] = useState(false);
  const expected = useRef(saved);
  const active = selection.map((id) => {
    const plot = plots.find((p) => p.id === id);
    if (!plot || !owner || saved?.owner !== owner || !needsSizeCheck(saved, plot)) return plot;
    return {
      ...plot,
      area: null,
      areaLabel: "Saved and map sizes differed",
      nextCheck: "Check the registered size against the survey diagram.",
    };
  });
  const pair =
    active[0] && active[1] && active[0].id !== active[1].id
      ? ([active[0], active[1]] as const)
      : null;
  const [failure, setFailure] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const restore = useMemo(
    () => (owner ? matchComparison(saved, owner, plots) : null),
    [saved, owner, plots],
  );
  const current = pair && owner ? makeComparison(owner, pair, prices, saved) : null;
  const newWarning =
    !!remote &&
    saved?.entries.some((entry, i) => entry.checkSize && !remote.value.entries[i].checkSize);
  const unchanged =
    !newWarning &&
    !!current &&
    !!restore &&
    current.entries.every(
      (entry, i) =>
        entry.id === restore.ids[i] && String(entry.price ?? "") === restore.prices[entry.id],
    );

  // Recheck the current list first. The return link contains no comparison data.
  const start = useCallback(
    (first?: string) => {
      if (plots.length < 2) return;
      expected.current = saved;
      setUnavailable(false);
      const ids = first && plots.some((p) => p.id === first) ? [first] : (restore?.ids ?? []);
      setSelection(ids);
      setChoosing(ids.length === 2 ? null : ids.length === 1 ? 1 : 0);
      setFilter("");
      setPrices(restore?.prices ?? {});
      setFailure("");
      setOpen(true);
      dialog.current?.showModal();
    },
    [plots, restore, saved],
  );
  const requested = useRef(false);
  const opening = useRef<{ first?: string } | null>(null);
  function launch(first?: string) {
    if (uncertain) {
      document.getElementById("comparison-alert")?.scrollIntoView({ block: "center" });
      return;
    }
    if (busy || open || status === "loading" || status === "failed") return;
    if (!owner) return start(first);
    // Recheck the current account revision before using any saved prices.
    opening.current = { first };
    account.reload();
  }
  useImperativeHandle(startFromCard, () => launch);
  useEffect(() => {
    if (status === "ready" && opening.current) {
      const { first } = opening.current;
      opening.current = null;
      start(first);
      return;
    }
    if (status !== "ready" || requested.current || !owner || window.location.hash !== "#comparison")
      return;
    requested.current = true;
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
    if (restore) start();
    else setUnavailable(true);
  }, [owner, restore, start, status]);
  useEffect(() => {
    if (
      !busy &&
      !uncertain &&
      dialog.current?.open &&
      JSON.stringify(saved) !== JSON.stringify(expected.current)
    ) {
      dialog.current.close();
      setUnavailable(true);
    }
  }, [saved, busy, uncertain]);
  async function persist(next: typeof saved) {
    if (!owner || status !== "ready" || uncertain) return;
    if (!remote && JSON.stringify(readComparison(owner)) !== JSON.stringify(saved)) {
      setFailure("This device’s comparison changed. Reload My Properties before saving.");
      return;
    }
    setFailure("");
    if (!next && !remote) {
      expected.current = null;
      if (!writeComparison(owner, null)) {
        expected.current = saved;
        setFailure("Could not forget this device’s comparison.");
        return;
      }
      setPrices({});
      return;
    }
    try {
      expected.current = next;
      await account.persist(next);
      setUnavailable(false);
      if (!next) {
        dialog.current?.close();
        setPrices({});
      }
    } catch (error) {
      expected.current = saved;
      if (error instanceof DOMException && error.name === "AbortError") return;
      setUncertain(true);
      setFailure(
        error instanceof ComparisonConflict
          ? "Your saved plots or comparison changed elsewhere. Nothing was overwritten. Reload to see the latest version."
          : "Could not confirm the account change. Reload to check what was saved before trying again.",
      );
    }
  }
  const failureNotice = failure && (
    <div id="comparison-alert" role="alert" className="mt-2 text-sm text-red-800">
      {failure}
      {uncertain && (
        <button
          type="button"
          className="block min-h-11 font-semibold underline"
          onClick={() => window.location.reload()}
        >
          Reload and discard unsaved edits
        </button>
      )}
    </div>
  );
  if (status === "loading")
    return (
      <p role="status" className="mt-4 text-sm">
        <strong>Compare plots</strong> · Checking your account…
      </p>
    );
  if (status === "failed")
    return (
      <div role="alert" className="mt-4 rounded-xl bg-amber-50 p-4 text-sm">
        <strong className="mb-1 block">Compare plots</strong>
        Could not load your account comparison. Your saved plots are still available.
        <button
          type="button"
          className="block min-h-11 font-bold underline"
          onClick={account.reload}
        >
          Retry comparison
        </button>
      </div>
    );
  const notice =
    owner && saved && !restore ? (
      <div
        className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950"
        role="status"
      >
        Both original plots must still be in My Properties to restore this comparison. No prices
        have been applied.
        <button
          type="button"
          className="block min-h-11 text-xs font-bold underline"
          disabled={busy || uncertain}
          onClick={() => void persist(null)}
        >
          {remote ? "Forget account comparison" : "Forget device comparison"}
        </button>
        {failureNotice}
      </div>
    ) : unavailable ? (
      <p role="status" className="mt-3 text-sm">
        Your saved comparison changed or is no longer available.
      </p>
    ) : null;
  if (plots.length < 2)
    return (
      <>
        {notice}
        <div className="mt-4 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-border sm:max-w-md">
          <Link
            to="/"
            aria-describedby="compare-map-hint"
            className="flex min-h-12 items-center gap-3 bg-[#102839] px-4 py-3 text-white hover:bg-[#16415a]"
          >
            <Columns2 className="size-5 text-[#ff974c]" />
            <span className="flex-1 font-semibold">Compare plots</span>
            <span className="text-xs text-white/90">Open map</span>
            <ArrowRight size={17} />
          </Link>
          <p
            id="compare-map-hint"
            className="px-4 py-3 text-sm text-slate-700 [overflow-wrap:anywhere]"
          >
            <strong>{plots.length} of 2 ready. </strong>
            {plots.length === 1
              ? `Save one more plot to compare with ${plots[0].title}. `
              : "Save two plots to compare their sizes and asking prices. "}
            {savedCount > plots.length && "Only mapped, non-test parcels count. "}
            Tap a plot on the satellite map and choose <b>Save plot</b>.
          </p>
        </div>
      </>
    );
  const values = pair ? compareFigures(pair[0], pair[1], prices) : null;
  function row(label: string, render: (plot: ComparePlot, i: number) => ReactNode) {
    return (
      <div className="border-t border-slate-200 py-2.5">
        <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          {label}
        </h3>
        <div className="grid grid-cols-2 gap-x-4">
          {pair?.map((plot, i) => (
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
      {!open && uncertain && (!saved || restore) && failureNotice}
      <button
        disabled={busy || uncertain}
        type="button"
        onClick={() => launch()}
        className="mt-4 flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-[#102839] px-4 py-3 text-left text-white shadow-sm hover:bg-[#16415a] sm:max-w-md"
      >
        <Columns2 className="size-5 text-[#ff974c]" />
        <span className="min-w-0 flex-1 font-semibold">
          Compare plots
          {!restore && (
            <small className="block font-normal text-teal-100">Choose two saved plots</small>
          )}
          {restore && (
            <small className="block truncate text-xs font-normal text-teal-100">
              {remote ? "Account" : "This device"} ·{" "}
              {restore.ids.map((id) => plots.find((p) => p.id === id)?.title).join(" / ")}
            </small>
          )}
        </span>
        <span className="text-xs text-white/80">{plots.length} ready</span>
        <ArrowRight size={17} />
      </button>
      {notice}
      <dialog
        ref={dialog}
        aria-label="Compare plots"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => {
          setOpen(false);
          setPrices({});
          setSelection([]);
          setChoosing(null);
          setFilter("");
          if (!uncertain) setFailure("");
        }}
        className="fixed inset-0 m-auto h-dvh max-h-dvh w-full max-w-2xl overflow-hidden bg-white p-0 text-[#112739] shadow-2xl backdrop:bg-slate-950/60 sm:h-[min(92dvh,55rem)] sm:rounded-3xl"
      >
        {open && (
          <div className="flex h-full flex-col">
            <header className="shrink-0 bg-[#0d2335] px-4 pb-3 pt-[max(.5rem,env(safe-area-inset-top))] text-white sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#ffab68]">
                    My Properties
                  </span>
                  <h2 className="text-xl font-bold tracking-tight">Compare plots</h2>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  aria-label="Close comparison"
                  onClick={() => dialog.current?.close()}
                  className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20"
                >
                  <X size={20} />
                </button>
              </div>
              {choosing === null && (
                <div className="mt-2 grid grid-cols-2 gap-3">
                  {pair?.map((plot, i) => (
                    <button
                      key={plot.id}
                      type="button"
                      disabled={busy || uncertain}
                      aria-label={`Change plot ${i ? "B" : "A"}, ${plot.title}`}
                      onClick={() => {
                        setChoosing(i ? 1 : 0);
                        setFilter("");
                      }}
                      className="flex min-h-14 min-w-0 items-center justify-between gap-1 rounded-xl bg-white px-3 py-2 text-left text-[#0d2335]"
                    >
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-teal-800">
                          Plot {i ? "B" : "A"} · Change
                        </span>
                        <strong className="block truncate text-sm">{plot.title}</strong>
                      </span>
                      <ChevronDown className="shrink-0" size={16} />
                    </button>
                  ))}
                </div>
              )}
            </header>
            {choosing !== null ? (
              <PlotPicker
                plots={plots}
                slot={choosing}
                selected={active}
                filter={filter}
                setFilter={setFilter}
                saved={saved}
                onBack={
                  pair
                    ? () => setChoosing(null)
                    : choosing === 1
                      ? () => {
                          setSelection([]);
                          setFilter("");
                          setChoosing(0);
                        }
                      : undefined
                }
                onChoose={(id) => {
                  if (selection[1 - choosing] === id) return;
                  const next = [...selection];
                  next[choosing] = id;
                  setSelection(next);
                  setFilter("");
                  setChoosing(next.length === 2 ? null : 1);
                }}
              />
            ) : pair && values ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6">
                <div className="grid grid-cols-2 gap-x-4 py-3">
                  {pair.map((plot) => (
                    <div
                      key={plot.id}
                      className="min-w-0 text-xs leading-5 text-slate-600 [overflow-wrap:anywhere]"
                    >
                      <span className="block font-semibold text-slate-900">
                        {plot.portion != null ? "Portion " + plot.portion : "Portion unknown"}
                      </span>
                      {plot.place}
                    </div>
                  ))}
                </div>
                {row("Land size", (plot) => (
                  <>
                    <strong className="block text-xl tracking-tight tabular-nums">
                      {needsSizeCheck(saved, plot)
                        ? "Check size"
                        : plot.area == null
                          ? "Unknown"
                          : areaText(plot.area)}
                    </strong>
                    <span
                      className={
                        needsSizeCheck(saved, plot)
                          ? "text-xs font-semibold text-amber-900"
                          : "text-xs text-slate-600"
                      }
                    >
                      {plot.areaLabel}
                    </span>
                  </>
                ))}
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
                    {values.figures[i].invalid && (
                      <span role="alert" className="text-xs text-red-800">
                        Use whole rand, e.g. 950000.
                      </span>
                    )}
                  </>
                ))}
                {row("Asking price per m²", (plot, i) => (
                  <strong className="text-base tabular-nums">
                    {values.figures[i].rate == null
                      ? plot.area == null
                        ? "Check land size"
                        : "Enter a price"
                      : rand(values.figures[i].rate!)}
                  </strong>
                ))}

                {(values.delta != null || values.difference != null) && (
                  <div
                    role="status"
                    className="mb-3 rounded-xl bg-[#e7f5ef] px-3 py-2.5 text-sm font-semibold leading-5 text-[#104b40]"
                  >
                    {values.delta != null && (
                      <p>
                        {values.delta === 0
                          ? "Same recorded size."
                          : (values.delta > 0 ? "A" : "B") +
                            " has " +
                            areaText(Math.abs(values.delta)) +
                            " more land on record."}
                      </p>
                    )}
                    {values.difference != null && (
                      <p>
                        {values.difference === 0
                          ? "Same asking price."
                          : (values.difference > 0 ? "B" : "A") +
                            " is listed for " +
                            rand(Math.abs(values.difference)) +
                            " less."}
                      </p>
                    )}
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
                {owner && (
                  <div className="mb-3 border-t border-slate-200 pt-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-3">
                      <button
                        type="button"
                        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-teal-800 px-4 text-xs font-bold text-white disabled:bg-slate-100 disabled:text-slate-700"
                        disabled={busy || uncertain || !current || (!!remote && unchanged)}
                        onClick={() => void persist(current)}
                      >
                        {busy
                          ? "Saving…"
                          : uncertain
                            ? "Check account"
                            : remote
                              ? unchanged
                                ? "Saved to account"
                                : "Update comparison"
                              : "Save to account"}
                      </button>
                      {saved && (
                        <button
                          type="button"
                          disabled={busy || uncertain}
                          className="min-h-11 text-xs font-semibold text-slate-600 underline underline-offset-2"
                          onClick={() => void persist(null)}
                        >
                          {remote ? "Forget account comparison" : "Forget device comparison"}
                        </button>
                      )}
                    </div>
                    <p role="status" className="mt-1 text-xs leading-5 text-slate-600">
                      {busy
                        ? "Waiting for your account…"
                        : uncertain
                          ? "Keep a copy of any unsaved prices before reloading."
                          : !pair.every((p) => p.createdAt)
                            ? "Missing save date. You can compare these plots for this visit only."
                            : newWarning
                              ? "A size warning was found here. Update the comparison to save it across devices."
                              : remote
                                ? unchanged
                                  ? "Reopen this pair and prices on any device signed in to your account. Forgetting the comparison keeps both plots."
                                  : "Updating replaces the pair and prices on all your devices. Unsaved edits clear on close."
                                : saved
                                  ? "Save this device’s comparison to your account to open it elsewhere."
                                  : "Save one pair and both optional prices to your account. Unsaved edits clear on close."}
                    </p>
                    {failureNotice}
                  </div>
                )}
                <p className="mb-3 text-xs leading-5 text-slate-600">
                  {!owner && "Prices clear on closing. "}Check sizes against the survey diagrams.
                </p>
                {row("Plot match", (plot) => (
                  <strong>{plot.identity}</strong>
                ))}
                {row("Investigation", (plot) => plot.progress)}
                {row("What to check next", (plot) => plot.nextCheck)}
                {row("Parcel reference", (plot) => (
                  <span className="text-xs text-slate-600">{plot.id}</span>
                ))}
              </div>
            ) : (
              <p role="alert" className="p-4">
                The saved list changed. Close and select two plots again.
              </p>
            )}
            {choosing === null && pair && (
              <div className="grid shrink-0 grid-cols-2 gap-3 border-t bg-white px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
                {pair.map((plot, i) => (
                  <a
                    key={plot.id}
                    href={busy ? undefined : plot.href}
                    aria-disabled={busy}
                    onClick={
                      busy
                        ? undefined
                        : onOpen
                          ? (e) => {
                              e.preventDefault();
                              dialog.current?.close();
                              onOpen(plot);
                            }
                          : undefined
                    }
                    className="flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-full bg-[#102839] px-1 text-xs font-semibold text-white hover:bg-[#17475b] sm:text-sm"
                  >
                    <MapPin size={14} className="text-[#ff9a54]" />
                    Investigate {i ? "B" : "A"}
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}

function PlotPicker({
  plots,
  slot,
  selected,
  filter,
  setFilter,
  onBack,
  onChoose,
  saved,
}: {
  plots: ComparePlot[];
  slot: 0 | 1;
  selected: (ComparePlot | undefined)[];
  filter: string;
  setFilter: (value: string) => void;
  onBack?: () => void;
  onChoose: (id: string) => void;
  saved: ComparisonAccount["saved"];
}) {
  const other = selected[1 - slot];
  const identity = (plot: ComparePlot) => JSON.stringify([plot.title, plot.place, plot.portion]);
  const duplicates = useMemo(() => {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const plot of plots) {
      const key = identity(plot);
      if (seen.has(key)) repeated.add(key);
      seen.add(key);
    }
    return repeated;
  }, [plots]);
  const needle = filter.trim().toLowerCase();
  const choices = plots.filter(
    (p) =>
      p.id !== other?.id &&
      [p.title, p.place, p.id].some((value) => value.toLowerCase().includes(needle)),
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-50">
      <div className="border-b bg-white px-4 pb-3 pt-3 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <h3 aria-live="polite" className="text-lg font-bold">
            {other ? "Choose the other plot" : "Choose your first plot"}
          </h3>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="min-h-11 text-sm font-bold text-teal-800 underline"
            >
              {selected.length === 2 ? "Back" : "Change A"}
            </button>
          )}
        </div>
        {other ? (
          <p className="mb-2 break-words text-sm">
            Plot {slot ? "A" : "B"} · <strong>{other.title}</strong> · {other.place}
          </p>
        ) : (
          <p className="mb-3 text-sm text-slate-600">
            Pick two different plots to see them side by side.
          </p>
        )}
        <label className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-3 focus-within:ring-2 focus-within:ring-teal-700">
          <Search size={16} />
          <input
            type="search"
            aria-label="Filter saved plots"
            value={filter}
            autoComplete="off"
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Erf number, town or parcel code"
            className="min-w-0 flex-1 text-base outline-none"
          />
        </label>
      </div>
      <div
        key={slot}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6"
      >
        {!choices.length && (
          <p role="status" className="p-3 text-sm">
            No other saved plot matches. Try the erf number or clear the search.
          </p>
        )}
        {choices.map((plot) => (
          <button
            type="button"
            key={plot.id}
            onClick={() => onChoose(plot.id)}
            className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-teal-600 focus-visible:ring-2 focus-visible:ring-teal-800"
          >
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <strong className="block text-base">{plot.title}</strong>
              <span className="block text-sm text-slate-600">
                {plot.place}
                {plot.portion != null && " · Portion " + plot.portion}
              </span>
              <span className="block text-xs font-semibold text-teal-800">
                {needsSizeCheck(saved, plot)
                  ? "Check size"
                  : plot.area == null
                    ? plot.areaLabel
                    : areaText(plot.area)}
              </span>
              {duplicates.has(identity(plot)) && (
                <span className="block text-xs text-slate-500">{plot.id}</span>
              )}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#0d2335] px-3 py-2 text-xs font-semibold text-white">
              {selected[slot]?.id === plot.id && <Check size={14} />}Pick {slot ? "B" : "A"}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
