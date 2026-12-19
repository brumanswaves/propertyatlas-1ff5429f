import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { askingPrice, rand } from "@/lib/workbench/compareSavedPlots";
import type { SavedMarketEvidence } from "@/features/marketEvidence/types";
import type { FirstReadStatus } from "./PropertyFirstRead";

const goals = ["Buy", "Build", "Invest"] as const;
type Goal = (typeof goals)[number];

interface BuyerCheckProps {
  areaLabel: string | null;
  comparableAreaM2?: number;
  areaWarning?: string | null;
  source: string;
  identityUncertain: boolean;
  title: string;
  evidence: FirstReadStatus[];
  zone?: string | null;
  parcelId: string;
  savedEvidence: SavedMarketEvidence[];
}

// Compare only like-for-like land areas. A listing is never saved as evidence.
function compareListing(input: string, source: number | undefined) {
  if (!source || !Number.isFinite(source) || source <= 0 || !input.trim()) return null;
  // Accept decimal comma or point and South African space grouping. Reject ambiguous separators.
  const clean = input.trim();
  const valid = /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/.test(clean);
  const listing = Number(clean.replace(/\s/g, "").replace(",", "."));
  const record = Math.round(source * 100);
  const advert = Math.round(listing * 100);
  if (
    !valid ||
    !Number.isSafeInteger(advert) ||
    advert <= 0 ||
    !Number.isSafeInteger(record) ||
    record <= 0
  ) {
    return { message: "Enter the land area in m², for example 800 or 1 250.50.", question: "" };
  }
  const diff = record - advert;
  if (!diff)
    return {
      message:
        "The sizes agree at this precision. Check the registered area on the survey diagram.",
      question: "",
    };
  const sqm = (hundredths: number) =>
    (hundredths / 100).toLocaleString("en-ZA", { maximumFractionDigits: 2 }) + " m²";
  return {
    message:
      "The source shows " +
      sqm(Math.abs(diff)) +
      (diff < 0 ? " less" : " more") +
      " than the listing. Check both refer to the same land.",
    question:
      "The listing says " +
      sqm(advert) +
      " and the area I found is " +
      sqm(record) +
      ". Could you explain the difference and confirm the registered area?",
  };
}

function SellerQuestions({ text }: { text: string }) {
  const message = useRef<HTMLParagraphElement>(null);
  const [result, setResult] = useState<"ready" | "copied" | "manual">("ready");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      if (message.current) window.getSelection()?.selectAllChildren(message.current);
      setResult("manual");
    }
  }

  return (
    <div className="mt-2">
      <p ref={message} className="select-all">
        {text}
      </p>
      <button
        type="button"
        onClick={copy}
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-[#0d2335] hover:bg-slate-100"
      >
        {result === "copied" ? <Check size={16} /> : <Copy size={16} />} Copy questions
      </button>
      <p role="status" className="mt-1 text-xs text-white/80">
        {result === "copied"
          ? "Questions copied."
          : result === "manual"
            ? "Select the questions above and copy them manually."
            : null}
      </p>
    </div>
  );
}

// Use only the selected plot's own listing. Never borrow another listing or a comparable.
function listingFor(parcelId: string, saved: SavedMarketEvidence[]) {
  const candidates = saved.filter(
    (row) =>
      row.parcelId === parcelId &&
      row.relationship === "target_asset" &&
      (row.listingRole === "subject_active_listing" || row.listingRole == null),
  );
  const item = candidates[0];
  if (
    candidates.length !== 1 ||
    !["medium", "high"].includes(item.confidence) ||
    (item.importedListing && !item.importedListing.userConfirmedAttachment)
  )
    return null;
  return askingPrice(String(item.askingPrice ?? ""));
}

