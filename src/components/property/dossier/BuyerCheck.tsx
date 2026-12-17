import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

const goals = ["Buy", "Build", "Invest"] as const;
type Goal = (typeof goals)[number];

interface BuyerCheckProps {
  areaLabel: string | null;
  comparableAreaM2?: number;
  areaWarning?: string | null;
  source: string;
  identityUncertain: boolean;
  hasTitleEvidence: boolean;
  hasZoningEvidence: boolean;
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

export function BuyerCheck({
  areaLabel,
  comparableAreaM2,
  areaWarning,
  source,
  identityUncertain,
  hasTitleEvidence,
  hasZoningEvidence,
}: BuyerCheckProps) {
  const [goal, setGoal] = useState<Goal>("Buy");
  const [listing, setListing] = useState("");
  const comparison = compareListing(listing, comparableAreaM2);
  const checks = {
    Buy: {
      risk: hasTitleEvidence
        ? "Check the deed against the advert. A smaller registered area or a right of way could change your offer."
        : "Check the registered area and any rights of way before you base an offer on the advertised size.",
      ask: comparison?.question
        ? "Could you share the survey diagram and identify any servitudes or rights of way?"
        : "Could you share the survey diagram and explain any difference between the advertised and registered areas? Are there any servitudes or rights of way?",
    },
    Build: {
      risk: hasZoningEvidence
        ? "Zoning evidence alone cannot tell you where a house will fit. Check building lines, servitudes and access with the municipality."
        : "The plot outline does not show where you can build. Confirm zoning, building lines and servitudes before drawing plans.",
      ask: "Could you share the current zoning certificate and survey diagram? Are there building lines, servitudes or estate rules that limit where I can build?",
    },
    Invest: {
      risk: "Check that your intended use is allowed. Compare local rents with rates, levies and likely vacancies before estimating a return.",
      ask: "What are the current rates and levies? Are there restrictions on letting, and what supports the advertised rental income?",
    },
  }[goal];
  const text = [
    "Please confirm the erf number, township and portion on the current title deed.",
    comparison?.question,
    checks.ask,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <section
      aria-label="Quick property check"
      className="mt-4 rounded-xl bg-white/10 p-4 text-sm leading-6 text-white/90"
    >
      <p className="font-bold text-white">{areaLabel ?? "Land area still to confirm"}</p>
      <p className="text-xs leading-5 text-white/75">{source}</p>
      {areaWarning && <p className="text-amber-200">{areaWarning}</p>}
      {identityUncertain && (
        <p className="mt-2 font-semibold text-amber-200">
          The plot match is uncertain. Check the erf number, township and portion before relying on
          these details.
        </p>
      )}
      {comparableAreaM2 != null && (
        <div className="mt-3 border-t border-white/15 pt-3">
          <label className="flex flex-wrap items-center justify-between gap-2 font-semibold">
            Listed land area (m²)
            <input
              type="text"
              autoComplete="off"
              inputMode="decimal"
              maxLength={18}
              className="min-h-11 w-28 rounded-lg bg-white px-3 text-base font-medium text-[#0d2335] placeholder:text-slate-500"
              value={listing}
              onChange={(e) => setListing(e.currentTarget.value)}
              placeholder="Optional"
            />
          </label>
          <p aria-live="polite" className="mt-1 text-xs leading-5 text-[#ffcf95]">
            {comparison?.message}
          </p>
        </div>
      )}
      <div
        role="group"
        aria-label="I want to"
        className="my-3 grid grid-cols-3 gap-1 rounded-full bg-black/25 p-1"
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
      <p className="font-bold text-white">What could change your decision?</p>
      <p>{checks.risk}</p>
      <details className="mt-1">
        <summary className="cursor-pointer py-2 font-semibold text-[#FFB86B]">
          What to ask the seller
        </summary>
        <SellerQuestions key={text} text={text} />
      </details>
    </section>
  );
}
