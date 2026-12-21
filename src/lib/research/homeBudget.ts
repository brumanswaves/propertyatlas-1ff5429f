import { calculateAcquisition, calculateBondPayment, roundMoney } from "./calculators";

export type HomeStrategy = "buy_live" | "renovate_live";

export function isHomeStrategy(strategy: string): strategy is HomeStrategy {
  return strategy === "buy_live" || strategy === "renovate_live";
}

type Group = { title: string; helper: string; fields: [string, string][] };
type Values = Record<string, string>;

export function homeFields(strategy: HomeStrategy, cash = false): Group[] {
  const groups: Group[] = [
    {
      title: "Purchase and financing",
      helper:
        "Use 100% deposit for a cash purchase. Replace the sample bond terms with your bank’s quote. Enter fees separately from the price.",
      fields: [
        ["Purchase price (R)", "purchasePrice"],
        ["Deposit (%)", "depositPercent"],
        ...(!cash
          ? ([
              ["Annual interest (%)", "interestRate"],
              ["Bond term (years)", "termYears"],
            ] as [string, string][])
          : []),
        ["Total buying fees and transfer duty (R)", "homePurchaseFees"],
      ],
    },
  ];
  if (strategy === "renovate_live")
    groups.push({
      title: "Renovation",
      helper:
        "Enter the cash cost of the work. Add a percentage for unexpected expenses. Renovations are excluded from the bond.",
      fields: [
        ["Renovation budget (R)", "homeRenovationBudget"],
        ["Extra allowance (%)", "homeContingencyPercent"],
      ],
    });
  groups.push({
    title: "Monthly household costs",
    helper:
      "Use a monthly average. Leave unknown amounts blank or enter 0 if a cost doesn’t apply.",
    fields: [
      ["Rates and taxes (R)", "monthlyRates"],
      ["Levies (R)", "monthlyLevies"],
      ["Insurance (R)", "insurance"],
      ["Water and electricity (R)", "utilitiesPaidByOwner"],
      ["Maintenance reserve (R)", "maintenanceReserve"],
      ["Other monthly costs (R)", "otherMonthlyCosts"],
    ],
  });
  return groups;
}

// A blank optional cost is unknown. Keep it separate from an explicit zero.
function numberFrom(raw: string | undefined) {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return undefined;
  if (!/^(?:\d+|\d{1,3}(?:\s\d{3})+)(?:[.,]\d{1,2})?$/.test(trimmed)) return NaN;
  const amount = Number(trimmed.replace(/\s/g, "").replace(",", "."));
  return Number.isSafeInteger(Math.ceil(amount * 100)) ? amount : NaN;
}

const homeOnly = new Set(["homePurchaseFees", "homeRenovationBudget", "homeContingencyPercent"]);

// A shared draft can hold other plans. Only the selected inputs may become evidence.
export function scenarioValues(strategy: string, values: Values): Values {
  if (!isHomeStrategy(strategy)) {
    return Object.fromEntries(Object.entries(values).filter(([key]) => !homeOnly.has(key)));
  }
  const fields = homeFields(strategy, numberFrom(values.depositPercent) === 100);
  return Object.fromEntries(
    fields
      .flatMap((group) => group.fields)
      .filter(([, key]) => values[key]?.trim())
      .map(([, key]) => [key, values[key]]),
  );
}

