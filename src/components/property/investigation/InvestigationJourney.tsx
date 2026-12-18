import { canonicalAreaM2 } from "@/lib/evidence/parcelArea";
import { kougaCode } from "@/lib/providers/kougaParcelCheck";
import { KougaSection } from "../KougaParcelCheck";
import { useKougaCheck } from "../useKougaCheck";
import type { ReactNode } from "react";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import type { ErfStrategyScenario, ErfWorkspaceState } from "@/lib/workbench/erfWorkspaceState";
import type { BuildEnvelopeResult } from "@/lib/sitePotential/buildEnvelope";
import type { MasterInvestigationPlan } from "@/lib/investigation/masterPlan";
import type { ReportViewModel } from "@/lib/reports/buildReportViewModel";
import type { ParcelPlanningAssessment } from "@/lib/planning/municipalityPlanningTypes";
import { buildPlanningInvestigationJob } from "@/lib/investigation/planningInvestigationJob";
import type {
  GuidedInvestigationStep,
  GuidedInvestigationStepId,
} from "@/lib/investigation/guidedJourney";
import type { DossierView } from "@/components/property/dossier/reportViews";
import { AddAddressStep } from "./AddAddressStep";
import { ConfirmPropertyStep } from "./ConfirmPropertyStep";
import { ExpertWorkspaceLauncher } from "./ExpertWorkspaceLauncher";
import { GuidedMarketEvidenceStep } from "./GuidedMarketEvidenceStep";
import { GuidedPropertyChecksStep } from "./GuidedPropertyChecksStep";
import { GuidedReportStep } from "./GuidedReportStep";
import { GuidedSgDiagramStep } from "./GuidedSgDiagramStep";
import { GuidedSitePotentialStep } from "./GuidedSitePotentialStep";
import { GuidedStrategyStep } from "./GuidedStrategyStep";
import { GuidedTitleStep } from "./GuidedTitleStep";
import { GuidedZoningStep } from "./GuidedZoningStep";
import { PlanningInvestigationPanel } from "./PlanningInvestigationPanel";
import { InvestigationProgress } from "./InvestigationProgress";
import { InvestigationStepNavigator } from "./InvestigationStepNavigator";
import { InvestigationStepShell } from "./InvestigationStepShell";

interface InvestigationJourneyProps {
  parcel: NormalizedOfficialParcel;
  userId: string | null;
  workspaceState: ErfWorkspaceState;
  plan: MasterInvestigationPlan;
  report: ReportViewModel;
  planningAssessment: ParcelPlanningAssessment;
  chosenScenario: ErfStrategyScenario | null;
  savedScenarioCount: number;
  acceptedBuildEnvelope: BuildEnvelopeResult | null;
  steps: GuidedInvestigationStep[];
  activeStep: GuidedInvestigationStep;
  mapSlot?: ReactNode;
  onConfirmIdentity: () => void;
  onFlagIdentityUncertain: () => void;
  onBackToMap: () => void;
  onSelectStep: (stepId: GuidedInvestigationStepId) => void;
  onSkipStep: (stepId: GuidedInvestigationStepId) => void;
  onOpenExpertWorkspace: (
    view?: DossierView,
    options?: { guidedReturnStepId?: "strategy" | "site-potential" },
  ) => void;
}

// Keep an optional municipal read within this buyer and parcel while moving between steps.
// The order review workspace uses its own controls and never mounts this check.
export function InvestigationJourney(props: InvestigationJourneyProps) {
  const { parcel, userId, workspaceState } = props;
  const code =
    workspaceState.identityStatus !== "uncertain" &&
    parcel.source === "csg" &&
    !parcel.rawProperties?.propertyatlas_test_geometry &&
    parcel.rawProperties?.propertyatlas_fallback !== "test"
      ? kougaCode(parcel.id, parcel.portion, parcel.erfNumber)
      : null;
  return (
    <BuyerJourneySteps key={JSON.stringify([userId, parcel.id, code])} {...props} code={code} />
  );
}

