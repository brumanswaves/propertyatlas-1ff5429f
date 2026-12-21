import { describe, it, expect } from "vitest";
import { calculateHomeBudget } from "../homeBudget";
import { analyzeStrategy } from "@/lib/reports/buildInvestorDecisionMode";
import { buildStrategySectionModel } from "@/lib/reports/strategySection";
import {
  chooseStrategyScenario,
  createEmptyStrategyWorkspace,
} from "@/lib/workbench/erfWorkspaceState";

const values = {
  purchasePrice: "1 200 000",
  depositPercent: "10",
  interestRate: "0",
  termYears: "20",
  homePurchaseFees: "45000",
  monthlyRates: "1000",
  monthlyLevies: "250",
  insurance: "300",
  utilitiesPaidByOwner: "1200",
  maintenanceReserve: "500",
  otherMonthlyCosts: "150",
  homeRenovationBudget: "200000",
  homeContingencyPercent: "10",
  // An investor's hidden draft must never change the home budget.
  monthlyRent: "40000",
  loanAmount: "80000",
  monthlyBondPayment: "4000",
  renovationBudget: "500000",
};
describe("home buyer budgets", () => {
  it("excludes renovations for a move-in purchase and uses the normal zero-interest repayment", () => {
    const budget = calculateHomeBudget("buy_live", values);
    expect(budget.issues).toEqual([]);
    expect(budget.excluded).toEqual([]);
    expect(budget.totals).toMatchObject({
      cashNeeded: 165000,
      perMonth: 7900,
      loanAmount: 1080000,
    });
    expect(budget.totals!.monthly[0][1]).toBe(4500);
    expect(budget.totals!.higherRate).toBeGreaterThan(7900);
  });
  it("allows a cash purchase without a bank quote and counts work and extra allowance once", () => {
    const budget = calculateHomeBudget("renovate_live", {
      ...values,
      depositPercent: "100",
      interestRate: "",
      termYears: "",
      homeContingencyPercent: "12,5",
    });
    expect(budget.totals).toMatchObject({ cashNeeded: 1470000, perMonth: 3400, loanAmount: 0 });
    expect(budget.totals!.results).not.toContainEqual([
      expect.stringContaining("rises"),
      expect.anything(),
    ]);
  });
  it.each([
    ["purchasePrice", "0"],
    ["purchasePrice", "1,000"],
    ["depositPercent", "-1"],
    ["depositPercent", "100.01"],
    ["termYears", ""],
    ["termYears", "0"],
    ["termYears", "0.5"],
    ["interestRate", "bad"],
    ["homeRenovationBudget", ""],
    ["homeRenovationBudget", "0"],
    ["homeContingencyPercent", ""],
    ["insurance", "-1"],
  ])("blocks invalid %s %s", (key, value) => {
    const budget = calculateHomeBudget("renovate_live", { ...values, [key]: value });
    expect(budget.issues.length).toBeGreaterThan(0);
    expect(budget.totals).toBeNull();
  });
  it("distinguishes unknown costs from explicit zero", () => {
    const budget = calculateHomeBudget("buy_live", {
      ...values,
      insurance: "0",
      monthlyLevies: "",
      homePurchaseFees: "",
    });
    expect(budget.excluded).toEqual(["Total buying fees and transfer duty", "Levies"]);
    expect(budget.totals?.cashNeeded).toBe(120000);
  });
  it("keeps the raw draft while projecting only the selected inputs and deterministic figures", () => {
    const { scenario, workspace } = chooseStrategyScenario(
      createEmptyStrategyWorkspace("example"),
      {
        label: "Buy and live in it",
        strategy: "buy_live",
        inputs: values,
        summary: [{ label: "Cash needed upfront", value: "R 165 000" }],
      },
    );
    expect(workspace.draftInputs.monthlyRent).toBe("40000");
    expect(scenario.inputs.monthlyRent).toBeUndefined();
    expect(scenario.inputs.homeRenovationBudget).toBeUndefined();
    expect(workspace.draftInputs.homeRenovationBudget).toBe("200000");
    const investor = chooseStrategyScenario(workspace, {
      label: "Rental",
      strategy: "buy_hold",
      inputs: values,
      summary: [],
    });
    expect(investor.scenario.inputs.homePurchaseFees).toBeUndefined();
    expect(investor.scenario.inputs.monthlyRent).toBe("40000");
    const model = buildStrategySectionModel({ chosen: scenario, scenarioCount: 1 });
    expect(model.headline[0].value).toBe("R 165 000");
    expect(model.assumptions.map((x) => x.label).join(",")).not.toMatch(/renovation|rent|vacancy/i);
    const analysis = analyzeStrategy(scenario);
    expect(analysis.calculationAvailable).toBe(true);
    expect(
      analysis.rows.find((r) => r.label === "Cash needed upfront")?.value.replace(/\D/g, ""),
    ).toBe("165000");
    const broken = analyzeStrategy({
      ...scenario,
      strategy: "renovate_live",
      inputs: { ...values, homeRenovationBudget: "" },
    });
    expect(broken.supportedStrategy).toBe(true);
    expect(broken.calculationAvailable).toBe(false);
    expect(broken.rows.map((x) => x.label)).not.toContain("Cash needed upfront");
  });
});
