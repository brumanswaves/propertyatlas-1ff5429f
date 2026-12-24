import { publicPageHead } from "@/lib/seo";
import { useOrdersOpen } from "@/lib/buyerJourney";
import { createFileRoute } from "@tanstack/react-router";
import {
  MarketingPage,
  NumberedStep,
  SectionHeading,
  Card,
  CTASection,
} from "@/components/layout/MarketingPage";
import {
  Search,
  ClipboardCheck,
  FileSearch2,
  Calculator,
  Building2,
  FileText,
  UserCheck,
  ReceiptText,
  CheckCircle2,
} from "lucide-react";
import {
  DONE_FOR_YOU_PROPERTY_DATA_REPORT_COPY,
  DONE_FOR_YOU_STANDARD_INVESTIGATION_ITEMS,
} from "@/lib/humanReview/scope";

export const Route = createFileRoute("/how-it-works")({
  head: () =>
    publicPageHead(
      "/how-it-works",
      "Buying Land in South Africa: Property Checks | Easy Erf",
      "Learn how to find an erf, compare vacant plots, check survey diagrams, zoning, title and development questions before buying property in South Africa.",
    ),
  component: HowItWorks,
});

const STEPS = [
  {
    icon: Search,
    title: "Tap a plot on the satellite map",
    text: "Use Locate me or search for an erf. Tap inside its outline and check the number, town and portion. If the plot is unclear, zoom in before saving.",
  },
  {
    icon: ClipboardCheck,
    title: "Save and compare plots",
    text: "Save two plots, then tap Compare in My Properties. With more than two saved, pick the other plot. Check Land for outlines, Costs for asking prices and Before you buy for questions to take to the agent. Tap Save to account to reopen the pair and prices on another device.",
  },
  {
    icon: FileSearch2,
    title: "Check the property details",
    text: "Open the plot and choose Investigate this property. Guided Investigation takes you through the address, survey diagram, title, zoning and site checks. Skip missing items and return to them later.",
  },
  {
    icon: Calculator,
    title: "Run the numbers",
    text: "Add listings or recent sales. Pick a strategy and enter your costs. Keep estimates separate from confirmed amounts.",
  },
  {
    icon: Building2,
    title: "Explore Site Potential",
    text: "Site Potential shows where a building might fit. The deterministic build envelope and street-side build-line view depend on the boundaries, planning controls and assumptions you use. Check with the municipality before relying on them.",
  },
  {
    icon: FileText,
    title: "Review your Easy Erf Report",
    text: "Review the supporting records, check what is missing and revisit skipped steps. Save your work before leaving the plot.",
  },
];

const DONE_FOR_YOU_STEPS = [
  [
    "1",
    "Confirm the property",
    "The R999 service cannot begin from a typed Erf number alone. Confirm the exact parcel on the Easy Erf map first.",
  ],
  [
    "2",
    "Tell us what matters most",
    "Choose an overall check, explore the plot’s potential or ask about a specific use.",
  ],
  [
    "3",
    "Review the once-off R999 price",
    "When ordering is available, check the exact plot, scope and fee before paying.",
  ],
  [
    "4",
    "Easy Erf does the investigation",
    "We reuse work already completed, work through the standard Easy Erf investigation, review one third-party property data report during Early Access where available, and keep missing evidence explicit.",
  ],
  [
    "5",
    "A human reviewer checks the file",
    "The reviewer checks the evidence, contradictions, assumptions and selected emphasis before the report is delivered.",
  ],
  [
    "6",
    "Read the reviewed report",
    "Find it under My Properties in Done-for-You Reports. Start with the bottom line, then check the risks and unknowns.",
  ],
] as const;

const HUMAN_REVIEW_OUTPUT = [
  "What do we know?",
  "What appears possible?",
  "What could be a problem?",
  "What do we not know yet?",
  "What should be verified next?",
] as const;

