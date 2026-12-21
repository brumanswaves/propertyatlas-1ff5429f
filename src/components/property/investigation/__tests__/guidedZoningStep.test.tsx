import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuidedZoningStep } from "../GuidedZoningStep";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import { InvestigationStepShell } from "@/components/property/investigation/InvestigationStepShell";
import {
  buildGuidedInvestigationJourney,
  keepStepDuringSave,
  selectGuidedInvestigationStep,
} from "@/lib/investigation/guidedJourney";
import type { InvestigationFacts } from "@/lib/investigation/guidedTaskRegistry";
import {
  findSupportingZoningClaim,
  isUsableSubjectZoningDocument,
  zoningClaimSupportsZone,
} from "@/lib/planning/zoningEvidence";
import type { ZoneDefinition } from "@/lib/planning/municipalityPlanningTypes";
import type { ErfAsset } from "@/lib/workbench/erfFileVault";
import { createEmptyErfWorkspaceState } from "@/lib/workbench/erfWorkspaceState";

const noop = vi.fn();
const vaultFixture = vi.hoisted(() => ({ assets: [] as ErfAsset[] }));
vi.mock("@/lib/auth/useAuth", () => ({ useAuth: () => ({ user: { id: "user-1" } }) }));
vi.mock("@/lib/investigation/sharedInvestigationContext", () => ({
  useSharedInvestigationScope: () => null,
}));
vi.mock("@/lib/workbench/useErfFileVault", () => ({
  dispatchErfFileVaultUpdated: vi.fn(),
  useErfFileVault: () => ({ assets: vaultFixture.assets, loading: false, signedIn: true }),
}));
const parcel: NormalizedOfficialParcel = {
  id: "parcel-1",
  source: "csg",
  sourceLabel: "CSG",
  municipality: "Kouga Local Municipality",
  knownFields: [],
  missingFields: [],
};
beforeEach(() => {
  vaultFixture.assets = [];
});

const zone: ZoneDefinition = {
  code: "RES1",
  name: "Residential Zone 1 (single residential)",
  municipality: "Kouga Local Municipality",
  permittedUses: ["Dwelling house"],
  consentUses: [],
  rules: [],
  sourceId: "kouga-land-use-scheme-2021",
  status: "manual_candidate",
  summary: "Single residential zoning.",
};

function asset(overrides: Partial<ErfAsset> = {}): ErfAsset {
  return {
    id: "zoning-1",
    user_id: "user-1",
    parcel_id: "parcel-1",
    asset_category: "zoning_document",
    asset_type: "zoning_certificate",
    source_label: "Municipal zoning certificate",
    storage_bucket: "erf-files",
    storage_path: "user-1/parcel-1/zoning_document/zoning-1/certificate.pdf",
    original_file_name: "zoning-certificate.pdf",
    mime_type: "application/pdf",
    size_bytes: 1024,
    checksum_sha256: null,
    status: "ready",
    metadata: {
      extractionStatus: "ready",
      identityMatchStatus: "matched",
      extractedClaims: [
        {
          domain: "planning",
          key: "zoning",
          label: "Zoning",
          value: "Residential Zone 1",
          numericValue: null,
          unit: null,
          page: 1,
          quote: "Zoning: Residential Zone 1",
          confidence: "high",
          interpretation: false,
          scope: "subject",
        },
      ],
    },
    local_migration_fingerprint: null,
    created_at: "2026-07-30T00:00:00.000Z",
    updated_at: "2026-07-30T00:00:00.000Z",
    ...overrides,
  };
}