function BuyerJourneySteps({
  code,
  parcel,
  userId,
  workspaceState,
  plan,
  report,
  planningAssessment,
  chosenScenario,
  savedScenarioCount,
  acceptedBuildEnvelope,
  steps,
  activeStep,
  mapSlot,
  onConfirmIdentity,
  onFlagIdentityUncertain,
  onBackToMap,
  onSelectStep,
  onSkipStep,
  onOpenExpertWorkspace,
}: InvestigationJourneyProps & { code: string | null }) {
  const check = useKougaCheck([
    {
      code,
      title: "Erf " + (parcel.erfNumber ?? "details"),
      area: canonicalAreaM2(parcel.rawProperties) ?? null,
    },
  ]);
  const lead = code ? check.leads[code] : undefined;
  const planningInvestigationJob = buildPlanningInvestigationJob({
    property: {
      parcelId: parcel.id,
      erfNumber: parcel.erfNumber,
      portion: parcel.portion,
      lpi: parcel.lpi,
      parcelKey: parcel.parcelKey,
      municipality: parcel.municipality,
      province: parcel.province,
      suburbOrArea: parcel.suburbOrArea,
      town: parcel.town,
    },
    planningAssessment,
    evidencePack: report.evidencePack ?? null,
  });

  return (
    <div className="space-y-3">
      <InvestigationProgress steps={steps} />
      <InvestigationStepNavigator steps={steps} onSelectStep={onSelectStep} />
      <InvestigationStepShell
        step={activeStep}
        steps={steps}
        onSelectStep={onSelectStep}
        onSkipStep={onSkipStep}
        onOpenExpertWorkspace={onOpenExpertWorkspace}
      >
        {activeStep.id === "confirm-property" ? (
          <ConfirmPropertyStep
            parcel={parcel}
            workspaceState={workspaceState}
            mapSlot={
              <>
                {mapSlot}
                <KougaSection check={check} />
              </>
            }
            onConfirm={onConfirmIdentity}
            onFlagUncertain={onFlagIdentityUncertain}
            onBackToMap={onBackToMap}
          />
        ) : activeStep.id === "add-address" ? (
          <AddAddressStep
            municipalCheck={check}
            parcel={parcel}
            userId={userId}
            onContinue={() => onSelectStep("sg-diagram")}
          />
        ) : activeStep.id === "sg-diagram" ? (
          <GuidedSgDiagramStep
            parcel={parcel}
            userId={userId}
            onContinue={() => onSelectStep("title")}
          />
        ) : activeStep.id === "title" ? (
          <GuidedTitleStep
            parcel={parcel}
            onContinue={() => onSelectStep("zoning")}
            onOpenPaidReports={() => onOpenExpertWorkspace("reports")}
          />
        ) : activeStep.id === "zoning" ? (
          <div className="space-y-4">
            {lead ? (
              <p className="rounded-xl bg-teal-50 p-3 text-sm text-teal-950">
                {lead.zone ? (
                  <>
                    Kouga map suggestion · <b>{lead.zone}</b>.{" "}
                  </>
                ) : (
                  "Kouga did not give a clear zoning match. "
                )}
                Ask the municipality for written confirmation before relying on this for plans.
              </p>
            ) : (
              <KougaSection check={check} />
            )}
            <GuidedZoningStep parcel={parcel} onContinue={() => onSelectStep("property-checks")} />
            <details>
              <summary className="min-h-11 cursor-pointer text-sm font-semibold">
                Planning investigation details
              </summary>
              <PlanningInvestigationPanel job={planningInvestigationJob} />
            </details>
          </div>
        ) : activeStep.id === "property-checks" ? (
          <GuidedPropertyChecksStep parcel={parcel} onContinue={() => onSelectStep("market")} />
        ) : activeStep.id === "market" ? (
          <GuidedMarketEvidenceStep parcel={parcel} onContinue={() => onSelectStep("strategy")} />
        ) : activeStep.id === "strategy" ? (
          <GuidedStrategyStep
            chosenScenario={chosenScenario}
            savedScenarioCount={savedScenarioCount}
            onOpenStrategy={() =>
              onOpenExpertWorkspace("calculators", { guidedReturnStepId: "strategy" })
            }
            onContinue={() => onSelectStep("site-potential")}
          />
        ) : activeStep.id === "site-potential" ? (
          <GuidedSitePotentialStep
            workspaceState={workspaceState}
            acceptedBuildEnvelope={acceptedBuildEnvelope}
            stepSkipped={activeStep.skipped}
            onOpenSitePotential={() =>
              onOpenExpertWorkspace("site-potential", { guidedReturnStepId: "site-potential" })
            }
            onContinue={() => onSelectStep("report")}
          />
        ) : activeStep.id === "report" ? (
          <>
            {steps.some((s) => s.skipped) && (
              <section className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <h4 className="text-sm font-bold">Checks you skipped</h4>
                <p className="text-sm">
                  Pick a check to revisit it. You can still open the report with gaps.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {steps
                    .filter((s) => s.skipped)
                    .map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => onSelectStep(s.id)}
                        className="min-h-11 rounded-full border border-amber-300 bg-white px-3 text-sm font-semibold"
                      >
                        {s.label}
                      </button>
                    ))}
                </div>
              </section>
            )}
            <GuidedReportStep
              plan={plan}
              report={report}
              onOpenReport={() => onOpenExpertWorkspace("stoep-report")}
            />
          </>
        ) : null}
      </InvestigationStepShell>
      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-white/82 p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-[#0D1B2A]">
              Need the expert tools?
            </h3>
            <p className="mt-1 text-sm leading-6 text-[#0D1B2A]/62">
              Open documents, market evidence, calculations or the report directly.
            </p>
          </div>
          <ExpertWorkspaceLauncher onOpenExpertWorkspace={onOpenExpertWorkspace} />
        </div>
      </section>
    </div>
  );
}

export default InvestigationJourney;
