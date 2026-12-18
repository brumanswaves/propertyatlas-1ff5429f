import {
  useCallback,
  useImperativeHandle,
  type Ref,
  useMemo,
  useEffect,
  useRef,
  useState,
} from "react";
import { ArrowRight, Columns2, ChevronDown, Search, Check, MapPin, X } from "lucide-react";
import { BuyerComparison } from "./BuyerComparison";
import { Link } from "@tanstack/react-router";
import { takeMapPlot, areaText, type ComparePlot } from "@/lib/workbench/compareSavedPlots";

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
  const [leaving, setLeaving] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState<0 | 1 | null>(null);
  const [filter, setFilter] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const { saved, remote, status } = account;
  const busy = status === "saving";
  const [sizeChecks, setSizeChecks] = useState<string[]>([]);
  const [uncertain, setUncertain] = useState(false);
  const expected = useRef(saved);
  const active = selection.map((id) => {
    const plot = plots.find((p) => p.id === id);
    if (!plot || !owner || saved?.owner !== owner || !needsSizeCheck(saved, plot)) return plot;
    return {
      ...plot,
      sizeDisputed: true,
      areaLabel: "Size needs verification",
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
  if (current)
    for (const entry of current.entries) if (sizeChecks.includes(entry.id)) entry.checkSize = true;
  const newWarning = current?.entries.some(
    (entry) => entry.checkSize && !needsSizeCheck(remote?.value ?? null, entry),
  );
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
    (first?: string, fromMap = false) => {
      if (plots.length < 2) return;
      expected.current = saved;
      setUnavailable(false);
      const ids = first && plots.some((p) => p.id === first) ? [first] : (restore?.ids ?? []);
      if (fromMap && ids.length === 1 && plots.length === 2) {
        const other = plots.find((p) => p.id !== ids[0]);
        if (other) ids.push(other.id);
      }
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
    if (status !== "ready" || requested.current || !owner) return;
    const fromMap = window.location.hash === "#compare-plot";
    if (!fromMap && window.location.hash !== "#comparison") return;
    requested.current = true;
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
    if (fromMap) {
      const first = takeMapPlot(owner, plots);
      if (first) start(first, true);
      return;
    }
    if (restore) start();
    else setUnavailable(true);
  }, [owner, plots, restore, start, status]);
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
    setLeaving(null);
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
  useEffect(() => {
    if (!failure || !dialog.current?.open) return;
    const alert = dialog.current.querySelector<HTMLElement>("#comparison-alert");
    alert?.scrollIntoView({ block: "nearest" });
  }, [failure]);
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
            <small className="block font-normal text-teal-100">
              See land, costs and checks side by side
            </small>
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
          setLeaving(null);
          setSizeChecks([]);
          setPrices({});
          setSelection([]);
          setChoosing(null);
          setFilter("");
          if (!uncertain) setFailure("");
        }}
        className="fixed inset-0 m-auto h-dvh max-h-dvh w-full max-w-2xl overflow-clip bg-white p-0 text-[#112739] shadow-2xl backdrop:bg-slate-950/60 sm:h-[min(92dvh,55rem)] sm:rounded-3xl"
      >
        {open && (
          <div className="flex h-full min-h-0 flex-col">
            <header className="shrink-0 bg-[#0d2335] [@media(max-height:480px)]:py-0 px-4 pb-3 pt-[max(.5rem,env(safe-area-inset-top))] text-white sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="[@media(max-height:480px)]:hidden text-[10px] font-bold uppercase tracking-[.16em] text-[#ffab68]">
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
                <div className="mt-2 grid grid-cols-2 gap-3 [@media(max-height:480px)]:mt-0">
                  {pair?.map((plot, i) => (
                    <button
                      key={plot.id}
                      type="button"
                      disabled={busy || uncertain}
                      aria-label={`Change plot ${i ? "B" : "A"}, ${plot.title}`}
                      onClick={() => {
                        setLeaving(null);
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
            {choosing !== null && (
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
            )}
            {pair ? (
              <div
                hidden={choosing !== null}
                className={choosing === null ? "flex min-h-0 flex-1 flex-col" : "hidden"}
              >
                <BuyerComparison
                  key={JSON.stringify([
                    owner,
                    ...pair.map((p) => [p.id, p.createdAt, p.publicCode]),
                  ])}
                  pair={pair}
                  owner={owner}
                  onConflict={(ids) =>
                    setSizeChecks((old) => Array.from(new Set([...old, ...ids])))
                  }
                  sizeChecks={sizeChecks}
                  prices={prices}
                  setPrices={setPrices}
                  busy={busy}
                >
                  {owner && (
                    <div className="mb-3 border-t border-slate-200 pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-x-3">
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
                </BuyerComparison>
              </div>
            ) : (
              choosing === null && (
                <p role="alert" className="p-4">
                  The saved list changed. Close and select two plots again.
                </p>
              )
            )}
            {choosing === null && pair && (
              <div className="grid shrink-0 grid-cols-2 gap-x-3 gap-y-1 border-t bg-white px-4 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-2 sm:px-6">
                {owner ? (
                  <div className="col-span-2 flex items-center justify-between gap-2">
                    <span role="status" className="text-xs leading-4 text-slate-600">
                      {uncertain
                        ? "Save not confirmed. See Costs."
                        : !current
                          ? "Check both entries in Costs."
                          : remote && unchanged
                            ? "Pair and prices saved"
                            : newWarning
                              ? remote
                                ? "Replaces pair · includes size warning"
                                : "Save with size warning"
                              : remote
                                ? "Replaces your saved pair"
                                : "Keep this pair and prices"}
                    </span>
                    <button
                      type="button"
                      className="inline-flex shrink-0 min-h-11 items-center gap-2 rounded-full bg-teal-800 px-4 text-xs font-bold text-white disabled:bg-slate-100 disabled:text-slate-700"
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
                  </div>
                ) : (
                  <p className="col-span-2 text-xs">Leaving clears these prices.</p>
                )}
                {leaving && !unchanged ? (
                  <>
                    <p role="status" className="col-span-2 text-xs text-amber-900">
                      Leaving for {pair.find((p) => p.id === leaving)?.title} will discard unsaved
                      changes.
                    </p>
                    <button
                      type="button"
                      className="min-h-11 text-sm font-bold underline"
                      onClick={() => setLeaving(null)}
                    >
                      Keep comparing
                    </button>
                    {pair
                      .filter((p) => p.id === leaving)
                      .map((plot) => (
                        <a
                          key={plot.id}
                          className="flex min-h-11 items-center justify-center rounded-full bg-[#102839] px-1 text-center text-xs font-semibold text-white"
                          href={busy ? undefined : plot.href}
                          onClick={
                            onOpen && !busy
                              ? (e) => {
                                  e.preventDefault();
                                  dialog.current?.close();
                                  onOpen(plot);
                                }
                              : undefined
                          }
                        >
                          Open without saving
                        </a>
                      ))}
                  </>
                ) : (
                  pair.map((plot, i) => (
                    <a
                      key={plot.id}
                      href={busy ? undefined : plot.href}
                      aria-disabled={busy}
                      onClick={
                        busy
                          ? undefined
                          : !unchanged && (!!owner || pair.some((p) => !!prices[p.id]))
                            ? (e) => {
                                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                  e.preventDefault();
                                  setLeaving(plot.id);
                                }
                              }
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
                  ))
                )}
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
      [p.title, p.place, p.id, p.address ?? "", p.erf != null ? "erf " + p.erf : ""].some((value) =>
        value.toLowerCase().includes(needle),
      ),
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
            Pick plot A, then plot B. Compare land, costs and what to check before you buy.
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
            placeholder="Erf, street, town or parcel code"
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
