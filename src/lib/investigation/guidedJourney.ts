import type { ErfWorkspaceState, InvestigationSnapshot } from "@/lib/workbench/erfWorkspaceState";
import type { InvestigationFacts } from "./guidedTaskRegistry";

export type GuidedInvestigationStepId =
  | "confirm-property"
  | "add-address"
  | "sg-diagram"
  | "title"
  | "zoning"
  | "property-checks"
  | "market"
  | "strategy"
  | "site-potential"
  | "report";

export type GuidedInvestigationStepStatus =
  | "complete"
  | "current"
  | "available"
  | "blocked"
  | "skipped";

export const GUIDED_IDENTITY_CONFIRMATION_SUCCESS_MESSAGE =
  "Identity confirmed. Next step: Add address.";

export interface GuidedInvestigationStepDefinition {
  id: GuidedInvestigationStepId;
  label: string;
  shortLabel: string;
  description: string;
  prerequisites: GuidedInvestigationStepId[];
  masterPlanRowIds: string[];
  relatedTaskIds: string[];
  canSkip: boolean;
  isApplicable: (facts: InvestigationFacts) => boolean;
  isComplete: (facts: InvestigationFacts) => boolean;
}

export interface GuidedInvestigationStep {
  definition: GuidedInvestigationStepDefinition;
  id: GuidedInvestigationStepId;
  index: number;
  label: string;
  shortLabel: string;
  description: string;
  status: GuidedInvestigationStepStatus;
  complete: boolean;
  skipped: boolean;
  applicable: boolean;
  current: boolean;
}

export const GUIDED_INVESTIGATION_STEPS: GuidedInvestigationStepDefinition[] = [
  {
    id: "confirm-property",
    label: "Confirm property",
    shortLabel: "Confirm",
    description:
      "Match the erf number, portion and location to the plot on the map. If anything looks wrong, go back to the map before continuing.",
    prerequisites: [],
    masterPlanRowIds: ["identity"],
    relatedTaskIds: ["confirm-property-identity"],
    canSkip: false,
    isApplicable: () => true,
    isComplete: (facts) => facts.identityConfirmed,
  },
  {
    id: "add-address",
    label: "Add address",
    shortLabel: "Address",
    description:
      "Check the street and entrance against a rates bill or the listing. Save a working address or skip if unsure. The official erf stays the same.",
    prerequisites: ["confirm-property"],
    masterPlanRowIds: ["identity"],
    relatedTaskIds: [],
    canSkip: true,
    isApplicable: () => true,
    isComplete: (facts) => facts.marketAddressSaved,
  },
  {
    id: "sg-diagram",
    label: "Add SG diagram",
    shortLabel: "SG",
    description:
      "Find the Surveyor-General (SG) diagram for this erf. Check the number and portion before adding it. Use the diagram to check the boundaries and size.",
    prerequisites: ["confirm-property"],
    masterPlanRowIds: ["sg-servitudes"],
    relatedTaskIds: ["add-sg-diagram"],
    canSkip: true,
    isApplicable: () => true,
    isComplete: (facts) => facts.sgDiagramSearchable,
  },
  {
    id: "title",
    label: "Check title",
    shortLabel: "Title",
    description:
      "Check the deed or a property report you have permission to use. Match the erf and portion first, then look for restrictions and rights of way.",
    prerequisites: ["confirm-property"],
    masterPlanRowIds: ["ownership", "sg-servitudes"],
    relatedTaskIds: ["add-lightstone-report"],
    canSkip: true,
    isApplicable: () => true,
    isComplete: (facts) => facts.titleDeedSearchable || facts.paidReportSearchable,
  },
  {
    id: "zoning",
    label: "Confirm zoning",
    shortLabel: "Zoning",
    description:
      "Zoning affects what you can build. Select the option that matches your municipal record. If none matches, continue without confirming.",
    prerequisites: ["confirm-property"],
    masterPlanRowIds: ["zoning"],
    relatedTaskIds: ["confirm-zoning"],
    canSkip: true,
    isApplicable: () => true,
    isComplete: (facts) => facts.zoningConfirmedByDocument || Boolean(facts.zoningUserConfirmed),
  },
  {
    id: "property-checks",
    label: "Property checks",
    shortLabel: "Checks",
    description:
      "Add site photos, approved plans or a survey if you have them. Record anything that needs checking on a visit.",
    prerequisites: ["confirm-property"],
    masterPlanRowIds: ["buildings-plans", "site-conditions"],
    relatedTaskIds: ["add-approved-plans"],
    canSkip: true,
    isApplicable: () => true,
    isComplete: (facts) =>
      facts.approvedPlansOnFile ||
      facts.usableTopographySurveyCount > 0 ||
      facts.sitePhotoCount + facts.existingHousePhotoCount > 0,
  },
  {
    id: "market",
    label: "Market evidence",
    shortLabel: "Market",
    description:
      "Save the listing for this plot or a similar property nearby. Keep asking prices separate from confirmed sale prices.",
    prerequisites: ["confirm-property"],
    masterPlanRowIds: ["market"],
    relatedTaskIds: ["add-comparable-listing"],
    canSkip: true,
    isApplicable: () => true,
    isComplete: (facts) => facts.marketEvidenceCount > 0,
  },
  {
    id: "strategy",
    label: "Strategy & Calculators",
    shortLabel: "Strategy",
    description:
      "Choose what you want to do with this plot. Enter your costs and save a scenario so you can review the assumptions later.",
    prerequisites: ["confirm-property"],
    masterPlanRowIds: ["strategy"],
    relatedTaskIds: ["choose-strategy"],
    canSkip: true,
    isApplicable: () => true,
    isComplete: (facts) => facts.hasChosenScenario || facts.scenarioCount > 0,
  },
  {
    id: "site-potential",
    label: "Site Potential",
    shortLabel: "Potential",
    description:
      "Check the plot boundaries and street side before reviewing where a building might fit. Confirm any plans with the municipality.",
    prerequisites: ["confirm-property"],
    masterPlanRowIds: ["site-potential"],
    relatedTaskIds: ["review-site-potential"],
    canSkip: true,
    isApplicable: () => true,
    isComplete: (facts) => facts.sitePotentialAccepted || facts.siteSkipped,
  },
  {
    id: "report",
    label: "Review report",
    shortLabel: "Report",
    description:
      "Open the report to see what you know and what still needs checking. You can return to any step and update the report.",
    prerequisites: ["confirm-property"],
    masterPlanRowIds: ["report"],
    relatedTaskIds: ["review-report"],
    canSkip: false,
    isApplicable: () => true,
    isComplete: (facts) => facts.reportStarted,
  },
] as const;

