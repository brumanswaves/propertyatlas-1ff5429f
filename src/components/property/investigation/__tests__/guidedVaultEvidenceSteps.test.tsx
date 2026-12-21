import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuidedPropertyChecksStep } from "@/components/property/investigation/GuidedPropertyChecksStep";
import {
  GuidedSgDiagramStep,
  startSgDiagramPolling,
} from "@/components/property/investigation/GuidedSgDiagramStep";
import { GuidedTitleStep } from "@/components/property/investigation/GuidedTitleStep";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import { buildSgDocumentUrl } from "@/lib/research/sgDocument";
import type { ErfAsset } from "@/lib/workbench/erfFileVault";

const vaultFixture = vi.hoisted(() => ({
  assets: [] as ErfAsset[],
  error: null as string | null,
  refresh: vi.fn(),
  investigationOrderId: undefined as string | undefined,
}));

const extractionFixture = vi.hoisted(() => ({ extract: vi.fn() }));
const toastFixture = vi.hoisted(() => ({
  error: vi.fn(),
  message: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
}));

vi.mock("@/lib/workbench/useErfFileVault", () => ({
  dispatchErfFileVaultUpdated: vi.fn(),
  useErfFileVault: vi.fn(() => ({
    assets: vaultFixture.assets,
    investigationOrderId: vaultFixture.investigationOrderId,
    loading: false,
    error: vaultFixture.error,
    uploadState: null,
    migration: null,
    signedIn: true,
    refresh: vaultFixture.refresh,
    upload: vi.fn(),
    remove: vi.fn(),
    open: vi.fn(),
    migrateLocalAttachments: vi.fn(),
  })),
}));

vi.mock("@/lib/workbench/erfAssetExtraction", () => ({
  extractErfAsset: extractionFixture.extract,
}));

vi.mock("sonner", () => ({
  toast: toastFixture,
}));

function parcel(): NormalizedOfficialParcel {
  return {
    id: "parcel:test-fixture",
    source: "csg",
    sourceLabel: "Chief Surveyor-General",
    layer: "csg-parcels",
    erfNumber: 1021,
    portion: 0,
    lpi: "C03400140000102100000",
    parcelKey: "E108C034001400001021000000",
    objectId: 1021,
    municipality: "Kouga Local Municipality",
    province: "Eastern Cape",
    suburbOrArea: "Sea Vista",
    town: "St Francis Bay",
    coordinates: { lng: 24.82, lat: -34.16 },
    knownFields: [],
    missingFields: [],
    rawProperties: { SHAPE_Area: 713 },
  };
}

function asset(overrides: Partial<ErfAsset>): ErfAsset {
  return {
    id: "TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT",
    user_id: "user-1",
    parcel_id: "parcel:test-fixture",
    asset_category: "sg_diagram",
    asset_type: "sg_diagram",
    source_label: "Synthetic test fixture",
    storage_bucket: "erf-files",
    storage_path: "user-1/parcel:test-fixture/sg_diagram/test-fixture.pdf",
    original_file_name: "TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT.pdf",
    mime_type: "application/pdf",
    size_bytes: 2048,
    checksum_sha256: null,
    status: "uploaded_reference_only",
    metadata: {},
    local_migration_fingerprint: null,
    created_at: "2026-07-31T08:00:00.000Z",
    updated_at: "2026-07-31T08:00:00.000Z",
    ...overrides,
  };
}

