import { describe, expect, it } from "vitest";
import {
  buildGuidedInvestigationJourney,
  GUIDED_IDENTITY_CONFIRMATION_SUCCESS_MESSAGE,
  GUIDED_INVESTIGATION_STEPS,
  selectGuidedInvestigationStep,
  type GuidedInvestigationStepId,
} from "@/lib/investigation/guidedJourney";
import type { InvestigationFacts } from "@/lib/investigation/guidedTaskRegistry";
import { createEmptyErfWorkspaceState } from "@/lib/workbench/erfWorkspaceState";

function facts(overrides: Partial<InvestigationFacts> = {}): InvestigationFacts {
  return {
    parcelId: "parcel-1",
    identityConfirmed: false,
    identityUncertain: false,
    identityChecked: false,
    hasOfficialParcelKey: true,
    hasAreaEvidence: true,
    sgDiagramSearchable: false,
    sgDiagramParentLineageOnly: false,
    sgDiagramCount: 0,
    usableSubjectSgDiagramCount: 0,
    zoningConfirmedByDocument: false,
    zoningUserConfirmed: false,
    zoningRegistryPublished: false,
    zoningWorkingAssumption: false,
    approvedPlansOnFile: false,
    titleDeedSearchable: false,
    paidReportSearchable: false,
    paidReportCount: 0,
    marketEvidenceCount: 0,
    marketAddressSaved: false,
    scenarioCount: 0,
    hasChosenScenario: false,
    sitePotentialAccepted: false,
    usableTopographySurveyCount: 0,
    sitePhotoCount: 0,
    existingHousePhotoCount: 0,
    vendorAssignmentCount: 0,
    siteSkipped: false,
    reportStarted: false,
    ...overrides,
  };
}

it("completes optional Checks without manufacturing property evidence", () => {
  const evidence = facts({ identityConfirmed: true });
  const workspace = createEmptyErfWorkspaceState();
  workspace.investigation.acknowledgedTaskIds = ["property-checks"];
  const checks = buildGuidedInvestigationJourney(evidence, workspace).find(
    (step) => step.id === "property-checks",
  );
  expect(checks?.status).toBe("complete");
  expect(evidence.approvedPlansOnFile).toBe(false);
  expect(evidence.usableTopographySurveyCount).toBe(0);
  expect(evidence.sitePhotoCount).toBe(0);
  expect(evidence.existingHousePhotoCount).toBe(0);
});

function completedThroughPropertyChecks(overrides: Partial<InvestigationFacts> = {}) {
  return facts({
    identityConfirmed: true,
    identityChecked: true,
    marketAddressSaved: true,
    sgDiagramSearchable: true,
    titleDeedSearchable: true,
    zoningUserConfirmed: true,
    sitePhotoCount: 1,
    ...overrides,
  });
}