export function isGuidedInvestigationStepId(value: unknown): value is GuidedInvestigationStepId {
  return (
    typeof value === "string" &&
    GUIDED_INVESTIGATION_STEPS.some((definition) => definition.id === value)
  );
}

function skippedSet(snapshot: InvestigationSnapshot) {
  return new Set(snapshot.skippedStepIds.filter(isGuidedInvestigationStepId));
}

function completedStepIds(facts: InvestigationFacts, snapshot: InvestigationSnapshot) {
  const completed = new Set(
    GUIDED_INVESTIGATION_STEPS.filter((definition) => definition.isComplete(facts)).map(
      (definition) => definition.id,
    ),
  );
  // An optional workflow acknowledgement is not property evidence.
  if (snapshot.acknowledgedTaskIds.includes("property-checks")) completed.add("property-checks");
  return completed;
}

function prerequisitesMet(
  definition: GuidedInvestigationStepDefinition,
  completeIds: Set<GuidedInvestigationStepId>,
  skippedIds: Set<GuidedInvestigationStepId>,
) {
  return definition.prerequisites.every((id) => completeIds.has(id) || skippedIds.has(id));
}

// A locally completed check can otherwise advance the inferred step and unmount
// its save/error controls before the account confirms the write.
export function keepStepDuringSave(
  snapshot: InvestigationSnapshot,
  step: "zoning" | "property-checks",
) {
  return {
    ...snapshot,
    currentStepId: step,
    intentionallyVisitedStepIds: Array.from(
      new Set([...snapshot.intentionallyVisitedStepIds, step]),
    ),
  };
}

export function selectGuidedInvestigationStep(
  facts: InvestigationFacts,
  snapshot: InvestigationSnapshot,
): GuidedInvestigationStepId {
  const completeIds = completedStepIds(facts, snapshot);
  const skippedIds = skippedSet(snapshot);
  const currentStepId = isGuidedInvestigationStepId(snapshot.currentStepId)
    ? snapshot.currentStepId
    : null;
  const intentionallyVisited = new Set(
    snapshot.intentionallyVisitedStepIds.filter(isGuidedInvestigationStepId),
  );

  if (currentStepId && intentionallyVisited.has(currentStepId)) {
    const definition = GUIDED_INVESTIGATION_STEPS.find((step) => step.id === currentStepId);
    if (
      definition &&
      definition.isApplicable(facts) &&
      prerequisitesMet(definition, completeIds, skippedIds)
    ) {
      return currentStepId;
    }
  }

  const next = GUIDED_INVESTIGATION_STEPS.find(
    (definition) =>
      definition.isApplicable(facts) &&
      !completeIds.has(definition.id) &&
      !skippedIds.has(definition.id) &&
      prerequisitesMet(definition, completeIds, skippedIds),
  );

  return next?.id ?? "report";
}

export function buildGuidedInvestigationJourney(
  facts: InvestigationFacts,
  workspaceState: ErfWorkspaceState,
) {
  const snapshot = workspaceState.investigation;
  const currentStepId = selectGuidedInvestigationStep(facts, snapshot);
  const completeIds = completedStepIds(facts, snapshot);
  const skippedIds = skippedSet(snapshot);

  return GUIDED_INVESTIGATION_STEPS.map((definition, index): GuidedInvestigationStep => {
    const complete = completeIds.has(definition.id);
    // Site Potential can be deferred from the expert workspace too. That
    // satisfies navigation only and must never look like verified site work.
    const skipped =
      definition.id === "site-potential" && facts.siteSkipped && !facts.sitePotentialAccepted
        ? true
        : !complete && skippedIds.has(definition.id);
    const applicable = definition.isApplicable(facts);
    const available = applicable && prerequisitesMet(definition, completeIds, skippedIds);
    const current = definition.id === currentStepId;
    const status: GuidedInvestigationStepStatus = skipped
      ? "skipped"
      : complete
        ? "complete"
        : current
          ? "current"
          : available
            ? "available"
            : "blocked";

    return {
      definition,
      id: definition.id,
      index: index + 1,
      label: definition.label,
      shortLabel: definition.shortLabel,
      description:
        definition.id === "property-checks" && complete && !definition.isComplete(facts)
          ? "Done - Optional checks reviewed. Property evidence remains unverified."
          : definition.description,
      status,
      complete,
      skipped,
      applicable,
      current,
    };
  });
}