export type BudgetRow = [string, number];
export function calculateHomeBudget(strategy: HomeStrategy, values: Values) {
  const cash = numberFrom(values.depositPercent) === 100;
  const groups = homeFields(strategy, cash);
  const required = new Set([
    "purchasePrice",
    "depositPercent",
    "interestRate",
    "termYears",
    "homeRenovationBudget",
    "homeContingencyPercent",
  ]);
  const amounts: Record<string, number> = {};
  const issues: string[] = [];
  const excluded: string[] = [];
  const assumptions: [string, string][] = [];
  for (const [label, key] of groups.flatMap((group) => group.fields)) {
    const amount = numberFrom(values[key]);
    if (amount === undefined) {
      if (required.has(key)) issues.push("Enter a value for “" + label + "”.");
      else excluded.push(label.replace(" (R)", ""));
    } else if (!Number.isFinite(amount)) {
      issues.push(
        "Check " +
          label.toLowerCase() +
          ". Use positive numbers or zero, with spaces for thousands.",
      );
    } else {
      amounts[key] = amount;
      assumptions.push([label, amount.toLocaleString("en-ZA")]);
    }
  }
  if (amounts.purchasePrice === 0) issues.push("Enter a purchase price above zero.");
  if (amounts.depositPercent > 100) issues.push("Deposit cannot exceed 100%.");
  if (
    amounts.termYears !== undefined &&
    (amounts.termYears <= 0 || !Number.isInteger(amounts.termYears))
  )
    issues.push("Enter the bond term in whole years above zero.");
  if (amounts.homeRenovationBudget === 0)
    issues.push("Enter the renovation budget or choose Buy and live in it.");
  const base = { issues, excluded, assumptions, groups, cash, price: amounts.purchasePrice };
  if (issues.length) return { ...base, totals: null };

  const work = amounts.homeRenovationBudget ?? 0;
  const reserve = (work * (amounts.homeContingencyPercent ?? 0)) / 100;
  const fees = amounts.homePurchaseFees ?? 0;
  const purchase = calculateAcquisition({
    purchasePrice: amounts.purchasePrice,
    depositPercent: amounts.depositPercent,
    transferDuty: 0,
    conveyancerFees: 0,
    bondRegistrationFees: 0,
    initiationFees: 0,
    inspectionAllowance: 0,
    renovationBudget: work,
    furnitureBudget: 0,
    cashBuffer: reserve,
  });
  const payment = (extraRate: number) =>
    cash
      ? 0
      : roundMoney(
          calculateBondPayment(
            purchase.loanAmount,
            amounts.interestRate + extraRate,
            amounts.termYears,
          ),
        );
  const bond = payment(0);
  const upfront: BudgetRow[] = [
    [cash ? "Cash price" : "Deposit", purchase.deposit],
    ["Buying costs", fees],
  ];
  if (work) upfront.push(["Renovation", work], ["Extra allowance", roundMoney(reserve)]);
  const monthly: BudgetRow[] = [
    ["Bond repayment", bond],
    ["Rates and levies", (amounts.monthlyRates ?? 0) + (amounts.monthlyLevies ?? 0)],
    ["Insurance and utilities", (amounts.insurance ?? 0) + (amounts.utilitiesPaidByOwner ?? 0)],
    ["Maintenance and other", (amounts.maintenanceReserve ?? 0) + (amounts.otherMonthlyCosts ?? 0)],
  ];
  const total = (rows: BudgetRow[]) =>
    roundMoney(rows.reduce((sum, [, amount]) => sum + amount, 0));
  const cashNeeded = total(upfront);
  const perMonth = total(monthly);
  const higherRate = perMonth - bond + payment(1);
  const results: BudgetRow[] = [
    ["Cash needed upfront", cashNeeded],
    ["Monthly home cost", perMonth],
    ["Bond amount", purchase.loanAmount],
    ["Monthly bond repayment", bond],
  ];
  if (work) results.push(["Renovation incl. allowance", roundMoney(work + reserve)]);
  if (!cash) results.push(["Monthly cost if rate rises 1 percentage point", higherRate]);
  if (results.some(([, amount]) => !Number.isSafeInteger(amount))) {
    return { ...base, issues: ["Check the size of the amounts entered."], totals: null };
  }
  return {
    ...base,
    totals: {
      cashNeeded,
      perMonth,
      upfront,
      monthly,
      results,
      higherRate,
      loanAmount: purchase.loanAmount,
    },
  };
}

export type HomeBudget = ReturnType<typeof calculateHomeBudget>;
