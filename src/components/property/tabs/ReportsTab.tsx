import { LightstoneSearch, LIGHTSTONE_SEARCH } from "../investigation/LightstoneSearch";
import { useRef, useState } from "react";
import { ExternalLink, FileText, Loader2, ScanText, Trash2, Upload } from "lucide-react";
import { REPORT_CATALOG } from "@/lib/reports/catalog";
import { ComplianceNotice } from "@/components/common/ComplianceNotice";
import { SourceBadge } from "@/components/data/SourceBadge";
import { useAuth } from "@/lib/auth/useAuth";
import { supabase } from "@/integrations/supabase/client";
import type { SgDocumentResult } from "@/lib/research/sgDocument";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import { useErfFileVault } from "@/lib/workbench/useErfFileVault";
import { buildErfAssetExpectedIdentityContext, type ErfAsset } from "@/lib/workbench/erfFileVault";
import {
  erfAssetExtractionLabel,
  erfAssetExtractionStatus,
  erfAssetIdentityMatchReason,
  erfAssetIdentityMatchStatus,
  extractErfAsset,
} from "@/lib/workbench/erfAssetExtraction";
import {
  erfAssetExtractedIdentity,
  erfAssetIdentityUserConfirmed,
} from "@/lib/evidence/extractionMetadata";
import { toast } from "sonner";

type PaidReportProvider = "lightstone" | "windeed";

const PAID_REPORT_PURCHASE_URLS: Record<PaidReportProvider, string> = {
  lightstone: LIGHTSTONE_SEARCH,
  windeed: "https://www.windeed.co.za/wpr/",
};

