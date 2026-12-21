import { LightstoneSearch } from "./LightstoneSearch";
import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  FileText,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import { GOVZA_DEEDS_GUIDANCE_URL } from "@/lib/external-urls";
import { dispatchErfFileVaultUpdated, useErfFileVault } from "@/lib/workbench/useErfFileVault";
import {
  buildErfAssetExpectedIdentityContext,
  type ErfAsset,
  type ErfAssetCategory,
} from "@/lib/workbench/erfFileVault";
import { extractErfAsset } from "@/lib/workbench/erfAssetExtraction";
import {
  erfAssetCanConfirmIdentity,
  erfAssetExtractedClaims,
  erfAssetExtractedIdentity,
  erfAssetExtractionLabel,
  erfAssetExtractionStatus,
  erfAssetHasSearchableExtraction,
  erfAssetIdentityMatchReason,
  erfAssetIdentityMatchStatus,
  erfAssetIdentityUserConfirmed,
  isExtractableErfAsset,
} from "@/lib/evidence/extractionMetadata";
import { cn } from "@/lib/utils";

interface GuidedTitleStepProps {
  parcel: NormalizedOfficialParcel;
  onContinue: () => void;
  onOpenPaidReports: () => void;
  onSkip?: () => void;
}

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString()} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function evidenceLabel(asset: ErfAsset) {
  return asset.asset_category === "paid_report" ? "Paid property report" : "Actual title deed";
}

function isUsableTitleEvidence(asset: ErfAsset) {
  return (
    (asset.asset_category === "title_deed" || asset.asset_category === "paid_report") &&
    asset.status !== "archived" &&
    asset.status !== "deleted" &&
    asset.status !== "failed" &&
    erfAssetIdentityMatchStatus(asset) !== "parent_lineage_match" &&
    erfAssetHasSearchableExtraction(asset)
  );
}

