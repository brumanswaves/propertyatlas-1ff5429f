import { CheckCircle2, Clock3, FileCheck2, ShieldCheck } from "lucide-react";
import {
  DONE_FOR_YOU_INVESTIGATION_TAGLINE,
  DONE_FOR_YOU_PROPERTY_DATA_REPORT_COPY,
  DONE_FOR_YOU_STANDARD_INVESTIGATION_ITEMS,
} from "@/lib/humanReview/scope";

import { HumanReviewedReport } from "./HumanReviewedReport";
import type { HumanReviewReportContent } from "@/lib/humanReview/reportContent";
const exampleReview: HumanReviewReportContent = {
  bottomLine:
    "Do not base your offer on 800 m² or future cottage rent. The survey diagram shows 750 m². Get the extent and building rights confirmed in writing before you commit.",
  known: [
    "The sample survey diagram dated 12 May 2025 shows Erf 42, Example Bay, with an area of 750 m². The listing dated 3 June 2026 advertises 800 m².",
  ],
  potential: [
    "A cottage could provide rental income if the use is permitted and plans are approved. A vacant space on a map is insufficient evidence.",
  ],
  risks: [
    "The listing includes 50 m² more than the diagram. The shortfall could change your layout or the price you are willing to pay.",
  ],
  unknowns: [
    "The current title deed, servitudes and written municipal zoning conditions were missing at review. The registered extent and right to build a second dwelling remain unconfirmed.",
  ],
  nextSteps: [
    "Ask the seller for the current title deed and an explanation of the area difference.",
    "Ask your conveyancer to check the extent and restrictions against the diagram.",
    "Ask municipal planning whether a second dwelling needs consent and which building lines apply. Budget without rent until you have the answers.",
  ],
};
export function SampleReport() {
  return (
    <div data-buyer-sample className="rounded-3xl border border-[#bccdc9] bg-white p-3 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-[#175747]">
        <span>Fictional summary · All names, figures and dates are illustrative</span>
        <span>Review example · 5 June 2026</span>
      </div>
      <HumanReviewedReport
        example
        propertyReference="Erf 42, Example Bay"
        context="Could I build a cottage to rent out?"
        content={exampleReview}
      />
      <p className="mt-3 text-sm leading-6 text-slate-700">
        This excerpt shows the reviewer’s findings. The full investigation also includes its
        supporting evidence and review details.
      </p>
    </div>
  );
}
export function HumanReviewProof() {
  return (
    <section className="mt-6 overflow-hidden rounded-[2rem] border border-[#FF6A00]/25 bg-white shadow-soft">
      <div className="border-b border-[#0D1B2A]/10 bg-gradient-to-r from-[#FFF7ED] via-white to-[#F7FBFF] p-5 sm:p-7">
        <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B24A00]">
          {DONE_FOR_YOU_INVESTIGATION_TAGLINE}
        </div>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0D1B2A] sm:text-3xl">
          What we check for R999
        </h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-[#64748B]">
          We build on your work and carry out the standard Easy Erf investigation using the evidence
          available. Tell us your main concern so the reviewer can give it special attention.
        </p>
        <div className="mt-5 grid gap-2 md:grid-cols-2 lg:grid-cols-3">
          {DONE_FOR_YOU_STANDARD_INVESTIGATION_ITEMS.map((item) => (
            <div
              key={item}
              className="flex items-start gap-2 rounded-2xl border border-[#0D1B2A]/8 bg-white/85 p-3 text-xs leading-5 text-[#0D1B2A]/75"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF6A00]" />
              <span>{item}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-2xl border border-[#FF6A00]/20 bg-white p-4 text-xs leading-5 text-[#64748B]">
          <strong className="text-[#0D1B2A]">
            Property data report included during Early Access:
          </strong>{" "}
          {DONE_FOR_YOU_PROPERTY_DATA_REPORT_COPY}
        </div>
      </div>

      <div>
        <div className="p-4 sm:p-7">
          <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold">
            <FileCheck2 size={20} />
            See the final deliverable before you pay
          </h2>
          <SampleReport />
        </div>
        <div className="border-t border-[#0D1B2A]/10 bg-[#0D1B2A] p-5 text-white lg:border-l lg:border-t-0 sm:p-7">
          <div className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#FFB86B]">
            <ShieldCheck className="h-4 w-4" /> What R999 includes
          </div>
          <div className="mt-4 space-y-3 text-sm leading-6 text-white/82">
            {[
              "One confirmed South African property",
              "The standard Easy Erf investigation completed or reviewed on your behalf",
              "One selected emphasis: Overall Property Check, Property Potential, or Check My Intended Use",
              "One third-party property data report reviewed during Early Access where available",
              "A structured Human-Reviewed web report saved to your Easy Erf account",
              "Clear facts, risks, unknowns and next verification steps",
              "No recurring subscription",
            ].map((item) => (
              <div key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#FF8A33]" />
                <span>{item}</span>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Clock3 className="h-4 w-4 text-[#FF8A33]" /> What happens after payment
            </div>
            <p className="mt-2 text-xs leading-5 text-white/65">
              Payment is attached to your account and confirmed parcel. Easy Erf takes over the
              standard investigation, the human reviewer checks the evidence and selected emphasis,
              and the completed report appears in My Reports. The current early-access target is
              about 3 business days.
            </p>
          </div>

          <p className="mt-4 text-[11px] leading-5 text-white/52">
            The done-for-you investigation is property research and due-diligence support. It is not
            legal, engineering, architectural, valuation, tax or municipal approval advice.
            Additional paid professional or certified documents are not included unless explicitly
            stated.
          </p>
        </div>
      </div>
    </section>
  );
}
