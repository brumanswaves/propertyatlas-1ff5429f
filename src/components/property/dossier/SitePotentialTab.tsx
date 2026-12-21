import { DesignLink } from "@/components/property/sitePotential/DesignLink";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { CheckCircle2, FileWarning } from "lucide-react";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import { canonicalAreaM2 } from "@/lib/evidence/parcelArea";
import {
  findMunicipalityPlanningRegistry,
  findZone,
} from "@/lib/planning/municipalityPlanningRegistry";
import { buildParcelPlanningAssessment } from "@/lib/planning/parcelPlanningAssessment";
import { derivePlanningEvidenceSignals } from "@/lib/planning/planningEvidenceSignals";
import { readStoredPlanningZone } from "@/lib/planning/storedPlanningZone";
import { isUsableSubjectZoningDocument } from "@/lib/planning/zoningEvidence";
import type { BuildEnvelopeResult } from "@/lib/sitePotential/buildEnvelope";
import { VacantLandBuildEnvelope } from "@/components/property/sitePotential/VacantLandBuildEnvelope";
import { StreetSideBuildEnvelope } from "@/components/property/sitePotential/StreetSideBuildEnvelope";
import { useAuth } from "@/lib/auth/useAuth";
import { useErfFileVault } from "@/lib/workbench/useErfFileVault";
import { useSharedInvestigationScope } from "@/lib/investigation/sharedInvestigationContext";
import { flushSavedInvestigation } from "@/lib/workbench/savedInvestigationProjection";
import type { ErfWorkspaceState, SitePotentialSnapshot } from "@/lib/workbench/erfWorkspaceState";
import { useSharedParcelGeometry } from "@/lib/investigation/useSharedParcelGeometry";

export interface SitePotentialTabProps {
  parcel: NormalizedOfficialParcel;
  /** Official parcel exterior ring, used for the deterministic build envelope. */
  parcelRing?: Array<[number, number]> | null;
  recordedAreaM2?: number | null;
  workspaceState: ErfWorkspaceState;
  onUpdateSite: (patch: Partial<SitePotentialSnapshot>) => void;
  onExploreReport?: () => void;
  /** Lets the build-envelope next-best-action jump straight to another workbench tab. */
  onOpenTab?: (tab: string) => void;
  guidedReturn?: {
    onBack: () => void;
    onContinue: () => void;
  };
}

export function SitePotentialTab(props: SitePotentialTabProps) {
  const { user } = useAuth();
  const shared = useSharedInvestigationScope(props.parcel.id);
  const binding = shared
    ? `${user?.id}:${shared.snapshot.customerId}:${shared.snapshot.orderId}:${shared.snapshot.parcelId}`
    : null;
  return (
    <ScopedSitePotentialTab
      key={binding ?? `${user?.id}:${props.parcel.id}`}
      {...props}
      binding={binding}
    />
  );
}

