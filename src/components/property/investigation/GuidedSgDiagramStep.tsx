import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import { buildSgDocumentUrl } from "@/lib/research/sgDocument";
import { CSG_VIEWER_URL, ONEMAP_PROPERTYMAP_URL } from "@/lib/external-urls";
import { dispatchErfFileVaultUpdated, useErfFileVault } from "@/lib/workbench/useErfFileVault";
import { buildErfAssetExpectedIdentityContext, type ErfAsset } from "@/lib/workbench/erfFileVault";
import { extractErfAsset, type ExtractErfAssetResult } from "@/lib/workbench/erfAssetExtraction";
import {
  erfAssetCanConfirmIdentity,
  erfAssetExtractionLabel,
  erfAssetExtractionStatus,
  erfAssetExtractedClaims,
  erfAssetExtractedIdentity,
  erfAssetHasSearchableExtraction,
  erfAssetIdentityUserConfirmed,
  erfAssetIdentityMatchStatus,
  isExtractableErfAsset,
} from "@/lib/evidence/extractionMetadata";
import { isTiffExtractionMimeType } from "../../../../supabase/functions/_shared/erfExtractionMedia";
import { readErfWorkspaceState, updateErfWorkspaceState } from "@/lib/workbench/erfWorkspaceState";
import { cn } from "@/lib/utils";
import { SgFilePreview } from "./SgFilePreview";
import { requestSgReading, resolveSgReadingStatus } from "@/lib/workbench/sgReadingRequest";
import { validateErfAssetFile } from "@/lib/workbench/erfFileVault";

interface GuidedSgDiagramStepProps {
  parcel: NormalizedOfficialParcel;
  userId: string | null;
  onContinue: () => void;
}

