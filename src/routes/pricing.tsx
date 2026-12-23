import { stage, useOrdersOpen } from "@/lib/buyerJourney";
import { createFileRoute, Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleAlert,
  FileCheck2,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { TopNav } from "@/components/layout/TopNav";
import { Footer } from "@/components/layout/Footer";
import { HumanReviewProof } from "@/components/humanReview/HumanReviewProof";
import { supabase } from "@/integrations/supabase/client";
import {
  pricingReturnPath,
  restorePricingSignInDraft,
  savePricingSignInDraft,
} from "@/lib/humanReview/signInHandoff";
import {
  DONE_FOR_YOU_INVESTIGATION_NAME,
  DONE_FOR_YOU_INVESTIGATION_TAGLINE,
  HUMAN_REVIEW_CONTEXT_MAX_LENGTH,
  HUMAN_REVIEW_FOCUS_OPTIONS,
  HUMAN_REVIEW_INTENDED_USE_OPTIONS,
  HUMAN_REVIEW_NOT_INCLUDED,
  HUMAN_REVIEW_SCOPE_ACKNOWLEDGEMENT,
  HUMAN_REVIEW_SCOPE_BOUNDARY,
  type HumanReviewFocus,
  type HumanReviewIntendedUse,
} from "@/lib/humanReview/scope";

import { isConfirmedParcelId } from "../../supabase/functions/_shared/easyErfStripePaymentContract";
import { rememberCheckout } from "@/lib/humanReview/checkoutReturn";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Done-for-You Property Investigation | Easy Erf" },
      {
        name: "description",
        content:
          "You choose the property. Easy Erf works through the standard property investigation for R999 once-off and delivers a Human-Reviewed Easy Erf Report.",
      },
      { property: "og:title", content: "Easy Erf Done-for-You Property Investigation" },
      {
        property: "og:description",
        content:
          "A R999 once-off done-for-you property investigation with a human-reviewed report, clear evidence, risks, unknowns and next checks.",
      },
      { property: "og:url", content: "/pricing" },
    ],
    links: [{ rel: "canonical", href: "/pricing" }],
  }),
  component: PricingPage,
});

const SIGN_IN_REQUIRED_MESSAGE =
  "Sign in before checkout so your done-for-you investigation and completed report stay attached to your Easy Erf account.";

function PricingPage() {
  // A different selection must discard the previous consent and any pending invitation.
  const search = useRouterState({ select: (state) => state.location.searchStr });
  const params = new URLSearchParams(search);
  const selectionKey =
    params.get("source") === "pilot"
      ? "pilot:" + search
      : "standard:" +
        JSON.stringify([
          params.get("parcelId"),
          params.get("propertyReference"),
          params.get("handoffDraft"),
        ]);
  return <PricingSelection key={selectionKey} />;
}

