import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Map, Search, MapPin, FileText } from "lucide-react";
import { TopNav } from "@/components/layout/TopNav";
import { Footer } from "@/components/layout/Footer";
import { StandExample } from "./StandExample";
import type { SearchStart } from "@/components/map/SearchBar";
import { locatorEnabled } from "@/lib/search/mapLocator";
import { useOrdersOpen, stage } from "@/lib/buyerJourney";
import { SampleReport } from "@/components/humanReview/HumanReviewProof";

export function BuyerHome({
  pending = false,
  start,
}: {
  pending?: boolean;
  start?: (entry: SearchStart | "map") => void;
}) {
  const openForOrders = useOrdersOpen();
  const [mode, setMode] = useState<"erf" | "address">("erf");
  const [erf, setErf] = useState("");
  const [town, setTown] = useState("");
  const [address, setAddress] = useState("");
  useEffect(() => {
    if (!pending) stage("visit");
  }, [pending]);
  const canLocate = locatorEnabled();
  const field =
    "mt-1.5 min-h-12 w-full min-w-0 rounded-xl border border-[#abbac1] bg-white px-3 text-base font-medium text-[#122a3c] placeholder:text-[#607282] focus:outline-2 focus:outline-offset-1 focus:outline-[#116459]";
  return (
    <div className="min-h-dvh bg-[#f9f9f5] text-[#10293a]">
      <TopNav />
      <main id="main" className="mx-auto max-w-[1250px] px-5 pb-16 pt-24 sm:px-10 sm:pt-32">
        <section className="grid items-center gap-8 pb-12 lg:grid-cols-[1.08fr_1fr] lg:gap-14 lg:pb-20">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.15em] text-[#176657]">
              <MapPin size={16} />
              South African property checks
            </div>
            <h1 className="text-balance text-[clamp(2.45rem,5vw,4.5rem)] font-semibold leading-[1.02] tracking-[-.055em]">
              Know the property <span className="text-[#126557]">before you offer.</span>
            </h1>
            <p className="mt-5 max-w-lg text-[1.075rem] leading-7 text-[#42586a]">
              Check the plot behind the listing. See its outline where available and find out what
              to ask the seller before you commit.
            </p>
            <div
              className="mt-7 flex gap-5 border-b border-[#cad4d6]"
              role="group"
              aria-label="Find a property"
            >
              {(["erf", "address"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  className="min-h-11 border-b-[3px] border-transparent text-[15px] font-semibold text-[#486173] aria-pressed:border-[#d45312] aria-pressed:text-[#10293a]"
                  aria-pressed={mode === v}
                  onClick={() => setMode(v)}
                >
                  {v === "erf" ? "Erf number" : "Street address"}
                </button>
              ))}
              <button
                className="ml-auto flex min-h-11 items-center gap-1 text-sm font-semibold text-[#146357] hover:underline"
                disabled={pending}
                onClick={() => {
                  stage("map_open");
                  start?.("map");
                }}
              >
                <Map size={16} /> Map
              </button>
            </div>
            <form
              className="mt-5 text-sm font-semibold"
              onSubmit={(e) => {
                e.preventDefault();
                if (!start) return;
                stage(mode === "erf" ? "erf_search" : "address_search");
                start(
                  mode === "erf"
                    ? { lane: "erf", value: erf.trim(), town: town.trim() }
                    : { lane: "address", value: address.trim() },
                );
              }}
            >
              {mode === "erf" ? (
                <div className="grid grid-cols-[2fr_3fr] gap-3">
                  <label className="min-w-0">
                    Erf number
                    <input
                      className={field}
                      placeholder="e.g. 42"
                      required
                      pattern="[0-9]{1,7}"
                      title="Enter just the erf number"
                      maxLength={7}
                      inputMode="numeric"
                      value={erf}
                      onChange={(e) => setErf(e.target.value)}
                    />
                  </label>
                  <label className="min-w-0">
                    Town or suburb
                    <input
                      className={field}
                      placeholder="If known"
                      maxLength={80}
                      value={town}
                      onChange={(e) => setTown(e.target.value)}
                    />
                  </label>
                </div>
              ) : canLocate ? (
                <label>
                  Street address and town
                  <input
                    className={field}
                    required
                    minLength={3}
                    maxLength={180}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street number, street and town"
                  />
                </label>
              ) : (
                <p className="font-normal leading-6">
                  Address lookup is paused. You can pick a plot on the map or ask the agent for the
                  erf number, township and portion. An erf is the plot of land.
                </p>
              )}
              <p className="my-3 text-xs font-normal leading-5 text-[#485e6a]">
                {mode === "erf"
                  ? "An erf is a plot of land. Numbers repeat, so add the town if you can."
                  : canLocate
                    ? "Mapbox will use your search to place a temporary pin. Check the outline separately."
                    : "For a flat, also ask for the scheme and section number."}
              </p>
              {mode === "erf" || canLocate ? (
                <button
                  disabled={pending}
                  className="inline-flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl bg-[#102d41] px-6 text-base text-white transition-colors hover:bg-[#174967] disabled:opacity-60"
                >
                  <Search size={18} /> {pending ? "Preparing search…" : "Find my property"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    stage("map_open");
                    start?.("map");
                  }}
                  className="min-h-12 w-full rounded-xl bg-[#102d41] text-base text-white"
                >
                  Choose on the map
                </button>
              )}
              <p className="mt-3 text-center text-[13px] font-medium leading-5 text-[#466070]">
                Free search · No account needed · Coverage varies
              </p>
            </form>
            <a
              href="#example"
              onClick={() => stage("preview")}
              className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#126557] underline decoration-[#85b8ab] underline-offset-4"
            >
              <FileText size={17} />
              View free sample
            </a>
            <span className="ml-3 inline-block text-sm text-slate-600">
              Human review · R999 once-off
            </span>
          </div>
          <StandExample />
        </section>
        <section id="example" className="scroll-mt-6 border-t border-[#ccd6d6] pt-10">
          <div className="grid gap-4 md:grid-cols-2 md:gap-12">
            <h2 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              Would you pay for 800 m² if the diagram shows 750?
            </h2>
            <div>
              <p className="max-w-lg leading-7 text-slate-700">
                Investigate for free, or let a human reviewer check the available evidence for one
                property. The R999 report explains what conflicts, what’s missing and who can
                confirm it. Target delivery is about three business days in My Reports.
              </p>
              <Link
                to="/pricing"
                className="mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-[#146357] hover:underline"
              >
                What the R999 review covers <ArrowRight size={17} />
              </Link>
              {openForOrders === false && (
                <p className="text-sm text-slate-600">Paid orders are currently closed.</p>
              )}
            </div>
          </div>
          <div className="mt-7">
            <SampleReport />
          </div>
        </section>
        <section className="mt-12 grid gap-6 border-t border-[#ccd6d6] pt-8 md:grid-cols-3">
          {[
            [
              "How do I find an erf number?",
              "Get the township, erf and portion from the rates account or ask the agent. Match them to the survey diagram. A street address can cover several units.",
            ],
            [
              "Can I build a second dwelling?",
              "Ask the municipality for written zoning and consent requirements. Have a conveyancer check title restrictions and servitudes before relying on the extra unit.",
            ],
            [
              "What is a fair offer?",
              "Compare recent registered sales of similar properties. Check the dates, land size and condition. An asking price or municipal value alone is a poor guide.",
            ],
          ].map(([h, p]) => (
            <article key={h}>
              <h2 className="text-lg font-semibold">{h}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{p}</p>
            </article>
          ))}
        </section>
      </main>
      <Footer />
    </div>
  );
}
