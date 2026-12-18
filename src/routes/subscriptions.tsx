import { createFileRoute } from "@tanstack/react-router";
import { MarketingPage, CTASection } from "@/components/layout/MarketingPage";

export const Route = createFileRoute("/subscriptions")({
  head: () => ({
    meta: [
      { title: "Once-off pricing | Easy Erf" },
      {
        name: "description",
        content:
          "Easy Erf does not currently sell a recurring subscription. See current pricing and optional paid evidence information.",
      },
    ],
  }),
  component: SubscriptionsPage,
});

function SubscriptionsPage() {
  return (
    <MarketingPage
      eyebrow="Pricing"
      title="Easy Erf does not currently sell a subscription."
      subtitle="Save plots, compare asking prices and work through the guided investigation for free."
      heroCta={{ label: "Find a property", to: "/" }}
    >
      <CTASection
        title="Prefer a human review?"
        description="The R999 review covers one property. Check the service page for availability and what the report includes."
        primary={{ label: "See the R999 review", to: "/pricing" }}
        secondary={{ label: "My Properties", to: "/dashboard" }}
      />
    </MarketingPage>
  );
}
