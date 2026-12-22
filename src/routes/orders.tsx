import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Clock3,
  Download,
  ListChecks,
  ReceiptText,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { CustomerWorkspaceShell } from "@/components/account/CustomerWorkspaceShell";
import { HumanReviewedReport } from "@/components/humanReview/HumanReviewedReport";
import { DeliveredInvestigationReport } from "@/components/humanReview/DeliveredInvestigationReport";
import { supabase } from "@/integrations/supabase/client";
import { matchesCheckout, readCheckout } from "@/lib/humanReview/checkoutReturn";
import { useAuth } from "@/lib/auth/useAuth";
import {
  customerReportStatus,
  partitionCustomerReportOrders,
  type FinishedCustomerReport,
} from "@/lib/humanReview/customerReportPresentation";
import {
  DONE_FOR_YOU_INVESTIGATION_NAME,
  humanReviewFocusLabel,
  humanReviewIntendedUseLabel,
} from "@/lib/humanReview/scope";
import {
  parseHumanReviewReportContent,
  type HumanReviewReportContent,
} from "@/lib/humanReview/reportContent";

export const Route = createFileRoute("/orders")({
  head: () => ({
    meta: [
      { title: "My Properties | Easy Erf" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CustomerOrdersPage,
});

type ReportOrder = {
  id: string;
  user_id: string;
  review_request_id: string | null;
  parcel_id: string | null;
  report_type: string;
  status: string;
  status_enum: string | null;
  payload: unknown;
  price_cents: number;
  pdf_storage_path: string | null;
  failure_reason: string | null;
  created_at: string;
  completed_at: string | null;
  review_focus: string | null;
  intended_use: string | null;
  review_context: string | null;
  review_content: unknown;
};

const EMPTY_ORDERS: ReportOrder[] = [];
const REPORT_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function CustomerOrdersPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [paymentReceived, setPaymentReceived] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(readSelectedReportId);
  const userId = user?.id ?? null;
  const [reloadRequest, setReloadRequest] = useState(0);
  const [checkout, setCheckout] = useState<ReturnType<typeof readCheckout>>(null);
  useEffect(() => {
    setCheckout(paymentReceived && selectedReportId === null ? readCheckout(userId) : null);
  }, [paymentReceived, selectedReportId, userId, reloadRequest]);
  const [orderResponse, setOrderResponse] = useState<{
    userId: string;
    reportId: string | null;
    rows: ReportOrder[];
    failed: boolean;
  } | null>(null);
  // Identity-bound state is hidden during the render before effect cleanup,
  // not only after the old request is aborted on selection/account changes.
  const responseMatches = Boolean(userId && orderResponse?.userId === userId
    && orderResponse.reportId === selectedReportId);
  const orders = responseMatches ? orderResponse!.rows : EMPTY_ORDERS;
  const loadingOrders = loading || Boolean(userId && !responseMatches);
  const ordersFailed = responseMatches && orderResponse!.failed;

  useEffect(() => {
    if (!loading && !user) {
      navigate({
        to: "/auth",
        search: { redirect: `${window.location.pathname}${window.location.search}${window.location.hash}` },
      });
    }
  }, [loading, navigate, user]);

  useEffect(() => {
    const syncSelectedReport = () => {
      const params = new URLSearchParams(window.location.search);
      setPaymentReceived(params.getAll("payment").length === 1 && params.get("payment") === "received");
      setSelectedReportId(readSelectedReportId());
    };
    syncSelectedReport();
    window.addEventListener("popstate", syncSelectedReport);
    return () => window.removeEventListener("popstate", syncSelectedReport);
  }, []);

  useEffect(() => {
    if (!userId || loading) return;
    const request = new AbortController();
    const settle = (rows: ReportOrder[], failed = false) => {
      if (!request.signal.aborted) setOrderResponse({ userId, reportId: selectedReportId, rows, failed });
    };
    void (async () => {
      // A malformed or empty report parameter must not become a bulk read.
      if (selectedReportId !== null && !REPORT_UUID_PATTERN.test(selectedReportId)) {
        settle([]);
        return;
      }
      try {
        const table = supabase.from("report_orders");
        let rows: ReportOrder[];
        if (selectedReportId !== null) {
          let query = table.select("id,user_id,parcel_id,review_request_id,report_type,status,status_enum,payload,price_cents,pdf_storage_path,failure_reason,created_at,completed_at,review_focus,intended_use,review_context,review_content")
            .eq("user_id", userId)
            .eq("provider", "stripe");
          if (selectedReportId !== null) query = query.eq("id", selectedReportId);
          const { data, error } = await query.abortSignal(request.signal);
          if (request.signal.aborted) return;
          if (error) throw error;
          rows = data as ReportOrder[];
        } else {
          // List summaries do not need any report body, receipt, file path or private note.
          const { data, error } = await table.select("id,user_id,parcel_id,review_request_id,report_type,status,status_enum,price_cents,created_at,completed_at,review_focus,intended_use,propertyReference:payload->>propertyReference,clientReferenceId:payload->>clientReferenceId,orderKind:payload->>orderKind,livemode:payload->livemode,currency:payload->>currency,paymentStatus:payload->>paymentStatus")
            .eq("user_id", userId)
            .eq("provider", "stripe")
            .order("created_at", { ascending: false })
            .abortSignal(request.signal);
          if (request.signal.aborted) return;
          if (error) throw error;
          rows = data.map(({ propertyReference, clientReferenceId, orderKind, livemode, currency, paymentStatus, ...summary }) => ({
            ...summary, pdf_storage_path: null, failure_reason: null, review_context: null, review_content: null,
            payload: { propertyReference, clientReferenceId, orderKind, livemode, currency, paymentStatus },
          })) as ReportOrder[];
        }
        if (rows.some((row) => row.user_id !== userId
          || (selectedReportId !== null && row.id.toLowerCase() !== selectedReportId))
          || (selectedReportId !== null && rows.length > 1)) {
          throw new Error("The report response did not match the requested account and order.");
        }
        settle(rows);
      } catch {
        if (request.signal.aborted) return;
        settle([], true);
        toast.error(selectedReportId !== null
          ? "Could not open this exact report. No other order was opened."
          : "Could not load your done-for-you property investigations.");
      }
    })();
    return () => request.abort();
  }, [loading, selectedReportId, userId, reloadRequest]);

  // Stripe redirects before the webhook may have recorded the order. A prior
  // purchase, even of this same erf, can never stand in for the new one.
  const linked = checkout ? orders.filter((order) => order.review_request_id === checkout.request) : [];
  const matched = checkout && linked.length === 1 && matchesCheckout(checkout, linked[0]) ? linked[0] : null;
  const refreshOrders = () => {
    setOrderResponse(null);
    setReloadRequest((request) => request + 1);
  };
  const groupedOrders = useMemo(() => partitionCustomerReportOrders(orders), [orders]);
  const selectedReport = useMemo(
    () => groupedOrders.finished.find(({ order }) => order.id === selectedReportId) ?? null,
    [groupedOrders.finished, selectedReportId],
  );

  const selectReport = (orderId: string | null) => {
    setSelectedReportId(orderId);
    if (typeof window === "undefined") return;
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete("payment");
    setPaymentReceived(false);
    if (orderId) nextUrl.searchParams.set("report", orderId);
    else nextUrl.searchParams.delete("report");
    window.history.pushState({}, "", `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
  };

  if (!user) return null;

  return (
    <CustomerWorkspaceShell activeTab="reports">
      <section aria-label="Done-for-You Reports">
        {!paymentReceived && selectedReportId === null && <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0D1B2A] px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-white">
            <ShieldCheck className="h-3 w-3 text-[#FF8A33]" /> Done for You
          </span>
          <h2 className="mt-3 text-xl font-semibold tracking-tight text-[#0D1B2A] md:text-2xl">
            Done-for-You Reports
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#64748B]">
            Track paid property investigations here, then choose a finished Human-Reviewed Easy Erf Report to open.
          </p>
        </div>}

        {paymentReceived && !ordersFailed && (selectedReportId === null || !selectedReport) ? (
          <PaymentReceivedPanel order={matched} hasOtherOrders={orders.length > 0}
            loading={loadingOrders} onRefresh={refreshOrders} onOpen={selectReport} />
        ) : null}

        <section className="mt-8 space-y-6">
          {loadingOrders ? (
            <div className="rounded-2xl border border-[#0D1B2A]/10 bg-white p-6 text-sm text-[#64748B]">
              Loading investigation status…
            </div>
          ) : ordersFailed ? (
            <div role="alert" className="rounded-2xl border border-[#0D1B2A]/10 bg-white p-6 text-sm text-[#64748B]">
              <p>We could not load your investigation status. Your saved reports have not been changed.</p>
              <button
                type="button"
                onClick={refreshOrders}
                className="mt-3 min-h-11 rounded-full border border-[#0D1B2A]/20 px-5 py-2 font-semibold text-[#0D1B2A]"
              >
                Try loading again
              </button>
            </div>
          ) : selectedReportId !== null ? (
            selectedReport ? (
              <OpenedReport report={selectedReport} onClose={() => selectReport(null)} />
            ) : (
              <div role="alert" className="rounded-2xl border border-[#0D1B2A]/10 bg-white p-6 text-sm text-[#64748B]">
                This exact report is not available to this account, is not yet finished, or could not be loaded. No other report was opened.
                <button type="button" className="mt-3 block min-h-11 rounded-xl border px-4 font-semibold text-slate-900" onClick={() => selectReport(null)}>
                  Back to reports
                </button>
              </div>
            )
          ) : orders.length === 0 ? (
            paymentReceived ? null : <div className="rounded-[2rem] border border-[#0D1B2A]/10 bg-white p-8 text-center shadow-soft">
              <div className="text-sm font-semibold text-[#0D1B2A]">
                No paid done-for-you investigations yet
              </div>
              <p className="mx-auto mt-2 max-w-lg text-xs leading-5 text-[#64748B]">
                Confirm a property first, then hand the same Easy Erf property file to us without losing any work already gathered.
              </p>
              <Link
                to="/pricing"
                className="mt-5 inline-flex rounded-full bg-[#FF6A00] px-5 py-2.5 text-sm font-semibold text-white"
              >
                See Done-for-You · R999
              </Link>
            </div>
          ) : (
            <>
              <OrderSection title="In progress" orders={groupedOrders.inProgress} />
              <FinishedOrderSection reports={groupedOrders.finished} onOpenReport={selectReport} />
            </>
          )}
        </section>
      </section>
    </CustomerWorkspaceShell>
  );
}

function PaymentReceivedPanel({ order, hasOtherOrders, loading, onRefresh, onOpen }: {
  hasOtherOrders: boolean;
  onOpen: (id: string) => void;
  order: ReportOrder | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const propertyReference = order ? orderPropertyReference(order) : null;
  const focus = order?.review_focus ? humanReviewFocusLabel(order.review_focus) : null;
  const status = order ? customerReportStatus(order) : null;
  const confirmed = status === "paid" || status === "processing" || status === "ready";

  return (
    <section className="mt-4 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-soft">
      <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(19rem,0.9fr)]">
        <div className="bg-[#0D1B2A] p-4 text-white sm:p-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-200">
            {confirmed ? <CheckCircle2 className="h-4 w-4" /> : <Clock3 className="h-4 w-4" />} Payment status
          </div>
          <h2 className="sr-only">Check your payment and investigation status.</h2>
          <div role="status" aria-live="polite" className="mt-3 text-base leading-6">
            {loading ? (
              <p>Checking your account for this order…</p>
            ) : order && confirmed ? (
              <>
                <p className="text-xl font-semibold tracking-tight text-emerald-200">
                  {!isTestOrder(order)
                    ? "Payment recorded · R999" : "Test order · no live payment"}
                </p>
                <p className="mt-2 [overflow-wrap:anywhere] font-semibold">{propertyReference}</p>
                <p className="mt-1 text-sm text-white/85">{focus ?? DONE_FOR_YOU_INVESTIGATION_NAME} · {formatOrderReference(order.id)}</p>
                <p className="mt-2">{status === "ready" ? "Your report is ready." : status === "processing" ? "Your investigation is underway." : "Your order is in the review queue."}</p>
                {status === "ready" && (
                  <button type="button" onClick={() => onOpen(order.id)} className="mt-3 min-h-12 rounded-xl bg-orange-400 px-4 font-semibold text-slate-950">
                    Open this report
                  </button>
                )}
              </>
            ) : (
              <>
                <p className="font-semibold text-amber-200">
                  {order ? "Your order needs a status check." : hasOtherOrders ? "We could not match this checkout to an order." : "No recorded order is available yet."}
                </p>
                <p className="mt-2">If you paid, do not pay again. Check your Stripe receipt and sign in with the account you used.</p>
                <p className="mt-2 text-sm leading-5 text-slate-300">Returning from checkout alone does not confirm a new payment. Earlier orders may still appear below.</p>
                <Link to="/contact" className="mt-2 inline-flex min-h-11 items-center font-semibold underline">Contact Easy Erf for help</Link>
              </>
            )}
          </div>
          {status !== "ready" && <button type="button" disabled={loading} onClick={onRefresh} className="mt-4 min-h-12 rounded-xl bg-white px-5 font-semibold text-slate-950 disabled:opacity-60">
            {loading ? "Checking…" : "Check status again"}
          </button>}
        </div>

        <details className="px-5 py-3 sm:px-7">
          <summary className="cursor-pointer py-3 text-base font-semibold text-slate-900">
            <ListChecks className="mr-2 inline h-5 w-5 text-orange-700" /> How the investigation works
          </summary>
          <div className="mt-4 space-y-3">
            {[
              [
                "1",
                "Confirm payment and parcel",
                "A recorded paid order ties the investigation to your account and exact property.",
              ],
              [
                "2",
                "Easy Erf works through the investigation",
                "We use the work you saved and check available property records. We flag anything we cannot verify.",
              ],
              [
                "3",
                "Human reviewer checks the file",
                "The reviewer checks the evidence, contradictions, uncertainty and the emphasis you selected.",
              ],
              [
                "4",
                "Report appears here",
                "The finished Human-Reviewed Easy Erf Report replaces the progress card below when it is ready.",
              ],
            ].map(([number, title, body]) => (
              <div
                key={number}
                className="flex gap-3 rounded-2xl bg-[#F7FBFF] p-3 ring-1 ring-[#D9E6F2]/80"
              >
                <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0D1B2A] text-xs font-bold text-white">
                  {number}
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#0D1B2A]">{title}</div>
                  <p className="mt-1 text-xs leading-5 text-[#64748B]">{body}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-2xl border border-[#FF6A00]/20 bg-[#FFF7ED] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0D1B2A]">
              <Clock3 className="h-4 w-4 text-[#FF6A00]" /> Current early-access target: about 3 business days
            </div>
            <p className="mt-2 text-xs leading-5 text-[#64748B]">
              The investigation starts after payment is confirmed. Your report will show which questions still need evidence.
            </p>
          </div>
        </details>
      </div>
    </section>
  );
}

function OrderSection({ title, orders }: { title: string; orders: ReportOrder[] }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-3 text-sm font-semibold text-[#0D1B2A]">{title}</h3>
      {orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#0D1B2A]/15 bg-white p-4 text-xs text-[#64748B]">
          No {title.toLowerCase()} yet.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <CustomerOrderCard key={order.id} order={order} />
          ))}
        </div>
      )}
    </section>
  );
}

function FinishedOrderSection({
  reports,
  onOpenReport,
}: {
  reports: FinishedCustomerReport<ReportOrder>[];
  onOpenReport: (orderId: string) => void;
}) {
  return (
    <section aria-label="Finished reports">
      <h3 className="mb-3 text-sm font-semibold text-[#0D1B2A]">Finished reports</h3>
      {reports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#0D1B2A]/15 bg-white p-4 text-xs text-[#64748B]">
          No finished reports yet.
        </div>
      ) : (
        <>
          <div className="mb-3 rounded-2xl border border-[#D9E6F2] bg-[#F7FBFF] px-4 py-3 text-xs leading-5 text-[#64748B]">
            Each card below is a separate paid order. The same property can appear more than once when it was ordered more than once. Open each card independently.
          </div>
          <div className="space-y-4">
            {reports.map((report) => (
              <FinishedReportCard
                key={report.order.id}
                report={report}
                onOpen={() => onOpenReport(report.order.id)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function FinishedReportCard({
  report,
  onOpen,
}: {
  report: FinishedCustomerReport<ReportOrder>;
  onOpen: () => void;
}) {
  const { order } = report;
  const propertyReference = orderPropertyReference(order);
  const intendedUse = humanReviewIntendedUseLabel(order.intended_use);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open order ${formatOrderReference(order.id)} for ${propertyReference}`}
      className="group w-full rounded-2xl border border-emerald-500/25 bg-white p-5 text-left shadow-soft transition hover:border-[#FF6A00]/45 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] focus-visible:ring-offset-2 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <StatusBadge status="ready" label="Finished" />
          <h3 className="mt-3 break-words text-lg font-semibold text-[#0D1B2A]">{propertyReference}</h3>
          <p className="mt-1 text-xs text-[#64748B]">
            {order.review_focus
              ? humanReviewFocusLabel(order.review_focus)
              : DONE_FOR_YOU_INVESTIGATION_NAME}
            {intendedUse ? ` · ${intendedUse}` : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-[#64748B]">
            <span className="rounded-full bg-[#F7FBFF] px-2.5 py-1 ring-1 ring-[#D9E6F2]">
              Ordered {formatReportDate(order.created_at)}
            </span>
            <span className="rounded-full bg-[#F7FBFF] px-2.5 py-1 font-semibold text-[#0D1B2A] ring-1 ring-[#D9E6F2]">
              Order reference {formatOrderReference(order.id)}
            </span>
            <span className="rounded-full bg-[#F7FBFF] px-2.5 py-1 ring-1 ring-[#D9E6F2]">
              {finishedDeliveryLabel(report)}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-3">
          <div className="text-xs text-[#64748B]">
            Finished {formatReportDate(order.completed_at)}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0D1B2A] px-4 py-2 text-xs font-semibold text-white transition group-hover:bg-[#142944]">
            Open order <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </button>
  );
}

function OpenedReport({
  report,
  onClose,
}: {
  report: FinishedCustomerReport<ReportOrder>;
  onClose: () => void;
}) {
  const { order } = report;

  return (
    <section aria-label="Opened finished report">
      <button
        type="button"
        onClick={onClose}
        className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-[#0D1B2A]/10 bg-white px-4 py-2 text-xs font-semibold text-[#0D1B2A] hover:bg-[#fff8ec]"
      >
        Back to reports
      </button>
      <div className="mb-4 rounded-2xl border border-[#D9E6F2] bg-[#F7FBFF] px-4 py-3 text-xs leading-5 text-[#64748B]">
        <span className="font-semibold text-[#0D1B2A]">
          {isTestOrder(order) ? "Test order" : "Separate paid order"} · {formatOrderReference(order.id)}
        </span>{" "}
        · Ordered {formatReportDate(order.created_at)}. {report.kind === "structured"
          ? "This order opens as an interactive web report. Any attached PDF is a secondary export."
          : "This earlier completed order remains separate from any newer report for the same property. Open its attached PDF below when available."}
      </div>
      <CustomerOrderCard
        order={order}
        expanded
        contentOverride={report.kind === "structured" ? report.content : undefined}
      />
    </section>
  );
}

function CustomerOrderCard({
  order,
  expanded = false,
  contentOverride,
}: {
  order: ReportOrder;
  expanded?: boolean;
  contentOverride?: HumanReviewReportContent;
}) {
  const [downloading, setDownloading] = useState(false);
  const downloadGeneration = useRef(0);
  useEffect(() => () => { downloadGeneration.current++; }, [order.user_id, order.id]);
  const status = orderStatus(order);
  const propertyReference = orderPropertyReference(order);
  const legacyRequest = payloadText(order.payload, "investigationRequest");
  const content = contentOverride ?? parseHumanReviewReportContent(order.review_content);

  async function downloadReport() {
    if (!order.pdf_storage_path) {
      toast.error("The completed PDF export is not attached yet.");
      return;
    }
    const generation = ++downloadGeneration.current;
    setDownloading(true);
    const { data, error } = await supabase.storage
      .from("erf-files")
      .createSignedUrl(order.pdf_storage_path, 300, { download: true });
    if (generation !== downloadGeneration.current) return;
    setDownloading(false);
    if (error || !data?.signedUrl) {
      toast.error(error?.message ?? "Could not create a secure report download.");
      return;
    }
    window.location.assign(data.signedUrl);
  }

  const downloadButton = order.pdf_storage_path ? (
    <button
      type="button"
      disabled={downloading}
      onClick={() => void downloadReport()}
      className="inline-flex items-center gap-1.5 rounded-full bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
    >
      <Download className="h-3.5 w-3.5" /> {downloading ? "Preparing PDF…" : "Download PDF"}
    </button>
  ) : null;

  if (status === "ready" && content && expanded) {
    const rawContent = order.review_content;
    const versionId = rawContent && typeof rawContent === "object" && !Array.isArray(rawContent)
      && "combinedReviewVersionId" in rawContent ? rawContent.combinedReviewVersionId : null;
    if (typeof versionId === "string") return <DeliveredInvestigationReport orderId={order.id} versionId={versionId} />;
    return (
      <HumanReviewedReport
        propertyReference={propertyReference}
        focus={order.review_focus}
        intendedUse={order.intended_use}
        context={order.review_context}
        content={content}
        completedAt={order.completed_at}
        downloadAction={downloadButton}
      />
    );
  }

  const steps = [
    {
      key: "paid",
      label: isTestOrder(order) ? "Test checkout" : "Payment received",
      done: ["paid", "processing", "ready"].includes(status),
    },
    {
      key: "processing",
      label: "Investigation underway",
      done: ["processing", "ready"].includes(status),
    },
    { key: "ready", label: "Report ready", done: status === "ready" },
  ];

  return (
    <article className="rounded-[2rem] border border-[#0D1B2A]/10 bg-white p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <StatusBadge status={status} label={isTestOrder(order) && status === "paid" ? "Test order" : undefined} />
          <h2 className="mt-3 [overflow-wrap:anywhere] text-lg font-semibold text-[#0D1B2A]">{propertyReference}</h2>
          <p className="mt-1 text-xs text-[#64748B]">
            {order.review_focus
              ? humanReviewFocusLabel(order.review_focus)
              : DONE_FOR_YOU_INVESTIGATION_NAME}
            {humanReviewIntendedUseLabel(order.intended_use)
              ? ` · ${humanReviewIntendedUseLabel(order.intended_use)}`
              : ""}
          </p>
          <p className="mt-2 text-xs font-semibold text-[#64748B]">
            Order reference {formatOrderReference(order.id)} · Ordered {formatReportDate(order.created_at)}
          </p>
        </div>
        <div className="flex items-center gap-2 text-left sm:block sm:text-right">
          <div className="text-sm font-semibold tabular-nums text-[#0D1B2A]">
            {isTestOrder(order) ? "Simulated " : ""}R{(order.price_cents / 100).toFixed(0)}
          </div>
          <div className="mt-1 text-[10px] text-[#64748B]">One property</div>
        </div>
      </div>

      {order.parcel_id && (
        <details className="mt-3 text-sm text-slate-600">
          <summary className="cursor-pointer py-2 font-medium">Exact parcel reference</summary>
          <p className="break-all font-mono">{order.parcel_id}</p>
        </details>
      )}

      {order.review_context ? (
        <div className="mt-4 rounded-2xl border border-[#D9E6F2] bg-[#F7FBFF] p-4 text-xs leading-5 text-[#0D1B2A]/72">
          <strong className="text-[#0D1B2A]">Situation context:</strong>{" "}
          {order.review_context}
        </div>
      ) : legacyRequest ? (
        <div className="mt-4 rounded-2xl border border-[#F59E0B]/25 bg-[#fffbeb] p-4 text-xs leading-5 text-[#0D1B2A]/72">
          <strong className="text-[#0D1B2A]">Earlier checkout note:</strong>{" "}
          {legacyRequest}. This note does not expand the current investigation into professional advice.
        </div>
      ) : null}

      <div className="mt-5 grid gap-2 sm:grid-cols-3">
        {steps.map((step) => (
          <div key={step.key} className="rounded-2xl bg-[#F7FBFF] p-3 ring-1 ring-[#D9E6F2]/80">
            <div className="flex items-center gap-2">
              {step.done ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <CircleDashed className="h-4 w-4 text-[#94A3B8]" />
              )}
              <span className="text-xs font-semibold text-[#0D1B2A]">{step.label}</span>
            </div>
          </div>
        ))}
      </div>

      {status === "paid" ? (
        <div className="mt-4 rounded-2xl border border-[#FF6A00]/20 bg-[#FFF7ED] p-4 text-xs leading-5 text-[#0D1B2A]">
          <div className="font-semibold">
            {isTestOrder(order) ? "This test did not charge your card." : "Payment is confirmed and this property is waiting for Easy Erf to start the investigation."}
          </div>
          <p className="mt-1 text-[#64748B]">
            Current early-access target: about 3 business days. You do not need to resubmit anything.
          </p>
        </div>
      ) : null}

      {status === "processing" ? (
        <div className="mt-4 rounded-2xl border border-sky-500/20 bg-sky-50 p-4 text-xs leading-5 text-[#0D1B2A]">
          <div className="font-semibold">
            Easy Erf is working through the property investigation now.
          </div>
          <p className="mt-1 text-[#64748B]">
            The standard investigation is being completed/reviewed and a human reviewer will check the final evidence-backed report before delivery.
          </p>
        </div>
      ) : null}

      {status === "ready" ? (
        <div className="mt-4 rounded-2xl border border-emerald-500/20 bg-emerald-50 p-4 text-xs text-[#0D1B2A]">
          <div className="font-semibold">This paid property investigation is complete.</div>
          <p className="mt-1 leading-5 text-[#0D1B2A]/65">
            {order.pdf_storage_path
              ? "This earlier completed order includes a PDF report. It remains separate from any other paid order for the same property."
              : "This earlier completed order remains visible as a separate purchase, but no downloadable PDF is currently attached."}
          </p>
          {downloadButton ? <div className="mt-3">{downloadButton}</div> : null}
        </div>
      ) : null}

      {status === "failed" ? (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-xs text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-semibold">Your investigation needs attention.</div>
            <p className="mt-1">
              {order.failure_reason ?? "Easy Erf will review the issue before continuing."}
            </p>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function StatusBadge({ status, label: labelOverride }: { status: string; label?: string }) {
  const Icon =
    status === "ready"
      ? CheckCircle2
      : status === "failed"
        ? AlertCircle
        : status === "processing"
          ? CircleDashed
          : ReceiptText;
  const label =
    labelOverride ??
    (status === "paid"
      ? "Payment received"
      : status === "processing"
        ? "Investigation underway"
        : status === "ready"
          ? "Report ready"
          : status);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0D1B2A] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white">
      <Icon className="h-3 w-3 text-[#FF8A33]" /> {label}
    </span>
  );
}

function orderStatus(order: ReportOrder) {
  return customerReportStatus(order);
}

function isTestOrder(order: ReportOrder) {
  return typeof order.payload === "object" && order.payload !== null &&
    "livemode" in order.payload && order.payload.livemode === false;
}

function orderPropertyReference(order: ReportOrder) {
  const reference = payloadText(order.payload, "propertyReference");
  const suffix = " · " + order.parcel_id;
  if (order.parcel_id && reference?.endsWith(suffix) && /^Erf \d+ · Portion \d+ · csg:/.test(reference)) {
    return reference.slice(0, -suffix.length);
  }
  return reference ?? order.parcel_id ?? "Property reference pending";
}

function payloadText(payload: unknown, key: string): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readSelectedReportId() {
  if (typeof window === "undefined") return null;
  const query = new URLSearchParams(window.location.search);
  if (query.getAll("report").length > 1) return "";
  const reportId = query.get("report");
  return reportId === null ? null : reportId.trim().toLowerCase();
}

function formatOrderReference(orderId: string) {
  const compact = orderId.replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase();
  return `EE-${compact || "ORDER"}`;
}

function finishedDeliveryLabel(report: FinishedCustomerReport<ReportOrder>) {
  if (isTestOrder(report.order)) return "Test order · no live payment";
  return report.kind === "structured" ? "Interactive web report" : "Open for report details";
}

function formatReportDate(value: string | null) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return "date not recorded";
  return new Date(value).toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
