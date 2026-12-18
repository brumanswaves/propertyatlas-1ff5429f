import type { MasterInvestigationPlan } from "@/lib/investigation/masterPlan";
import type { ReportViewModel } from "@/lib/reports/buildReportViewModel";
import { ReportReadinessPanel } from "./ReportReadinessPanel";

interface GuidedReportStepProps {
  plan: MasterInvestigationPlan;
  report: ReportViewModel;
  onOpenReport: () => void;
}

export function GuidedReportStep({ plan, report, onOpenReport }: GuidedReportStepProps) {
  return <ReportReadinessPanel plan={plan} report={report} onOpenReport={onOpenReport} />;
}

export default GuidedReportStep;
