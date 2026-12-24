import { publicPageHead } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { MarketingPage } from "@/components/layout/MarketingPage";
import { ChevronDown } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { BRAND } from "@/lib/brand";

export const Route = createFileRoute("/faq")({
  head: () =>
    publicPageHead(
      "/faq",
      "Erf Numbers, Zoning & Property Reports FAQ | Easy Erf",
      "Find answers about South African erf searches, survey diagrams, zoning, free property reports and the R999 human-reviewed investigation.",
    ),
  component: FAQ,
});

const QA: Array<{ q: string; a: string }> = [
  {
    q: "How do I find an erf number in South Africa?",
    a: "Open the Easy Erf map and search by erf number and town, street address or official parcel code. You can also zoom in and select a mapped plot where cadastral coverage is available. Check the township and portion before relying on the result, because erf numbers repeat across South Africa.",
  },
  {
    q: "Can I get a free property report before making an offer?",
    a: "Yes. Open a matching official parcel on the Easy Erf map to see its instant property report. Available cadastral details, municipal records and neighbourhood context are shown with their sources. You can print or save the report as a PDF. Source coverage varies, and records that still need confirmation are identified.",
  },
  {
    q: "What does the R999 property investigation include?",
    a: "A once-off investigation of one confirmed property. Easy Erf reviews available evidence, risks, potential, uncertainties and next checks. A human reviewer checks the report before delivery to your account. The current early-access target is about three business days. Professional certifications and additional paid documents beyond the stated scope are excluded.",
  },
  {
    q: "How do I check zoning before buying vacant land?",
    a: "Identify the exact erf, then check available municipal zoning maps and the applicable planning scheme. Ask the municipality for confirmation of permitted use, setbacks, height, coverage and other restrictions relevant to your plans. Mapped zoning alone cannot establish development rights.",
  },
  {
    q: "What is an SG diagram and why should I check it?",
    a: "A Surveyor-General diagram is an official survey record associated with a parcel. It helps establish the surveyed property identity, dimensions and boundaries. Check the exact erf and portion against the seller's records and use an appropriate land surveyor where a boundary or measurement needs professional confirmation.",
  },
  {
    q: `What is ${BRAND.site}?`,
    a: `${BRAND.site} is a South African property investigation platform. It helps you identify an erf, build an evidence-backed property file, investigate planning and property questions, add Market Evidence, run Strategy calculations, explore Site Potential where available, and maintain a living ${BRAND.reports}.`,
  },
  {
    q: "What happens when I open a property?",
    a: "Easy Erf first opens Property Overview, a read-only first look at the selected parcel and intelligence already recorded. Opening a property does not automatically mark investigation work complete. Choose Investigate this property when you are ready to enter Guided Investigation.",
  },
  {
    q: "How does Easy Erf decide what is verified?",
    a: "Important conclusions retain their source and evidence type. Official or document-supported facts, user-confirmed working conclusions, assumptions, AI interpretations and missing evidence are kept distinct. Easy Erf should not turn a published general planning rule into a parcel-specific right without supporting evidence.",
  },
  {
    q: "What areas are covered?",
    a: "Coverage varies across South Africa because municipal, cadastral and provider sources vary. Cape Town has automatic enrichment for matching open municipal records, and Kouga and St Francis have established public-data coverage. Easy Erf identifies missing evidence when a particular source is unavailable.",
  },
  {
    q: "What is Site Potential?",
    a: "Site Potential uses the best available parcel geometry, planning controls and explicit assumptions to explore understandable development concepts. It is not an approved building plan, municipal permission or professional design certification. Concept generation is currently subject to beta availability and account allowances or credits.",
  },
  {
    q: "Does Easy Erf sell subscriptions?",
    a: "The free research tools and instant property report are available without a recurring subscription. The done-for-you investigation costs R999 once per confirmed property when orders are open.",
  },
  {
    q: "Can I buy Lightstone or WinDeed reports inside Easy Erf?",
    a: "Easy Erf offers its own human-reviewed investigation rather than direct purchases of individual Lightstone or WinDeed reports. During early access, one third-party property data report is reviewed within the R999 investigation where coverage is available. Provider availability and redistribution permissions vary.",
  },
  {
    q: `What is the ${BRAND.reports}?`,
    a: `The ${BRAND.reports} is the living destination of the investigation. It brings together property identity, evidence, planning, property checks, Market Evidence, Strategy, accepted Site Potential work, risks and unresolved items. It improves as the property file improves.`,
  },
  {
    q: "How reliable are the calculators?",
    a: "Strategy calculations use deterministic maths and visible inputs. The maths can be exact while an input is still an assumption, so Easy Erf keeps the source and confidence of important property inputs visible. AI may explain or compare scenarios, but it should not silently replace the calculation engine.",
  },
  {
    q: `Is ${BRAND.site} professional advice?`,
    a: `No. ${BRAND.site} is an information and investigation platform. It is not municipal approval, legal advice, financial advice, tax advice, a certified valuation, surveying work, architectural approval or a substitute for the appropriate professional when one is required.`,
  },
];

function FAQ() {
  return (
    <MarketingPage
      eyebrow="FAQ"
      title="Frequently Asked Questions"
      subtitle="Straight answers about the investigation, evidence, coverage and what Easy Erf does not pretend to know."
    >
      <div className="space-y-3">
        {QA.map((item, index) => (
          <Item key={item.q} q={item.q} a={item.a} defaultOpen={index === 0} />
        ))}
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          to="/"
          className="rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground"
        >
          Find a property for free
        </Link>
        <Link to="/pricing" className="rounded-xl border border-border px-5 py-3 font-semibold">
          See what R999 includes
        </Link>
      </div>
    </MarketingPage>
  );
}

function Item({ q, a, defaultOpen }: { q: string; a: string; defaultOpen?: boolean }) {
  return (
    <details
      open={defaultOpen || undefined}
      className="group overflow-hidden rounded-2xl border border-border bg-card shadow-soft"
    >
      <summary className="flex w-full cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-left">
        <span className="text-sm font-semibold text-foreground sm:text-base">{q}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition group-open:rotate-180" />
      </summary>
      <div className="border-t border-border bg-background/40 px-5 py-4 text-[13.5px] leading-relaxed text-muted-foreground">
        {a}
      </div>
    </details>
  );
}
