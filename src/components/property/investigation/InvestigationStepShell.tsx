import type { ReactNode } from "react";
import { ArrowLeft, SkipForward } from "lucide-react";
import type {
  GuidedInvestigationStep,
  GuidedInvestigationStepId,
} from "@/lib/investigation/guidedJourney";
import type { DossierView } from "@/components/property/dossier/reportViews";

interface InvestigationStepShellProps {
  step: GuidedInvestigationStep;
  steps: GuidedInvestigationStep[];
  children?: ReactNode;
  onSelectStep: (stepId: GuidedInvestigationStepId) => void;
  onSkipStep?: (stepId: GuidedInvestigationStepId) => void;
  onOpenExpertWorkspace: (view?: DossierView) => void;
}

const stepQuestion: Record<GuidedInvestigationStepId, string> = {
  "confirm-property": "Is this the plot you meant to check?",
  "add-address": "Which street gives access to the plot?",
  "sg-diagram": "Where are the surveyed boundaries?",
  title: "What rights come with the property?",
  zoning: "What use does the municipality allow?",
  "property-checks": "What needs a closer look on site?",
  market: "How does the asking price compare?",
  strategy: "What would your plan cost?",
  "site-potential": "Where might a building fit?",
  report: "What could change your decision?",
};

export function InvestigationStepShell({
  step,
  steps,
  children,
  onSelectStep,
  onSkipStep,
}: InvestigationStepShellProps) {
  const previous = steps[step.index - 2] ?? null;
  const next = steps[step.index] ?? null;
  const skippable = step.definition.canSkip && onSkipStep && !step.complete;
  const hasInstructions = ["title", "strategy", "site-potential"].includes(step.id);
  return (
    <section className="ee-workspace rounded-2xl border border-slate-200 bg-white p-3 text-[#0D1B2A] shadow-sm sm:p-5">
      {hasInstructions ? (
        <h3 className="sr-only">What to do now</h3>
      ) : (
        <header className="rounded-xl bg-[#102638] px-4 py-5 text-white sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-teal-200">
            <span>What to do now</span>
            {next && <span className="text-slate-200">Next · {next.label}</span>}
          </div>
          <h3 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
            {stepQuestion[step.id]}
          </h3>
          <p className="mt-2 max-w-3xl text-base leading-6 text-slate-100">{step.description}</p>
          {skippable && (
            <button
              type="button"
              onClick={() => onSkipStep(step.id)}
              className="mt-3 min-h-11 rounded-xl border border-slate-400 px-3 text-left text-sm font-semibold"
            >
              I don’t have this yet · Leave open
            </button>
          )}
        </header>
      )}
      <div className={hasInstructions ? undefined : "mt-4"}>{children}</div>
      {skippable && (
        <div className="mt-5 flex flex-wrap items-center gap-x-3 rounded-xl bg-slate-50 px-3 py-2">
          <button
            type="button"
            onClick={() => onSkipStep(step.id)}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-teal-900 underline underline-offset-4"
          >
            <SkipForward className="size-4" /> Skip for now
          </button>
          <p className="text-sm leading-6 text-slate-700">
            This stays open in your report. Return using View all steps.
          </p>
        </div>
      )}
      {previous && (
        <button
          type="button"
          onClick={() => onSelectStep(previous.id)}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold"
        >
          <ArrowLeft className="size-4" /> Back to {previous.label}
        </button>
      )}
    </section>
  );
}

export default InvestigationStepShell;