function PricingSelection() {
  const router = useRouter();
  useEffect(() => {
    stage("scope_view");
  }, []);
  const [navigationVersion, setNavigationVersion] = useState(0);
  const checkoutLifetime = useRef({ active: false, generation: 0, pending: false });
  const [focus, setFocus] = useState<HumanReviewFocus | null>(null);
  const [intendedUse, setIntendedUse] = useState<HumanReviewIntendedUse | null>(null);
  const [context, setContext] = useState("");
  const [scopeAcknowledged, setScopeAcknowledged] = useState(false);
  const [parcelId, setParcelId] = useState<string | null>(null);
  const [propertyReferenceHint, setPropertyReferenceHint] = useState("");
  const [sourceSurface, setSourceSurface] = useState<string | null>(null);
  const [selectionReady, setSelectionReady] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [signedInUserId, setSignedInUserId] = useState<string | null>(null);
  const authOwner = useRef<string | null | undefined>(undefined);
  const [handoffDraftId, setHandoffDraftId] = useState<string | null>(null);
  const [signInReturnPath, setSignInReturnPath] = useState("/pricing");
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [plotNeedsSaving, setPlotNeedsSaving] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const [invitation, setInvitation] = useState<{
    owner: string;
    parcel: string;
    property: string;
    deadline: number;
  } | null>(null);
  const [checkingInvite, setCheckingInvite] = useState(false);

  const invalidateCheckout = useCallback(() => {
    const lifetime = checkoutLifetime.current;
    lifetime.generation += 1;
    lifetime.pending = false;
    if (lifetime.active) {
      setInvitation(null);
      setCheckingInvite(false);
      setCheckoutLoading(false);
      setPlotNeedsSaving(false);
      setCheckoutError(null);
    }
  }, []);

  useEffect(() => {
    const lifetime = checkoutLifetime.current;
    lifetime.active = true;
    const unsubscribeNavigation = router.subscribe("onBeforeNavigate", () => {
      invalidateCheckout();
      lifetime.active = false;
    });
    const unsubscribeResolved = router.subscribe("onResolved", () => {
      const returning = !lifetime.active;
      lifetime.active = router.state.location.pathname === "/pricing";
      if (returning && lifetime.active) setNavigationVersion((v) => v + 1);
    });
    return () => {
      lifetime.active = false;
      invalidateCheckout();
      unsubscribeNavigation();
      unsubscribeResolved();
    };
  }, [router, invalidateCheckout]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    setParcelId(params.get("parcelId")?.trim() || null);
    setPropertyReferenceHint(params.get("propertyReference")?.trim() || "");
    setSourceSurface(params.get("source"));
    setHandoffDraftId(params.get("handoffDraft"));
    setSignInReturnPath(pricingReturnPath(window.location.search));
    setSelectionReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    let authEventObserved = false;
    function applyUser(user: { id: string; email?: string } | null) {
      if (!active) return;
      const nextOwner = user?.id ?? null;
      if (authOwner.current !== nextOwner) invalidateCheckout();
      if (
        authOwner.current !== undefined &&
        authOwner.current !== null &&
        authOwner.current !== nextOwner
      ) {
        setFocus(null);
        setIntendedUse(null);
        setContext("");
        setScopeAcknowledged(false);
      }
      authOwner.current = nextOwner;
      setSignedInUserId(nextOwner);
      setSignedInEmail(user?.email ?? null);
      setAuthReady(true);
    }
    void supabase.auth.getUser().then(({ data }) => {
      if (!authEventObserved) applyUser(data.user);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventObserved = true;
      applyUser(session?.user ?? null);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [invalidateCheckout]);

  useEffect(() => {
    if (!authReady || !signedInUserId || !parcelId || !handoffDraftId) return;
    try {
      const draft = restorePricingSignInDraft(
        window.sessionStorage,
        handoffDraftId,
        parcelId,
        signedInUserId,
      );
      if (draft) {
        setFocus(draft.focus);
        setIntendedUse(draft.intendedUse);
        setContext(draft.context);
        setScopeAcknowledged(false);
      } else {
        setHandoffError(
          "Your sign-in answers are unavailable in this tab. The selected property is retained; please check your questions before continuing.",
        );
      }
    } catch {
      setHandoffError(
        "Your browser could not restore your sign-in answers. The selected property is retained.",
      );
    }
    setHandoffDraftId(null);
  }, [authReady, signedInUserId, parcelId, handoffDraftId]);

  const signInHref = `/auth?redirect=${encodeURIComponent(signInReturnPath)}`;
  function prepareSignIn(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!parcelId || (!focus && !context && !intendedUse)) return;
    try {
      const draftId = crypto.randomUUID();
      savePricingSignInDraft(window.sessionStorage, draftId, {
        parcelId,
        ownerId: signedInUserId,
        focus,
        intendedUse,
        context,
      });
      event.currentTarget.href = `/auth?redirect=${encodeURIComponent(pricingReturnPath(window.location.search, draftId))}`;
    } catch {
      event.preventDefault();
      setHandoffError(
        "Your browser could not retain these answers for sign-in. Keep this page open and sign in in another tab before continuing.",
      );
    }
  }

  useEffect(() => {
    if (focus !== "intended_use") setIntendedUse(null);
  }, [focus]);

  // The source identifies which screen to ask for. It never grants eligibility.
  const privateVisit = sourceSurface === "pilot";
  const publicOpen = useOrdersOpen();
  const hostedVisit = privateVisit || publicOpen === true;
  useEffect(() => {
    if (!hostedVisit || !authReady || !signedInUserId || !isConfirmedParcelId(parcelId)) return;
    const generation = checkoutLifetime.current.generation;
    let active = true;
    let timer: number | undefined;
    const current = () =>
      active &&
      checkoutLifetime.current.active &&
      checkoutLifetime.current.generation === generation &&
      authOwner.current === signedInUserId;
    const started = performance.now();
    setCheckingInvite(true);
    async function checkInvitation() {
      try {
        const { data, error } = await supabase.functions.invoke("easy-erf-r999-checkout", {
          body: { action: privateVisit ? "pilot_availability" : "public_availability", parcelId },
        });
        if (error?.context instanceof Response && [403, 409].includes(error.context.status)) {
          const failure = await error.context.json().catch(() => null);
          if (current() && failure?.code === "EMAIL_UNCONFIRMED")
            setCheckoutError("Confirm your email address before ordering.");
          if (current() && failure?.code === "PLOT_NOT_CONFIRMED") setPlotNeedsSaving(true);
          return;
        }
        if (
          error ||
          !current() ||
          data?.ok !== true ||
          data.available !== true ||
          data.ownerId !== signedInUserId ||
          data.parcelId !== parcelId ||
          typeof data.property !== "string" ||
          !data.property.trim() ||
          (privateVisit && (!Number.isSafeInteger(data.remainingMs) || data.remainingMs > 900_000))
        )
          return;
        const deadline = privateVisit ? started + data.remainingMs : Infinity;
        if (deadline <= performance.now()) return;
        setInvitation({
          owner: data.ownerId,
          parcel: data.parcelId,
          property: data.property,
          deadline,
        });
        if (privateVisit)
          timer = window.setTimeout(() => {
            if (active) invalidateCheckout();
          }, deadline - performance.now());
      } catch {
        // Leave the closed page visible if the server cannot confirm eligibility.
      } finally {
        if (current()) setCheckingInvite(false);
      }
    }
    void checkInvitation();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    navigationVersion,
    hostedVisit,
    privateVisit,
    authReady,
    signedInUserId,
    parcelId,
    invalidateCheckout,
  ]);

  const invited =
    hostedVisit &&
    invitation !== null &&
    invitation.owner === signedInUserId &&
    invitation.parcel === parcelId;
  const propertyReference = invited
    ? invitation.property
    : propertyReferenceHint.trim() || parcelId || "";
  // This filters incomplete references. The server must verify the order and the property.
  const hasConfirmedParcel = isConfirmedParcelId(parcelId);
  const selectedFocus = useMemo(
    () => HUMAN_REVIEW_FOCUS_OPTIONS.find((option) => option.id === focus) ?? null,
    [focus],
  );

  const showCheckout = selectionReady && hasConfirmedParcel && hostedVisit && invited;
  const canCheckout = Boolean(
    showCheckout &&
    hasConfirmedParcel &&
    focus &&
    (focus !== "intended_use" || intendedUse) &&
    context.length <= HUMAN_REVIEW_CONTEXT_MAX_LENGTH &&
    scopeAcknowledged,
  );

  async function startHumanReviewCheckout() {
    if (
      !focus ||
      !parcelId ||
      !canCheckout ||
      !checkoutLifetime.current.active ||
      checkoutLifetime.current.pending
    )
      return;
    const initiatingOwner = authOwner.current;
    if (!authReady || !initiatingOwner || signedInUserId !== initiatingOwner) {
      setCheckoutError(SIGN_IN_REQUIRED_MESSAGE);
      return;
    }
    const generation = ++checkoutLifetime.current.generation;
    checkoutLifetime.current.pending = true;
    const isCurrent = () =>
      checkoutLifetime.current.active &&
      checkoutLifetime.current.generation === generation &&
      authOwner.current === initiatingOwner &&
      invited &&
      performance.now() < invitation.deadline;
    stage("checkout_start");
    setCheckoutLoading(true);
    setPlotNeedsSaving(false);
    setCheckoutError(null);

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (!isCurrent()) return;
      if (userError || !userData.user) {
        setSignedInEmail(null);
        setCheckoutError(SIGN_IN_REQUIRED_MESSAGE);
        return;
      }

      if (userData.user.id !== initiatingOwner) {
        throw new Error(
          "Your account changed. Check your investigation answers before trying again.",
        );
      }

      setSignedInEmail(userData.user.email ?? null);
      const { data, error } = await supabase.functions.invoke("easy-erf-r999-checkout", {
        body: {
          focus,
          intendedUse,
          context: context.trim() || null,
          parcelId,
          propertyReferenceHint: propertyReference,
          sourceSurface,
          scopeAcknowledged,
        },
      });
      if (!isCurrent()) return;
      const checkoutMode = data?.mode;
      if (error || !data?.ok || checkoutMode !== "live" || typeof data?.url !== "string") {
        // FunctionsHttpError keeps the server's useful explanation in its response.
        // Do not replace it with the SDK's generic non-2xx status message.
        let missingPlot = data?.code === "PLOT_NOT_CONFIRMED";
        let checkoutMessage = typeof data?.error === "string" ? data.error : null;
        if (!checkoutMessage && error?.context instanceof Response) {
          const failure = await error.context.json().catch(() => null);
          if (!isCurrent()) return;
          missingPlot = failure?.code === "PLOT_NOT_CONFIRMED";
          if (typeof failure?.error === "string") checkoutMessage = failure.error;
        }
        setPlotNeedsSaving(missingPlot);
        throw new Error(checkoutMessage ?? "Secure checkout is unavailable. Please try again.");
      }

      const url = new URL(data.url);
      const wrongHost =
        url.hostname !== "checkout.stripe.com" || typeof data.sessionId !== "string";
      if (url.protocol !== "https:" || wrongHost || url.port || url.username || url.password) {
        throw new Error("Secure checkout returned an invalid destination.");
      }
      rememberCheckout(
        initiatingOwner,
        parcelId,
        checkoutMode,
        data.reviewRequestId,
        url,
        data.sessionId,
      );
      window.location.assign(url.toString());
    } catch (error) {
      if (isCurrent()) {
        stage("checkout_failure");
        setCheckoutError(
          error instanceof Error ? error.message : "Secure checkout is unavailable.",
        );
      }
    } finally {
      if (isCurrent()) {
        checkoutLifetime.current.pending = false;
        setCheckoutLoading(false);
      }
    }
  }

  if (!showCheckout) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F7FBFF]">
        <TopNav signInHref={signInHref} onSignIn={prepareSignIn} />
        <main className="ee-workspace mx-auto w-full max-w-5xl flex-1 px-4 pb-20 pt-28 sm:px-6">
          <header className="overflow-hidden rounded-[2rem] bg-[#0D1B2A] px-5 py-8 text-white shadow-[0_28px_80px_-55px_rgba(13,27,42,0.75)] sm:px-8 sm:py-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#FFB86B]">
              <ShieldCheck className="h-3.5 w-3.5" /> {DONE_FOR_YOU_INVESTIGATION_NAME} · R999
            </div>
            <h1 className="mt-4 max-w-4xl text-balance text-3xl font-semibold tracking-tight sm:text-5xl">
              {DONE_FOR_YOU_INVESTIGATION_TAGLINE}
            </h1>
            {privateVisit ? (
              <div role="status" className="mt-4 text-sm font-semibold text-amber-200">
                {!authReady || checkingInvite ? (
                  "Checking your invitation…"
                ) : !signedInUserId ? (
                  <a href={signInHref} className="inline-flex min-h-11 items-center underline">
                    Sign in to check your invitation
                  </a>
                ) : plotNeedsSaving && parcelId ? (
                  <>
                    <p>
                      Confirm this plot before ordering. Select the matching outline, check the erf
                      and portion, then choose Save plot. Reopen this invitation afterwards.
                    </p>
                    <a
                      className="mt-2 inline-flex min-h-11 items-center underline"
                      href={`/?officialParcel=${encodeURIComponent(parcelId)}&fromSaved=1`}
                    >
                      Check this plot on the map
                    </a>
                  </>
                ) : (
                  "Checkout is unavailable for this account and plot. Check your invitation with Easy Erf."
                )}
              </div>
            ) : publicOpen === undefined ? (
              <p role="status" className="mt-4 text-sm font-semibold text-amber-200">
                Checking whether you can order a review…
              </p>
            ) : publicOpen === null ? (
              <p role="status" className="mt-4 text-sm font-semibold text-amber-200">
                We couldn’t check availability. Refresh this page to try again, or investigate for
                free.
              </p>
            ) : publicOpen ? (
              <div role="status" className="mt-5 text-base font-semibold text-amber-200">
                {!selectionReady || !authReady || checkingInvite ? (
                  "Checking your property…"
                ) : !hasConfirmedParcel ? (
                  <a href="/" className="inline-flex min-h-11 items-center underline">
                    Choose and save a plot on the map to order
                  </a>
                ) : !signedInUserId ? (
                  <a
                    href={signInHref}
                    onClick={prepareSignIn}
                    className="inline-flex min-h-11 items-center underline"
                  >
                    Sign in or create an account to order
                  </a>
                ) : (
                  (checkoutError ??
                  (plotNeedsSaving && parcelId ? (
                    <>
                      <p>
                        Save this plot to your account first. Then choose Investigate it for me.
                      </p>
                      <a
                        className="inline-flex min-h-11 items-center underline"
                        href={"/?officialParcel=" + encodeURIComponent(parcelId) + "&fromSaved=1"}
                      >
                        Open this plot on the map
                      </a>
                    </>
                  ) : (
                    "We could not verify this plot. Check your saved properties or try again."
                  )))
                )}
              </div>
            ) : (
              <p className="mt-4 text-sm font-semibold text-amber-200">
                Paid orders are closed. Free property research is available.
              </p>
            )}
            <p className="mt-4 max-w-3xl text-sm leading-7 text-white/68 sm:text-base">
              Erf numbers repeat across South Africa. Confirm the plot before ordering. For R999
              once off, a reviewer checks the available records, explains any conflicts and lists
              the questions to resolve before you commit.
            </p>
          </header>

          <HumanReviewProof />

          <section className="mt-6 rounded-[2rem] border border-[#0D1B2A]/10 bg-white p-6 shadow-soft sm:p-8">
            <div className="flex items-start gap-4">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#FFF3E8] text-[#B24A00]">
                <MapPin className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#FF6A00]">
                  Property confirmation required
                </div>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0D1B2A]">
                  Check which property you are buying.
                </h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-[#64748B]">
                  Check the erf number, portion and township against the seller’s documents. A
                  street address or a map pin alone cannot confirm a parcel or sectional title unit.
                </p>
              </div>
            </div>
            <Link
              to="/"
              className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#FF6A00] px-6 py-3 text-sm font-semibold text-white hover:bg-[#ff7d1f]"
            >
              Find and confirm property on map <ArrowRight className="h-4 w-4" />
            </Link>
          </section>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F7FBFF]">
      <TopNav signInHref={signInHref} onSignIn={prepareSignIn} />
      <main className="ee-workspace mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-28 sm:px-6">
        <header className="overflow-hidden rounded-[2rem] bg-[#0D1B2A] px-5 py-8 text-white shadow-[0_28px_80px_-55px_rgba(13,27,42,0.75)] sm:px-8 sm:py-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#FFB86B]">
            <ShieldCheck className="h-3.5 w-3.5" /> {DONE_FOR_YOU_INVESTIGATION_NAME} · R999
          </div>
          <h1 className="mt-4 max-w-4xl text-balance text-3xl font-semibold tracking-tight sm:text-5xl">
            {DONE_FOR_YOU_INVESTIGATION_TAGLINE}
          </h1>
          <p className="mt-4 max-w-3xl text-sm leading-7 text-white/68 sm:text-base">
            {privateVisit && invited && (
              <strong className="mb-2 block text-amber-200">
                Private invitation · one purchase. Start within your invitation window. The Stripe
                page expires after 31 minutes. Keep it private.
              </strong>
            )}
            {!privateVisit && (
              <strong className="mb-2 block text-amber-200">
                One property · R999 once off. Choose a focus, confirm the scope and pay securely on
                Stripe. Track your investigation in Done-for-You Reports.
              </strong>
            )}
            Check the identifier below against the seller’s records before paying. A human reviewer
            will check the available evidence and flag any gaps.
          </p>
          <div className="mt-6 max-w-3xl rounded-[1.25rem] border border-white/10 bg-white/[0.06] p-4">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
              Property to check
            </div>
            <div className="mt-1 break-words text-sm font-semibold text-white">
              {propertyReference}
            </div>
            {privateVisit && (
              <div className="mt-1 break-all text-[11px] text-white/50">Parcel ID: {parcelId}</div>
            )}
            <p className="mt-2 text-xs leading-5 text-white/55">
              The done-for-you investigation is locked to this parcel. If this is not the correct
              property, change it before payment.
            </p>
            <Link
              to="/"
              className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#FFB86B] hover:text-white"
            >
              Change property on map <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>

        <details className="mt-5">
          <summary className="min-h-11 cursor-pointer font-semibold">
            View investigation scope and sample report
          </summary>
          <HumanReviewProof />
        </details>

        <section className="mt-6 rounded-[1.5rem] border border-[#0D1B2A]/10 bg-white px-5 py-4 shadow-soft sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-semibold text-[#0D1B2A]">
                Your investigation stays in your Easy Erf account
              </div>
              <p className="mt-1 text-xs leading-5 text-[#64748B]">
                {signedInEmail
                  ? `Signed in as ${signedInEmail}. Your paid investigation, progress and completed report will stay in this account.`
                  : "Sign in before payment so the paid done-for-you investigation, progress and completed report remain attached to the same account."}
              </p>
            </div>
            {authReady && !signedInEmail ? (
              <a
                href={signInHref}
                onClick={prepareSignIn}
                className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full border border-[#0D1B2A]/10 bg-[#F7FBFF] px-4 py-2 text-sm font-semibold text-[#0D1B2A] hover:border-[#FF6A00]/40"
              >
                Sign in / create account
              </a>
            ) : null}
          </div>
          {handoffError && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {handoffError}
            </p>
          )}
        </section>

        <section className="mt-5 rounded-[2rem] border border-[#0D1B2A]/10 bg-white p-5 shadow-soft sm:p-7">
          <div className="max-w-3xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#FF6A00]">
              Step 1 · Tell us what matters most
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0D1B2A]">
              Where should the reviewer put extra attention?
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#64748B]">
              Every R999 order includes the standard Easy Erf investigation. This choice sets the
              emphasis; it does not reduce the work to one narrow question.
            </p>
          </div>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {HUMAN_REVIEW_FOCUS_OPTIONS.map((option) => {
              const selected = focus === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setFocus(option.id)}
                  className={
                    selected
                      ? "rounded-[1.35rem] border-2 border-[#FF6A00] bg-[#FFF7ED] p-5 text-left shadow-sm"
                      : "rounded-[1.35rem] border border-[#0D1B2A]/10 bg-white p-5 text-left transition hover:border-[#FF6A00]/40 hover:bg-[#fffaf2]"
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-base font-semibold text-[#0D1B2A]">{option.label}</div>
                      <p className="mt-2 text-sm leading-6 text-[#64748B]">{option.description}</p>
                    </div>
                    <span
                      className={
                        selected
                          ? "grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#FF6A00] text-white"
                          : "grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[#0D1B2A]/15 text-transparent"
                      }
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          {focus === "intended_use" ? (
            <div className="mt-5 rounded-[1.5rem] border border-[#0D1B2A]/10 bg-[#F7FBFF] p-5">
              <div className="text-sm font-semibold text-[#0D1B2A]">
                Choose the intended use to emphasize
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {HUMAN_REVIEW_INTENDED_USE_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setIntendedUse(option.id)}
                    className={
                      intendedUse === option.id
                        ? "rounded-2xl border border-[#FF6A00] bg-white px-4 py-3 text-left text-sm font-semibold text-[#0D1B2A] ring-2 ring-[#FF6A00]/10"
                        : "rounded-2xl border border-[#D9E6F2] bg-white px-4 py-3 text-left text-sm font-semibold text-[#0D1B2A] hover:border-[#FF6A00]/40"
                    }
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <section className="mt-5 rounded-[2rem] border border-[#0D1B2A]/10 bg-white p-5 shadow-soft sm:p-7">
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#FF6A00]">
            Step 2 · Optional context
          </div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[#0D1B2A]">
            Tell the reviewer what you are considering.
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[#64748B]">
            Example: “I’m considering buying this vacant erf and eventually building a family home.”
            This helps prioritize the investigation but does not create professional-advice scope.
          </p>
          <textarea
            value={context}
            onChange={(event) => setContext(event.target.value)}
            maxLength={HUMAN_REVIEW_CONTEXT_MAX_LENGTH}
            rows={5}
            placeholder="Optional situation context"
            className="mt-4 w-full resize-y rounded-[1.25rem] border border-[#D9E6F2] bg-[#F7FBFF] px-4 py-3 text-sm leading-6 text-[#0D1B2A] outline-none focus:border-[#FF6A00]"
          />
          <div className="mt-1 text-right text-[10px] text-[#64748B]">
            {context.length}/{HUMAN_REVIEW_CONTEXT_MAX_LENGTH}
          </div>
        </section>

        <section className="mt-5 rounded-[2rem] border border-[#F59E0B]/30 bg-[#fffbeb] p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#92400E]" />
            <div>
              <h2 className="text-lg font-semibold text-[#0D1B2A]">Clear scope boundary</h2>
              <p className="mt-2 text-sm leading-6 text-[#0D1B2A]/72">
                {HUMAN_REVIEW_SCOPE_BOUNDARY}
              </p>
            </div>
          </div>
          <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {HUMAN_REVIEW_NOT_INCLUDED.map((item) => (
              <div
                key={item}
                className="rounded-2xl border border-[#F59E0B]/20 bg-white/80 px-4 py-3 text-xs leading-5 text-[#0D1B2A]/72"
              >
                {item}
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs leading-5 text-[#92400E]">
            Easy Erf may use builder/QS/customer-supplied costs in deterministic scenario
            calculations, but the R999 investigation does not invent a construction quotation or
            per-m² build-cost estimate.
          </p>
          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-[#F59E0B]/25 bg-white/90 p-4">
            <input
              type="checkbox"
              checked={scopeAcknowledged}
              onChange={(event) => setScopeAcknowledged(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#FF6A00]"
            />
            <span className="text-sm leading-6 text-[#0D1B2A]">
              <strong>Required:</strong> {HUMAN_REVIEW_SCOPE_ACKNOWLEDGEMENT} I have checked that
              the property identifier above is the one I want investigated.
            </span>
          </label>
        </section>

        <section className="mt-5 overflow-hidden rounded-[2rem] border border-[#FF6A00]/30 bg-white shadow-soft">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.55fr)]">
            <div className="p-5 sm:p-7">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#FF6A00]">
                Your investigation brief
              </div>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0D1B2A]">
                {selectedFocus?.label ?? "Choose an emphasis above"}
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#64748B]">
                Confirmed property: {propertyReference}
              </p>
              <p className="mt-1 break-all text-[11px] text-[#64748B]">Parcel ID: {parcelId}</p>
              <p className="mt-3 max-w-2xl text-sm font-medium leading-6 text-[#0D1B2A]">
                The standard Easy Erf investigation is included. The selected option tells the
                reviewer where to spend extra attention.
              </p>
              {focus === "intended_use" && intendedUse ? (
                <p className="mt-3 rounded-2xl bg-[#F7FBFF] px-4 py-3 text-sm font-semibold text-[#0D1B2A]">
                  Intended use:{" "}
                  {
                    HUMAN_REVIEW_INTENDED_USE_OPTIONS.find((option) => option.id === intendedUse)
                      ?.label
                  }
                </p>
              ) : null}
            </div>
            <div className="flex flex-col justify-center border-t border-[#0D1B2A]/10 bg-[#F7FBFF] p-5 lg:border-l lg:border-t-0 sm:p-7">
              <div className="flex items-end gap-2">
                <span className="text-4xl font-semibold tracking-tight text-[#0D1B2A]">R999</span>
                <span className="pb-1 text-xs text-[#64748B]">
                  once-off · one property · no subscription
                </span>
              </div>
              <button
                type="button"
                disabled={!canCheckout || checkoutLoading}
                onClick={() => void startHumanReviewCheckout()}
                className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#FF6A00] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#ff7d1f] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {checkoutLoading
                  ? "Opening secure checkout…"
                  : "Investigate this property for me · R999"}
                <ArrowUpRight className="h-4 w-4" />
              </button>
              {!focus ? (
                <p className="mt-2 text-xs text-[#64748B]">Choose what matters most first.</p>
              ) : null}
              {focus === "intended_use" && !intendedUse ? (
                <p className="mt-2 text-xs text-[#64748B]">Choose the intended use first.</p>
              ) : null}
              {focus && (focus !== "intended_use" || intendedUse) && !scopeAcknowledged ? (
                <p className="mt-2 text-xs text-[#64748B]">
                  Acknowledge the investigation scope before checkout.
                </p>
              ) : null}
              {checkoutError ? (
                <div
                  role="alert"
                  className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-medium leading-6 text-red-900"
                >
                  <span>{checkoutError}</span>
                  <Link className="mt-2 block font-semibold underline" to="/orders">
                    Check Done-for-You Reports
                  </Link>
                  {plotNeedsSaving && parcelId && (
                    <a
                      className="mt-2 flex min-h-11 items-center font-semibold underline"
                      href={`/?officialParcel=${encodeURIComponent(parcelId)}&fromSaved=1`}
                    >
                      Return to the selected plot
                    </a>
                  )}
                </div>
              ) : null}
              {checkoutError === SIGN_IN_REQUIRED_MESSAGE ? (
                <a
                  href={signInHref}
                  onClick={prepareSignIn}
                  className="mt-2 inline-flex text-xs font-semibold text-[#0D1B2A] underline decoration-[#FF6A00]/40 underline-offset-4"
                >
                  Sign in, then return to this property
                </a>
              ) : null}
              <p className="mt-3 text-[11px] leading-5 text-[#64748B]">
                One-time R999 payment. No recurring subscription. Stripe handles payment only. Your
                confirmed property and investigation brief stay in Easy Erf. After payment you
                return to Done-for-You Reports.
              </p>
            </div>
          </div>
        </section>

        <section className="mt-5 rounded-[1.75rem] border border-[#0D1B2A]/10 bg-white p-5">
          <FileCheck2 className="h-5 w-5 text-[#FF6A00]" />
          <h2 className="mt-3 text-lg font-semibold text-[#0D1B2A]">
            Already started the investigation yourself?
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#64748B]">
            We do not throw that work away. The done-for-you service uses the same confirmed parcel
            and property file, reviews what is already complete, then continues the standard
            investigation from there.
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
