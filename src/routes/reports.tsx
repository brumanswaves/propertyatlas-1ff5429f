import { publicPageHead } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { MarketingPage, Card, CTASection } from "@/components/layout/MarketingPage";
import { FileText, Upload, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/reports")({
  head: () =>
    publicPageHead(
      "/reports",
      "Property Reports & Survey Documents South Africa | Easy Erf",
      "Find out which property records can help with due diligence, including cadastral facts, survey diagrams, zoning evidence and human-reviewed reports.",
    ),
  component: ReportsPage,
});

function ReportsPage() {
  return (
    <MarketingPage
      eyebrow="Property reports"
      title="Which report do you need?"
      subtitle="Find a report from Easy Erf or check which records you need to investigate a plot."
      heroCta={{ label: "Open Done-for-You Reports", to: "/orders" }}
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Card icon={<FileText className="size-5" />} title="Your own investigation" accent>
          Open My Properties, choose your plot and select Report in View all steps. Review the
          findings and any checks you skipped.
        </Card>
        <Card icon={<Upload className="size-5" />} title="A report from another provider">
          A deeds or sales report can help you check title or compare recent sales. Check the erf,
          portion and date. Only add a document if you have permission to store and process it.
        </Card>
        <Card icon={<ShieldCheck className="size-5" />} title="A human review">
          The R999 service covers one property. A reviewer checks the records and explains risks and
          gaps. Easy Erf does not currently process payment for separate provider reports.
        </Card>
      </div>
      <CTASection
        title="Continue with a saved plot"
        description="Open a plot to check its evidence or compare it with another property."
        primary={{ label: "My Properties", to: "/dashboard" }}
        secondary={{ label: "What the R999 review covers", to: "/pricing" }}
      />
    </MarketingPage>
  );
}
