import { useRef, useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import {
  validateHumanReviewReportContent,
  type HumanReviewReportContent,
} from "../../../supabase/functions/_shared/easyErfHumanReviewContract";

const button =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 py-2 font-semibold disabled:opacity-50";

function list(value: string) {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function HumanOnlyReviewEditor({
  disabled,
  eligible,
  blockers,
  onApprove,
}: {
  disabled: boolean;
  eligible: boolean;
  blockers: string[];
  onApprove: (content: HumanReviewReportContent) => Promise<void>;
}) {
  const [bottomLine, setBottomLine] = useState("");
  const [known, setKnown] = useState("");
  const [potential, setPotential] = useState("");
  const [risks, setRisks] = useState("");
  const [unknowns, setUnknowns] = useState("");
  const [nextSteps, setNextSteps] = useState("");
  const [error, setError] = useState<string | null>(null);

  const preview = useRef<HTMLDivElement>(null);
  const [reviewed, setReviewed] = useState<HumanReviewReportContent | null>(null);
  const sections = [
    {
      key: "known",
      label: "What do we know?",
      hint: "Give the source and date for each confirmed fact.",
      value: known,
      set: setKnown,
    },
    {
      key: "potential",
      label: "What appears possible?",
      hint: "Separate the buyer’s plans from confirmed rights. Name the approval still needed.",
      value: potential,
      set: setPotential,
    },
    {
      key: "risks",
      label: "What could be a problem?",
      hint: "Explain what could change the decision, why it matters and where you found it.",
      value: risks,
      set: setRisks,
    },
    {
      key: "unknowns",
      label: "What do we not know yet?",
      hint: "Name missing or conflicting records and any limits on what you could verify.",
      value: unknowns,
      set: setUnknowns,
    },
    {
      key: "nextSteps",
      label: "What should be verified next?",
      hint: "Prioritise the next checks. Say who to ask and what to request.",
      value: nextSteps,
      set: setNextSteps,
    },
  ] as const;
  const filled = [bottomLine, ...sections.map((section) => section.value)].filter((value) =>
    value.trim(),
  ).length;

  function showPreview(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    setError(null);
    const validated = validateHumanReviewReportContent({
      bottomLine,
      known: list(known),
      potential: list(potential),
      risks: list(risks),
      unknowns: list(unknowns),
      nextSteps: list(nextSteps),
    });
    if (!validated.ok) {
      setError(validated.error);
      return;
    }
    setReviewed(validated.content);
    requestAnimationFrame(() => preview.current?.focus());
  }

  return (
    <form
      onSubmit={showPreview}
      aria-label="Human-only investigation review"
      onChange={() => {
        setReviewed(null);
        setError(null);
      }}
      className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 text-[#102638] sm:p-6"
    >
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xl font-semibold tracking-tight">Human-only reviewed report</h3>
          <span className="text-sm font-semibold text-teal-800">{filled} of 6 sections filled</span>
        </div>
        <p className="mt-2 text-base leading-6">
          Write the summary in your own words. Cite the records you checked and flag uncertainty.
          Nothing entered in this form is sent to AI.
        </p>
        <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950">
          Unsaved draft. You can check another step on this order. Reloading, changing orders or
          updating the evidence clears this draft.
        </p>
      </header>
      <fieldset disabled={disabled} className="min-w-0 space-y-5">
        <label className="block font-semibold">
          Bottom line
          <textarea
            required
            maxLength={1400}
            value={bottomLine}
            aria-describedby="review-bottom-hint"
            onChange={(event) => setBottomLine(event.target.value)}
            className="mt-2 min-h-28 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-normal"
          />
        </label>
        <p id="review-bottom-hint" className="-mt-4 text-sm text-slate-600">
          Give the buyer the main takeaway and the biggest unresolved question. {bottomLine.length}{" "}
          / 1400
        </p>
        <p className="border-t pt-4 text-sm leading-6">
          Use one finding per line, up to eight per section and 700 characters per line. If you
          found none, say so and explain what you checked.
        </p>
        {sections.map(({ key, label, hint, value, set }) => {
          const items = list(value);
          const long = items.findIndex((item) => item.length > 700);
          const issue =
            items.length > 8
              ? "Reduce to eight findings."
              : long >= 0
                ? "Shorten finding " + (long + 1) + " to 700 characters."
                : "";
          return (
            <div key={key}>
              <label htmlFor={"review-" + key} className="block font-semibold">
                {label}
              </label>
              <p id={"help-" + key} className="my-1 text-sm leading-6 text-slate-600">
                {hint}
              </p>
              <textarea
                id={"review-" + key}
                aria-describedby={"help-" + key + " count-" + key}
                aria-invalid={Boolean(issue)}
                required
                maxLength={5608}
                value={value}
                onChange={(event) => set(event.target.value)}
                className="min-h-24 w-full rounded-xl border border-slate-300 p-3"
              />
              <p
                id={"count-" + key}
                className={issue ? "text-sm text-red-800" : "text-sm text-slate-600"}
              >
                {issue || items.length + " / 8 findings"}
              </p>
            </div>
          );
        })}
      </fieldset>
      {!eligible && (
        <div className="rounded-xl bg-amber-50 p-4 text-amber-950">
          <strong>Before approval</strong>
          <ul className="list-disc space-y-1 pl-5">
            {blockers.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <button
        type="submit"
        className={button + " border-teal-800 text-teal-900"}
        disabled={disabled}
      >
        Preview customer summary
      </button>
      {reviewed && (
        <div
          ref={preview}
          tabIndex={-1}
          className="space-y-4 rounded-xl bg-slate-50 p-4 [overflow-wrap:anywhere]"
        >
          <h4 className="text-lg font-semibold">Check the customer summary</h4>
          <p className="whitespace-pre-wrap">{reviewed.bottomLine}</p>
          {sections.map(({ key, label }) => (
            <div key={key}>
              <strong>{label}</strong>
              <ul className="list-disc pl-5">
                {reviewed[key].map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            </div>
          ))}
          <p className="text-sm leading-6">
            Approval freezes the current evidence revision and human summary. It does not enable AI,
            change document permissions, deliver the report or send email.
          </p>
          <button
            type="button"
            className={button + " bg-[#102638] text-white"}
            disabled={disabled || !eligible}
            onClick={() => {
              if (eligible && !disabled) void onApprove(reviewed);
            }}
          >
            <ShieldCheck className="size-5 shrink-0" /> Approve human-only reviewed version
          </button>
        </div>
      )}
    </form>
  );
}
