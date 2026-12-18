import { CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GuidedInvestigationStep } from "@/lib/investigation/guidedJourney";

interface InvestigationProgressProps {
  steps: GuidedInvestigationStep[];
}

export function InvestigationProgress({ steps }: InvestigationProgressProps) {
  const completed = steps.filter((step) => step.complete && !step.skipped).length;
  const skipped = steps.filter((step) => step.skipped).length;
  const current = steps.find((step) => step.current) ?? steps[0];
  const percent = Math.round((completed / Math.max(1, steps.length)) * 100);

  return (
    <section
      className="rounded-[1.35rem] border border-white/10 bg-[#0D1B2A] p-4 text-white shadow-[0_24px_64px_-42px_rgba(13,27,42,0.9)] md:p-5"
      aria-label="Guided investigation progress"
    >
      <div className="flex flex-col gap-1">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.13em] text-[#FFB86B]">
            Guided Investigation
            <span className="inline-flex items-center gap-1.5 text-xs font-medium normal-case tracking-normal text-white/90">
              {completed > 0 && <CheckCircle2 className="size-4 text-emerald-300" />}
              {completed} complete{skipped > 0 && ` · ${skipped} skipped`}
            </span>
          </div>
          <h2 aria-live="polite" className="mt-1 text-xl font-semibold tracking-tight md:text-2xl">
            Step {current.index} of {steps.length}: {current.label}
          </h2>
        </div>
      </div>
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Guided investigation completion"
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"
      >
        <div
          className={cn(
            "h-full rounded-full bg-[linear-gradient(90deg,#FF6A00,#FFB86B)] transition-[width]",
            percent === 0 && "opacity-40",
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </section>
  );
}

export default InvestigationProgress;
