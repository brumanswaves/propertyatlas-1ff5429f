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
    <section className="rounded-2xl border border-slate-200 bg-white p-3 text-[#0D1B2A] shadow-sm sm:p-5">
      {hasInstructions ? (
        <h3 className="sr-only">What to do now</h3>
      ) : (
        <div className="rounded-xl border-l-4 border-teal-600 bg-teal-50 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-teal-900">What to do now</h3>
            {next && (
              <span className="text-xs font-semibold text-slate-600">Next · {next.label}</span>
            )}
          </div>
          <p className="mt-1 max-w-3xl text-sm leading-6">{step.description}</p>
          {skippable && (
            <button
              type="button"
              onClick={() => onSkipStep(step.id)}
              className="mt-1 min-h-11 text-left text-sm font-semibold text-teal-900 underline underline-offset-4"
            >
              I don’t have this yet · Leave open
            </button>
          )}
        </div>
      )}
      <div className={hasInstructions ? undefined : "mt-4"}>{children}</div>
      {skippable && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 border-t pt-2">
          <button
            type="button"
            onClick={() => onSkipStep(step.id)}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-teal-900 underline underline-offset-4"
          >
            <SkipForward className="size-4" /> Skip for now
          </button>
          <p className="text-xs text-slate-700">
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