function facts(overrides: Partial<InvestigationFacts> = {}): InvestigationFacts {
  return {
    parcelId: "parcel-1",
    identityConfirmed: true,
    identityUncertain: false,
    identityChecked: true,
    hasOfficialParcelKey: true,
    hasAreaEvidence: true,
    sgDiagramSearchable: true,
    sgDiagramParentLineageOnly: false,
    sgDiagramCount: 1,
    usableSubjectSgDiagramCount: 1,
    zoningConfirmedByDocument: false,
    zoningUserConfirmed: false,
    zoningRegistryPublished: true,
    zoningWorkingAssumption: false,
    approvedPlansOnFile: false,
    titleDeedSearchable: true,
    paidReportSearchable: false,
    paidReportCount: 0,
    marketEvidenceCount: 0,
    marketAddressSaved: true,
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

describe("guided zoning evidence gate", () => {
  it("presents zoning as deliberate cards with explicit confirmation authority", () => {
    const source = readFileSync(
      "src/components/property/investigation/GuidedZoningStep.tsx",
      "utf8",
    );

    expect(source).toContain('role="radiogroup"');
    expect(source).toContain('role="radio"');
    expect(source).toContain("min-h-[5.25rem]");
    expect(source).toContain("Working zoning confirmed");
    expect(source).toContain("Use this zoning and continue");
    expect(source).toContain("await flushSavedInvestigation");
    expect(source).not.toContain("onClick={onContinue}");
  });

  it("does not promote a municipal registry option into property-specific detection", () => {
    const html = renderToStaticMarkup(<GuidedZoningStep parcel={parcel} onContinue={noop} />);
    expect(html).toContain("No supported zoning match for this erf");
    expect(html).toContain("Choose zoning");
    expect(html).toContain("Not sure - continue without confirming");
    expect(html).not.toContain("Suggested zoning for this erf");
    expect(html).not.toContain("Use this zoning and continue");
  });

  it.each([
    ["Residential Zone 1", true],
    ["res1", true],
    ["Residential Zone 10", false],
    ["RES1 / Business", false],
  ] as const)("uses %s as a hint only and leaves a way out", (mappedZone, matches) => {
    const html = renderToStaticMarkup(
      <GuidedZoningStep parcel={parcel} mappedZone={mappedZone} onContinue={noop}>
        <details>Planning details</details>
      </GuidedZoningStep>,
    );
    expect(html.includes("Matches the map")).toBe(matches);
    expect(html).toContain('aria-checked="false"');
    expect(html).not.toContain("Use this zoning and continue");
    expect(html.indexOf("Not sure - continue without confirming")).toBeGreaterThan(
      html.indexOf("Planning details"),
    );
    expect(html).not.toContain("Attached zoning records");
  });

  it("offers only a readable matched subject zoning with its actual source", () => {
    vaultFixture.assets = [asset()];
    const html = renderToStaticMarkup(<GuidedZoningStep parcel={parcel} onContinue={noop} />);
    expect(html).toContain("Suggested zoning for this erf");
    expect(html).toContain("RES1");
    expect(html).toContain("Municipal zoning certificate");
    expect(html.indexOf("Use this zoning and continue")).toBeGreaterThan(
      html.indexOf("Attached zoning records"),
    );
    expect(html.indexOf("Use this zoning and continue")).toBeGreaterThan(
      html.indexOf('role="radio"'),
    );
    expect(html).toContain("Use this zoning and continue");
    expect(html).not.toContain("Municipally verified");
  });

  it.each(["wrong-parcel", "mismatch", "parent", "unreadable"])(
    "does not suggest %s evidence",
    (reason) => {
      const candidate = asset();
      if (reason === "wrong-parcel") candidate.parcel_id = "parcel-2";
      if (reason === "mismatch")
        candidate.metadata = { ...candidate.metadata, identityMatchStatus: "mismatch" };
      if (reason === "parent")
        candidate.metadata = { ...candidate.metadata, identityMatchStatus: "parent_lineage_match" };
      if (reason === "unreadable")
        candidate.metadata = { ...candidate.metadata, extractionStatus: "failed" };
      vaultFixture.assets = [candidate];
      const html = renderToStaticMarkup(<GuidedZoningStep parcel={parcel} onContinue={noop} />);
      expect(html).not.toContain("Suggested zoning for this erf");
      expect(html).not.toContain("Use this zoning and continue");
    },
  );

  it("matches common zoning wording to the selected registry zone", () => {
    expect(zoningClaimSupportsZone("Residential Zone 1", zone)).toBe(true);
    expect(zoningClaimSupportsZone("RES1", zone)).toBe(true);
    expect(zoningClaimSupportsZone("Business Zone 1", zone)).toBe(false);
  });

  it("requires readable, identity-matched evidence to call zoning document-backed", () => {
    const supporting = asset();
    expect(findSupportingZoningClaim(supporting, zone)?.value).toBe("Residential Zone 1");
    expect(isUsableSubjectZoningDocument(supporting, zone)).toBe(true);

    expect(
      isUsableSubjectZoningDocument(
        asset({ metadata: { ...supporting.metadata, identityMatchStatus: "mismatch" } }),
        zone,
      ),
    ).toBe(false);

    expect(
      isUsableSubjectZoningDocument(
        asset({
          metadata: {
            ...supporting.metadata,
            extractedClaims: [
              {
                domain: "planning",
                key: "zoning",
                label: "Zoning",
                value: "Business Zone 1",
                numericValue: null,
                unit: null,
                page: 1,
                quote: "Zoning: Business Zone 1",
                confidence: "high",
                interpretation: false,
                scope: "subject",
              },
            ],
          },
        }),
        zone,
      ),
    ).toBe(false);
  });

  it("requires a user-confirmed working zoning before Guided advances", () => {
    const workspace = createEmptyErfWorkspaceState();
    expect(selectGuidedInvestigationStep(facts(), workspace.investigation)).toBe("zoning");

    const selectedOnly = buildGuidedInvestigationJourney(
      facts({ zoningWorkingAssumption: true, zoningConfirmedByDocument: false }),
      workspace,
    );
    expect(selectedOnly.find((step) => step.id === "zoning")).toMatchObject({
      complete: false,
      status: "current",
    });

    const journey = buildGuidedInvestigationJourney(
      facts({ zoningUserConfirmed: true, zoningWorkingAssumption: false }),
      workspace,
    );
    expect(journey.find((step) => step.id === "zoning")).toMatchObject({
      complete: true,
      status: "complete",
    });
    expect(journey.find((step) => step.current)?.id).toBe("property-checks");
  });

  it("keeps an automatically reached step mounted while the user's choice is saving", () => {
    const workspace = createEmptyErfWorkspaceState();
    const confirmed = facts({ zoningUserConfirmed: true });
    const pending = keepStepDuringSave(workspace.investigation, "zoning");
    expect(selectGuidedInvestigationStep(confirmed, pending)).toBe("zoning");
    expect(selectGuidedInvestigationStep(confirmed, workspace.investigation)).toBe(
      "property-checks",
    );
    const checks = keepStepDuringSave(workspace.investigation, "property-checks");
    checks.acknowledgedTaskIds = ["property-checks"];
    expect(selectGuidedInvestigationStep(confirmed, checks)).toBe("property-checks");
  });

  it("also advances when the selected zoning is document-backed", () => {
    const workspace = createEmptyErfWorkspaceState();
    const journey = buildGuidedInvestigationJourney(
      facts({ zoningConfirmedByDocument: true, zoningWorkingAssumption: false }),
      workspace,
    );
    expect(journey.find((step) => step.id === "zoning")?.complete).toBe(true);
    expect(journey.find((step) => step.current)?.id).toBe("property-checks");
  });

  it("renders zoning as a live step with Back and Skip but no shared bypass Continue", () => {
    const workspace = createEmptyErfWorkspaceState();
    const steps = buildGuidedInvestigationJourney(facts(), workspace);
    const zoningStep = steps.find((step) => step.id === "zoning");
    if (!zoningStep) throw new Error("Expected zoning step");

    const html = renderToStaticMarkup(
      <InvestigationStepShell
        step={zoningStep}
        steps={steps}
        onSelectStep={noop}
        onSkipStep={noop}
        onOpenExpertWorkspace={noop}
      >
        <div>Guided zoning confirmation</div>
      </InvestigationStepShell>,
    );

    expect(html).toContain("Guided zoning confirmation");
    expect(html).toContain("Back");
    expect(html).toContain("Skip for now");
    expect(html).not.toContain("This guided action is coming in a later build phase.");
    expect(html).not.toContain(">Continue<");
  });
});