export function GuidedTitleStep({
  parcel,
  onContinue,
  onOpenPaidReports,
  onSkip,
}: GuidedTitleStepProps) {
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const reportInputRef = useRef<HTMLInputElement | null>(null);
  const vault = useErfFileVault(parcel.id, ["title_deed", "paid_report"]);
  const [readingAssetId, setReadingAssetId] = useState<string | null>(null);
  const [removingAssetId, setRemovingAssetId] = useState<string | null>(null);
  const [confirmingAssetId, setConfirmingAssetId] = useState<string | null>(null);

  const currentAssets = vault.assets.filter(
    (asset) =>
      asset.parcel_id === parcel.id && !["archived", "deleted", "failed"].includes(asset.status),
  );
  const usableEvidence = currentAssets.filter(
    (asset) => asset.parcel_id === parcel.id && isUsableTitleEvidence(asset),
  );
  const usableTitleDeeds = usableEvidence.filter((asset) => asset.asset_category === "title_deed");
  const usablePaidReports = usableEvidence.filter(
    (asset) => asset.asset_category === "paid_report",
  );
  const hasTitleDeed = usableTitleDeeds.length > 0;
  const hasPaidReport = usablePaidReports.length > 0;
  const canContinue = hasTitleDeed || hasPaidReport;

  const extractedClaims = useMemo(
    () =>
      usableEvidence
        .flatMap((asset) =>
          erfAssetExtractedClaims(asset).map((claim) => ({
            ...claim,
            assetId: asset.id,
            fileName: asset.original_file_name,
            evidenceType: evidenceLabel(asset),
          })),
        )
        .filter(
          (claim) =>
            claim.scope === "subject" &&
            (claim.domain === "deeds" ||
              claim.domain === "ownership" ||
              claim.domain === "transfers"),
        )
        .slice(0, 16),
    [usableEvidence],
  );

  async function readEvidence(asset: ErfAsset, retry = false) {
    if (!isExtractableErfAsset(asset)) {
      toast.error("This file type cannot be read automatically.");
      return;
    }

    setReadingAssetId(asset.id);
    try {
      const result = await extractErfAsset(asset.id, {
        expectedParcelId: parcel.id,
        retry,
        ...(vault.investigationOrderId ? { investigationOrderId: vault.investigationOrderId } : {}),
      });
      await vault.refresh();
      dispatchErfFileVaultUpdated(parcel.id);

      if (!result.success) {
        toast.error(result.error);
        return;
      }
      if (result.identityMatchStatus === "mismatch") {
        toast.error("This document describes a different property and was rejected.");
        return;
      }
      if (result.claimCount === 0) {
        toast.warning("The file was saved, but Easy Erf could not read usable deeds evidence yet.");
        return;
      }
      if (result.identityMatchStatus !== "matched") {
        toast.warning("The document was read, but its property identity still needs confirmation.");
        return;
      }

      toast.success(`${evidenceLabel(asset)} read and matched to this erf.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The document could not be read.");
    } finally {
      setReadingAssetId(null);
    }
  }

  async function uploadFiles(files: FileList | null, category: ErfAssetCategory) {
    const selectedFiles = Array.from(files ?? []);
    if (!selectedFiles.length) return;
    if (!vault.signedIn) {
      toast.error("Sign in to upload and securely store property documents.");
      return;
    }

    const uploadedAssets: ErfAsset[] = [];
    for (const file of selectedFiles) {
      if (
        category === "paid_report" &&
        file.type !== "application/pdf" &&
        !/\.pdf$/i.test(file.name)
      ) {
        toast.error(`${file.name} must be a PDF paid report.`);
        continue;
      }
      try {
        const result = await vault.upload({
          file,
          fileName: file.name,
          category,
          assetType: category === "paid_report" ? "paid_property_report" : "title_deed",
          sourceLabel:
            category === "paid_report"
              ? "User uploaded Lightstone or WinDeed property report"
              : "User uploaded actual title deed or deeds-office document",
          metadata: {
            source: "guided-title-step",
            evidenceType: category,
            expectedIdentityContext: buildErfAssetExpectedIdentityContext(parcel),
          },
        });
        if (!result.ok) {
          if (result.reason === "too_large") {
            toast.error(`${file.name} is larger than the 25 MB document limit.`);
          } else if (result.reason === "empty_file") {
            toast.error(`${file.name} is empty.`);
          } else {
            toast.error(`${file.name} is not a supported document file.`);
          }
          continue;
        }
        uploadedAssets.push(result.asset);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : `${file.name} could not be uploaded.`);
      }
    }

    if (!uploadedAssets.length) return;
    toast.success(
      uploadedAssets.length === 1
        ? `${evidenceLabel(uploadedAssets[0])} uploaded. Easy Erf is reading it now.`
        : `${uploadedAssets.length} documents uploaded. Easy Erf is reading them now.`,
    );
    for (const asset of uploadedAssets) await readEvidence(asset);
  }

  async function removeEvidence(asset: ErfAsset) {
    setRemovingAssetId(asset.id);
    try {
      await vault.remove(asset);
      toast.success(`${evidenceLabel(asset)} removed from this erf file.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The document could not be removed.");
    } finally {
      setRemovingAssetId(null);
    }
  }

  async function confirmEvidenceIdentity(asset: ErfAsset) {
    setConfirmingAssetId(asset.id);
    try {
      await vault.confirmIdentity(asset);
      toast.success(
        "Document attached as user-confirmed evidence. This is not official verification.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The document could not be confirmed.");
    } finally {
      setConfirmingAssetId(null);
    }
  }

  const statusText = hasTitleDeed
    ? "Readable title deed ready"
    : hasPaidReport
      ? "Readable paid report attached"
      : currentAssets.length
        ? "Document needs attention"
        : "No title evidence attached";

  return (
    <div className="space-y-4">
      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-[#F8FAFC] p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="text-sm font-semibold text-teal-800">Step 4 · Check title</div>
            <h4 className="mt-1 text-2xl font-semibold tracking-tight text-[#0D1B2A]">
              {vault.investigationOrderId
                ? "Obtain and review the included property report"
                : "Check who owns the plot and what limits its use"}
            </h4>
            <p className="mt-2 max-w-3xl text-base leading-6 text-[#0D1B2A]/66">
              Ask the seller for the title deed. Check for restrictions and servitudes, such as a
              neighbour’s right of way. Ask a conveyancer about unclear conditions.
              {!vault.investigationOrderId && !canContinue && " No purchase is required."}
            </p>
          </div>
          <span
            className={cn(
              "inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold",
              canContinue
                ? "bg-emerald-100 text-emerald-800"
                : currentAssets.length
                  ? "bg-amber-100 text-amber-800"
                  : "bg-slate-100 text-slate-700",
            )}
          >
            {canContinue ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : currentAssets.length ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {statusText}
          </span>
        </div>
        {onSkip && !canContinue && !vault.investigationOrderId && (
          <button
            type="button"
            onClick={onSkip}
            className="mt-2 min-h-12 text-left text-base font-semibold text-teal-800 underline underline-offset-4"
          >
            Leave title open and go to zoning →
          </button>
        )}
      </section>

      {vault.investigationOrderId ? (
        <section className="rounded-[1.25rem] border border-[#FF6A00]/18 bg-[#fff8ec] p-4">
          <h4 className="text-base font-semibold text-[#0D1B2A]">
            Included evidence, no second customer charge
          </h4>
          <p className="mt-2 text-sm leading-6 text-[#0D1B2A]/68">
            Obtain the included property-data report through the existing authorized provider
            process where coverage is available. Record the findings in this customer file. If
            unavailable, record the source checked, date, outcome and limitation for the reviewer.
          </p>
          <p className="mt-2 text-sm leading-5 text-[#0D1B2A]/62">
            Process or share the original only where the provider license permits. A provider report
            is not the certified title deed or municipal approval.
          </p>
        </section>
      ) : (
        <section className="rounded-2xl bg-[#102638] p-5 text-white sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="max-w-xl">
              <p className="text-sm font-semibold text-teal-200">
                Optional · Separate provider fee
              </p>
              <h4 className="mt-1 text-xl font-semibold">Need a property report?</h4>
              <p className="mt-2 text-base leading-6 text-slate-200">
                Compare providers for ownership, transfer history or nearby sales. Opening the list
                is free. If you buy a report, return here with the PDF.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPaidReports}
              className="inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-[#ff8739] px-5 py-3 text-base font-bold text-slate-950 hover:bg-orange-300 sm:w-auto"
            >
              Open Paid Reports <span aria-hidden="true">→</span>
            </button>
          </div>
          <details className="mt-3 border-t border-white/20 pt-1">
            <summary className="cursor-pointer py-3 text-sm font-semibold">
              Already know which provider to use?
            </summary>
            <p className="text-sm text-slate-200">
              Check the erf, portion, location and fee before ordering.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <LightstoneSearch parcel={parcel} />
              <a
                href="https://www.windeed.co.za/wpr/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#0D1B2A]/12 bg-white px-4 py-2 text-sm font-semibold text-[#0D1B2A]"
              >
                Buy from WinDeed <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <p className="mt-3 text-sm text-slate-200">
              You pay the provider directly. Easy Erf does not claim a referral relationship.
            </p>
          </details>
        </section>
      )}

      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-white p-4">
        <h4 className="text-xl font-semibold">Already have a document?</h4>
        <p className="mt-1 mb-4 text-base leading-6 text-slate-600">
          Choose one file type below. Only upload a document you have permission to store here.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[#0D1B2A]/8 bg-[#F8FAFC] p-4">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#0D1B2A]">
              <ShieldAlert className="h-4 w-4 text-[#FF6A00]" />
              Property report
            </div>
            <p className="mt-2 text-sm leading-5 text-[#0D1B2A]/62">
              If you uploaded it in Paid Reports, it’s already here. Check the results below.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!vault.signedIn}
                onClick={() => reportInputRef.current?.click()}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#0D1B2A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-55"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload paid report PDF
              </button>
            </div>
            <input
              ref={reportInputRef}
              type="file"
              multiple
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(event) => {
                void uploadFiles(event.currentTarget.files, "paid_report");
                event.currentTarget.value = "";
              }}
            />
          </div>

          <div className="rounded-xl border border-[#0D1B2A]/8 bg-[#F8FAFC] p-4">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#0D1B2A]">
              <FileSearch className="h-4 w-4 text-[#FF6A00]" />
              Add the actual title deed
            </div>
            <p className="mt-2 text-sm leading-5 text-[#0D1B2A]/62">
              Look for rights of way and other restrictions in the deed. A provider report may leave
              them out.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!vault.signedIn}
                onClick={() => titleInputRef.current?.click()}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#0D1B2A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-55"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload actual title deed
              </button>
              <a
                href={GOVZA_DEEDS_GUIDANCE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#0D1B2A]/12 bg-white px-4 py-2 text-sm font-semibold text-[#0D1B2A]"
              >
                Official deeds guidance
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <input
              ref={titleInputRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,application/pdf,image/png,image/jpeg,image/tiff"
              className="hidden"
              onChange={(event) => {
                void uploadFiles(event.currentTarget.files, "title_deed");
                event.currentTarget.value = "";
              }}
            />
          </div>
        </div>

        {!vault.signedIn ? (
          <p className="mt-3 rounded-xl border border-amber-300/45 bg-amber-50 px-3 py-2 text-sm leading-5 text-amber-950">
            Sign in before uploading. You can still open Paid Reports or official deeds guidance.
          </p>
        ) : null}
        {vault.uploadState ? (
          <p className="mt-3 rounded-xl border border-[#D9E6F2] bg-[#F7FBFF] px-3 py-2 text-sm text-[#0D1B2A]/66">
            Upload progress: {vault.uploadState.progress}% · {vault.uploadState.label}
          </p>
        ) : null}
        {vault.error ? (
          <p className="mt-3 rounded-xl border border-red-300/40 bg-red-50 px-3 py-2 text-sm text-red-900">
            {vault.error}
          </p>
        ) : null}
      </section>

      {hasPaidReport && !hasTitleDeed ? (
        <section className="rounded-[1.25rem] border border-amber-300/45 bg-amber-50 p-4">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
            <div>
              <h4 className="text-sm font-semibold text-amber-950">Paid report accepted</h4>
              <p className="mt-1 text-sm leading-5 text-amber-950/75">
                You can continue. Upload the actual title deed later to strengthen restrictions,
                servitudes and deed-condition evidence.
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-[#0D1B2A]">
              Attached title and report evidence
            </h4>
            <p className="mt-1 text-sm leading-5 text-[#0D1B2A]/60">
              Only readable files automatically matched to this erf or explicitly attached by you
              can complete the step.
            </p>
          </div>
          <span className="text-sm font-semibold text-[#64748B]">
            {currentAssets.length} file{currentAssets.length === 1 ? "" : "s"}
          </span>
        </div>

        {vault.loading ? (
          <div className="mt-4 inline-flex items-center gap-2 text-sm text-[#0D1B2A]/58">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking the Erf File Vault...
          </div>
        ) : currentAssets.length ? (
          <div className="mt-4 grid gap-3">
            {currentAssets.map((asset) => {
              const extractionStatus = erfAssetExtractionStatus(asset);
              const identityStatus = erfAssetIdentityMatchStatus(asset);
              const usable = asset.parcel_id === parcel.id && isUsableTitleEvidence(asset);
              const reading = readingAssetId === asset.id;
              const removing = removingAssetId === asset.id;
              const extractedIdentity = erfAssetExtractedIdentity(asset);
              const userConfirmed = erfAssetIdentityUserConfirmed(asset);
              const canConfirm = erfAssetCanConfirmIdentity(asset);
              const retry =
                extractionStatus === "failed" ||
                extractionStatus === "partial" ||
                extractionStatus === "unsupported" ||
                extractionStatus === "not_started" ||
                identityStatus === "unverified";

              return (
                <article
                  key={asset.id}
                  className={cn(
                    "rounded-xl border p-4",
                    usable
                      ? "border-emerald-300/50 bg-emerald-50"
                      : identityStatus === "mismatch"
                        ? "border-red-300/50 bg-red-50"
                        : "border-amber-300/45 bg-amber-50",
                  )}
                >
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0">
                      <div className="text-sm font-bold uppercase tracking-[0.12em] text-[#64748B]">
                        {evidenceLabel(asset)}
                      </div>
                      <div className="mt-1 break-words text-sm font-semibold text-[#0D1B2A]">
                        {asset.original_file_name}
                      </div>
                      <p className="mt-1 text-sm text-[#0D1B2A]/60">
                        {formatFileSize(asset.size_bytes)} · Uploaded {formatDate(asset.created_at)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-1 text-sm font-bold uppercase tracking-[0.1em]",
                            usable
                              ? "bg-emerald-600 text-white"
                              : identityStatus === "mismatch"
                                ? "bg-red-700 text-white"
                                : "bg-amber-200 text-amber-950",
                          )}
                        >
                          {reading
                            ? "Reading document"
                            : usable
                              ? userConfirmed
                                ? "Readable - attached by you"
                                : "Matched and readable"
                              : erfAssetExtractionLabel(asset)}
                        </span>
                        <span className="rounded-full bg-white/80 px-2.5 py-1 text-sm font-bold uppercase tracking-[0.1em] text-[#0D1B2A]/68">
                          Identity: {identityStatus ?? "not checked"}
                        </span>
                      </div>
                      {usable && identityStatus === "unverified" && userConfirmed ? (
                        <p className="mt-2 text-sm leading-5 text-amber-950">
                          User-supported evidence. Document identity has not been independently
                          matched. This does not certify ownership or legal rights.
                        </p>
                      ) : null}
                      {erfAssetIdentityMatchReason(asset) ? (
                        <p className="mt-2 text-sm leading-5 text-[#0D1B2A]/62">
                          {erfAssetIdentityMatchReason(asset)}
                        </p>
                      ) : null}
                      {canConfirm ? (
                        <div className="mt-3 rounded-lg border border-amber-300/55 bg-white/75 p-3 text-sm leading-5 text-amber-950">
                          <p className="font-semibold">
                            Read successfully - needs your confirmation
                          </p>
                          <p className="mt-1">
                            Detected identity: Erf {extractedIdentity?.erfNumber ?? "not stated"},
                            portion {extractedIdentity?.portionNumber ?? "not stated"},{" "}
                            {extractedIdentity?.streetAddress ??
                              extractedIdentity?.suburbOrTown ??
                              extractedIdentity?.municipality ??
                              "location not stated"}
                            .
                          </p>
                          <button
                            type="button"
                            disabled={confirmingAssetId === asset.id}
                            onClick={() => void confirmEvidenceIdentity(asset)}
                            className="mt-2 inline-flex min-h-9 items-center rounded-full bg-[#0D1B2A] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
                          >
                            Yes, this document is for or supports Erf{" "}
                            {parcel.erfNumber ?? "this erf"}
                          </button>
                          <p className="mt-1 text-sm">
                            Recorded as user-confirmed evidence, not official verification.
                          </p>
                        </div>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {isExtractableErfAsset(asset) && !usable && identityStatus !== "mismatch" ? (
                        <button
                          type="button"
                          disabled={reading}
                          onClick={() => void readEvidence(asset, retry)}
                          className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#0D1B2A]/12 bg-white px-3 py-2 text-sm font-semibold text-[#0D1B2A] disabled:opacity-60"
                        >
                          {reading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          {reading ? "Reading" : retry ? "Retry reading" : "Read document"}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void vault.open(asset)}
                        className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#0D1B2A]/12 bg-white px-3 py-2 text-sm font-semibold text-[#0D1B2A]"
                      >
                        Open file
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={removing}
                        onClick={() => void removeEvidence(asset)}
                        className="inline-flex min-h-12 items-center gap-2 rounded-full border border-red-300/50 bg-white px-3 py-2 text-sm font-semibold text-red-800 disabled:opacity-60"
                      >
                        {removing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Remove
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 text-sm text-[#0D1B2A]/58">
            No title or paid-report PDF is attached yet.
          </p>
        )}
      </section>

      {canContinue ? (
        <section className="rounded-[1.25rem] border border-emerald-300/45 bg-emerald-50 p-4">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <div>
              <h4 className="text-sm font-semibold text-emerald-950">Extracted deeds evidence</h4>
              <p className="mt-1 text-sm leading-5 text-emerald-950/70">
                Review each value against the original PDF. This is research support, not a legal
                opinion.
              </p>
            </div>
          </div>
          {extractedClaims.length ? (
            <dl className="mt-3 grid gap-2 md:grid-cols-2">
              {extractedClaims.map((claim, index) => (
                <div
                  key={`${claim.assetId}-${claim.domain}-${claim.key}-${claim.page ?? "na"}-${index}`}
                  className="rounded-xl border border-emerald-300/35 bg-white p-3"
                >
                  <dt className="text-sm font-bold uppercase tracking-[0.12em] text-emerald-800">
                    {claim.label}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#0D1B2A]">{claim.value}</dd>
                  <p className="mt-1 text-sm leading-4 text-[#0D1B2A]/58">
                    {claim.evidenceType} · {claim.fileName}
                    {claim.page ? ` · Page ${claim.page}` : ""} · {claim.confidence} confidence
                  </p>
                </div>
              ))}
            </dl>
          ) : null}
        </section>
      ) : null}

      {!canContinue && onSkip && !vault.investigationOrderId ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-teal-50 p-4">
          <p className="max-w-md text-base text-teal-950">
            Continue for free and return to this check later. The title stays open in your report.
          </p>
          <button
            type="button"
            onClick={onSkip}
            className="min-h-12 rounded-xl bg-teal-800 px-5 py-3 text-base font-semibold text-white"
          >
            Continue to zoning without a document
          </button>
        </div>
      ) : (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={!canContinue}
            onClick={onContinue}
            className="min-h-12 rounded-xl bg-teal-800 px-5 py-3 text-base font-semibold text-white disabled:opacity-50"
          >
            Continue to Confirm zoning
          </button>
        </div>
      )}
    </div>
  );
}

export default GuidedTitleStep;
