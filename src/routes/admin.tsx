import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  Database,
  FileText,
  Gauge,
  HardHat,
  HeartPulse,
  ReceiptText,
  ShieldCheck,
  UserRoundSearch,
  UsersRound,
} from "lucide-react";
import { useStaffAccess } from "@/lib/auth/StaffAccess";
import { useOrdersOpen } from "@/lib/buyerJourney";
import {
  orderStatus,
  paymentKind,
  southAfricaTime,
  workStep,
} from "@/lib/humanReview/founderOperations";
import { reportOrderMode } from "@/lib/humanReview/founderQueueSafety";
import { TopNav } from "@/components/layout/TopNav";
import { Footer } from "@/components/layout/Footer";
import { supabase } from "@/integrations/supabase/client";
import { listProviders } from "@/lib/providers/registry";
import { AdminGuard } from "@/components/admin/AdminGuard";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ title: "Founder Dashboard | Easy Erf" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminPage,
});

type ReportOrderRow = {
  id: string;
  user_id: string | null;
  parcel_id: string | null;
  report_type: string;
  status: string;
  status_enum: string | null;
  provider_id: string | null;
  provider: string;
  review_request_id: string | null;
  payload: unknown;
  price_cents: number;
  created_at: string;
  updated_at: string;
  failure_reason: string | null;
  completed_at: string | null;
};

type ProviderAuditRow = {
  id: string;
  user_id: string | null;
  provider: string;
  action: string;
  resource_id: string | null;
  status: string;
  error_code: string | null;
  latency_ms: number | null;
  at: string;
};

type ProviderSettingRow = {
  provider: string;
  enabled: boolean;
  is_active: boolean;
  last_health: string | null;
  last_checked_at: string | null;
};

type ProviderHealth = {
  status: string;
  message?: string;
};

function AdminPage() {
  const { user } = useStaffAccess();
  return (
    <AdminGuard redirectInvestigator>
      <FounderOperations key={user?.id} />
    </AdminGuard>
  );
}

