import { ArrowRight, Calculator, CheckCircle2 } from "lucide-react";
import type { ErfStrategyScenario } from "@/lib/workbench/erfWorkspaceState";

interface GuidedStrategyStepProps {
  chosenScenario: ErfStrategyScenario | null;
  savedScenarioCount: number;
  onOpenStrategy: () => void;
  onContinue: () => void;
}

export function GuidedStrategyStep({
  chosenScenario,
  savedScenarioCount,
  onOpenStrategy,
  onContinue,
}: GuidedStrategyStepProps) {
  const complete = Boolean(chosenScenario) || savedScenarioCount > 0;

  return (
    <div className="space-y-4">
      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-[#F8FAFC] p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="text-sm font-semibold text-teal-800">
              Step 8 · Strategy &amp; Calculators
            </div>
            <h4 className="mt-1 text-2xl font-semibold tracking-tight">
              What would this property cost you?
            </h4>
            <p className="mt-2 max-w-3xl text-base leading-6 text-slate-700">
              Moving in? Estimate cash upfront and monthly bills, with or without renovations.
              Investing? Test rent, profit, loan repayments or a development.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm font-semibold text-[#0D1B2A]">
            {complete ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Calculator className="h-3.5 w-3.5 text-[#FF6A00]" />
            )}
            {chosenScenario
              ? "Scenario chosen"
              : savedScenarioCount
                ? `${savedScenarioCount} scenario${savedScenarioCount === 1 ? "" : "s"} saved`
                : "No scenario saved"}
          </span>
        </div>
      </section>

      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-white p-4">
        <ol className="grid gap-4 md:grid-cols-3">
          {[
            "Tap the strategy closest to your plan.",
            "Enter your price and costs in the calculator below the choices.",
            "Scroll down, check the figures and save one plan to your report.",
          ].map((step, index) => (
            <li key={step} className="flex gap-3 text-base leading-6">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-teal-100 text-sm font-semibold text-teal-900">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-slate-600">
          These are estimates based on your inputs. Check the numbers against current quotes.
        </p>

        {chosenScenario ? (
          <div className="mt-4 rounded-xl border border-emerald-300/45 bg-emerald-50 p-3">
            <div className="text-sm font-bold uppercase tracking-[0.12em] text-emerald-800">
              Chosen for the Easy Erf Report
            </div>
            <div className="mt-1 text-sm font-semibold text-[#0D1B2A]">{chosenScenario.label}</div>
            {chosenScenario.summary.length ? (
              <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                {chosenScenario.summary.slice(0, 4).map((item) => (
                  <div
                    key={`${item.label}-${item.value}`}
                    className="rounded-lg bg-white/75 px-3 py-2"
                  >
                    <dt className="text-sm font-bold uppercase tracking-[0.08em] text-[#64748B]">
                      {item.label}
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-[#0D1B2A]">{item.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenStrategy}
            className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#102638] px-5 py-3 text-base font-semibold text-white"
          >
            <Calculator className="h-3.5 w-3.5" />
            Open Strategy & Calculators
          </button>
          {complete && (
            <button
              type="button"
              onClick={onContinue}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-teal-800 px-5 py-3 text-base font-semibold text-teal-800"
            >
              Continue to Site Potential
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export default GuidedStrategyStep;
