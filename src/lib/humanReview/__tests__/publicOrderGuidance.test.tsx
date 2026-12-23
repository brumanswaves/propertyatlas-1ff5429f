import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/pricing";
import * as journey from "@/lib/buyerJourney";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ options }),
  useRouterState: () => "",
  useRouter: () => ({}),
  Link: () => null,
}));
vi.mock("@/components/layout/TopNav", () => ({ TopNav: () => null }));
vi.mock("@/components/layout/Footer", () => ({ Footer: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

describe("Public pricing before property confirmation", () => {
  const Pricing = Route.options.component as () => React.ReactElement;
  it("does not tell visitors that orders are closed before the first response", () => {
    const html = renderToStaticMarkup(<Pricing />);
    expect(html).toContain("Checking whether you can order a review");
    expect(html).not.toContain("Paid orders are closed");
    expect(html).not.toContain("Investigate this property for me");
  });

  it.each([
    [null, "Refresh this page to try again"],
    [false, "Paid orders are closed"],
    [true, "Checking your property"],
  ] as const)("shows the correct guidance for status %s", (status, message) => {
    const mock = vi.spyOn(journey, "useOrdersOpen").mockReturnValue(status);
    try {
      const html = renderToStaticMarkup(<Pricing />);
      expect(html).toContain(message);
      if (status !== false) expect(html).not.toContain("Paid orders are closed");
      expect(html).not.toContain("Investigate this property for me");
    } finally {
      mock.mockRestore();
    }
  });
});

describe("Founder guidance", () => {
  const routeSource = readFileSync("src/routes/admin_.launch-readiness.tsx", "utf8");
  it("reserves the single-buyer window for private invitations", () => {
    const instructions = routeSource.split('title="Check payment notifications"')[1];
    const [publicSteps, remaining] = instructions.split('readiness.checkoutAccess === "private"');
    expect(publicSteps).toContain('readiness.checkoutAccess === "public"');
    expect(publicSteps).toContain("No invitation is needed");
    expect(publicSteps).toContain("exactly one paid order");
    expect(publicSteps).not.toContain("15 minutes");
    expect(remaining).toContain("Start once within 15 minutes");
    expect(remaining).toContain("Access is unconfirmed");
  });
});
