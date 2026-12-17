import { stage } from "@/lib/buyerJourney";
import { useCallback, useEffect, useRef, useState } from "react";
import { printDeliveredReport } from "@/lib/reports/printDeliveredReport";
import { useAuth } from "@/lib/auth/useAuth";
import {
  investigationClient,
  requireInvestigationResult,
} from "@/lib/investigation/investigationClient";
import {
  investigationReviewVersionSchema,
  type InvestigationReviewVersion,
} from "@/lib/investigation/investigationReviewVersion";
import { SharedInvestigationReport } from "./SharedInvestigationReport";

export function DeliveredInvestigationReport({
  orderId,
  versionId,
}: {
  orderId: string;
  versionId: string;
}) {
  const { user } = useAuth();
  return user ? (
    <CustomerVersion
      key={`${user.id}:${orderId}:${versionId}`}
      orderId={orderId}
      versionId={versionId}
      userId={user.id}
    />
  ) : null;
}

function CustomerVersion({
  orderId,
  versionId,
  userId,
}: {
  orderId: string;
  versionId: string;
  userId: string;
}) {
  const reportRoot = useRef<HTMLDivElement>(null);
  const settlements = useRef<Promise<void>[]>([]);
  const printController = useRef<AbortController | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const registerPreview = useCallback((settlement: Promise<void>) => {
    settlements.current.push(settlement);
  }, []);
  const [attempt, retry] = useState(0);
  const [version, setVersion] = useState<InvestigationReviewVersion | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    printController.current = controller;
    async function load() {
      try {
        const data = requireInvestigationResult(
          await investigationClient
            .rpc("read_investigation_review", {
              p_order_id: orderId,
              p_version_id: versionId,
            })
            .abortSignal(controller.signal),
        );
        const result = investigationReviewVersionSchema.parse(data);
        if (
          result.id !== versionId ||
          result.order_id !== orderId ||
          result.customer_id !== userId ||
          !result.delivered_at ||
          !result.approved_at
        ) {
          throw new Error("Report version unavailable");
        }
        if (!controller.signal.aborted) {
          setVersion(result);
          stage("report_open");
        }
      } catch {
        if (!controller.signal.aborted) {
          setVersion(null);
          setError(true);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [orderId, versionId, userId, attempt]);
  if (error)
    return (
      <p role="alert">
        This delivered investigation version could not be loaded. No other report has been opened.
        <button
          type="button"
          className="ml-2 min-h-11 font-semibold underline"
          onClick={() => {
            setError(false);
            retry((n) => n + 1);
          }}
        >
          Try this report again
        </button>
      </p>
    );
  if (!version) return <p role="status">Loading your reviewed investigation...</p>;
  return (
    <div ref={reportRoot}>
      {printError && (
        <p role="alert" className="report-no-print">
          {printError}
        </p>
      )}
      <p className="report-no-print mb-4 rounded-xl bg-[#eef5f3] p-4 text-sm leading-6 text-[#193d40]">
        Before sharing a copy, check for personal details and any limits on sharing source material.
        Use a private channel with your adviser.
      </p>
      <SharedInvestigationReport
        onPreviewSettlement={registerPreview}
        version={version}
        assembly={version.report_assembly}
        openingControls={{
          onPrint: () => {
            const root = reportRoot.current;
            const signal = printController.current?.signal;
            if (!root || !signal || signal.aborted) return;
            setPrintError(null);
            void printDeliveredReport(root, {
              signal,
              settlements: () => settlements.current,
            }).catch((error: unknown) => {
              if (!signal.aborted)
                setPrintError(
                  error instanceof Error
                    ? error.message
                    : "Report preparation failed. Nothing was printed.",
                );
            });
          },
        }}
      />
    </div>
  );
}