describe("guided investigation journey registry", () => {
  it("defines the approved ten-step order and skip rules", () => {
    expect(GUIDED_INVESTIGATION_STEPS.map((step) => step.id)).toEqual([
      "confirm-property",
      "add-address",
      "sg-diagram",
      "title",
      "zoning",
      "property-checks",
      "market",
      "strategy",
      "site-potential",
      "report",
    ]);
    expect(GUIDED_INVESTIGATION_STEPS.map((step) => step.label)).toEqual([
      "Confirm property",
      "Add address",
      "Add SG diagram",
      "Check title",
      "Confirm zoning",
      "Property checks",
      "Market evidence",
      "Strategy & Calculators",
      "Site Potential",
      "Review report",
    ]);
    expect(GUIDED_INVESTIGATION_STEPS).toHaveLength(10);
    expect(GUIDED_INVESTIGATION_STEPS.map((step) => step.canSkip)).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it("starts at confirm-property and advances to add-address after identity confirmation", () => {
    const workspace = createEmptyErfWorkspaceState();

    expect(selectGuidedInvestigationStep(facts(), workspace.investigation)).toBe(
      "confirm-property",
    );
    expect(
      selectGuidedInvestigationStep(
        facts({ identityConfirmed: true, identityChecked: true }),
        workspace.investigation,
      ),
    ).toBe("add-address");
  });

  it("marks Add address complete and advances to SG after an address is saved", () => {
    const workspace = createEmptyErfWorkspaceState();
    const journey = buildGuidedInvestigationJourney(
      facts({ identityConfirmed: true, identityChecked: true, marketAddressSaved: true }),
      workspace,
    );

    expect(journey.find((step) => step.id === "add-address")).toMatchObject({
      complete: true,
      status: "complete",
    });
    expect(journey.find((step) => step.current)?.id).toBe("sg-diagram");
  });

  it("marks SG complete only for searchable subject cadastral evidence", () => {
    const workspace = createEmptyErfWorkspaceState();
    const journey = buildGuidedInvestigationJourney(
      facts({
        identityConfirmed: true,
        identityChecked: true,
        marketAddressSaved: true,
        sgDiagramSearchable: true,
        sgDiagramCount: 1,
        usableSubjectSgDiagramCount: 1,
      }),
      workspace,
    );

    expect(journey.find((step) => step.id === "sg-diagram")).toMatchObject({
      complete: true,
      status: "complete",
    });
    expect(journey.find((step) => step.current)?.id).toBe("title");
  });

  it("accepts either a matched title deed or a matched paid report for Check title", () => {
    const workspace = createEmptyErfWorkspaceState();
    const shared = {
      identityConfirmed: true,
      identityChecked: true,
      marketAddressSaved: true,
      sgDiagramSearchable: true,
    };

    for (const evidence of [
      { titleDeedSearchable: true },
      { paidReportSearchable: true, paidReportCount: 1 },
    ]) {
      const journey = buildGuidedInvestigationJourney(facts({ ...shared, ...evidence }), workspace);
      expect(journey.find((step) => step.id === "title")).toMatchObject({
        complete: true,
        status: "complete",
      });
      expect(journey.find((step) => step.current)?.id).toBe("zoning");
    }
  });

  it("advances after a user confirms a working zoning without claiming document confirmation", () => {
    const workspace = createEmptyErfWorkspaceState();
    const journey = buildGuidedInvestigationJourney(
      facts({
        identityConfirmed: true,
        identityChecked: true,
        marketAddressSaved: true,
        sgDiagramSearchable: true,
        paidReportSearchable: true,
        zoningUserConfirmed: true,
        zoningConfirmedByDocument: false,
      }),
      workspace,
    );

    expect(journey.find((step) => step.id === "zoning")).toMatchObject({
      complete: true,
      status: "complete",
    });
    expect(journey.find((step) => step.current)?.id).toBe("property-checks");
  });

  it("places Market and Strategy before Site Potential", () => {
    const workspace = createEmptyErfWorkspaceState();
    expect(
      buildGuidedInvestigationJourney(completedThroughPropertyChecks(), workspace).find(
        (step) => step.current,
      )?.id,
    ).toBe("market");
    expect(
      buildGuidedInvestigationJourney(
        completedThroughPropertyChecks({ marketEvidenceCount: 1 }),
        workspace,
      ).find((step) => step.current)?.id,
    ).toBe("strategy");
    expect(
      buildGuidedInvestigationJourney(
        completedThroughPropertyChecks({ marketEvidenceCount: 1, scenarioCount: 1 }),
        workspace,
      ).find((step) => step.current)?.id,
    ).toBe("site-potential");
  });

  it("treats an explicitly skipped Site Potential step as complete for progression", () => {
    const workspace = createEmptyErfWorkspaceState();
    const journey = buildGuidedInvestigationJourney(
      completedThroughPropertyChecks({
        marketEvidenceCount: 1,
        scenarioCount: 1,
        siteSkipped: true,
      }),
      workspace,
    );

    expect(journey.find((step) => step.id === "site-potential")).toMatchObject({
      complete: true,
      skipped: true,
      status: "skipped",
    });
    expect(journey.find((step) => step.current)?.id).toBe("report");
  });

  it("completes Strategy from a saved or chosen scenario and permits an explicit skip", () => {
    const workspace = createEmptyErfWorkspaceState();
    const shared = completedThroughPropertyChecks({ marketEvidenceCount: 1 });
    expect(
      buildGuidedInvestigationJourney(shared, workspace).find((step) => step.current)?.id,
    ).toBe("strategy");
    expect(
      buildGuidedInvestigationJourney({ ...shared, hasChosenScenario: true }, workspace).find(
        (step) => step.current,
      )?.id,
    ).toBe("site-potential");
    workspace.investigation.skippedStepIds = ["strategy"];
    const skipped = buildGuidedInvestigationJourney(shared, workspace);
    expect(skipped.find((step) => step.id === "strategy")).toMatchObject({
      status: "skipped",
      complete: false,
    });
    expect(skipped.find((step) => step.current)?.id).toBe("site-potential");
  });

  it("uses Add address, not Market, as the identity confirmation next step", () => {
    expect(GUIDED_IDENTITY_CONFIRMATION_SUCCESS_MESSAGE).toContain("Add address");
    expect(GUIDED_IDENTITY_CONFIRMATION_SUCCESS_MESSAGE).not.toMatch(/\bmarket\b/i);
  });

  it("keeps skipped distinct from complete and recommends the next unskipped step", () => {
    const workspace = createEmptyErfWorkspaceState();
    workspace.investigation.skippedStepIds = ["add-address"];
    const journey = buildGuidedInvestigationJourney(
      facts({ identityConfirmed: true, identityChecked: true }),
      workspace,
    );

    expect(journey.find((step) => step.id === "add-address")).toMatchObject({
      skipped: true,
      complete: false,
      status: "skipped",
    });
    expect(journey.find((step) => step.current)?.id).toBe("sg-diagram");
  });

  it("respects intentional revisits without using the last expert tab as resume state", () => {
    const workspace = createEmptyErfWorkspaceState();
    workspace.investigation.currentStepId = "site-potential";
    workspace.investigation.intentionallyVisitedStepIds = ["site-potential"];
    workspace.investigation.expertWorkspaceOpen = true;
    workspace.investigation.lastExpertView = "calculators";

    expect(
      selectGuidedInvestigationStep(
        facts({ identityConfirmed: true, identityChecked: true }),
        workspace.investigation,
      ),
    ).toBe("site-potential");

    workspace.investigation.currentStepId = null;
    workspace.investigation.intentionallyVisitedStepIds = [];
    expect(
      selectGuidedInvestigationStep(
        facts({ identityConfirmed: true, identityChecked: true }),
        workspace.investigation,
      ),
    ).toBe("add-address");
  });

  it("allows backward navigation to a completed earlier step", () => {
    const workspace = createEmptyErfWorkspaceState();
    workspace.investigation.currentStepId = "confirm-property";
    workspace.investigation.intentionallyVisitedStepIds = ["confirm-property"];
    const confirmedFacts = facts({ identityConfirmed: true, identityChecked: true });

    expect(selectGuidedInvestigationStep(confirmedFacts, workspace.investigation)).toBe(
      "confirm-property",
    );

    const journey = buildGuidedInvestigationJourney(confirmedFacts, workspace);
    expect(journey.find((step) => step.id === "confirm-property")).toMatchObject({
      complete: true,
      current: true,
    });
    expect(journey.find((step) => step.id === "add-address")?.current).toBe(false);
  });

  it("only allows known step ids to drive the current step", () => {
    const workspace = createEmptyErfWorkspaceState();
    workspace.investigation.currentStepId = "research" as GuidedInvestigationStepId;
    workspace.investigation.intentionallyVisitedStepIds = ["research"];

    expect(selectGuidedInvestigationStep(facts(), workspace.investigation)).toBe(
      "confirm-property",
    );
  });
});
