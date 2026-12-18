import { CheckCircle2, CircleDashed, LockKeyhole, SkipForward } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  GuidedInvestigationStep,
  GuidedInvestigationStepId,
} from "@/lib/investigation/guidedJourney";

interface InvestigationStepNavigatorProps {
  steps: GuidedInvestigationStep[];
  onSelectStep: (stepId: GuidedInvestigationStepId) => void;
}

const STATUS_ICON = {
  complete: CheckCircle2,
  current: CircleDashed,
  available: CircleDashed,
  blocked: LockKeyhole,
  skipped: SkipForward,
} as const;

export function InvestigationStepNavigator({
  steps,
  onSelectStep,
}: InvestigationStepNavigatorProps) {
  return (
    <details
      key={steps.find((step) => step.current)?.id}
      className="rounded-[1.35rem] border border-[#0D1B2A]/10 bg-white/92 px-3 shadow-[0_18px_46px_-38px_rgba(13,27,42,0.45)]"
      aria-label="Guided investigation steps"
    >
      <summary className="min-h-11 cursor-pointer px-1 py-3">
        <span className="text-sm font-semibold tracking-tight text-[#0D1B2A]">View all steps</span>
        <span className="float-right py-1 text-xs font-semibold text-[#64748B]">
          {steps.length}-step path
        </span>
      </summary>
      <ol className="grid grid-cols-2 gap-2 pb-3 sm:grid-cols-3 lg:grid-cols-5">
        {steps.map((step) => {
          const Icon = STATUS_ICON[step.status];
          const disabled = step.status === "blocked";
          return (
            <li key={step.id} className="min-w-0">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSelectStep(step.id)}
                aria-current={step.current ? "step" : undefined}
                className={cn(
                  "flex min-h-[4.25rem] w-full items-start gap-2 rounded-[1rem] border p-2 text-left transition",
                  step.current
                    ? "border-[#FF6A00]/45 bg-[#fff8ec] shadow-[0_16px_32px_-28px_rgba(255,106,0,0.55)]"
                    : step.complete && !step.skipped
                      ? "border-emerald-200 bg-emerald-50"
                      : step.skipped
                        ? "border-slate-200 bg-slate-50"
                        : "border-[#0D1B2A]/10 bg-white hover:border-[#FF6A00]/30 hover:bg-[#fffaf4]",
                  disabled &&
                    "cursor-not-allowed opacity-55 hover:border-[#0D1B2A]/10 hover:bg-white",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                    step.current
                      ? "bg-[#FF6A00] text-white"
                      : step.complete && !step.skipped
                        ? "bg-emerald-600 text-white"
                        : step.skipped
                          ? "bg-slate-300 text-slate-800"
                          : "bg-[#0D1B2A]/8 text-[#0D1B2A]",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    Step {step.index}
                  </span>
                  <span className="mt-0.5 block text-sm font-semibold text-[#0D1B2A]">
                    {step.shortLabel}
                    <span className="block text-xs font-normal text-slate-700">
                      {step.skipped
                        ? "Skipped"
                        : step.complete && !step.skipped
                          ? "Done"
                          : disabled
                            ? "Locked"
                            : step.current
                              ? "You are here"
                              : "Open"}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

export default InvestigationStepNavigator;