function ScopedSitePotentialTab({
  parcel: savedParcel,
  parcelRing = null,
  recordedAreaM2 = null,
  workspaceState,
  onUpdateSite,
  onExploreReport,
  onOpenTab,
  guidedReturn,
  binding,
}: SitePotentialTabProps & { binding: string | null }) {
  const recovery = useSharedParcelGeometry(savedParcel, parcelRing, binding);
  const parcel = recovery.candidate?.normalizedParcel ?? savedParcel;
  const effectiveRing = recovery.candidate?.parcelRing ?? parcelRing;
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const shared = useSharedInvestigationScope(parcel.id);
  const isShared = Boolean(shared);
  const operationScope = useMemo(
    () => ({ active: true, parcelId: parcel.id, userId }),
    [parcel.id, userId],
  );
  useLayoutEffect(() => {
    operationScope.active = true;
    setSaving(false);
    setSaveError(null);
    setAcceptedEnvelope(false);
    return () => {
      operationScope.active = false;
    };
  }, [operationScope]);
  const vault = useErfFileVault(parcel.id);
  const [envelopeResult, setEnvelopeResult] = useState<BuildEnvelopeResult | null>(null);
  const [acceptedEnvelope, setAcceptedEnvelope] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const manualZoneCode = useMemo(
    () =>
      workspaceState.planning.zoneCode ??
      (isShared ? null : readStoredPlanningZone(parcel.id, userId)),
    [isShared, parcel.id, userId, workspaceState.planning.zoneCode],
  );

  const planningAssessment = useMemo(() => {
    const registry = findMunicipalityPlanningRegistry(parcel.municipality ?? null);
    const selectedZone = registry ? findZone(registry, manualZoneCode) : null;
    const documentZone = selectedZone
      ? (vault.assets.find((asset) => isUsableSubjectZoningDocument(asset, selectedZone)) ?? null)
      : null;
    const signals = derivePlanningEvidenceSignals(vault.assets, {
      zoningCertificateUploaded: Boolean(documentZone),
    });

    return buildParcelPlanningAssessment({
      parcelId: parcel.id,
      municipality: parcel.municipality ?? null,
      locationHints: [parcel.suburbOrArea, parcel.town, parcel.municipality, parcel.province],
      erfAreaM2: canonicalAreaM2(parcel.rawProperties),
      manualZoneCode,
      userConfirmedZoneCode: workspaceState.planning.userConfirmedZoneCode,
      documentZoneCode: documentZone && manualZoneCode ? manualZoneCode : null,
      documentZoneAssetId: documentZone?.id ?? null,
      observedZoneLabel:
        typeof parcel.rawProperties?.ZONING_DES === "string"
          ? parcel.rawProperties.ZONING_DES
          : typeof parcel.rawProperties?.ZONING === "string"
            ? parcel.rawProperties.ZONING
            : null,
      hasParcelPolygon: Boolean(parcel.rawProperties),
      hasStreetEdgeReference: false,
      evidence: signals,
    });
  }, [manualZoneCode, parcel, vault.assets, workspaceState.planning.userConfirmedZoneCode]);

  const documentRuleEvidence = planningAssessment.detection.method === "document_supported";

  const handleEnvelopeResult = useCallback((result: BuildEnvelopeResult) => {
    setEnvelopeResult(result);
  }, []);

  const identityLine = useMemo(() => {
    const erf = parcel.erfNumber != null ? `Erf ${parcel.erfNumber}` : "This erf";
    const area = parcel.suburbOrArea ?? parcel.town ?? parcel.municipality ?? null;
    return area ? `${erf} - ${area}` : erf;
  }, [parcel]);

  async function saveAndContinue(skip = false) {
    if (saving || (!skip && !acceptedEnvelope)) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (skip) {
        await onUpdateSite({ mode: "skipped", skipped: true, progressState: "skipped" });
      } else if (workspaceState.sitePotential.skipped) {
        await onUpdateSite({ mode: "vacant_land", skipped: false, progressState: "inputs_added" });
      }
      if (userId && !isShared) await flushSavedInvestigation(parcel.id, userId);
      if (operationScope.active) guidedReturn?.onContinue();
    } catch (failure) {
      if (operationScope.active)
        setSaveError(
          failure instanceof Error
            ? failure.message
            : "Your inputs are retained. Retry saving before continuing.",
        );
    } finally {
      if (operationScope.active) setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold text-teal-800">
            {guidedReturn && "Step 9 · "}Site Potential · {identityLine}
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">
            Where could a building potentially fit?
          </h2>
          <p className="mt-2 text-base leading-6 text-slate-700">
            Check the outline, mark the street sides and review the rules. The remaining space is
            your possible building area, called the envelope.
          </p>
        </div>
        <div className="max-w-md rounded-xl bg-slate-50 p-3 text-sm">
          <div className="flex items-center gap-2 font-semibold text-[#0D1B2A]">
            {acceptedEnvelope ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <FileWarning className="h-4 w-4 text-[#FF6A00]" />
            )}
            {acceptedEnvelope
              ? "Build envelope accepted"
              : "Confirm the site inputs and accept the envelope"}
          </div>
          <div className="mt-1 text-sm leading-5 text-[#64748B]">
            Check the zoning, deed and servitudes before planning a build. This estimate is not
            municipal approval.
          </div>
        </div>
      </header>

      <VacantLandBuildEnvelope
        parcelId={parcel.id}
        parcelLabel={parcel.erfNumber ? `Erf ${parcel.erfNumber}` : "this erf"}
        ring={effectiveRing}
        recoveredGeometry={recovery.candidate}
        geometryLoading={recovery.loading}
        recordedAreaM2={recordedAreaM2}
        zoneLabel={planningAssessment.zone?.name ?? null}
        assessment={planningAssessment}
        documentRuleEvidence={documentRuleEvidence}
        lpiCode={parcel.lpi ?? null}
        onOpenTab={onOpenTab}
        onResultChange={handleEnvelopeResult}
        onAcceptanceChange={setAcceptedEnvelope}
      />

      <StreetSideBuildEnvelope result={envelopeResult} />
      <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
        <summary className="cursor-pointer font-semibold">How to read the two views</summary>
        Compare the buildable envelope on the map and the same limits from the street side.
        <p>There are no AI house concepts, generated renders, or facade images in this check.</p>
      </details>
      {saveError ? (
        <p role="alert" className="text-sm text-red-700">
          {saveError}
        </p>
      ) : null}

      {guidedReturn ? (
        <section className="flex flex-col gap-3 rounded-[1.25rem] border border-[#0D1B2A]/10 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={guidedReturn.onBack}
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#0D1B2A]/15 bg-white px-4 py-2 text-sm font-semibold text-[#0D1B2A]"
          >
            Back to investigation
          </button>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void saveAndContinue(true)}
              disabled={saving}
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#0D1B2A]/15 bg-white px-4 py-2 text-sm font-semibold text-[#0D1B2A]"
            >
              Skip Site Potential
            </button>
            <button
              type="button"
              onClick={() => void saveAndContinue()}
              disabled={!acceptedEnvelope || saving}
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-teal-800 px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
            >
              {saving ? "Saving envelope..." : "Save this envelope and continue"}
            </button>
          </div>
        </section>
      ) : onExploreReport ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onExploreReport}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#0D1B2A] px-5 py-2 text-sm font-semibold text-white"
          >
            Review report
          </button>
        </div>
      ) : null}
      <DesignLink />
    </div>
  );
}

export default SitePotentialTab;