function HowItWorks() {
  const openForOrders = useOrdersOpen();
  return (
    <MarketingPage
      eyebrow="How it works"
      title="From a plot on the map to a property decision"
      subtitle="Save your shortlist, compare two plots and investigate the one you prefer."
      intro={
        openForOrders === false
          ? "The guided investigation is free. Paid orders are closed. You can still see what the R999 human review covers."
          : openForOrders
            ? "Work through the checks for free or choose a human review for R999."
            : "Start a free guided investigation or see what the R999 human review covers."
      }
      heroCta={{ label: "Find a Property", to: "/" }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        {STEPS.map((step, index) => {
          const Icon = step.icon;
          return (
            <NumberedStep key={step.title} step={index + 1} title={step.title}>
              <span className="inline-flex items-start gap-2">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                {step.text}
              </span>
            </NumberedStep>
          );
        })}
      </div>

      <section className="mt-12">
        <SectionHeading
          title="Before buying vacant land in South Africa"
          subtitle="Use these checks before signing an offer or committing to a design."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Card title="Confirm the erf and survey record">
            Match the erf, township and portion to the seller's records. Compare the advertised land
            size with the cadastral area and request the relevant Surveyor-General diagram.
          </Card>
          <Card title="Check title restrictions and access">
            Ask for the title deed and check restrictions, servitudes and access rights with the
            appropriate professional. Make sure the land being offered matches the records.
          </Card>
          <Card title="Check zoning and services">
            Confirm the permitted use and planning controls with the municipality. Ask about water,
            sewerage, electricity, access and potential connection costs before budgeting.
          </Card>
          <Card title="Compare the costs and outstanding risks">
            Compare asking prices per square metre, investigate site constraints and record
            unanswered questions. Allow for further professional investigations where necessary.
          </Card>
        </div>
      </section>

      <section className="mt-14">
        <SectionHeading
          eyebrow="Choose your path"
          title="Do the investigation yourself or let Easy Erf do it for you"
          subtitle="Start with the exact plot. Keep your research together as you go."
        />
        <div className="grid gap-4 md:grid-cols-2">
          <Card icon={<ClipboardCheck className="h-5 w-5" />} title="Investigate it yourself">
            Follow the instructions for each check. View all steps lets you return to missing
            information.
          </Card>
          <Card
            icon={<UserCheck className="h-5 w-5" />}
            title="Done-for-You Property Investigation · R999"
            accent
          >
            A human reviewer checks your property file, looks for conflicting evidence and explains
            the risks and next steps. One property, no subscription.
          </Card>
        </div>
      </section>

      <section className="mt-14 overflow-hidden rounded-[2rem] border border-[#FF6A00]/25 bg-gradient-to-br from-[#fff8ec] via-white to-[#F7FBFF] p-6 shadow-soft sm:p-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(18rem,0.9fr)]">
          <div>
            <div className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#B24A00]">
              <ReceiptText className="h-4 w-4" /> R999 Done-for-You Investigation
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0D1B2A]">
              How the R999 review works when orders are open
            </h2>
            <div className="mt-5 space-y-3">
              {DONE_FOR_YOU_STEPS.map(([number, title, body]) => (
                <div
                  key={number}
                  className="flex gap-3 rounded-2xl border border-[#0D1B2A]/8 bg-white/80 p-4"
                >
                  <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0D1B2A] text-xs font-bold text-white">
                    {number}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[#0D1B2A]">{title}</div>
                    <p className="mt-1 text-xs leading-5 text-[#64748B]">{body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[1.5rem] bg-[#0D1B2A] p-5 text-white sm:p-6">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#FFB86B]">
              Standard investigation we work through
            </div>
            <div className="mt-4 space-y-3">
              {DONE_FOR_YOU_STANDARD_INVESTIGATION_ITEMS.map((item) => (
                <div key={item} className="flex items-start gap-2 text-sm leading-6 text-white/85">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#FF8A33]" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
            <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-xs leading-5 text-white/65">
              {DONE_FOR_YOU_PROPERTY_DATA_REPORT_COPY}
            </div>
          </div>
        </div>
      </section>

      <section className="mt-12">
        <SectionHeading
          eyebrow="The final report"
          title="Five questions your report should answer"
          subtitle="Start with the decision you need to make."
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {HUMAN_REVIEW_OUTPUT.map((item) => (
            <div
              key={item}
              className="rounded-2xl border border-border bg-card p-4 text-sm font-semibold text-foreground shadow-soft"
            >
              <CheckCircle2 className="mb-2 h-4 w-4 text-accent" />
              {item}
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12 rounded-3xl border border-border bg-card p-8 shadow-soft">
        <SectionHeading
          eyebrow="Coverage"
          title="Deep coverage grows municipality by municipality"
          subtitle="The most detailed planning checks currently focus on Kouga and St Francis."
        />
        <p className="text-sm leading-relaxed text-muted-foreground">
          Records vary by municipality. Confirm missing title, zoning and survey details with the
          relevant office before relying on them.
        </p>
      </section>

      <CTASection
        title="You choose the property. We do the investigation."
        description="Find your plot on the map or read about the R999 service."
        primary={{ label: "Find a Property", to: "/" }}
        secondary={{ label: "See Done-for-You · R999", to: "/pricing" }}
      />
    </MarketingPage>
  );
}