function knownField(parcel: NormalizedOfficialParcel, pattern: RegExp) {
  return parcel.knownFields.find((field) => pattern.test(`${field.label} ${field.source}`))?.value;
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

function isUsableSubjectDiagram(asset: ErfAsset) {
  return erfAssetHasSearchableExtraction(asset);
}

function extractionSummary(asset: ErfAsset) {
  const value = asset.metadata.extractionSummary ?? asset.metadata.extraction_summary;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

interface SgDiagramPollingOptions {
  investigationOrderId?: string;
  assetId: string;
  parcelId: string;
  refreshVault: () => Promise<void> | void;
  extract?: (
    assetId: string,
    options: { expectedParcelId: string },
  ) => Promise<ExtractErfAssetResult>;
  dispatchUpdated?: (parcelId: string) => void;
}

/**
 * Schedules background TIFF checks for the same asset the mounted step observed.
 * The effect below owns its lifecycle; this small controller keeps each delayed
 * request, completion and cleanup path deterministic and testable.
 */
export function startSgDiagramPolling({
  investigationOrderId,
  assetId,
  parcelId,
  refreshVault,
  extract = extractErfAsset,
  dispatchUpdated = dispatchErfFileVaultUpdated,
}: SgDiagramPollingOptions) {
  let disposed = false;
  let inFlight = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const startedAt = Date.now();
  let delay = 8_000;

  const schedule = () => {
    if (disposed || Date.now() - startedAt >= 90_000) return;
    timer = setTimeout(() => void poll(), Math.min(delay, 90_000 - (Date.now() - startedAt)));
  };

  const poll = async () => {
    if (disposed || inFlight || Date.now() - startedAt >= 90_000) return;
    inFlight = true;
    try {
      const result = await extract(assetId, {
        expectedParcelId: parcelId,
        ...(investigationOrderId ? { investigationOrderId } : {}),
      });
      if (disposed) return;
      if (result.success && result.extractionStatus === "processing") {
        delay = 20_000;
        schedule();
        return;
      }

      await refreshVault();
      dispatchUpdated(parcelId);
      if (result.success) {
        toast.success(
          result.identityMatchStatus === "mismatch"
            ? "The diagram review completed, but it was not accepted for this erf."
            : "The SG diagram review completed. Check the findings below.",
        );
      } else if (
        result.requestOutcome !== "definitive" &&
        (result.requestOutcome === "unknown" ||
          result.code === "SERVER_UNAVAILABLE" ||
          result.code === "REVIEW_STATUS_UNKNOWN")
      ) {
        delay = 20_000;
        schedule();
      } else {
        toast.error(result.error);
      }
    } catch {
      if (!disposed) toast.error("The SG diagram review could not be checked yet.");
    } finally {
      inFlight = false;
    }
  };

  schedule();
  return () => {
    disposed = true;
    if (timer !== null) clearTimeout(timer);
  };
}

export function GuidedSgDiagramStep({ parcel, userId, onContinue }: GuidedSgDiagramStepProps) {
  return (
    <ScopedSgDiagramStep
      key={`${userId}:${parcel.id}`}
      parcel={parcel}
      userId={userId}
      onContinue={onContinue}
    />
  );
}

function readingRevision(asset: ErfAsset) {
  const metadata = asset.metadata;
  return JSON.stringify([
    erfAssetExtractionStatus(asset),
    metadata.extractionStartedAt,
    metadata.extractedAt,
    metadata.openaiResponseId,
    metadata.openaiBackgroundStartedAt,
  ]);
}

function ScopedSgDiagramStep({ parcel, userId, onContinue }: GuidedSgDiagramStepProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const vault = useErfFileVault(parcel.id, ["sg_diagram"]);
  const { refresh: refreshVault, signedIn } = vault;
  const [readingAssetId, setReadingAssetId] = useState<string | null>(null);
  const [removingAssetId, setRemovingAssetId] = useState<string | null>(null);
  const [confirmingAssetId, setConfirmingAssetId] = useState<string | null>(null);
  const [expandedFindings, setExpandedFindings] = useState<Set<string>>(() => new Set());
  const [localFiles, setLocalFiles] = useState<Record<string, File>>({});
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);
  const [processingConsent, setProcessingConsent] = useState(false);
  const [unknownRequests, setUnknownRequests] = useState<Set<string>>(() => new Set());
  const [dropped, setDropped] = useState<File | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [uploading, setUploading] = useState(false);
  const uploadLock = useRef(false);
  const receivedHashes = useRef(new Set<string>());
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const sgDocument = useMemo(
    () =>
      buildSgDocumentUrl({
        parcelId: parcel.id,
        lpi: parcel.lpi,
        parcelKey: parcel.parcelKey,
        erfNumber: parcel.erfNumber,
        portion: parcel.portion,
        province: parcel.province,
        majorRegion: knownField(parcel, /major region|town/i) ?? parcel.town,
        minorRegion:
          knownField(parcel, /minor region|registration division|township/i) ?? parcel.suburbOrArea,
      }),
    [parcel],
  );

  const reference = sgDocument.reference;
  const matches = vault.assets.filter(
    (asset) =>
      asset.parcel_id === parcel.id &&
      isUsableSubjectDiagram(asset) &&
      erfAssetIdentityMatchStatus(asset) === "matched",
  );
  const savedDiagram = matches.length === 1 ? matches[0] : undefined;
  const attachedRef = useRef<HTMLElement | null>(null);
  const usableDiagrams = vault.assets.filter(isUsableSubjectDiagram);
  const canContinue = usableDiagrams.length > 0;
  const hasMatchedDiagram = usableDiagrams.some(
    (asset) => erfAssetIdentityMatchStatus(asset) === "matched",
  );
  const hasUserConfirmedDiagram = usableDiagrams.some(
    (asset) =>
      erfAssetIdentityMatchStatus(asset) === "unverified" && erfAssetIdentityUserConfirmed(asset),
  );
  const hasParentPlanEvidence = usableDiagrams.some(
    (asset) => erfAssetIdentityMatchStatus(asset) === "parent_lineage_match",
  );

  const processingAssetId =
    vault.assets.find(
      (asset) =>
        erfAssetExtractionStatus(asset) === "processing" &&
        isTiffExtractionMimeType(asset.mime_type) &&
        typeof asset.metadata.openaiResponseId === "string" &&
        Boolean(asset.metadata.openaiResponseId) &&
        asset.metadata.aiProcessingAllowed !== false,
    )?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    const settled = vault.assets.filter((asset) =>
      resolveSgReadingStatus(
        userId,
        asset.id,
        { expectedParcelId: parcel.id, investigationOrderId: vault.investigationOrderId },
        erfAssetExtractionStatus(asset),
        readingRevision(asset),
      ),
    );
    setUnknownRequests((current) => {
      if (!settled.some((asset) => current.has(asset.id))) return current;
      const next = new Set(current);
      for (const asset of settled) next.delete(asset.id);
      return next;
    });
  }, [vault.assets, parcel.id, userId, vault.investigationOrderId]);

  useEffect(() => {
    if (!signedIn || !userId || !processingAssetId) return;
    return startSgDiagramPolling({
      assetId: processingAssetId,
      parcelId: parcel.id,
      refreshVault,
      investigationOrderId: vault.investigationOrderId,
      extract: (assetId, options) =>
        requestSgReading(userId, assetId, options, undefined, "", true),
    });
  }, [parcel.id, processingAssetId, refreshVault, signedIn, userId, vault.investigationOrderId]);

  function syncAttachmentCount(count: number) {
    if (vault.investigationOrderId) return;
    updateErfWorkspaceState(
      parcel.id,
      {
        sgDiagramAttachmentCount: count,
        dirty: true,
      },
      undefined,
      userId,
    );
  }

  function continueToTitle() {
    if (uploadLock.current || dropped || !vault.assets.length) return;
    // Continuing with a receipt leaves SG verification open. Otherwise skipping
    // title recomputes the first outstanding task and loops back to the upload.
    if (!vault.investigationOrderId && userId && !hasMatchedDiagram && !hasUserConfirmedDiagram) {
      try {
        const { investigation } = readErfWorkspaceState(parcel.id, undefined, userId);
        if (!investigation.skippedStepIds.includes("sg-diagram")) {
          updateErfWorkspaceState(
            parcel.id,
            {
              investigation: {
                ...investigation,
                skippedStepIds: [...investigation.skippedStepIds, "sg-diagram"],
              },
              dirty: true,
            },
            undefined,
            userId,
          );
        }
      } catch {
        toast.error(
          "Could not save your place on this device. Your uploaded file is still stored.",
        );
        return;
      }
    }
    onContinue();
  }

  async function readDiagram(asset: ErfAsset, retry = false) {
    const checking = erfAssetExtractionStatus(asset) === "processing";
    if (!userId || readingAssetId) return;
    if (unknownRequests.has(asset.id)) {
      await vault.refresh();
      return;
    }
    if (asset.metadata.aiProcessingAllowed === false || (!checking && !processingConsent)) return;
    if (!isExtractableErfAsset(asset)) {
      toast.error(
        "This file type cannot be read. Upload a PDF, PNG, JPG, JPEG, TIF, or TIFF file.",
      );
      return;
    }

    setReadingAssetId(asset.id);
    try {
      const result = await requestSgReading(
        userId,
        asset.id,
        {
          expectedParcelId: parcel.id,
          retry,
          ...(vault.investigationOrderId
            ? { investigationOrderId: vault.investigationOrderId }
            : {}),
        },
        undefined,
        readingRevision(asset),
        checking &&
          typeof asset.metadata.openaiResponseId === "string" &&
          Boolean(asset.metadata.openaiResponseId),
      );
      if (!active.current) return;
      if (!result.success && result.code === "REVIEW_STATUS_UNKNOWN") {
        setUnknownRequests((current) => new Set(current).add(asset.id));
        toast.warning(result.error);
        return;
      }
      await vault.refresh();
      dispatchErfFileVaultUpdated(parcel.id);

      if (!result.success) {
        toast.error(result.error);
        return;
      }
      if (result.extractionStatus === "processing") {
        toast.message(
          "The server acknowledged this review. Your original is saved; you can continue while interpretation is pending.",
        );
        return;
      }
      if (result.identityMatchStatus === "mismatch") {
        toast.error(
          "This diagram appears to describe a different property. It was not accepted for this erf.",
        );
        return;
      }
      if (result.claimCount === 0) {
        toast.warning(
          "The file was saved, but Easy Erf could not read usable diagram details yet.",
        );
        return;
      }
      const userBoundToThisErf = erfAssetIdentityUserConfirmed(asset);
      if (result.identityMatchStatus !== "matched" && !userBoundToThisErf) {
        toast.warning(
          "The diagram was read, but its identity still needs confirmation before this step is complete.",
        );
        return;
      }

      toast.success(
        result.identityMatchStatus === "matched"
          ? "SG diagram read and matched to this erf. You can continue to Check title."
          : "SG diagram read for this erf. The findings are ready to use as user-supplied evidence.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The SG diagram could not be read.");
    } finally {
      if (active.current) setReadingAssetId(null);
    }
  }

  async function uploadFiles(files: FileList | File[] | null) {
    const selectedFiles = Array.from(files ?? []);
    if (!selectedFiles.length || uploadLock.current) return;
    if (!vault.signedIn) {
      toast.error("Sign in to upload and securely store SG diagrams in the Erf File Vault.");
      return;
    }

    setDropped(null);
    uploadLock.current = true;
    setUploading(true);
    let uploadedCount = 0;
    for (const file of selectedFiles) {
      if (!active.current) break;
      try {
        const validation = validateErfAssetFile(file, "sg_diagram", file.name);
        if (!validation.ok) {
          toast.error(`${file.name}: ${validation.reason}`);
          continue;
        }
        const bytes = await file.arrayBuffer();
        const hash = Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
          (byte) => byte.toString(16).padStart(2, "0"),
        ).join("");
        if (!active.current) break;
        const existing = vault.assets.find(
          (asset) => asset.checksum_sha256 === hash || asset.metadata.sgReceiptSha256 === hash,
        );
        if (existing || receivedHashes.current.has(hash)) {
          toast.message(
            "This file is already attached to this erf. No duplicate upload or reading was started.",
          );
          if (existing) {
            setLocalFiles((current) => ({ ...current, [existing.id]: file }));
            setPreviewAssetId(existing.id);
          }
          continue;
        }
        const result = await vault.upload({
          file,
          fileName: file.name,
          category: "sg_diagram",
          assetType: "sg_diagram",
          sourceLabel: "User uploaded SG diagram",
          metadata: {
            source: "guided-sg-diagram-step",
            expectedIdentityContext: buildErfAssetExpectedIdentityContext(parcel),
            sgReceiptSha256: hash,
          },
        });
        if (!result.ok) {
          if (result.reason === "too_large") {
            toast.error(`${file.name} is larger than the 25 MB diagram limit.`);
          } else if (result.reason === "empty_file") {
            toast.error(`${file.name} is empty.`);
          } else {
            toast.error(`${file.name} is not a supported diagram file.`);
          }
          continue;
        }
        if (!active.current) break;
        receivedHashes.current.add(hash);
        if (result.asset) {
          const id = result.asset.id;
          setLocalFiles((current) => ({ ...current, [id]: file }));
          setPreviewAssetId(id);
        }
        uploadedCount += 1;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : `${file.name} could not be uploaded.`);
      }
    }

    uploadLock.current = false;
    if (!active.current) return;
    setUploading(false);
    if (!uploadedCount) return;
    syncAttachmentCount(vault.assets.length + uploadedCount);
    toast.success(
      uploadedCount === 1
        ? "Original SG file saved. Preview it now or continue; interpretation has not started."
        : `${uploadedCount} original SG files saved. Interpretation has not started.`,
    );
  }

  async function removeDiagram(asset: ErfAsset) {
    setRemovingAssetId(asset.id);
    try {
      await vault.remove(asset);
      receivedHashes.current.delete(String(asset.metadata.sgReceiptSha256 ?? ""));
      syncAttachmentCount(Math.max(0, vault.assets.length - 1));
      toast.success("SG diagram removed from this erf file.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The SG diagram could not be removed.");
    } finally {
      setRemovingAssetId(null);
    }
  }

  async function confirmDiagramIdentity(asset: ErfAsset) {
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

  return (
    <div className="space-y-4">
      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-[#F8FAFC] p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#FF6A00]">
              Official parcel diagram
            </div>
            <h4 className="mt-1 text-lg font-semibold tracking-tight text-[#0D1B2A]">
              Find and attach the official SG / cadastral document
            </h4>
            <p className="mt-2 text-sm leading-6 text-slate-700">
              Already have the file? Use Attach your copy below. You can continue without AI.
            </p>
          </div>
          <span
            className={cn(
              "inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
              canContinue
                ? "bg-emerald-100 text-emerald-800"
                : vault.assets.length
                  ? "bg-amber-100 text-amber-800"
                  : "bg-slate-100 text-slate-700",
            )}
          >
            {canContinue ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : vault.assets.length ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {canContinue
              ? hasMatchedDiagram
                ? "Matched diagram ready"
                : hasUserConfirmedDiagram
                  ? "Uploaded diagram findings ready"
                  : hasParentPlanEvidence
                    ? "Supporting cadastral evidence attached"
                    : "Supporting diagram attached"
              : vault.assets.length
                ? "File attached · Check pending"
                : "No diagram attached"}
          </span>
        </div>
      </section>

      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-white p-4">
        {savedDiagram && (
          <div className="mb-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950">
            <p className="font-semibold">You already have a matched diagram for this plot.</p>
            <button
              type="button"
              className="mt-2 min-h-11 rounded-full border border-emerald-700 px-4 font-semibold"
              onClick={() => {
                setPreviewAssetId(savedDiagram.id);
                attachedRef.current?.scrollIntoView({ block: "start" });
              }}
            >
              View saved diagram
            </button>
          </div>
        )}
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <h5 className="text-base font-bold text-[#0D1B2A]">1. Find the right plot</h5>
            {reference ? (
              <div className="my-3 rounded-xl bg-slate-100 px-3 py-2 text-sm leading-6 text-slate-800">
                <p className="break-words font-semibold">
                  Erf {reference.erf} · Portion {reference.portion}
                  {parcel.suburbOrArea && " · " + parcel.suburbOrArea}
                </p>
                <p>Registration division {reference.division}</p>
                <p className="break-all font-mono text-xs">LPI {reference.lpi}</p>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(reference.lpi);
                      setCopyStatus("Copied.");
                    } catch {
                      setCopyStatus("Select and copy the LPI above.");
                    }
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-[#155687]"
                >
                  <Copy size={15} /> Copy plot ID
                </button>{" "}
                <span role="status" className="text-xs">
                  {copyStatus}
                </span>
              </div>
            ) : (
              <p className="my-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                {sgDocument.reason} Return to Confirm property if the details are wrong.
              </p>
            )}
            <a
              href={sgDocument.shown ? sgDocument.url : CSG_VIEWER_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#0D1B2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#142941]"
            >
              {sgDocument.shown ? "Open official SG diagram search" : "Open CSG Property Viewer"}
              <ExternalLink className="h-4 w-4 shrink-0" />
            </a>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              {sgDocument.shown
                ? "We filled in the search. Match the details above, choose Action if shown, then select the file under Real Name to download it."
                : "Use the viewer to match the township, erf and portion. Download the diagram for that plot."}
            </p>
            <details className="mt-2 text-sm text-slate-700">
              <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-[#155687]">
                No diagram or too many results?
              </summary>
              <p className="leading-6">
                If only a General Plan is available, look for your erf on it. A parent plan can help
                but does not confirm an individual diagram. If in doubt, ask the seller for a copy
                or skip for now.
              </p>
              {sgDocument.shown && (
                <a
                  href={CSG_VIEWER_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold underline"
                >
                  Open CSG Property Viewer <ExternalLink size={15} />
                </a>
              )}
              <p className="mt-2 text-xs leading-5">
                <a
                  href={ONEMAP_PROPERTYMAP_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline"
                >
                  Try 1map for SG diagrams.
                </a>{" "}
                Third-party service. SG diagram access may require a paid 1map plan.
              </p>
            </details>
          </div>
          <div className="min-w-0">
            <h5 className="text-base font-bold text-[#0D1B2A]">2. Attach your copy</h5>
            <div
              className="mt-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-3 text-sm leading-6 text-slate-700"
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = vault.signedIn && !uploading ? "copy" : "none";
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (!vault.signedIn || uploadLock.current) return;
                setDropped(null);
                const files = event.dataTransfer.files;
                if (files.length !== 1) {
                  toast.error("Drop one downloaded file at a time. A web link cannot be attached.");
                  return;
                }
                const file = files[0];
                if (!validateErfAssetFile(file, "sg_diagram", file.name).ok) {
                  toast.error("Choose a PDF or image up to 25 MB.");
                  return;
                }
                setDropped(file);
              }}
            >
              {dropped && vault.signedIn ? (
                <>
                  <p className="break-all font-semibold">{dropped.name}</p>
                  <p>
                    {formatFileSize(dropped.size)} · Check that the file belongs to this plot before
                    attaching it.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="min-h-11 rounded-full bg-[#0D1B2A] px-4 font-bold text-white"
                      disabled={uploading}
                      onClick={() => void uploadFiles([dropped])}
                    >
                      Attach to this plot
                    </button>
                    <button
                      type="button"
                      className="min-h-11 rounded-full border px-4 font-semibold"
                      onClick={() => setDropped(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="mb-3">
                    Choose the file from Downloads, or drop it here. On iPhone, choose Files and
                    look in Downloads.
                  </p>
                  <button
                    type="button"
                    disabled={!vault.signedIn || uploading}
                    onClick={() => inputRef.current?.click()}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[#0D1B2A] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <Upload className="h-4 w-4 shrink-0" />
                    {uploading ? "Uploading…" : "Upload SG diagram / General Plan"}
                  </button>
                  <p className="mt-2 text-xs">PDF, JPG, PNG or TIFF · Up to 25 MB per file</p>
                </>
              )}
              <input
                ref={inputRef}
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,application/pdf,image/png,image/jpeg,image/tiff"
                className="hidden"
                onChange={(event) => {
                  void uploadFiles(event.currentTarget.files);
                  event.currentTarget.value = "";
                }}
              />
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              Only attach files you may store here. You can preview the original and continue to
              title. Uploading alone does not verify a match or send the file to AI.
            </p>
          </div>
        </div>
        {!vault.signedIn && (
          <p className="mt-3 rounded-xl border border-amber-300/45 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950">
            Sign in before uploading. Official links remain available, and you can skip this step
            until you are ready to store the diagram securely.
          </p>
        )}
        {vault.uploadState && (
          <p className="mt-3 rounded-xl border border-[#D9E6F2] bg-[#F7FBFF] px-3 py-2 text-xs text-[#0D1B2A]/66">
            Upload progress: {vault.uploadState.progress}% · {vault.uploadState.label}
          </p>
        )}
        {vault.error && (
          <p className="mt-3 rounded-xl border border-red-300/40 bg-red-50 px-3 py-2 text-xs text-red-900">
            {vault.error}
          </p>
        )}
      </section>

      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-[#0D1B2A]">Attached SG diagrams</h4>
            <p className="mt-1 text-xs leading-5 text-[#0D1B2A]/60">
              Preview the original here. A file that belongs to another plot cannot support this
              investigation.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#64748B]">
            {vault.assets.length} file{vault.assets.length === 1 ? "" : "s"}
          </span>
        </div>

        {vault.loading ? (
          <div className="mt-4 inline-flex items-center gap-2 text-sm text-[#0D1B2A]/58">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking the Erf File Vault...
          </div>
        ) : vault.assets.length ? (
          <div className="mt-4 grid gap-3">
            {vault.assets.map((asset) => {
              const extractionStatus = erfAssetExtractionStatus(asset);
              const reviewingLargeTiff =
                extractionStatus === "processing" && isTiffExtractionMimeType(asset.mime_type);
              const identityStatus = erfAssetIdentityMatchStatus(asset);
              const usable = isUsableSubjectDiagram(asset);
              const reading = readingAssetId === asset.id;
              const removing = removingAssetId === asset.id;
              const parentLineageContext = identityStatus === "parent_lineage_match";
              const identity = erfAssetExtractedIdentity(asset);
              const userConfirmed = erfAssetIdentityUserConfirmed(asset);
              const canConfirm = erfAssetCanConfirmIdentity(asset);
              const retry =
                !parentLineageContext &&
                (extractionStatus === "failed" ||
                  extractionStatus === "partial" ||
                  extractionStatus === "unsupported");
              const readableEvidence =
                usable ||
                ((extractionStatus === "ready" || extractionStatus === "partial") &&
                  identityStatus === "unverified");
              const findings = erfAssetExtractedClaims(asset);
              const visibleFindings = expandedFindings.has(asset.id)
                ? findings
                : findings.slice(0, 6);
              const summary = extractionSummary(asset);

              return (
                <article
                  ref={asset.id === savedDiagram?.id ? attachedRef : undefined}
                  key={asset.id}
                  className={cn(
                    "scroll-mt-32 rounded-xl border p-4",
                    usable
                      ? "border-emerald-300/50 bg-emerald-50"
                      : identityStatus === "mismatch"
                        ? "border-red-300/50 bg-red-50"
                        : "border-amber-300/45 bg-amber-50",
                  )}
                >
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[#0D1B2A]">
                        {asset.original_file_name}
                      </div>
                      <p className="mt-1 text-xs text-[#0D1B2A]/60">
                        {formatFileSize(asset.size_bytes)} · Uploaded {formatDate(asset.created_at)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em]",
                            usable
                              ? "bg-emerald-600 text-white"
                              : identityStatus === "mismatch"
                                ? "bg-red-700 text-white"
                                : "bg-amber-200 text-amber-950",
                          )}
                        >
                          {reading
                            ? "Checking review"
                            : reviewingLargeTiff
                              ? "Reviewing survey plan..."
                              : erfAssetExtractionLabel(asset, "diagram")}
                        </span>
                        <span className="rounded-full bg-white/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#0D1B2A]/68">
                          Identity:{" "}
                          {userConfirmed && identityStatus === "unverified"
                            ? "user-attached"
                            : (identityStatus ?? "not reviewed")}
                        </span>
                      </div>
                      {reviewingLargeTiff ? (
                        <p className="mt-2 text-xs font-medium leading-5 text-amber-950">
                          Interpretation is pending. The original is saved and you can continue.
                          Automatic checks pause after 90 seconds on this page. Check review later
                          or review the original manually.
                        </p>
                      ) : null}
                      {unknownRequests.has(asset.id) ? (
                        <p role="status" className="mt-2 text-xs text-amber-950">
                          Request outcome not confirmed. Refresh file status before another reading
                          attempt; no automatic retry will start a new job.
                        </p>
                      ) : null}
                      {asset.metadata.aiProcessingAllowed === false ? (
                        <p className="mt-2 text-xs">
                          AI processing is not permitted for this file. Preview and manual review
                          remain available.
                        </p>
                      ) : null}
                      {previewAssetId === asset.id ? (
                        <SgFilePreview
                          key={`${userId}:${parcel.id}:${asset.id}`}
                          asset={asset}
                          file={localFiles[asset.id]}
                          delegated={Boolean(vault.investigationOrderId)}
                        />
                      ) : null}
                      {readableEvidence ? (
                        <div className="mt-3 rounded-lg border border-[#D9E6F2] bg-white/80 p-3">
                          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#64748B]">
                            What Easy Erf found
                          </div>
                          {summary ? (
                            <p className="mt-2 text-xs leading-5 text-[#0D1B2A]/75">{summary}</p>
                          ) : null}
                          {identityStatus === "unverified" ? (
                            <p className="mt-2 text-xs leading-5 text-amber-950">
                              {userConfirmed
                                ? "You attached this document to this erf. Its readable findings are used as user-supplied evidence; this does not replace official cadastral verification."
                                : "Easy Erf read this document, but it has not been automatically bound to this erf."}
                            </p>
                          ) : null}
                          {findings.length > 0 ? (
                            <ul className="mt-2 space-y-1.5">
                              {visibleFindings.map((finding) => (
                                <li
                                  key={`${finding.label}-${finding.value}`}
                                  className="text-xs leading-5 text-[#0D1B2A]/75"
                                >
                                  <span className="font-semibold">{finding.label}:</span>{" "}
                                  {finding.value}
                                  <span className="ml-1 text-[10px] uppercase tracking-[0.08em] text-[#64748B]">
                                    (
                                    {finding.scope === "parent_plan" ? "parent context" : "subject"}
                                    , {finding.confidence})
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {findings.length > 6 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedFindings((current) => {
                                  const next = new Set(current);
                                  if (next.has(asset.id)) next.delete(asset.id);
                                  else next.add(asset.id);
                                  return next;
                                })
                              }
                              className="mt-2 text-xs font-semibold text-[#B24A00]"
                            >
                              {expandedFindings.has(asset.id)
                                ? "Show less"
                                : `Show all ${findings.length} findings`}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                      {identityStatus === "mismatch" && (
                        <p className="mt-2 text-xs font-medium leading-5 text-red-900">
                          This document appears to describe a different property. Its contents are
                          not used as evidence for this erf.
                        </p>
                      )}
                      {parentLineageContext && (
                        <p className="mt-2 text-xs font-medium leading-5 text-amber-950">
                          {usable
                            ? "Supporting cadastral evidence is attached from a parent General Plan. It can support this step, but obtaining the individual subject SG diagram remains a confidence upgrade."
                            : "This General Plan is useful context for a parent property, but it is not readable supporting evidence yet."}
                        </p>
                      )}
                      {canConfirm ? (
                        <div className="mt-3 rounded-lg border border-amber-300/55 bg-white/75 p-3 text-xs leading-5 text-amber-950">
                          <p className="font-semibold">
                            Read successfully - needs your confirmation
                          </p>
                          <p className="mt-1">
                            Detected identity: Erf {identity?.erfNumber ?? "not stated"}, portion{" "}
                            {identity?.portionNumber ?? "not stated"},{" "}
                            {identity?.suburbOrTown ??
                              identity?.municipality ??
                              "location not stated"}
                            .
                          </p>
                          <button
                            type="button"
                            disabled={confirmingAssetId === asset.id}
                            onClick={() => void confirmDiagramIdentity(asset)}
                            className="mt-2 inline-flex min-h-9 items-center rounded-full bg-[#0D1B2A] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-60"
                          >
                            Yes, this document is for or supports Erf{" "}
                            {parcel.erfNumber ?? "this erf"}
                          </button>
                          <p className="mt-1 text-[11px]">
                            Your confirmation is recorded as user-confirmed evidence, not official
                            verification.
                          </p>
                        </div>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewAssetId((current) => (current === asset.id ? null : asset.id))
                        }
                        className="inline-flex min-h-10 items-center gap-2 rounded-full border bg-white px-3 py-2 text-xs font-semibold"
                      >
                        <FileText className="h-3.5 w-3.5" />{" "}
                        {previewAssetId === asset.id ? "Close preview" : "Preview file"}
                      </button>
                      {isExtractableErfAsset(asset) &&
                      !usable &&
                      identityStatus !== "mismatch" &&
                      !parentLineageContext ? (
                        <button
                          type="button"
                          disabled={
                            Boolean(readingAssetId) ||
                            (!unknownRequests.has(asset.id) &&
                              (asset.metadata.aiProcessingAllowed === false ||
                                (!reviewingLargeTiff && !processingConsent)))
                          }
                          onClick={() => void readDiagram(asset, retry)}
                          className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#0D1B2A]/12 bg-white px-3 py-2 text-xs font-semibold text-[#0D1B2A] transition hover:border-[#FF6A00]/35 disabled:opacity-60"
                        >
                          {reading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          {reading
                            ? "Checking"
                            : unknownRequests.has(asset.id)
                              ? "Refresh file status"
                              : reviewingLargeTiff
                                ? "Check review"
                                : retry
                                  ? "Retry reading"
                                  : "Read diagram"}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void vault.open(asset)}
                        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#0D1B2A]/12 bg-white px-3 py-2 text-xs font-semibold text-[#0D1B2A] transition hover:border-[#FF6A00]/35"
                      >
                        Open file
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={removing}
                        onClick={() => void removeDiagram(asset)}
                        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-red-300/50 bg-white px-3 py-2 text-xs font-semibold text-red-800 transition hover:bg-red-50 disabled:opacity-60"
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
          <p className="mt-4 text-sm text-[#0D1B2A]/58">No SG diagram has been uploaded yet.</p>
        )}
      </section>

      {vault.assets.length > 0 ? (
        <label className="flex items-start gap-2 text-xs leading-5">
          <input
            type="checkbox"
            checked={processingConsent}
            onChange={(event) => setProcessingConsent(event.target.checked)}
            className="mt-1"
          />
          I have permission to send the documents I choose to read for AI interpretation. Upload and
          preview alone do not send them to AI.
        </label>
      ) : null}
      {!canContinue && vault.assets.length > 0 ? (
        <p role="status" className="text-sm text-amber-950">
          File stored, SG evidence not yet verified. Continue to title to leave this check open in
          your report. This does not complete SG verification.
        </p>
      ) : null}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={uploading || !vault.assets.length || !!dropped}
          onClick={continueToTitle}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#FF6A00] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_14px_34px_-20px_rgba(255,106,0,0.9)] transition hover:bg-[#FF7D1F] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Continue to Check title
        </button>
      </div>
    </div>
  );
}

export default GuidedSgDiagramStep;