export function ReportsTab({
  parcelId,
  summary,
  parcel,
}: {
  parcelId: string;
  summary: string;
  sgDoc?: SgDocumentResult;
  parcel?: NormalizedOfficialParcel;
}) {
  const { user } = useAuth();
  const reportVault = useErfFileVault(parcelId, ["paid_report"]);
  const [uploadErrors, setUploadErrors] = useState<Partial<Record<PaidReportProvider, string>>>({});
  const [readingAssetId, setReadingAssetId] = useState<string | null>(null);
  const [confirmingAssetId, setConfirmingAssetId] = useState<string | null>(null);
  const reportCatalog = REPORT_CATALOG.filter((report) => report.id !== "sg_diagram");

  async function recordOutboundPurchase(provider: PaidReportProvider, reportId: string) {
    if (user) {
      try {
        await supabase.from("report_orders").insert({
          user_id: user.id,
          parcel_id: parcelId,
          report_type: reportId,
          status: "outbound_purchase_click",
          status_enum: "pending",
          price_cents: 0,
          provider,
          provider_id: provider,
          payload: {
            outboundPurchaseUrl: PAID_REPORT_PURCHASE_URLS[provider],
            summary,
            createdAt: new Date().toISOString(),
          },
        });
      } catch {
        // Outbound measurement must never block access to the independent provider.
      }
    }
  }

  async function uploadPaidReport(provider: PaidReportProvider, file: File | null | undefined) {
    if (!file) return;
    if (!isPdfFile(file)) {
      const message = "Upload a PDF report file.";
      setUploadErrors((current) => ({ ...current, [provider]: message }));
      toast.error(message);
      return;
    }
    const existing = paidReportForProvider(reportVault.assets, provider);
    if (existing) await reportVault.remove(existing);
    const result = await reportVault
      .upload({
        file,
        fileName: file.name,
        category: "paid_report",
        assetType: `${provider}_report`,
        sourceLabel:
          provider === "lightstone"
            ? "User uploaded Lightstone report"
            : "User uploaded WinDeed report",
        status: "uploaded_reference_only",
        metadata: {
          provider,
          reportType: provider,
          uploadedFor: "paid_reports_tab",
          ...(parcel
            ? { expectedIdentityContext: buildErfAssetExpectedIdentityContext(parcel) }
            : {}),
        },
      })
      .catch((error: Error) => {
        setUploadErrors((current) => ({ ...current, [provider]: error.message }));
        return null;
      });
    if (!result) return;
    if (!result.ok) {
      const message =
        result.reason === "too_large"
          ? "PDF is too large for the Erf File Vault."
          : result.reason === "empty_file"
            ? "That PDF is empty."
            : "Upload a PDF report file.";
      setUploadErrors((current) => ({ ...current, [provider]: message }));
      toast.error(message);
      return;
    }
    setUploadErrors((current) => ({ ...current, [provider]: undefined }));
    toast.success(`${providerLabel(provider)} PDF uploaded. Reading it now.`);
    await readDocument(result.asset);
  }

  /**
   * Sends one uploaded report to the server-side reader so its contents become
   * quotable, searchable evidence instead of an opaque stored file.
   */
  async function readDocument(asset: ErfAsset, retry = false) {
    setReadingAssetId(asset.id);
    try {
      const outcome = await extractErfAsset(asset.id, { expectedParcelId: parcelId, retry });
      if (outcome.success) {
        if (outcome.claimCount > 0) {
          toast.success(`Read ${outcome.claimCount} values from ${asset.original_file_name}.`);
        } else {
          toast.warning(`No structured values were found in ${asset.original_file_name}.`);
        }
      } else {
        toast.error(outcome.error);
      }
    } finally {
      setReadingAssetId(null);
      await reportVault.refresh();
    }
  }

  async function removePaidReport(provider: PaidReportProvider) {
    const current = paidReportForProvider(reportVault.assets, provider);
    if (!current) return;
    await reportVault.remove(current);
    toast.success(`${providerLabel(provider)} PDF removed.`);
  }

  async function confirmPaidReportIdentity(asset: ErfAsset) {
    setConfirmingAssetId(asset.id);
    try {
      await reportVault.confirmIdentity(asset);
      toast.success(
        "Report attached as user-confirmed evidence. This is not official verification.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The report could not be confirmed.");
    } finally {
      setConfirmingAssetId(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#102638] p-5 text-white sm:p-7">
        <p className="text-sm font-semibold text-teal-200">Step 4 · Optional evidence</p>
        <h3 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Which question do you want to answer?
        </h3>
        <ol className="mt-5 grid gap-4 text-base leading-6 md:grid-cols-3">
          {[
            "Choose one provider below. You don’t need both reports.",
            "Check the erf, portion, location and price on the provider’s site before paying.",
            "Download the PDF there. If your licence allows it, upload it here and return to Check title.",
          ].map((instruction, index) => (
            <li key={instruction} className="flex items-start gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-teal-200 font-bold text-slate-900">
                {index + 1}
              </span>
              {instruction}
            </li>
          ))}
        </ol>
        <p className="mt-5 border-t border-white/20 pt-4 text-sm text-slate-200">
          Already have a PDF? Go straight to Upload PDF. You can also return to Step 4 and continue
          to zoning for free.
        </p>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {reportCatalog.map((r) => {
          const provider = reportProviderForCatalogId(r.id);
          if (!provider) return null;
          return (
            <article
              key={r.id}
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
            >
              <div className="flex items-center gap-2 text-base font-semibold text-teal-800">
                <FileText className="size-5" /> {r.name}
              </div>
              <h4 className="mt-3 text-xl font-semibold leading-7 text-slate-950">
                {provider === "lightstone"
                  ? "What have similar homes sold for?"
                  : "Who owns it and when did it change hands?"}
              </h4>
              <p className="mt-2 text-base leading-6 text-slate-600">
                {paidReportPurchaseDescription(provider)}
              </p>
              {provider === "lightstone" ? (
                <LightstoneSearch parcel={parcel} />
              ) : (
                <div className="mt-4">
                  <a
                    href={PAID_REPORT_PURCHASE_URLS[provider]}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => void recordOutboundPurchase(provider, r.id)}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#0D1B2A] px-4 py-2 text-sm font-semibold text-white"
                  >
                    Visit {providerLabel(provider)} <ExternalLink className="size-4" />
                  </a>
                  <p className="mt-2 text-sm text-slate-600">
                    Opens a new tab. The provider charges separately.
                  </p>
                </div>
              )}
              {provider && (
                <PaidReportUploadArea
                  provider={provider}
                  attachment={paidReportForProvider(reportVault.assets, provider) ?? null}
                  error={
                    uploadErrors[provider] ??
                    (reportVault.signedIn ? undefined : "Sign in to save PDFs to the cloud vault.")
                  }
                  uploading={Boolean(reportVault.uploadState)}
                  onUpload={uploadPaidReport}
                  onRemove={removePaidReport}
                  reading={
                    readingAssetId ===
                    (paidReportForProvider(reportVault.assets, provider)?.id ?? null)
                  }
                  onRead={(asset, retry) => void readDocument(asset, retry)}
                  confirming={
                    confirmingAssetId ===
                    (paidReportForProvider(reportVault.assets, provider)?.id ?? null)
                  }
                  onConfirmIdentity={(asset) => void confirmPaidReportIdentity(asset)}
                />
              )}
            </article>
          );
        })}
      </div>

      <p className="text-base leading-6 text-slate-700">
        Check that the document matches your erf before using any figures. For restrictions and
        servitudes, ask for the title deed and have a conveyancer check it.
      </p>

      <ComplianceNotice />
      <SourceBadge source="lightstone" />
    </div>
  );
}

function reportProviderForCatalogId(reportId: string): PaidReportProvider | null {
  if (reportId === "lightstone_property") return "lightstone";
  if (reportId === "windeed_property") return "windeed";
  return null;
}

function providerLabel(provider: PaidReportProvider) {
  return provider === "lightstone" ? "Lightstone" : "WinDeed";
}

function paidReportPurchaseDescription(provider: PaidReportProvider) {
  return provider === "lightstone"
    ? "Look for nearby sales and an estimated value. Compare the dates, sizes and locations with your plot."
    : "Look for registered owners, transfer dates, prices and bonds. Check what the report includes before ordering.";
}

function paidReportForProvider(assets: ErfAsset[], provider: PaidReportProvider) {
  return assets.find(
    (asset) =>
      asset.asset_category === "paid_report" &&
      (asset.metadata?.provider === provider || asset.asset_type === `${provider}_report`),
  );
}

function isPdfFile(file: File) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString()} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatUploadedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function PaidReportUploadArea({
  provider,
  attachment,
  error,
  uploading,
  onUpload,
  onRemove,
  reading,
  onRead,
  confirming,
  onConfirmIdentity,
}: {
  provider: PaidReportProvider;
  attachment: ErfAsset | null;
  error?: string;
  uploading?: boolean;
  onUpload: (provider: PaidReportProvider, file: File | null | undefined) => void;
  onRemove: (provider: PaidReportProvider) => void;
  reading?: boolean;
  onRead: (asset: ErfAsset, retry?: boolean) => void;
  confirming?: boolean;
  onConfirmIdentity: (asset: ErfAsset) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const label = providerLabel(provider);
  const extractedIdentity = attachment ? erfAssetExtractedIdentity(attachment) : null;
  return (
    <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-col gap-3">
        <div>
          <div className="text-sm font-bold uppercase tracking-[0.16em] text-[#B24A00]">
            {label} report upload
          </div>
          <p className="mt-1 text-sm leading-5 text-[#0D1B2A]/70">
            Upload only if the provider permits storage and processing. The file is saved with this
            erf. Review any extracted details against the original.
          </p>
        </div>
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#142941]"
        >
          <Upload className="h-3.5 w-3.5" />
          {uploading ? "Uploading" : attachment ? "Replace PDF" : "Upload PDF"}
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          void onUpload(provider, event.target.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      {attachment ? (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-emerald-500/20 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="font-semibold">{attachment.original_file_name}</div>
            <div className="mt-0.5 text-emerald-900/70">
              {formatFileSize(attachment.size_bytes)} - uploaded{" "}
              {formatUploadedAt(attachment.created_at)}
            </div>
            <div className="mt-0.5 text-emerald-900/70">
              {reading ? "Extracting report..." : erfAssetExtractionLabel(attachment)}
            </div>
            {!reading && erfAssetIdentityMatchStatus(attachment) === "mismatch" && (
              <div className="mt-0.5 font-medium text-[#9A3A1A]">
                {erfAssetIdentityMatchReason(attachment) ??
                  "Document identity does not match the selected parcel."}{" "}
                Replace it with the correct report for this erf.
              </div>
            )}
            {!reading &&
              erfAssetIdentityMatchStatus(attachment) === "unverified" &&
              !erfAssetIdentityUserConfirmed(attachment) && (
                <div className="mt-2 rounded-lg border border-amber-300/55 bg-white/80 p-2 text-amber-950">
                  <div className="font-semibold">Read successfully - needs your confirmation</div>
                  <div className="mt-1">
                    Detected: Erf {extractedIdentity?.erfNumber ?? "not stated"}, portion{" "}
                    {extractedIdentity?.portionNumber ?? "not stated"},{" "}
                    {extractedIdentity?.streetAddress ??
                      extractedIdentity?.suburbOrTown ??
                      extractedIdentity?.municipality ??
                      "location not stated"}
                    .
                  </div>
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => onConfirmIdentity(attachment)}
                    className="mt-2 inline-flex min-h-8 items-center rounded-full bg-[#0D1B2A] px-3 py-1 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    Yes, this report is for this erf
                  </button>
                  <div className="mt-1 text-sm">
                    This records user confirmation, not official verification.
                  </div>
                </div>
              )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={reading}
              onClick={() =>
                onRead(
                  attachment,
                  erfAssetExtractionStatus(attachment) === "failed" ||
                    erfAssetExtractionStatus(attachment) === "partial" ||
                    erfAssetIdentityMatchStatus(attachment) === "unverified",
                )
              }
              className="inline-flex min-h-9 items-center justify-center gap-1 rounded-full border border-emerald-700/20 bg-white px-3 py-1.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-60"
            >
              {reading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ScanText className="h-3.5 w-3.5" />
              )}
              {reading
                ? "Extracting"
                : erfAssetIdentityMatchStatus(attachment) === "mismatch"
                  ? "Wrong property report"
                  : erfAssetExtractionStatus(attachment) === "failed"
                    ? "Retry extraction"
                    : erfAssetExtractionStatus(attachment) === "ready"
                      ? "Report searchable"
                      : "Read document"}
            </button>
            <button
              type="button"
              onClick={() => void onRemove(provider)}
              className="inline-flex min-h-9 items-center justify-center gap-1 rounded-full border border-emerald-700/20 bg-white px-3 py-1.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-sm text-[#0D1B2A]/58">
          No {label} PDF uploaded yet. Uploads are stored in the cloud Erf File Vault for this erf.
        </p>
      )}
      {error && <p className="mt-2 text-sm font-medium text-[#9A3A1A]">{error}</p>}
    </div>
  );
}
