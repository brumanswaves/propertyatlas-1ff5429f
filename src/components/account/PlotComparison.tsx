import { useCallback, useMemo, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Columns2, ChevronDown, MapPin, X } from "lucide-react";
import {
  areaText,
  compareFigures,
  rand,
  type ComparePlot,
} from "@/lib/workbench/compareSavedPlots";

import {
  readComparison,
  useSavedComparison,
  writeComparison,
  makeComparison,
  matchComparison,
  needsSizeCheck,
} from "@/lib/workbench/savedComparison";

export function PlotComparison({
  owner,
  plots,
  onOpen,
}: {
  owner?: string;
  plots: ComparePlot[];
  onOpen?: (plot: ComparePlot) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const saved = useSavedComparison(owner);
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
  const unchanged =
    !!current &&
    !!restore &&
    current.entries.every(
      (entry, i) =>
        entry.id === restore.ids[i] && String(entry.price ?? "") === restore.prices[entry.id],
    );

  // Recheck the current list first. The return link contains no comparison data.
  const start = useCallback(() => {
    if (plots.length < 2) return;
    expected.current = saved;
    setUnavailable(false);
    setSelection(restore?.ids ?? [plots[0].id, plots[1].id]);
    setPrices(restore?.prices ?? {});
    setFailure("");
    setOpen(true);
    dialog.current?.showModal();
  }, [plots, restore, saved]);
  const requested = useRef(false);
  useEffect(() => {
    if (requested.current || !owner || window.location.hash !== "#comparison") return;
    requested.current = true;
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
    if (restore) start();
    else setUnavailable(true);
  }, [owner, restore, start]);
  useEffect(() => {
    if (dialog.current?.open && JSON.stringify(saved) !== JSON.stringify(expected.current)) {
      dialog.current.close();
      setUnavailable(true);
    }
  }, [saved]);
  function persist(next: typeof saved) {
    if (owner && JSON.stringify(readComparison(owner)) !== JSON.stringify(saved)) {
      setFailure("This comparison changed in another tab. Reload My Properties before saving.");
      return;
    }
    if (!owner || !writeComparison(owner, next)) {
      setFailure(
        next
          ? "Could not save on this browser. Prices are still on screen."
          : "Could not clear the saved comparison on this browser.",
      );
      return;
    }
    setFailure("");
    expected.current = next;
    setUnavailable(false);
    if (!next) setPrices({});
  }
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
          onClick={() => persist(null)}
        >
          Forget comparison
        </button>
        {failure && <p role="alert">{failure}</p>}
      </div>
    ) : unavailable ? (
      <p role="status" className="mt-3 text-sm">
        The saved comparison changed or is unavailable on this device.
      </p>
    ) : null;
  if (!plots.length) return notice;
  if (plots.length === 1)
    return (
      <>
        {notice}
        <p className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm">
          Save another plot to compare it with <b>{plots[0].title}</b> here.
        </p>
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
      <button
        type="button"
        onClick={start}
        className="mt-4 flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-[#102839] px-4 py-3 text-left text-white shadow-sm hover:bg-[#16415a] sm:max-w-md"
      >
        <Columns2 className="size-5 text-[#ff974c]" />
        <span className="min-w-0 flex-1 font-semibold">
          Compare plots
          {restore && (
            <small className="block truncate text-xs font-normal text-teal-100">
              Saved here ·{" "}
              {restore.ids.map((id) => plots.find((p) => p.id === id)?.title).join(" / ")}
            </small>
          )}
        </span>
        <span className="text-xs text-white/80">{plots.length} saved</span>
        <ArrowRight size={17} />
      </button>
      {notice}
      <dialog
        ref={dialog}
        aria-label="Compare plots"
        onClose={() => {
          setOpen(false);
          setPrices({});
          setSelection([]);
          setFailure("");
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
                  aria-label="Close comparison"
                  onClick={() => dialog.current?.close()}
                  className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-x-3">
                {pair?.map((plot, i) => (
                  <label
                    key={i}
                    className="relative flex min-h-12 min-w-0 items-center gap-1.5 rounded-xl bg-white px-2 text-[#0d2335] focus-within:ring-2 focus-within:ring-orange-400"
                  >
                    <span
                      className={
                        "grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold " +
                        (i ? "bg-teal-100 text-teal-900" : "bg-orange-100 text-orange-900")
                      }
                    >
                      {i ? "B" : "A"}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-bold">{plot.title}</span>
                    <ChevronDown size={15} />
                    <select
                      aria-label={"Choose plot " + (i ? "B" : "A")}
                      value={plot.id}
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                      onChange={(e) => {
                        const next = e.currentTarget.value;
                        if (next !== pair[1 - i].id)
                          setSelection((old) => old.map((id, index) => (index === i ? next : id)));
                      }}
                    >
                      {plots.map((option) => (
                        <option
                          key={option.id}
                          value={option.id}
                          disabled={option.id === pair[1 - i].id}
                        >
                          {option.title} · {option.place} ·{" "}
                          {option.portion != null ? "Portion " + option.portion : "Portion unknown"}{" "}
                          · {option.id}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </header>
            {pair && values ? (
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
                {row("Asking price per m²", (_, i) => (
                  <strong className="text-base tabular-nums">
                    {values.figures[i].rate == null ? "Unavailable" : rand(values.figures[i].rate!)}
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
                        disabled={!current || unchanged}
                        onClick={() => persist(current)}
                      >
                        {unchanged
                          ? "Saved on this device"
                          : saved
                            ? "Update comparison"
                            : "Save comparison"}
                      </button>
                      {saved && (
                        <button
                          type="button"
                          className="min-h-11 text-xs font-semibold text-slate-600 underline underline-offset-2"
                          onClick={() => persist(null)}
                        >
                          Forget comparison
                        </button>
                      )}
                    </div>
                    <p role="status" className="mt-1 text-xs leading-5 text-slate-600">
                      {unchanged
                        ? "This pair and your asking prices are saved on this browser. Forgetting them keeps both plots."
                        : !pair.every((p) => p.createdAt)
                          ? "One plot is missing a save date. You can compare it for this visit only."
                          : saved
                            ? "Updating replaces the saved pair and prices in this browser. Unsaved changes clear on close."
                            : "Save one pair and your asking prices in this browser. Unsaved prices clear on close."}
                    </p>
                    {failure && (
                      <p role="alert" className="mt-1 text-sm text-red-800">
                        {failure}
                      </p>
                    )}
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
            {pair && (
              <div className="grid shrink-0 grid-cols-2 gap-3 border-t bg-white px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
                {pair.map((plot, i) => (
                  <a
                    key={plot.id}
                    href={plot.href}
                    onClick={
                      onOpen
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