function QuickNumber({
  label,
  value,
  setValue,
  hint,
  result,
  decimal = false,
}: {
  label: string;
  value: string;
  setValue: (next: string) => void;
  hint: string;
  result?: string;
  decimal?: boolean;
}) {
  return (
    <div className="mt-4 rounded-xl bg-black/20 p-3">
      <label className="flex flex-wrap items-center justify-between gap-2 font-semibold text-white">
        {label}
        <input
          type="text"
          autoComplete="off"
          inputMode={decimal ? "decimal" : "numeric"}
          maxLength={18}
          className="min-h-11 w-32 max-w-full rounded-lg bg-white px-3 text-base font-medium text-[#0d2335] placeholder:text-slate-500"
          value={value}
          onChange={(e) => setValue(e.currentTarget.value)}
          placeholder="Optional"
        />
      </label>
      <p aria-live="polite" className="mt-2 text-sm leading-5 text-[#ffcf95]">
        {result || hint}
      </p>
    </div>
  );
}

export function BuyerCheck({
  areaLabel,
  comparableAreaM2,
  areaWarning,
  source,
  identityUncertain,
  title,
  evidence,
  zone,
  parcelId,
  savedEvidence,
}: BuyerCheckProps) {
  const [goal, setGoal] = useState<Goal>("Buy");
  const [listing, setListing] = useState("");
  const [footprint, setFootprint] = useState("");
  const [price, setPrice] = useState("");
  const status = (id: string) => evidence.find((s) => s.id === id);
  const sg = status("sg");
  const zoning = status("zoning");
  const area =
    !identityUncertain &&
    !areaWarning &&
    comparableAreaM2 &&
    comparableAreaM2 > 0 &&
    Number.isFinite(comparableAreaM2)
      ? comparableAreaM2
      : undefined;
  const comparison = compareListing(listing, area);
  const ask = askingPrice(price);
  const savedPrice = area ? listingFor(parcelId, savedEvidence) : null;
  const rate = area && ask ? Math.round((ask / area) * 100) / 100 : null;
  const size = askingPrice(footprint);
  const share = area && size ? (size / area) * 100 : null;
  const zoneLabel =
    zone && (zoning?.tone === "supported" || zoning?.tone === "assumption")
      ? zone + " · " + (zoning.tone === "assumption" ? "working assumption" : zoning.status)
      : "Zoning still to confirm";
  const comps = savedEvidence.filter(
    (r) =>
      r.parcelId === parcelId &&
      r.listingRole === "comparable_evidence" &&
      r.includeInSummary &&
      ["high", "medium"].includes(r.confidence),
  ).length;
  const checks = {
    Buy: {
      headline: "Am I buying the right land?",
      answer:
        sg?.tone === "supported"
          ? "Compare the diagram on file with the advert. Check the portion, size and access route before making an offer."
          : sg?.tone === "progress"
            ? "A survey file is attached. Check that it covers this exact erf and portion before relying on the advertised size."
            : "The map helps locate the plot. You still need the survey diagram to check the boundaries and size against the advert.",
      next:
        status("ownership")?.tone === "supported"
          ? "Check the deed on file for rights of way. A shared driveway can reduce the space you control."
          : "Ask for the current title deed. Check who can use the driveway or cross the land.",
      ask: "Could you send the survey diagram and current title deed? Does anyone else have a right to cross or use this land?",
    },
    Build: {
      headline: "Will my building fit?",
      answer:
        zoning?.tone === "supported"
          ? "There is zoning evidence for this erf. Confirm your intended use and the maximum ground area buildings can cover."
          : "Plot size alone cannot tell you. Ask the municipality what you can build and how far each wall must sit from the boundary.",
      next: "On the survey diagram, mark the required distances from each boundary and any strips reserved for pipes or access. Does your design fit in the space left?",
      ask: "Could you share the zoning certificate, building lines and survey diagram? Are there service routes, access rights or estate rules that limit where I can build?",
    },
    Invest: {
      headline: "How does the asking price compare?",
      answer: comps
        ? "You have " +
          comps +
          (comps === 1 ? " comparable in Market." : " comparables in Market.") +
          " Check dates, services and permitted uses before comparing prices."
        : "Compare the price per square metre with similar nearby plots. Check actual sales separately from advertised prices.",
      next: "Add transfer costs, rates, levies and service connections. If you plan to rent, check letting rules and allow for vacant months.",
      ask: "What are the monthly rates and levies? Which services are connected and paid for? Can you share recent comparable sales and any letting restrictions?",
    },
  }[goal];
  const text = [
    identityUncertain
      ? "Please confirm the erf number, township and portion on the current title deed."
      : "I’m checking " + title + ".",
    goal === "Buy" && comparison?.question,
    checks.ask,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section aria-label="Quick property check" className="mt-4 text-sm leading-6 text-white/90">
      <p className="font-bold text-white">{areaLabel ?? "Land area still to confirm"}</p>
      <p className="text-xs leading-5 text-white/75">{source}</p>
      {areaWarning && <p className="text-amber-200">{areaWarning}</p>}
      {identityUncertain && (
        <p className="mt-2 font-semibold text-amber-200">
          The plot match is uncertain. Check the erf number, township and portion before relying on
          these details.
        </p>
      )}
      <p className="mt-5 text-sm font-semibold text-white">What are you planning to do?</p>
      <div
        role="group"
        aria-label="I want to"
        className="mt-2 grid grid-cols-3 gap-1 rounded-full bg-white/10 p-1"
      >
        {goals.map((item) => (
          <button
            type="button"
            key={item}
            aria-pressed={item === goal}
            className="min-h-11 rounded-full font-semibold text-white hover:bg-white/15 aria-pressed:bg-white aria-pressed:text-[#0d2335]"
            onClick={() => setGoal(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="mt-3 rounded-2xl bg-white/[0.08] p-4">
        <div aria-live="polite" aria-atomic="true">
          <h2 className="text-xl font-semibold leading-6 tracking-tight text-white">
            {checks.headline}
          </h2>
          {goal === "Build" && !identityUncertain && (
            <p className="mt-2 font-semibold text-[#FFCA8D]">{zoneLabel}</p>
          )}
          <p className="mt-2">
            {identityUncertain
              ? "Match the selected plot to the deed before using the area, zoning or price."
              : checks.answer}
          </p>
        </div>
        {area && goal === "Buy" && (
          <QuickNumber
            label="Listed land area (m²)"
            decimal
            value={listing}
            setValue={setListing}
            hint="Enter the size in the advert to spot a difference."
            result={comparison?.message}
          />
        )}
        {area && goal === "Build" && (
          <QuickNumber
            label="Ground footprint (m²)"
            value={footprint}
            setValue={setFootprint}
            hint="Enter the area the building would cover at ground level, including the garage."
            result={
              !footprint.trim()
                ? undefined
                : !share || !Number.isFinite(share)
                  ? "Enter whole square metres, for example 180."
                  : share > 100
                    ? "That footprint is larger than the entire plot."
                    : "That covers " +
                      (share < 0.1
                        ? "under 0.1"
                        : share.toLocaleString("en-ZA", { maximumFractionDigits: 1 })) +
                      "% of the plot. Check this against municipal limits. Fit and approval still need confirmation."
            }
          />
        )}
        {area && goal === "Invest" && (
          <>
            <QuickNumber
              label="Asking price (R)"
              value={price}
              setValue={setPrice}
              hint="Enter the asking price to compare the cost per square metre of land."
              result={
                !price.trim()
                  ? undefined
                  : !ask
                    ? "Enter whole rand, for example 1 200 000."
                    : rate && Number.isFinite(rate)
                      ? rand(rate) +
                        " per m² of land at this price. This excludes extra costs and does not establish market value."
                      : "Check the price and area before comparing."
              }
            />
            {savedPrice && ask !== savedPrice && (
              <button
                type="button"
                className="min-h-11 text-left font-semibold text-[#FFCA8D] underline underline-offset-4"
                onClick={() => setPrice(String(savedPrice))}
              >
                Use saved listing · {rand(savedPrice)}
              </button>
            )}
          </>
        )}
        {!area && !identityUncertain && (
          <p className="mt-2 text-amber-200">Confirm the plot area before comparing figures.</p>
        )}
        <div className="mt-4 border-t border-white/15 pt-3">
          <h3 className="font-semibold text-white">What to check next</h3>
          <p>{checks.next}</p>
        </div>
        <details key={goal} className="mt-1">
          <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-[#FFB86B]">
            What to ask the seller
          </summary>
          <SellerQuestions key={text} text={text} />
        </details>
      </div>
      {area && (
        <p className="mt-2 text-xs leading-5 text-white/70">
          These quick checks are for this screen only. Your saved figures stay unchanged.
        </p>
      )}
    </section>
  );
}