describe("guided vault evidence steps", () => {
  beforeEach(() => {
    vaultFixture.assets = [];
    vaultFixture.error = null;
    vaultFixture.investigationOrderId = undefined;
    vaultFixture.refresh.mockReset();
    extractionFixture.extract.mockReset();
    toastFixture.error.mockReset();
    toastFixture.message.mockReset();
    toastFixture.success.mockReset();
    toastFixture.warning.mockReset();
    vi.useRealTimers();
  });

  it("TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT: readable parent General Plan supports the SG step without becoming a subject diagram", () => {
    vaultFixture.assets = [
      asset({
        metadata: {
          extractionStatus: "ready",
          identityMatchStatus: "parent_lineage_match",
          documentLineage: {
            parentErfNumber: "1496",
            generalPlanReference: "GP12252",
            lineage: "parent general plan",
          },
        },
      }),
    ];

    const html = renderToStaticMarkup(
      <GuidedSgDiagramStep parcel={parcel()} userId={null} onContinue={vi.fn()} />,
    );

    expect(html).toContain("Supporting cadastral evidence attached");
    expect(html).toContain("can support this step");
    expect(html).toContain("Continue to Check title");
    expect(html).not.toContain("Read diagram");
    expect(html).not.toContain("Retry reading");
    expect(html).not.toContain("Matched diagram ready");
  });

  it("uses the prepared official SG document search as the primary action and preserves Viewer/upload fallbacks", () => {
    const html = renderToStaticMarkup(
      <GuidedSgDiagramStep parcel={parcel()} userId={null} onContinue={vi.fn()} />,
    );
    const directUrl = buildSgDocumentUrl({
      lpi: "C03400140000102100000",
      parcelKey: "E108C034001400001021000000",
      erfNumber: 1021,
      portion: 0,
    }).url;

    expect(html).toContain("Find and attach the official SG / cadastral document");
    expect(html).toContain("We filled in the search.");
    expect(html).toContain("Erf 1021 · Portion 0");
    expect(html).toContain("LPI C03400140000102100000");
    expect(html).toContain("Copy plot ID");
    expect(html).toContain("Uploading alone does not verify a match or send the file to AI.");
    expect(html).toContain("Open official SG diagram search");
    expect(html).toContain(`href="${directUrl.replaceAll("&", "&amp;")}"`);
    expect(html).toContain("Upload SG diagram / General Plan");
    expect(html).toContain("Open CSG Property Viewer");
    expect(html).toContain("No diagram or too many results?");
    expect(html).toContain("Try 1map for SG diagrams.");
    expect(html).toContain("Third-party service. SG diagram access may require a paid 1map plan.");
    expect(html).toContain('href="https://www.1map.co.za/login"');
    expect(html).not.toContain("legacy CSG document archive");
  });

  it("fills missing components from a complete LPI or parcel key without losing the portion", () => {
    for (const input of [
      { lpi: "c03400140000102100007" },
      { parcelId: "csg:lpi:c03400140000102100007" },
      { parcelKey: "E108C034001400001021000070" },
      { regDivision: "C0340014", erfNumber: 1021, portion: 7 },
    ]) {
      const result = buildSgDocumentUrl(input);
      expect(result.shown).toBe(true);
      expect(result.url).toContain("Erf=00001021&Portion=00007&");
      expect(result.reference).toEqual({
        division: "C0340014",
        erf: "1021",
        portion: "7",
        lpi: "C03400140000102100007",
      });
    }
  });

  it.each([
    { lpi: "C03400140000102100007", portion: 0 },
    { lpi: "C03400140000102100007", parcelId: "csg:lpi:c03400140000102100000" },
    { lpi: "C03400140000102100007", erfNumber: 1022 },
    { lpi: "C03400140000102100007", parcelKey: "E108C034001400001021000000" },
    { lpi: "C03400140000102100007", regDivision: "C0340013" },
    { lpi: "C03400140000102100007", portion: "0/7" },
    { lpi: "C03400140000102100007", erfNumber: "102-1" },
    { lpi: "C034001400001021", erfNumber: 1021, portion: 0 },
    { regDivision: "C0340014", erfNumber: 1021 },
    { regDivision: "C0340014", erfNumber: -1021, portion: 0 },
    { minorRegion: "unrelatedC0340014text", erfNumber: 1021, portion: 0 },
    { lpi: "T03400140000102100007" },
  ])("does not guess a search or office for %o", (input) => {
    expect(buildSgDocumentUrl(input)).toMatchObject({ shown: false, url: "" });
  });

  it("offers to reuse a matched diagram only for this plot", () => {
    const html = () =>
      renderToStaticMarkup(
        <GuidedSgDiagramStep parcel={parcel()} userId="user-1" onContinue={vi.fn()} />,
      );
    const ready = asset({
      metadata: {
        extractionStatus: "ready",
        identityMatchStatus: "matched",
        aiProcessingAllowed: false,
      },
    });
    vaultFixture.assets = [ready];
    expect(html()).toContain("View saved diagram");
    expect(html()).toContain("AI processing is not permitted");
    vaultFixture.assets = [ready, { ...ready, id: "second-matched-diagram" }];
    expect(html()).not.toContain("View saved diagram");
    for (const other of [
      { ...ready, parcel_id: "unrelated" },
      {
        ...ready,
        metadata: { extractionStatus: "ready", identityMatchStatus: "parent_lineage_match" },
      },
      { ...ready, metadata: { extractionStatus: "ready", identityMatchStatus: "mismatch" } },
      asset({}),
    ]) {
      vaultFixture.assets = [other];
      expect(html()).not.toContain("View saved diagram");
    }
    expect(extractionFixture.extract).not.toHaveBeenCalled();
  });

  it("keeps the padded direct official SG URL stable", () => {
    expect(
      buildSgDocumentUrl({
        lpi: "C03400140000102100000",
        erfNumber: 1021,
        portion: 0,
      }),
    ).toMatchObject({
      shown: true,
      url: "https://csg.dlrrd.gov.za/esio/listdocument.jsp?office=SGCTN&Noffice=8&regDivision=C0340014&Erf=00001021&Portion=00000&FarmName=",
    });
  });

  it("uses the Viewer route without a broken direct CTA when parcel identifiers cannot build the official search", () => {
    const incompleteParcel = {
      ...parcel(),
      lpi: null,
      parcelKey: null,
      erfNumber: null,
      knownFields: [],
    };
    const html = renderToStaticMarkup(
      <GuidedSgDiagramStep parcel={incompleteParcel} userId={null} onContinue={vi.fn()} />,
    );

    expect(html).toContain("Open CSG Property Viewer");
    expect(html).toContain("Upload SG diagram / General Plan");
    expect(html).toContain(
      "Check the registration division, erf number and portion in the viewer.",
    );
    expect(html).not.toContain("Open official SG diagram search");
  });

  it("TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT: title documents use title wording instead of report wording", () => {
    vaultFixture.assets = [
      asset({
        asset_category: "title_deed",
        asset_type: "title_deed",
        metadata: {
          extractionStatus: "ready",
          identityMatchStatus: "matched",
          extractedClaims: [
            {
              domain: "ownership",
              key: "registeredOwner",
              label: "Registered owner",
              value: "Private owner",
              numericValue: null,
              unit: null,
              page: 1,
              quote: "Registered owner: Private owner",
              confidence: "medium",
            },
          ],
        },
      }),
    ];

    const html = renderToStaticMarkup(
      <GuidedTitleStep parcel={parcel()} onContinue={vi.fn()} onOpenPaidReports={vi.fn()} />,
    );

    expect(html).toContain("Readable title deed ready");
    expect(html).not.toContain("Report searchable");
  });

  it("assigned investigators obtain the included report without a second customer purchase", () => {
    vaultFixture.investigationOrderId = "synthetic-order";
    const html = renderToStaticMarkup(
      <GuidedTitleStep parcel={parcel()} onContinue={vi.fn()} onOpenPaidReports={vi.fn()} />,
    );
    expect(html).toContain("Obtain and review the included property report");
    expect(html).toContain("Included evidence, no second customer charge");
    expect(html).toContain("provider license permits");
    expect(html).not.toContain("Open Lightstone search");
    expect(html).not.toContain("Buy from WinDeed");
    expect(html).toContain("Upload paid report PDF");
    vaultFixture.investigationOrderId = undefined;
    const customer = renderToStaticMarkup(
      <GuidedTitleStep parcel={parcel()} onContinue={vi.fn()} onOpenPaidReports={vi.fn()} />,
    );
    expect(customer).toContain("Open Lightstone search");
    expect(customer).toContain("Erf 1021 · Portion 0 · Sea Vista, St Francis Bay");
    expect(customer).toContain('href="https://www.lightstoneproperty.co.za/content/avm_search.aspx?pr=1"');
    expect(customer).toContain("Upload paid report PDF");
  });

  it("TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT: user-confirmed readable paid evidence can continue without claiming an official match", () => {
    vaultFixture.assets = [
      asset({
        asset_category: "paid_report",
        asset_type: "paid_property_report",
        metadata: {
          extractionStatus: "partial",
          identityMatchStatus: "unverified",
          identityBinding: "user_confirmed",
          identityUserConfirmedParcelId: "parcel:test-fixture",
          extractedClaims: [],
        },
      }),
    ];

    const html = renderToStaticMarkup(
      <GuidedTitleStep parcel={parcel()} onContinue={vi.fn()} onOpenPaidReports={vi.fn()} />,
    );

    expect(html).toContain("Readable paid report attached");
    expect(html).toContain("Readable - attached by you");
    expect(html).toContain("Continue to Confirm zoning");
    expect(html).not.toContain("This is the correct property");
  });

  it("TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT: failed uncertain evidence cannot be confirmed as readable", () => {
    vaultFixture.assets = [
      asset({
        metadata: {
          extractionStatus: "failed",
          identityMatchStatus: "unverified",
          extractionError: "The document could not be read.",
        },
      }),
    ];

    const html = renderToStaticMarkup(
      <GuidedSgDiagramStep parcel={parcel()} userId={null} onContinue={vi.fn()} />,
    );

    expect(html).toContain("The document could not be read.");
    expect(html).not.toContain("read successfully - needs confirmation");
    expect(html).not.toContain("This is the correct property");
  });

  it("shows an honest long-running state for a TIFF background review without Retry", () => {
    vaultFixture.assets = [
      asset({
        original_file_name: "TEST FIXTURE - LARGE SG PLAN.tif",
        mime_type: "image/tiff",
        metadata: {
          extractionStatus: "processing",
          extractionProvider: "openai_code_interpreter",
          openaiResponseId: "resp-test-fixture",
        },
      }),
    ];

    const html = renderToStaticMarkup(
      <GuidedSgDiagramStep parcel={parcel()} userId={null} onContinue={vi.fn()} />,
    );

    expect(html).toContain("Reviewing survey plan...");
    expect(html).toContain("The original is saved and you can continue");
    expect(html).toContain("Automatic checks pause after 90 seconds");
    expect(html).toContain("This does not complete SG verification");
    expect(html).toContain("Check review");
    expect(html).not.toContain("Retry reading");
  });

  it.each(["not_started", "failed", "processing"])(
    "allows navigation after receipt without promoting %s evidence",
    (status) => {
      vaultFixture.assets = [
        asset({ metadata: { extractionStatus: status, aiProcessingAllowed: false } }),
      ];
      const html = renderToStaticMarkup(
        <GuidedSgDiagramStep parcel={parcel()} userId="user-1" onContinue={vi.fn()} />,
      );
      expect(html).toContain("File stored, SG evidence not yet verified");
      expect(html).toContain("AI processing is not permitted");
      expect(html).toMatch(/<button type="button" class="[^"]*">Continue to Check title<\/button>/);
      expect(html).not.toContain("SG diagram read and matched");
      expect(extractionFixture.extract).not.toHaveBeenCalled();
    },
  );

  it("stops automatic checks at the short observation deadline without a completion claim", async () => {
    vi.useFakeTimers();
    extractionFixture.extract.mockResolvedValue({ success: true, extractionStatus: "processing" });
    const stop = startSgDiagramPolling({
      assetId: "bounded",
      parcelId: "fixture",
      refreshVault: vaultFixture.refresh,
      extract: extractionFixture.extract,
    });
    await vi.advanceTimersByTimeAsync(600_000);
    expect(extractionFixture.extract).toHaveBeenCalledTimes(5);
    expect(toastFixture.success).not.toHaveBeenCalled();
    expect(toastFixture.error).not.toHaveBeenCalled();
    stop();
  });

  it("polls a processing TIFF after eight seconds, then waits twenty seconds between checks", async () => {
    vi.useFakeTimers();
    const dispatchUpdated = vi.fn();
    extractionFixture.extract
      .mockResolvedValueOnce({
        success: true,
        extractionStatus: "processing",
        identityMatchStatus: null,
        claimCount: 0,
        documentType: "sg_diagram",
        warning: null,
      })
      .mockResolvedValueOnce({
        success: true,
        extractionStatus: "ready",
        identityMatchStatus: "matched",
        claimCount: 2,
        documentType: "sg_diagram",
        warning: null,
      });
    const stop = startSgDiagramPolling({
      assetId: "processing-sg",
      parcelId: "parcel:test-fixture",
      refreshVault: vaultFixture.refresh,
      dispatchUpdated,
    });

    await vi.advanceTimersByTimeAsync(7_999);
    expect(extractionFixture.extract).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(extractionFixture.extract).toHaveBeenCalledTimes(1);
    expect(toastFixture.error).not.toHaveBeenCalled();
    expect(toastFixture.message).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(19_999);
    expect(extractionFixture.extract).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(extractionFixture.extract).toHaveBeenCalledTimes(2);
    expect(vaultFixture.refresh).toHaveBeenCalledTimes(1);
    expect(dispatchUpdated).toHaveBeenCalledWith("parcel:test-fixture");
    expect(toastFixture.success).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(extractionFixture.extract).toHaveBeenCalledTimes(2);
    stop();
  });

  it.each(["SERVER_UNAVAILABLE", "WORKER_LIMIT", null])(
    "retains a known processing TIFF and retries retrieval quietly after %s",
    async (code) => {
      vi.useFakeTimers();
      extractionFixture.extract.mockResolvedValue({
        success: false,
        code,
        requestOutcome: "unknown",
        error: "Document reading is temporarily unavailable.",
        extractionStatus: "processing",
      });
      const stop = startSgDiagramPolling({
        assetId: "processing-sg",
        parcelId: "parcel:test-fixture",
        refreshVault: vaultFixture.refresh,
      });

      await vi.advanceTimersByTimeAsync(8_000);
      expect(extractionFixture.extract).toHaveBeenCalledTimes(1);
      expect(toastFixture.error).not.toHaveBeenCalled();
      expect(toastFixture.message).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(extractionFixture.extract).toHaveBeenCalledTimes(2);
      stop();
    },
  );

  it("does not poll again after a definitive recorded server failure", async () => {
    vi.useFakeTimers();
    extractionFixture.extract.mockResolvedValue({
      success: false,
      code: "SERVER_UNAVAILABLE",
      requestOutcome: "definitive",
      error: "The review failed and its terminal status was saved.",
      extractionStatus: "failed",
    });
    const stop = startSgDiagramPolling({
      assetId: "terminal-sg",
      parcelId: "parcel:test-fixture",
      refreshVault: vaultFixture.refresh,
    });
    await vi.advanceTimersByTimeAsync(8_000);
    expect(vaultFixture.refresh).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(extractionFixture.extract).toHaveBeenCalledOnce();
    stop();
  });

  it("clears the scheduled TIFF poll when the mounted step unmounts", async () => {
    vi.useFakeTimers();
    const stop = startSgDiagramPolling({
      assetId: "processing-sg",
      parcelId: "parcel:test-fixture",
      refreshVault: vaultFixture.refresh,
    });

    stop();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(extractionFixture.extract).not.toHaveBeenCalled();
  });

  it("shows stored readable SG findings and preserves uncertain identity wording", () => {
    vaultFixture.assets = [
      asset({
        original_file_name: "readable-sg-test-fixture.pdf",
        metadata: {
          extractionStatus: "partial",
          identityMatchStatus: "unverified",
          extractionSummary: "The document shows a cadastral diagram reference.",
          extractedClaims: [
            {
              label: "General plan number",
              value: "GP12252",
              scope: "parent_plan",
              confidence: "medium",
            },
          ],
        },
      }),
    ];

    const html = renderToStaticMarkup(
      <GuidedSgDiagramStep parcel={parcel()} userId={null} onContinue={vi.fn()} />,
    );

    expect(html).toContain("What Easy Erf found");
    expect(html).toContain("The document shows a cadastral diagram reference.");
    expect(html).toContain(
      "Easy Erf read this document, but it has not been automatically bound to this erf.",
    );
    expect(html).toContain("parent context");
  });

  it("TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT: user-identified plans do not claim municipal approval", () => {
    vaultFixture.assets = [
      asset({
        asset_category: "architectural_plan",
        asset_type: "approved_building_plan",
        source_label: "User identified as approved municipal building plans",
        original_file_name: "approved-municipal-plans-test-fixture.pdf",
        metadata: { planApprovalStatus: "user_identified" },
      }),
    ];

    const html = renderToStaticMarkup(
      <GuidedPropertyChecksStep parcel={parcel()} onContinue={vi.fn()} />,
    );

    expect(html).toContain("User identified plan, approval not verified");
    expect(html).toContain("approval still unverified");
    expect(html).toContain("approved-plan warning remains open");
    expect(html).not.toContain("Municipal approval verified");
  });

  it("TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT: upload failure, retry and wrong-property states stay explicit", () => {
    vaultFixture.error = "TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT upload failed";
    vaultFixture.assets = [
      asset({
        id: "failed-survey",
        asset_category: "topography",
        asset_type: "topographical_survey",
        metadata: { extractionStatus: "failed", extractionError: "Could not read fixture." },
      }),
      asset({
        id: "wrong-survey",
        asset_category: "topography",
        asset_type: "topographical_survey",
        original_file_name: "wrong-property-test-fixture.pdf",
        metadata: { extractionStatus: "ready", identityMatchStatus: "mismatch" },
      }),
    ];

    const html = renderToStaticMarkup(
      <GuidedPropertyChecksStep parcel={parcel()} onContinue={vi.fn()} />,
    );

    expect(html).toContain("TEST FIXTURE - NOT A REAL PROPERTY DOCUMENT upload failed");
    expect(html).toContain("Retry reading");
    expect(html).toContain("different property");
    expect(html).toContain("not used for this erf");
  });
});