function FounderOperations() {
  const [orders, setOrders] = useState<ReportOrderRow[]>([]);
  const [orderCount, setOrderCount] = useState<number | null>(null);
  const [auditRows, setAuditRows] = useState<ProviderAuditRow[]>([]);
  const [providerSettings, setProviderSettings] = useState<ProviderSettingRow[]>([]);
  const [providerHealth, setProviderHealth] = useState<Record<string, ProviderHealth>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [checked, setChecked] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [orderError, setOrderError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [paused, setPaused] = useState(false);
  const [windowId, setWindowId] = useState(0);
  const refresh = () => {
    setPaused(false);
    setWindowId((value) => value + 1);
    setRevision((value) => value + 1);
  };

  useEffect(() => {
    const resume = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", resume);
    // Bound unattended requests even if the page is left open overnight.
    let remaining = 30;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setRevision((value) => value + 1);
      if (--remaining === 0) {
        setPaused(true);
        window.clearInterval(timer);
      }
    }, 60000);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.clearInterval(timer);
    };
  }, [windowId]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setRefreshing(true);
    void (async () => {
      try {
        // Only project the fields needed for reconciliation. Never fetch report text,
        // investigation notes or the full Stripe payload in the refresh loop.
        const { data, error, count } = await supabase
          .from("report_orders")
          .select(
            "id,user_id,parcel_id,review_request_id,report_type,status,status_enum,provider_id,provider,price_cents,created_at,updated_at,failure_reason,completed_at,propertyReference:payload->>propertyReference,customerEmail:payload->>customerEmail,recordedAt:payload->>recordedAt,orderKind:payload->>orderKind,clientReferenceId:payload->>clientReferenceId,currency:payload->>currency,paymentStatus:payload->>paymentStatus,livemode:payload->livemode",
            { count: "exact" },
          )
          .order("created_at", { ascending: false })
          .limit(40)
          .abortSignal(signal);
        if (signal.aborted) return;
        if (error || !data) throw new Error("Orders unavailable");
        setOrders(
          data.map(
            ({
              propertyReference,
              customerEmail,
              recordedAt,
              orderKind,
              clientReferenceId,
              currency,
              paymentStatus,
              livemode,
              ...row
            }) => ({
              ...row,
              payload: {
                propertyReference,
                customerEmail,
                recordedAt,
                orderKind,
                clientReferenceId,
                currency,
                paymentStatus,
                livemode,
              },
            }),
          ),
        );
        setOrderCount(count);
        setChecked(new Date().toISOString());
        setOrderError(false);
      } catch {
        if (signal.aborted) return;
        setOrders([]);
        setOrderCount(null);
        setOrderError(true);
      } finally {
        if (!signal.aborted) setRefreshing(false);
      }
    })();
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    void (async () => {
      const [auditResult, settingsResult] = await Promise.all([
        supabase
          .from("provider_audit_log")
          .select("id,user_id,provider,action,resource_id,status,error_code,latency_ms,at")
          .order("at", { ascending: false })
          .limit(60),
        supabase
          .from("provider_settings")
          .select("provider,enabled,is_active,last_health,last_checked_at")
          .order("provider", { ascending: true }),
      ]);

      if (cancelled) return;

      const firstError = auditResult.error ?? settingsResult.error;
      setAuditRows((auditResult.data ?? []) as ProviderAuditRow[]);
      setProviderSettings((settingsResult.data ?? []) as ProviderSettingRow[]);
      setLoadError(firstError?.message ?? null);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all(
      listProviders().map(async (provider) => [provider.meta.id, await provider.health()] as const),
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, ProviderHealth> = {};
      for (const [id, health] of entries) {
        next[id] = { status: health.status, message: health.message };
      }
      setProviderHealth(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const operationalSummary = useMemo(() => {
    const recentErrors = auditRows.filter((row) => row.status !== "ok").length;
    const failedOrders = orders.filter((order) => orderStatus(order) === "failed").length;
    const users = new Set<string>();
    for (const order of orders) if (order.user_id) users.add(order.user_id);
    for (const row of auditRows) if (row.user_id) users.add(row.user_id);
    const enabledProviders = providerSettings.filter((provider) => provider.enabled).length;

    return {
      recentErrors,
      failedOrders,
      recentUsers: users.size,
      enabledProviders,
    };
  }, [auditRows, orders, providerSettings]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <TopNav />
      <main className="ee-workspace mx-auto w-full max-w-7xl flex-1 px-4 pb-16 pt-36 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <ShieldCheck className="h-3 w-3 text-accent" /> Easy Erf Operations
            </span>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">
              Founder Dashboard
            </h1>
            <p className="mt-2 max-w-3xl text-base leading-6 text-slate-700">
              Open the investigation queue to assign work or check a report. Use the diagnostics
              below if a service needs attention.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/investigator"
              className="inline-flex items-center gap-1.5 min-h-12 rounded-xl bg-[#102638] px-5 py-3 text-base font-semibold text-white hover:bg-teal-900"
            >
              <ReceiptText className="h-3.5 w-3.5" /> Review next Done-for-You investigation
            </Link>
            <Link
              to="/admin/users"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-soft hover:bg-muted"
            >
              <UsersRound className="h-3.5 w-3.5" /> Users & investigators
            </Link>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-soft hover:bg-muted"
            >
              My Investigations <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>

        <PaymentInbox
          paused={paused}
          revision={revision}
          orders={orders}
          checked={checked}
          refreshing={refreshing}
          error={orderError}
          refresh={refresh}
        />

        <nav className="mt-6 flex gap-2 overflow-x-auto pb-1 text-xs font-semibold">
          <Anchor href="#overview">Overview</Anchor>
          <Anchor href="#orders">Orders</Anchor>
          <Anchor href="#provider-activity">Provider activity</Anchor>
          <Anchor href="#system-health">System health</Anchor>
          <Anchor href="#support-boundary">Support coverage</Anchor>
        </nav>

        {loadError ? (
          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-semibold">Some operations data could not be loaded</div>
              <p className="mt-1 text-xs opacity-80">{loadError}</p>
            </div>
          </div>
        ) : null}

        <section id="overview" className="scroll-mt-28 pt-8">
          <SectionHeading
            icon={<Gauge className="h-4 w-4" />}
            title="Overview"
            description="Supporting operational signals. Customer investigation work is prioritized above."
          />

          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard
              icon={<ReceiptText className="h-4 w-4" />}
              label="Report orders tracked"
              value={orderError ? "Unavailable" : String(orderCount ?? "...")}
            />
            <MetricCard
              icon={<AlertCircle className="h-4 w-4" />}
              label="Needs recovery"
              value={
                orderError
                  ? "Unavailable"
                  : !checked
                    ? "..."
                    : String(operationalSummary.failedOrders)
              }
              attention={operationalSummary.failedOrders > 0}
              detail={`Within the ${orders.length} most recent loaded orders`}
            />
            <MetricCard
              icon={<Activity className="h-4 w-4" />}
              label="Provider errors"
              value={loading ? "..." : String(operationalSummary.recentErrors)}
              attention={operationalSummary.recentErrors > 0}
              detail={`Within the ${auditRows.length} most recent provider events`}
            />
            <MetricCard
              icon={<UsersRound className="h-4 w-4" />}
              label="Users in recent ops activity"
              value={loading ? "..." : String(operationalSummary.recentUsers)}
              detail="Not total registered users"
            />
            <MetricCard
              icon={<Database className="h-4 w-4" />}
              label="Enabled provider configs"
              value={loading ? "..." : String(operationalSummary.enabledProviders)}
              detail={`${providerSettings.length} provider records visible`}
            />
          </div>
        </section>

        <section id="orders" className="scroll-mt-28 pt-10">
          <SectionHeading
            icon={<FileText className="h-4 w-4" />}
            title="Investigation and report orders"
            description="Open an order to inspect its exact property, customer, status and report history. Use the Done-for-You queue for the guided work sequence."
          />
          <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
            {orderError ? (
              <p className="p-4">Order history unavailable. Refresh payments to retry.</p>
            ) : !checked ? (
              <LoadingRows />
            ) : orders.length === 0 ? (
              <EmptyOperationalState
                title="No report orders recorded"
                body="Easy Erf has no report-order records visible to this admin account yet."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-[900px] w-full text-left text-xs">
                  <thead className="bg-muted/60 text-[10px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Property</th>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {orders.map((order) => (
                      <tr key={order.id} className="align-top">
                        <td className="px-4 py-3">
                          <a
                            href={`/admin/fulfillment#order-${order.id}`}
                            className="font-semibold text-accent hover:underline"
                          >
                            {order.report_type}
                          </a>
                          <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                            {shortId(order.id)} · Open investigation
                          </div>
                          {order.failure_reason ? (
                            <div className="mt-2 max-w-xs text-[11px] leading-relaxed text-amber-800">
                              {order.failure_reason}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-foreground">
                          {order.parcel_id ??
                            orderPayloadText(order, "propertyReference") ??
                            "Property reference pending"}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                          {order.user_id
                            ? shortId(order.user_id)
                            : (orderPayloadText(order, "customerEmail") ?? "Unmatched")}
                        </td>
                        <td className="px-4 py-3">
                          {readableLabel(order.provider || order.provider_id || "Not recorded")}
                        </td>
                        <td className="px-4 py-3">
                          <span className="mr-2 font-semibold">
                            {reportOrderMode(order.payload)}
                          </span>
                          <StatusChip status={orderStatus(order)} />
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {order.price_cents > 0
                            ? formatMoney(order.price_cents)
                            : "No charge recorded"}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {southAfricaTime(order.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section id="provider-activity" className="scroll-mt-28 pt-10">
          <SectionHeading
            icon={<Activity className="h-4 w-4" />}
            title="Provider activity"
            description="The most recent provider audit events, including latency and failures where recorded."
          />
          <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
            {loading ? (
              <LoadingRows />
            ) : auditRows.length === 0 ? (
              <EmptyOperationalState
                title="No provider activity recorded"
                body="No provider audit events are visible to this admin account yet."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-[940px] w-full text-left text-xs">
                  <thead className="bg-muted/60 text-[10px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Resource</th>
                      <th className="px-4 py-3">Latency</th>
                      <th className="px-4 py-3">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {auditRows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-3 font-semibold text-foreground">{row.provider}</td>
                        <td className="px-4 py-3">{readableLabel(row.action)}</td>
                        <td className="px-4 py-3">
                          <StatusChip status={row.status} />
                          {row.error_code ? (
                            <div className="mt-1 font-mono text-[10px] text-destructive">
                              {row.error_code}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                          {row.user_id ? shortId(row.user_id) : "System"}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                          {row.resource_id ? shortId(row.resource_id) : "None"}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-muted-foreground">
                          {row.latency_ms == null ? "Not recorded" : `${row.latency_ms} ms`}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatDateTime(row.at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section id="system-health" className="scroll-mt-28 pt-10">
          <SectionHeading
            icon={<HeartPulse className="h-4 w-4" />}
            title="System health"
            description="Configured provider status and live provider checks. Developer diagnostics remain separated below."
          />

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <OperationalPanel title="Configured providers" icon={<Database className="h-4 w-4" />}>
              {providerSettings.length === 0 ? (
                <p className="text-xs text-muted-foreground">No provider settings are visible.</p>
              ) : (
                <div className="divide-y divide-border">
                  {providerSettings.map((provider) => (
                    <div
                      key={provider.provider}
                      className="flex items-start justify-between gap-4 py-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-foreground">
                          {readableLabel(provider.provider)}
                        </div>
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          {provider.last_checked_at
                            ? `Last checked ${formatDateTime(provider.last_checked_at)}`
                            : "No health check time recorded"}
                        </div>
                        {provider.last_health ? (
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            {provider.last_health}
                          </div>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <BooleanChip
                          label={provider.enabled ? "Enabled" : "Disabled"}
                          active={provider.enabled}
                        />
                        {provider.is_active ? <BooleanChip label="Active" active /> : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </OperationalPanel>

            <OperationalPanel
              title="Live provider checks"
              icon={<HeartPulse className="h-4 w-4" />}
            >
              <div className="divide-y divide-border">
                {listProviders().map((provider) => {
                  const health = providerHealth[provider.meta.id];
                  const healthy = health?.status === "active";
                  return (
                    <div
                      key={provider.meta.id}
                      className="flex items-start justify-between gap-4 py-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-foreground">
                          {provider.meta.name}
                        </div>
                        <div className="mt-1 max-w-md text-[11px] leading-relaxed text-muted-foreground">
                          {health?.message ?? provider.meta.description}
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${
                          !health
                            ? "bg-muted text-muted-foreground"
                            : healthy
                              ? "bg-success/10 text-success"
                              : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {!health ? (
                          <CircleDashed className="h-3 w-3" />
                        ) : healthy ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertCircle className="h-3 w-3" />
                        )}
                        {health?.status ? readableLabel(health.status) : "Checking"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </OperationalPanel>
          </div>

          <div className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-soft">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-muted text-foreground">
                <HardHat className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-foreground">
                  Developer and provider diagnostics
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  These tools are useful for diagnosing upstream data and configuration. They are
                  not business controls and remain separate from customer support actions.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    to="/admin/readiness"
                    className="rounded-full border border-border px-3 py-1.5 text-[11px] font-semibold text-foreground hover:bg-muted"
                  >
                    Provider readiness
                  </Link>
                  <Link
                    to="/admin/public-data-debug"
                    className="rounded-full border border-border px-3 py-1.5 text-[11px] font-semibold text-foreground hover:bg-muted"
                  >
                    Public data debug
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="support-boundary" className="scroll-mt-28 pt-10">
          <SectionHeading
            icon={<UserRoundSearch className="h-4 w-4" />}
            title="Support coverage"
            description="What Founder Operations can safely inspect today and what still needs a trusted support boundary."
          />
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <OperationalPanel title="Available now" icon={<CheckCircle2 className="h-4 w-4" />}>
              <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
                <li>Done-for-You investigation status, property linkage and recorded failures.</li>
                <li>Searchable user directory and per-investigation reviewer assignment.</li>
                <li>Provider audit activity, errors and latency where recorded.</li>
                <li>Provider configuration health that the existing admin role may read.</li>
              </ul>
            </OperationalPanel>
            <OperationalPanel title="Protected actions" icon={<ShieldCheck className="h-4 w-4" />}>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Refunds, destructive repairs, impersonation and other high-risk support actions
                remain unavailable unless a real audited backend action exists for them.
              </p>
              <p className="mt-3 text-xs font-medium text-foreground">
                Customer investigation work and reviewer access use the existing trusted server
                boundaries rather than exposing privileged credentials in the browser.
              </p>
            </OperationalPanel>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

function Anchor({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-foreground hover:bg-muted"
    >
      {children}
    </a>
  );
}

function SectionHeading({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-muted text-accent">
        {icon}
      </span>
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  detail,
  attention = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail?: string;
  attention?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <span className={attention ? "text-destructive" : "text-accent"}>{icon}</span>
      </div>
      <div
        className={`mt-2 text-2xl font-semibold tabular-nums ${attention ? "text-destructive" : "text-foreground"}`}
      >
        {value}
      </div>
      {detail ? (
        <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{detail}</p>
      ) : null}
    </div>
  );
}

function OperationalPanel({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <span className="text-accent">{icon}</span>
        {title}
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function EmptyOperationalState({ title, body }: { title: string; body: string }) {
  return (
    <div className="p-6 text-center">
      <div className="text-sm font-semibold text-foreground">{title}</div>
      <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

function LoadingRows() {
  return (
    <div className="space-y-2 p-4">
      {[0, 1, 2].map((row) => (
        <div key={row} className="h-12 animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  );
}

function StatusChip({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const positive = ["ok", "active", "ready"].includes(normalized);
  const negative = ["failed", "error", "down", "cancelled"].includes(normalized);
  const label =
    normalized === "paid"
      ? "Waiting to start"
      : normalized === "processing"
        ? "In progress"
        : normalized === "failed"
          ? "Needs recovery"
          : normalized === "ready"
            ? "Delivered"
            : readableLabel(status);

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${
        positive
          ? "bg-success/10 text-success"
          : negative
            ? "bg-amber-100 text-amber-900"
            : "bg-muted text-muted-foreground"
      }`}
    >
      {positive ? (
        <CheckCircle2 className="h-3 w-3" />
      ) : negative ? (
        <AlertCircle className="h-3 w-3" />
      ) : (
        <CircleDashed className="h-3 w-3" />
      )}
      {label}
    </span>
  );
}

function BooleanChip({ label, active }: { label: string; active: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${
        active ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"
      }`}
    >
      {label}
    </span>
  );
}

function orderPayloadText(order: ReportOrderRow, key: string) {
  if (!order.payload || typeof order.payload !== "object" || Array.isArray(order.payload)) {
    return null;
  }
  const value = (order.payload as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function PaymentInbox({
  paused,
  revision,
  orders,
  checked,
  refreshing,
  error,
  refresh,
}: {
  paused: boolean;
  revision: number;
  orders: ReportOrderRow[];
  checked: string | null;
  refreshing: boolean;
  error: boolean;
  refresh: () => void;
}) {
  const open = useOrdersOpen(revision);
  const paid = orders.filter((order) => paymentKind(order) === "paid");
  const exceptions = orders.filter((order) => paymentKind(order) === "check");
  const active = paid.filter((order) => orderStatus(order) !== "ready");
  const delivered = paid.filter((order) => orderStatus(order) === "ready");
  function card(order: ReportOrderRow) {
    const step = workStep(orderStatus(order));
    return (
      <li
        key={order.id}
        className="grid min-w-0 gap-3 border-t border-slate-200 py-5 md:grid-cols-[1fr_1fr_auto] md:items-center"
      >
        <div className="min-w-0 break-words">
          <p className="font-semibold text-teal-800">R999 paid · {step.label}</p>
          <h3 className="mt-1 text-lg font-bold">
            {orderPayloadText(order, "propertyReference") ?? order.parcel_id}
          </h3>
          <p>
            {orderPayloadText(order, "customerEmail") ??
              shortId(order.user_id ?? "Account unavailable")}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Recorded {southAfricaTime(orderPayloadText(order, "recordedAt") ?? order.created_at)}
          </p>
          <p className="text-xs text-slate-500">Order {shortId(order.id)}</p>
        </div>
        <p className="text-base leading-6 text-slate-700">{step.hint}</p>
        <a
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#102638] px-4 py-3 font-semibold text-white"
          href={`/admin/fulfillment#order-${order.id}`}
        >
          {step.action}
        </a>
      </li>
    );
  }
  return (
    <section
      id="payments"
      data-done-for-you-admin-priority
      className="mt-6 scroll-mt-32 rounded-3xl border border-slate-200 bg-white p-4 text-[#102638] shadow-soft sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/admin/launch-readiness"
          className={`inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold ${open ? "bg-teal-50 text-teal-900" : "bg-amber-50 text-amber-900"}`}
        >
          {open === true
            ? "Public R999 checkout is on"
            : open === false
              ? "Public checkout is off"
              : open === null
                ? "Checkout status unavailable"
                : "Checking checkout…"}{" "}
          <ArrowRight className="ml-2 h-4 w-4" />
        </Link>
        <button
          className="min-h-11 rounded-xl border border-slate-300 px-4 font-semibold"
          type="button"
          onClick={refresh}
          disabled={refreshing}
        >
          {refreshing ? "Checking payments…" : "Refresh payments"}
        </button>
      </div>
      <h2 className="mt-4 text-2xl font-semibold">Paid investigations</h2>
      <p className="mt-1 text-sm leading-6 text-slate-600">
        Live Stripe payments in the latest 40 orders. Test orders are excluded.{" "}
        {paused
          ? "Automatic checks paused. Refresh payments to restart."
          : "Updates every minute for 30 minutes while this tab is visible."}
      </p>
      <div role="status" className="my-3 text-sm font-medium">
        {error ? (
          <p className="rounded-xl bg-amber-50 p-3 text-amber-950">
            Payments could not be loaded. Refresh before relying on this list.
          </p>
        ) : !checked ? (
          "Checking orders…"
        ) : (
          <>
            <span className="block text-slate-600">Last checked {southAfricaTime(checked)}</span>
            <span className="mt-1 block font-semibold">
              {active.length} to work on · {delivered.length} delivered
            </span>
          </>
        )}
      </div>
      {checked && !error && (
        <>
          {exceptions.length > 0 && (
            <div className="mb-4 rounded-xl bg-amber-50 p-4 text-amber-950">
              <strong>Payment details need checking</strong>
              <p>
                Match the Stripe receipt, customer and plot before starting work. These orders are
                excluded from sales.
              </p>
              {exceptions.map((order) => (
                <a
                  key={order.id}
                  href={`/admin/fulfillment#order-${order.id}`}
                  className="block py-2 font-semibold underline"
                >
                  Check order {shortId(order.id)}
                </a>
              ))}
            </div>
          )}
          {active.length > 0 ? (
            <ul>{active.map(card)}</ul>
          ) : (
            <p className="rounded-xl bg-slate-50 p-4">
              {paid.length
                ? "All matched payments shown here have delivered reports."
                : "No confirmed live R999 payments in these orders."}
            </p>
          )}
          {delivered.length > 0 && (
            <details className="my-3">
              <summary className="cursor-pointer py-3 font-semibold">
                Delivered investigations ({delivered.length})
              </summary>
              <ul>{delivered.map(card)}</ul>
            </details>
          )}
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-slate-600">
          For older work, open the investigation queue. If a customer has a receipt but no order
          appears, check Stripe before asking them to pay again.
        </p>
        <Link
          to="/investigator"
          className="inline-flex min-h-11 items-center gap-2 font-semibold underline"
        >
          Open investigation queue <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

function readableLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function shortId(value: string) {
  return value.length <= 14 ? value : `${value.slice(0, 8)}...${value.slice(-4)}`;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Not available";
  return date.toLocaleString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatMoney(cents: number) {
  return new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
