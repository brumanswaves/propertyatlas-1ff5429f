import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, CheckCircle2, Home, Hammer, ChartNoAxesCombined, Save } from "lucide-react";
import {
  calculateHomeBudget,
  homeFields,
  isHomeStrategy,
  type HomeBudget,
  type HomeStrategy,
} from "@/lib/research/homeBudget";
import { HomeResults, MoneyComparison } from "./StrategyCharts";

import { useAuth } from "@/lib/auth/useAuth";
import {
  investigationSyncDecision,
  preserveInvestigationConflict,
  readInvestigationSyncBaseline,
  writeInvestigationSyncBaseline,
} from "@/lib/workbench/investigationSyncBaseline";
import {
  calculateAcquisition,
  calculateBond,
  calculateBrrrr,
  calculateBuildCost,
  calculateBuyHold,
  calculateDevelopmentCashRequired,
  calculateDevelopmentSensitivity,
  calculateDevelopmentToRent,
  calculateDevelopmentToSell,
  calculateFlip,
  calculateMaximumOffer,
  calculatePricePerM2,
  calculateResidualLandValue,
  calculateShortTermRental,
} from "@/lib/research/calculators";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import { canonicalAreaM2 } from "@/lib/evidence/parcelArea";
import {
  findMunicipalityPlanningRegistry,
  findZone,
} from "@/lib/planning/municipalityPlanningRegistry";
import { buildParcelPlanningAssessment } from "@/lib/planning/parcelPlanningAssessment";
import { derivePlanningEvidenceSignals } from "@/lib/planning/planningEvidenceSignals";
import {
  PLANNING_ZONE_UPDATED_EVENT,
  readStoredPlanningZone,
} from "@/lib/planning/storedPlanningZone";
import { isUsableSubjectZoningDocument } from "@/lib/planning/zoningEvidence";
import {
  buildStrategyPropertyInputFacts,
  strategyDefaultsFromPropertyFacts,
  type StrategyInputFact,
} from "@/lib/research/strategyInputs";
import {
  readStoredBuildEnvelopeInputs,
  parseStoredBuildEnvelopeInputs,
} from "@/lib/sitePotential/buildEnvelopeStore";
import { useSharedInvestigationScope } from "@/lib/investigation/sharedInvestigationContext";
import { workspaceFromSavedInvestigation } from "@/lib/workbench/savedInvestigationProjection";
import { toSupabaseJson } from "@/lib/supabase/json";
import { findPilotPlanningRecord } from "@/lib/sitePotential/pilotPlanningRecords";
import { buildSitePotentialRulePrefill } from "@/lib/sitePotential/planningRuleAdapter";
import { resolveSitePotentialInputs } from "@/lib/sitePotential/resolveSitePotentialInputs";
import {} from "@/lib/sitePotential/sitePotentialStrategyDraftStore";
import { cn } from "@/lib/utils";
import { useErfFileVault } from "@/lib/workbench/useErfFileVault";
import type { SavedMarketEvidence } from "@/features/marketEvidence/types";
import {
  createEmptyStrategyWorkspace,
  updateStrategyDraft,
  chooseStrategyScenario,
  getChosenStrategyScenario,
  readStrategyWorkspace,
  readStrategyScenarios,
  saveStrategyDraft,
  saveStrategyScenario,
  strategyWorkspaceFromUserData,
  writeStrategyWorkspace,
  type ErfStrategyWorkspace,
  type ErfStrategyScenario,
} from "@/lib/workbench/erfWorkspaceState";
import { supabase } from "@/integrations/supabase/client";
import { patchSavedPropertyUserData } from "@/lib/workbench/savedPropertyUserData";
import {
  createStrategyCloudSaveQueue,
  waitForStrategyWrites,
  type StrategyCloudSaveQueue,
} from "@/lib/workbench/strategyCloudSaveQueue";
import { useSavedMarketEvidence } from "@/features/marketEvidence/hooks/useSavedMarketEvidence";

type StrategyType =
  | HomeStrategy
  | "buy_hold"
  | "flip"
  | "development_sell"
  | "development_rent"
  | "str_airbnb"
  | "brrrr"
  | "bond"
  | "land_bank"
  | "custom";

interface StrategyOption {
  id: StrategyType;
  label: string;
  description: string;
}

interface DealSnapshotModel {
  eyebrow: string;
  summary: string;
  uncertainty: string;
  items: [string, string][];
  emphasis: [string, string][];
}

type StrategySaveStatus =
  | "idle"
  | "loading"
  | "saving"
  | "saved"
  | "failed"
  | "offline"
  | "cloud-restored"
  | "migrated";

const STRATEGY_OPTIONS: StrategyOption[] = [
  {
    id: "buy_hold",
    label: "Buy and hold rental",
    description: "Test rent, vacancy, costs, debt and long-term cash flow.",
  },
  {
    id: "flip",
    label: "Flip / renovate and resell",
    description: "Check renovation, holding, contingency and resale assumptions.",
  },
  {
    id: "development_sell",
    label: "Development to sell",
    description: "Model land, build, planning, holding, exit costs and resale value.",
  },
  {
    id: "development_rent",
    label: "Development to rent",
    description: "Model a completed rental asset after development costs and holding period.",
  },
  {
    id: "str_airbnb",
    label: "STR / Airbnb",
    description: "Estimate nightly revenue, occupancy, platform fees and operating costs.",
  },
  {
    id: "brrrr",
    label: "BRRRR",
    description: "Buy, renovate, rent, refinance and check cash left in the deal.",
  },
  {
    id: "bond",
    label: "Bond / finance scenario",
    description: "Check monthly bond payment, debt service and break-even occupancy.",
  },
  {
    id: "land_bank",
    label: "Land bank / hold vacant land",
    description: "Estimate holding costs while keeping vacant land for future optionality.",
  },
  {
    id: "custom",
    label: "Custom scenario / other",
    description: "Capture a simple custom strategy with your own key assumptions.",
  },
  {
    id: "buy_live",
    label: "Buy and live in it",
    description: "Check upfront cash and monthly living costs.",
  },
  {
    id: "renovate_live",
    label: "Buy, renovate and live in it",
    description: "Include the work and a buffer for unexpected costs.",
  },
];

function strategyDefaults(
  defaultPrice: number,
  propertyDefaults: Record<string, string> = {},
): Record<string, string> {
  const price = defaultPrice > 0 ? String(defaultPrice) : "";
  return {
    ...propertyDefaults,
    purchasePrice: price,
    homePurchaseFees: "",
    homeRenovationBudget: "",
    homeContingencyPercent: "10",
    transferDuty: "",
    transferCosts: "",
    bondCosts: "",
    attorneyFees: "",
    inspectionCosts: "",
    agentCommission: "",
    otherAcquisitionCosts: "",
    depositPercent: "10",
    deposit: "",
    loanAmount: "",
    interestRate: "11.75",
    termYears: "20",
    interestOnlyMonths: "",
    monthlyBondPayment: "",
    financeFees: "",
    monthlyRent: "",
    otherIncome: "",
    vacancyPercent: "5",
    monthlyRates: "",
    monthlyLevies: "",
    insurance: "",
    utilitiesPaidByOwner: "",
    security: "",
    gardenPool: "",
    propertyManagementPercent: "8",
    maintenanceReserve: "",
    otherMonthlyCosts: "",
    renovationBudget: "",
    contingencyPercent: "10",
    holdingMonths: "6",
    monthlyHoldingCost: "",
    expectedResalePrice: "",
    sellingCosts: "",
    landCost: price,
    buildCost: "",
    buildAreaM2: propertyDefaults.buildAreaM2 ?? "",
    buildCostPerM2: "",
    floorAreaM2: propertyDefaults.floorAreaM2 ?? propertyDefaults.buildAreaM2 ?? "",
    numberOfFloors: "1",
    professionalFees: "",
    municipalPlanningFees: "",
    developmentDurationMonths: "12",
    exitSellingCosts: "",
    expectedSaleValue: "",
    requiredProfit: "",
    targetReturnPercent: "15",
    targetMarginPercent: "",
    downsideBuildCostPercent: "15",
    downsideGdvPercent: "10",
    downsideDurationMonths: "3",
    upsideBuildCostPercent: "5",
    upsideGdvPercent: "10",
    expectedMonthlyRent: "",
    operatingExpenses: "",
    averageDailyRate: "",
    occupancyPercent: "50",
    nightsPerMonth: "30.4",
    platformFeePercent: "15",
    cleaningRevenue: "",
    cleaningCost: "",
    utilities: "",
    internet: "",
    linenLaundry: "",
    strManagementPercent: "12",
    furnishingSetupCost: "",
    allInCost: "",
    afterRepairValue: "",
    refinanceLtv: "75",
    refinanceFees: "",
    monthlyExpenses: "",
    monthlyDebtService: "",
    targetDscr: "1.2",
    futureValue: "",
    annualHoldingYears: "5",
    customUpside: "",
    customNotes: "",
  };
}

function toNumber(value: string | undefined) {
  const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatRand(value: number) {
  return new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 0,
  }).format(Math.round(Number.isFinite(value) ? value : 0));
}

function formatRandOrMissing(value: number) {
  return Number.isFinite(value) && value > 0 ? formatRand(value) : "Missing";
}

function formatPercent(value: number) {
  return `${((Number.isFinite(value) ? value : 0) * 100).toFixed(1)}%`;
}

function formatPercentOrMissing(value: number) {
  return Number.isFinite(value) && value > 0 ? formatPercent(value) : "Missing";
}

function formatNumber(value: number, suffix = "") {
  if (!Number.isFinite(value) || value <= 0) return "Missing";
  const formatted = value.toLocaleString("en-ZA", {
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  });
  return `${formatted}${suffix}`;
}

function formatSaveTime(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function saveStatusCopy(status: StrategySaveStatus, lastSavedAt: string | null) {
  switch (status) {
    case "loading":
      return "Loading saved Strategy";
    case "saving":
      return "Saving draft";
    case "saved":
      return formatSaveTime(lastSavedAt)
        ? `Draft saved at ${formatSaveTime(lastSavedAt)}`
        : "Draft saved";
    case "failed":
      return "Save failed";
    case "offline":
      return "Offline draft saved in this browser";
    case "cloud-restored":
      return "Cloud draft restored";
    case "migrated":
      return "Local draft moved to your account";
    default:
      return "Draft saved";
  }
}

function optionFor(id: StrategyType) {
  return STRATEGY_OPTIONS.find((option) => option.id === id) ?? STRATEGY_OPTIONS[0];
}

const INPUT_STATE_LABEL: Record<StrategyInputFact["state"], string> = {
  verified_property: "Verified / official",
  working_property: "Working property value",
  working_assumption: "Working assumption",
  derived_from_working_assumption: "Derived from working assumption",
  concept_assumption: "Concept assumption",
  missing_value: "Missing",
};

const INPUT_STATE_TONE: Record<StrategyInputFact["state"], string> = {
  verified_property: "border-emerald-200 bg-emerald-50 text-emerald-800",
  working_property: "border-sky-200 bg-sky-50 text-sky-800",
  working_assumption: "border-amber-200 bg-amber-50 text-amber-800",
  derived_from_working_assumption: "border-amber-200 bg-amber-50 text-amber-800",
  concept_assumption: "border-purple-200 bg-purple-50 text-purple-800",
  missing_value: "border-slate-200 bg-slate-50 text-slate-600",
};

function selectedStrategyId(scenario: ErfStrategyScenario | null): StrategyType {
  return STRATEGY_OPTIONS.some((option) => option.id === scenario?.strategy)
    ? (scenario?.strategy as StrategyType)
    : "buy_hold";
}

// eslint-disable-next-line react-refresh/only-export-components
export function deriveStrategyBuildAreaM2(input: {
  explicitBuildAreaM2: number;
  explicitFloorAreaM2: number;
  coverageFootprintM2: number;
  numberOfFloors: number;
}) {
  const derivedTotalFloorAreaM2 =
    input.coverageFootprintM2 > 0 && input.numberOfFloors > 0
      ? input.coverageFootprintM2 * input.numberOfFloors
      : 0;
  return {
    coverageFootprintM2: input.coverageFootprintM2,
    derivedTotalFloorAreaM2,
    buildAreaM2: input.explicitBuildAreaM2 || input.explicitFloorAreaM2 || derivedTotalFloorAreaM2,
    method: input.explicitBuildAreaM2
      ? "explicit_build_area"
      : input.explicitFloorAreaM2
        ? "explicit_floor_area"
        : derivedTotalFloorAreaM2
          ? "coverage_footprint_x_floors"
          : "missing",
  };
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildDealSnapshot(input: {
  active: StrategyType;
  home?: HomeBudget | null;
  rental: ReturnType<typeof calculateBuyHold>;
  flip: ReturnType<typeof calculateFlip>;
  developmentSell: ReturnType<typeof calculateDevelopmentToSell>;
  developmentRent: ReturnType<typeof calculateDevelopmentToRent>;
  str: ReturnType<typeof calculateShortTermRental>;
  brrrr: ReturnType<typeof calculateBrrrr>;
  bond: ReturnType<typeof calculateBond>;
  landBankHoldingCost: number;
  acquisition: ReturnType<typeof calculateAcquisition>;
  buildCostModel: ReturnType<typeof calculateBuildCost>;
  maximumOffer: ReturnType<typeof calculateMaximumOffer>;
  residualLandValue: ReturnType<typeof calculateResidualLandValue>;
  developmentSensitivity: ReturnType<typeof calculateDevelopmentSensitivity>;
  developmentCashRequired: number;
  biggestUncertainty: string;
}): DealSnapshotModel {
  switch (input.active) {
    case "buy_live":
    case "renovate_live":
      return {
        eyebrow: "Home budget",
        summary: "Upfront cash and monthly household costs",
        uncertainty: "Actual buying fees, household bills and financing terms",
        items: (input.home?.totals?.results ?? []).map(([label, value]) => [
          label,
          formatRand(value),
        ]),
        emphasis: [],
      };
    case "buy_hold":
      return {
        eyebrow: "Rental hold",
        summary:
          "Net operating income (NOI) is rent after vacancy and operating costs. Monthly cash flow also deducts bond payments.",
        uncertainty: "rent support, vacancy and operating costs",
        items: [
          ["Monthly cash flow", formatRand(input.rental.cashFlowAfterDebt)],
          ["Monthly NOI", formatRand(input.rental.monthlyNoi)],
          ["Net yield", formatPercent(input.rental.netYield)],
          ["Cash-on-cash", formatPercent(input.rental.cashOnCashReturn)],
          ["Break-even rent", formatRand(input.rental.breakEvenRent)],
          ["Loan amount", formatRand(input.acquisition.loanAmount)],
        ],
        emphasis: [["Cash required", formatRandOrMissing(input.acquisition.totalCashRequired)]],
      };
    case "flip":
      return {
        eyebrow: "Flip / resale",
        summary: "Renovation, holding and resale outputs for a short-term project.",
        uncertainty: "renovation budget, holding duration and resale evidence",
        items: [
          ["Net profit", formatRand(input.flip.profit)],
          ["Return on cost", formatPercent(input.flip.roi)],
          ["Annualised ROI", formatPercent(input.flip.annualizedRoi)],
          ["Project cost", formatRand(input.flip.totalProjectCost)],
          ["Delay sensitivity", formatRand(input.flip.delaySensitivity)],
          ["Required resale for target", formatRand(input.flip.requiredResalePriceForTargetProfit)],
        ],
        emphasis: [["Cash required", formatRandOrMissing(input.acquisition.totalCashRequired)]],
      };
    case "development_sell":
      return {
        eyebrow: "Development to sell",
        summary: "Land, build, GDV, max-offer and sensitivity outputs.",
        uncertainty: input.biggestUncertainty,
        items: [
          ["Land / purchase price", formatRandOrMissing(input.developmentSell.costStack.landCost)],
          [
            "Acquisition costs",
            formatRandOrMissing(input.developmentSell.costStack.acquisitionCosts),
          ],
          ["Build cost", formatRandOrMissing(input.buildCostModel.selectedBuildCost)],
          [
            "Professional fees",
            formatRandOrMissing(input.developmentSell.costStack.professionalFees),
          ],
          [
            "Municipal / planning fees",
            formatRandOrMissing(input.developmentSell.costStack.municipalPlanningFees),
          ],
          ["Contingency", formatRandOrMissing(input.developmentSell.costStack.contingencyAmount)],
          ["Finance / holding", formatRandOrMissing(input.developmentSell.costStack.holdingCost)],
          [
            "Exit / selling costs",
            formatRandOrMissing(input.developmentSell.costStack.sellingCosts),
          ],
          ["Total project cost", formatRandOrMissing(input.developmentSell.totalProjectCost)],
          [
            "Expected GDV",
            formatRandOrMissing(
              input.developmentSell.breakEvenSalePrice + input.developmentSell.netProfit,
            ),
          ],
          ["Profit", formatRand(input.developmentSell.netProfit)],
          ["Return on cost", formatPercentOrMissing(input.developmentSell.returnOnCost)],
          ["Margin", formatPercentOrMissing(input.developmentSell.margin)],
          ["Break-even sale price", formatRandOrMissing(input.developmentSell.breakEvenSalePrice)],
          ["Cash required", formatRandOrMissing(input.developmentCashRequired)],
          ["Downside profit", formatRand(input.developmentSensitivity.downside.netProfit)],
        ],
        emphasis: [
          ["Maximum justified offer", formatRand(input.maximumOffer.maximumPurchasePrice)],
          ["Residual land value", formatRand(input.residualLandValue.residualLandValue)],
        ],
      };
    case "development_rent":
      return {
        eyebrow: "Development to rent",
        summary: "Completed rental yield and cash flow after development costs.",
        uncertainty: "rent support, operating costs and development cost evidence",
        items: [
          ["Project cost", formatRand(input.developmentRent.totalProjectCost)],
          ["Monthly NOI", formatRand(input.developmentRent.monthlyNetOperatingIncome)],
          ["Monthly cash flow", formatRand(input.developmentRent.monthlyCashFlow)],
          ["Gross yield", formatPercent(input.developmentRent.grossYield)],
          ["Net yield", formatPercent(input.developmentRent.netYield)],
          ["Break-even rent", formatRand(input.developmentRent.breakEvenRent)],
        ],
        emphasis: [["Holding cost", formatRand(input.developmentRent.totalHoldingCost)]],
      };
    case "str_airbnb":
      return {
        eyebrow: "Short-term rental",
        summary: "Booked nights, revenue, costs and occupancy stress points.",
        uncertainty: "seasonality, letting rules and actual occupancy",
        items: [
          ["Booked nights", String(input.str.bookedNights)],
          ["Accommodation revenue", formatRand(input.str.grossAccommodationRevenue)],
          ["Operating cost", formatRand(input.str.monthlyOperatingCost)],
          ["Monthly net income", formatRand(input.str.monthlyNetIncome)],
          ["Cash flow", formatRand(input.str.monthlyCashFlow)],
          ["Break-even occupancy", formatPercent(input.str.breakEvenOccupancy)],
        ],
        emphasis: [["Cash-on-cash", formatPercent(input.str.cashOnCashReturn)]],
      };
    case "brrrr":
      return {
        eyebrow: "BRRRR",
        summary: "Refinance proceeds, cash left in the deal and rental debt coverage.",
        uncertainty: "after-repair value, refinance LTV and stabilised rent",
        items: [
          ["Refinance loan", formatRand(input.brrrr.refinanceLoanAmount)],
          ["Cash returned", formatRand(input.brrrr.cashReturned)],
          ["Cash left in deal", formatRand(input.brrrr.cashLeftInDeal)],
          ["Equity created", formatRand(input.brrrr.equityCreated)],
          ["DSCR", input.brrrr.dscr.toFixed(2)],
        ],
        emphasis: [["Cash-on-cash", formatPercent(input.brrrr.cashOnCashReturn)]],
      };
    case "bond":
      return {
        eyebrow: "Bond / finance",
        summary: "Debt service, interest cost and rental stress points.",
        uncertainty: "interest rate, loan amount and reliable NOI",
        items: [
          ["Monthly bond payment", formatRand(input.bond.monthlyBondPayment)],
          ["Annual debt service", formatRand(input.bond.annualDebtService)],
          ["Total interest", formatRand(input.bond.totalInterest)],
          ["DSCR", input.bond.dscr.toFixed(2)],
          ["Break-even occupancy", formatPercent(input.bond.breakEvenOccupancy)],
        ],
        emphasis: [["Loan amount", formatRandOrMissing(input.acquisition.loanAmount)]],
      };
    case "land_bank":
      return {
        eyebrow: "Land bank",
        summary: "Holding cost and future-value target for vacant-land optionality.",
        uncertainty: "holding period, future planning rights and exit demand",
        items: [
          ["Holding cost", formatRand(input.landBankHoldingCost)],
          ["Cash required", formatRandOrMissing(input.acquisition.totalCashRequired)],
        ],
        emphasis: [["Future value target", "Set in assumptions"]],
      };
    case "custom":
      return {
        eyebrow: "Custom scenario",
        summary:
          "Custom assumptions are saved for the report without pretending the model knows the strategy.",
        uncertainty: "custom assumptions need manual review",
        items: [["Cash required", formatRandOrMissing(input.acquisition.totalCashRequired)]],
        emphasis: [["Custom upside", "Set in assumptions"]],
      };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function persistStrategyWorkspaceToCloud(
  parcelId: string,
  workspace: ErfStrategyWorkspace,
  expected: Record<string, unknown>,
) {
  return patchSavedPropertyUserData(
    parcelId,
    {
      normalizedParcelId: parcelId,
      strategyWorkspace: workspace,
      strategyWorkspaceUpdatedAt: workspace.draftUpdatedAt ?? new Date().toISOString(),
    },
    supabase,
    expected,
  );
}

async function activeSupabaseUserMatches(expectedUserId: string | null) {
  if (!expectedUserId) return false;
  const { data, error } = await supabase.auth.getUser();
  if (error) return false;
  return data.user?.id === expectedUserId;
}

export async function completeGuidedStrategyScenario<T>(
  saveChosenScenario: () => T | Promise<T>,
  onContinue: () => void,
) {
  const scenario = await saveChosenScenario();
  onContinue();
  return scenario;
}

export function strategyLabActionAvailability(isGuided: boolean) {
  return {
    showExpertScenarioManagement: !isGuided,
    showDirectReport: !isGuided,
  };
}

export function StrategyLab({
  parcel,
  parcelId,
  defaultPrice,
  onOpenReport,
  guidedReturn,
}: {
  parcel: NormalizedOfficialParcel;
  parcelId: string;
  defaultPrice: number;
  onOpenReport?: () => void;
  guidedReturn?: {
    onBack: () => void;
    onContinue: () => void;
  };
}) {
  const isGuided = Boolean(guidedReturn);
  const chooser = useRef<HTMLDivElement>(null);
  const inputs = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  function moveTo(ref: { current: HTMLDivElement | null }) {
    requestAnimationFrame(() => {
      ref.current?.focus({ preventScroll: true });
      ref.current?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }
  const actionAvailability = strategyLabActionAvailability(isGuided);
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const shared = useSharedInvestigationScope(parcelId);
  const isShared = Boolean(shared);
  const sharedRef = useRef(shared);
  sharedRef.current = shared;
  const sharedPlanning = shared
    ? workspaceFromSavedInvestigation(parcelId, shared.snapshot.userData).planning
    : null;
  const { assets } = useErfFileVault(parcelId);
  const [manualZoneCode, setManualZoneCode] = useState<string | null>(() =>
    sharedPlanning
      ? sharedPlanning.zoneCode
      : typeof window === "undefined"
        ? null
        : readStoredPlanningZone(parcelId, userId),
  );
  useEffect(() => {
    if (isShared) {
      setManualZoneCode(sharedPlanning?.zoneCode ?? null);
      return;
    }
    const sync = (event?: Event) => {
      const detail = (
        event as CustomEvent<{ parcelId?: string; userId?: string | null }> | undefined
      )?.detail;
      if (detail?.parcelId && detail.parcelId !== parcelId) return;
      if ((detail?.userId ?? null) !== userId) return;
      setManualZoneCode(readStoredPlanningZone(parcelId, userId));
    };
    sync();
    window.addEventListener(PLANNING_ZONE_UPDATED_EVENT, sync);
    return () => window.removeEventListener(PLANNING_ZONE_UPDATED_EVENT, sync);
  }, [isShared, parcelId, sharedPlanning?.zoneCode, userId]);

  const initialWorkspace = shared
    ? (strategyWorkspaceFromUserData(parcelId, shared.snapshot.userData) ??
      createEmptyStrategyWorkspace(parcelId))
    : readStrategyWorkspace(parcelId, undefined, userId);
  const initialBuildEnvelopeOverrides = shared
    ? parseStoredBuildEnvelopeInputs(shared.snapshot.userData.buildEnvelopeInputs)
    : readStoredBuildEnvelopeInputs(parcelId, userId);
  const initialResolvedSitePotentialInputs = resolveSitePotentialInputs({
    overrides: initialBuildEnvelopeOverrides,
    pilot: findPilotPlanningRecord({ parcelId, lpiCode: parcel.lpi ?? null }),
    recordedAreaM2: canonicalAreaM2(parcel.rawProperties),
  });
  const initialPropertyFacts = buildStrategyPropertyInputFacts({
    parcel,
    resolvedSitePotentialInputs: initialResolvedSitePotentialInputs,
  });
  const initialPropertyDefaults = strategyDefaultsFromPropertyFacts(initialPropertyFacts);
  const [active, setActive] = useState<StrategyType>(() =>
    STRATEGY_OPTIONS.some((option) => option.id === initialWorkspace.activeStrategy)
      ? (initialWorkspace.activeStrategy as StrategyType)
      : "buy_hold",
  );
  const [values, setValues] = useState(() => ({
    ...strategyDefaults(defaultPrice, initialPropertyDefaults),
    ...initialWorkspace.draftInputs,
  }));
  const [savedScenarios, setSavedScenarios] = useState(() =>
    shared ? initialWorkspace.scenarios : readStrategyScenarios(parcelId, undefined, userId),
  );
  const [chosenScenario, setChosenScenario] = useState(() =>
    shared
      ? (initialWorkspace.scenarios.find((item) => item.id === initialWorkspace.chosenScenarioId) ??
        null)
      : getChosenStrategyScenario(parcelId, undefined, userId),
  );
  const [showChosenState, setShowChosenState] = useState(Boolean(chosenScenario));
  const [buildEnvelopeOverrides, setBuildEnvelopeOverrides] = useState(
    () => initialBuildEnvelopeOverrides,
  );
  const [saveStatus, setSaveStatus] = useState<StrategySaveStatus>(userId ? "loading" : "offline");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [strategyConflict, setStrategyConflict] = useState(false);
  const [loadingSavedStrategy, setLoadingSavedStrategy] = useState(false);
  const defaultPriceRef = useRef(defaultPrice);
  const cloudSaveQueueRef = useRef<StrategyCloudSaveQueue | null>(null);
  const latestWorkspaceRef = useRef(initialWorkspace);
  const loadedCloudUserData = useRef<Record<string, unknown> | null>(null);
  const initializedScope = useRef<string | null>(null);
  const activeScopeRef = useRef({ parcelId, userId });
  activeScopeRef.current = { parcelId, userId };
  defaultPriceRef.current = defaultPrice;
  const { evidence: savedMarketEvidence } = useSavedMarketEvidence(parcelId);
  const planningRegistry = useMemo(
    () => findMunicipalityPlanningRegistry(parcel.municipality ?? null),
    [parcel.municipality],
  );
  const selectedZone = useMemo(
    () => (planningRegistry ? findZone(planningRegistry, manualZoneCode) : null),
    [manualZoneCode, planningRegistry],
  );
  const documentZone = useMemo(
    () =>
      selectedZone
        ? (assets.find((asset) => isUsableSubjectZoningDocument(asset, selectedZone)) ?? null)
        : null,
    [assets, selectedZone],
  );
  const planningSignals = useMemo(
    () =>
      derivePlanningEvidenceSignals(assets, {
        zoningCertificateUploaded: Boolean(documentZone),
      }),
    [assets, documentZone],
  );
  const planningAssessment = useMemo(
    () =>
      buildParcelPlanningAssessment({
        parcelId,
        municipality: parcel.municipality ?? null,
        locationHints: [parcel.suburbOrArea, parcel.town, parcel.municipality, parcel.province],
        erfAreaM2: canonicalAreaM2(parcel.rawProperties),
        manualZoneCode,
        documentZoneCode: documentZone && manualZoneCode ? manualZoneCode : null,
        documentZoneAssetId: documentZone?.id ?? null,
        observedZoneLabel:
          typeof parcel.rawProperties?.ZONING_DES === "string"
            ? parcel.rawProperties.ZONING_DES
            : typeof parcel.rawProperties?.ZONING === "string"
              ? parcel.rawProperties.ZONING
              : null,
        hasParcelPolygon: Boolean(parcel.rawProperties),
        hasStreetEdgeReference: false,
        evidence: planningSignals,
      }),
    [documentZone, manualZoneCode, parcel, parcelId, planningSignals],
  );
  const sitePotentialRulePrefill = useMemo(
    () => buildSitePotentialRulePrefill(planningAssessment),
    [planningAssessment],
  );
  const pilotPlanningRecord = useMemo(
    () => findPilotPlanningRecord({ parcelId, lpiCode: parcel.lpi ?? null }),
    [parcel.lpi, parcelId],
  );
  const resolvedSitePotentialInputs = useMemo(
    () =>
      resolveSitePotentialInputs({
        overrides: buildEnvelopeOverrides,
        prefill: sitePotentialRulePrefill,
        pilot: pilotPlanningRecord,
        documentRuleEvidence: Boolean(documentZone),
        recordedAreaM2: canonicalAreaM2(parcel.rawProperties),
      }),
    [
      buildEnvelopeOverrides,
      documentZone,
      parcel.rawProperties,
      pilotPlanningRecord,
      sitePotentialRulePrefill,
    ],
  );
  const propertyInputFacts = useMemo(
    () =>
      buildStrategyPropertyInputFacts({
        parcel,
        resolvedSitePotentialInputs,
      }),
    [parcel, resolvedSitePotentialInputs],
  );
  const propertyDefaults = useMemo(
    () => strategyDefaultsFromPropertyFacts(propertyInputFacts),
    [propertyInputFacts],
  );
  const propertyDefaultsRef = useRef(propertyDefaults);
  propertyDefaultsRef.current = propertyDefaults;

  useLayoutEffect(() => {
    if (isShared) return;
    const scope = JSON.stringify([userId, parcelId]);
    if (initializedScope.current === scope) return;
    initializedScope.current = scope;
    const workspace = readStrategyWorkspace(parcelId, undefined, userId);
    const chosen = getChosenStrategyScenario(parcelId, undefined, userId);
    const nextBuildEnvelopeOverrides = readStoredBuildEnvelopeInputs(parcelId, userId);
    const nextPropertyDefaults = strategyDefaultsFromPropertyFacts(
      buildStrategyPropertyInputFacts({
        parcel,
        resolvedSitePotentialInputs: resolveSitePotentialInputs({
          overrides: nextBuildEnvelopeOverrides,
          prefill: sitePotentialRulePrefill,
          pilot: pilotPlanningRecord,
          documentRuleEvidence: Boolean(documentZone),
          recordedAreaM2: canonicalAreaM2(parcel.rawProperties),
        }),
      }),
    );
    setSavedScenarios(workspace.scenarios);
    setChosenScenario(chosen);
    setActive(
      STRATEGY_OPTIONS.some((option) => option.id === workspace.activeStrategy)
        ? (workspace.activeStrategy as StrategyType)
        : selectedStrategyId(chosen),
    );
    setValues({
      ...strategyDefaults(defaultPriceRef.current, nextPropertyDefaults),
      ...workspace.draftInputs,
    });
    setShowChosenState(Boolean(chosen));
    setBuildEnvelopeOverrides(nextBuildEnvelopeOverrides);
    latestWorkspaceRef.current = workspace;
    setSaveError(null);
    setStrategyConflict(false);
    setLastSavedAt(null);
    setSaveStatus(userId ? "loading" : "offline");
  }, [
    documentZone,
    isShared,
    parcel,
    parcelId,
    pilotPlanningRecord,
    sitePotentialRulePrefill,
    userId,
  ]);

  useEffect(() => {
    setValues((current) => {
      let changed = false;
      const next = { ...current };
      for (const [key, value] of Object.entries(propertyDefaults)) {
        if (Object.hasOwn(latestWorkspaceRef.current.draftInputs, key)) continue;
        if (next[key]?.trim()) continue;
        next[key] = value;
        changed = true;
      }
      return changed ? next : current;
    });
  }, [propertyDefaults]);

  useEffect(() => {
    const queue = createStrategyCloudSaveQueue({
      parcelId,
      userId,
      canPersist: async () =>
        (await activeSupabaseUserMatches(userId)) &&
        activeScopeRef.current.userId === userId &&
        activeScopeRef.current.parcelId === parcelId,
      persist: async (workspace) => {
        if (!isShared) {
          if (!loadedCloudUserData.current)
            throw new Error("The saved Strategy is still loading. Try again after it loads.");
          const acknowledged = await persistStrategyWorkspaceToCloud(
            parcelId,
            workspace,
            loadedCloudUserData.current,
          );
          if (
            activeScopeRef.current.userId !== userId ||
            activeScopeRef.current.parcelId !== parcelId
          )
            return;
          loadedCloudUserData.current = acknowledged;
          if (userId)
            writeInvestigationSyncBaseline(
              window.localStorage,
              parcelId,
              userId,
              { strategyWorkspace: workspace },
              "strategy",
            );
          return;
        }
        const scope = sharedRef.current;
        if (!scope?.snapshot.canWork || scope.snapshot.parcelId !== parcelId)
          throw new Error("This investigation is no longer available for editing.");
        const current = workspaceFromSavedInvestigation(parcelId, scope.snapshot.userData);
        await scope.save(
          toSupabaseJson({
            strategyWorkspace: workspace,
            easyErfInvestigation: {
              ...current,
              calculatorStarted: true,
              strategyScenarioCount: workspace.scenarios.length,
              chosenScenarioId: workspace.chosenScenarioId,
            },
          }),
        );
      },
    });
    cloudSaveQueueRef.current = queue;
    const unsubscribe = queue.subscribe((snapshot) => {
      setSaveStatus(snapshot.status);
      setLastSavedAt(snapshot.lastSavedAt);
      setSaveError(snapshot.error);
      if (snapshot.error?.includes("changed in another session")) setStrategyConflict(true);
    });

    return () => {
      unsubscribe();
      if (!isShared) void queue.flush().catch(() => {});
      queue.dispose();
      if (cloudSaveQueueRef.current === queue) cloudSaveQueueRef.current = null;
    };
  }, [isShared, parcelId, userId]);

  const queueCloudSave = useCallback(
    (workspace: ErfStrategyWorkspace, immediate = false) => {
      latestWorkspaceRef.current = workspace;
      if (!userId) {
        setSaveStatus("offline");
        return;
      }
      cloudSaveQueueRef.current?.schedule(workspace);
      if (immediate) {
        void cloudSaveQueueRef.current?.flush().catch(() => {});
      }
    },
    [userId],
  );

  const flushStrategySave = useCallback(() => {
    void cloudSaveQueueRef.current?.flush().catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    if (!isShared) loadedCloudUserData.current = null;
    if (isShared) {
      setSaveStatus("cloud-restored");
      return;
    }
    if (!userId) {
      setSaveStatus("offline");
      return () => {
        alive = false;
      };
    }

    setSaveStatus("loading");
    waitForStrategyWrites(parcelId, userId)
      .then(async () =>
        !alive
          ? null
          : await supabase
              .from("saved_properties")
              .select("user_data")
              .eq("user_id", userId)
              .eq("parcel_id", parcelId)
              .maybeSingle(),
      )
      .then((result) => {
        if (!alive || !result) return;
        const { data, error } = result;
        if (error) {
          console.warn("[Easy Erf] Strategy workspace cloud load failed", error.message);
          setSaveStatus("failed");
          setSaveError(error.message);
          return;
        }
        const remote = strategyWorkspaceFromUserData(parcelId, data?.user_data);
        loadedCloudUserData.current = isRecord(data?.user_data) ? data.user_data : {};
        const local = readStrategyWorkspace(parcelId, undefined, userId);
        const decision = investigationSyncDecision(
          { strategyWorkspace: local },
          { strategyWorkspace: remote },
          readInvestigationSyncBaseline(window.localStorage, parcelId, userId, "strategy"),
          Boolean(local.draftUpdatedAt || local.scenarios.length),
        );
        if (remote && decision === "conflict") {
          setStrategyConflict(true);
          loadedCloudUserData.current = null;
          setSaveStatus("failed");
          setSaveError(
            "This Strategy differs from the saved version. Both are retained; resolve the conflict before saving.",
          );
          return;
        }
        const merged = writeStrategyWorkspace(
          parcelId,
          remote && decision === "hydrate" ? remote : local,
          undefined,
          userId,
        );
        const chosen = getChosenStrategyScenario(parcelId, undefined, userId);
        setSavedScenarios(merged.scenarios);
        setChosenScenario(chosen);
        setActive(
          STRATEGY_OPTIONS.some((option) => option.id === merged.activeStrategy)
            ? (merged.activeStrategy as StrategyType)
            : selectedStrategyId(chosen),
        );
        setValues({
          ...strategyDefaults(defaultPriceRef.current, propertyDefaultsRef.current),
          ...merged.draftInputs,
        });
        setShowChosenState(Boolean(chosen));
        latestWorkspaceRef.current = merged;
        if (remote && decision === "hydrate")
          writeInvestigationSyncBaseline(
            window.localStorage,
            parcelId,
            userId,
            { strategyWorkspace: remote },
            "strategy",
          );
        const cloudMissing = !remote && Boolean(local.draftUpdatedAt || local.scenarios.length);
        const localHadNewer =
          JSON.stringify(merged) !==
          JSON.stringify(remote ?? createEmptyStrategyWorkspace(parcelId));
        if (cloudMissing || localHadNewer) {
          queueCloudSave(merged, true);
          setSaveStatus(cloudMissing ? "migrated" : "saving");
        } else {
          setSaveStatus("cloud-restored");
        }
      });

    return () => {
      alive = false;
    };
  }, [isShared, parcelId, queueCloudSave, userId]);

  async function loadSavedStrategy() {
    if (!userId || isShared || loadingSavedStrategy) return;
    setLoadingSavedStrategy(true);
    try {
      const { data, error } = await supabase
        .from("saved_properties")
        .select("user_data")
        .eq("user_id", userId)
        .eq("parcel_id", parcelId)
        .maybeSingle();
      if (activeScopeRef.current.userId !== userId || activeScopeRef.current.parcelId !== parcelId)
        return;
      if (error || !isRecord(data?.user_data))
        throw new Error("The saved Strategy could not be read. Your draft is unchanged.");
      const remote = strategyWorkspaceFromUserData(parcelId, data.user_data);
      if (!remote)
        throw new Error("No readable saved Strategy was found. Your draft is unchanged.");
      preserveInvestigationConflict(
        window.localStorage,
        parcelId,
        userId,
        { strategyWorkspace: readStrategyWorkspace(parcelId, undefined, userId) },
        { strategyWorkspace: remote },
      );
      if (!cloudSaveQueueRef.current?.discardPending())
        throw new Error(
          "A save is still settling. Both drafts are retained; try loading again after it finishes.",
        );
      loadedCloudUserData.current = data.user_data;
      writeStrategyWorkspace(parcelId, remote, undefined, userId);
      writeInvestigationSyncBaseline(
        window.localStorage,
        parcelId,
        userId,
        { strategyWorkspace: remote },
        "strategy",
      );
      latestWorkspaceRef.current = remote;
      setSavedScenarios(remote.scenarios);
      setChosenScenario(getChosenStrategyScenario(parcelId, undefined, userId));
      setActive(
        STRATEGY_OPTIONS.some((option) => option.id === remote.activeStrategy)
          ? (remote.activeStrategy as StrategyType)
          : "buy_hold",
      );
      setValues({
        ...strategyDefaults(defaultPriceRef.current, propertyDefaultsRef.current),
        ...remote.draftInputs,
      });
      setStrategyConflict(false);
      setSaveError(null);
      setSaveStatus("cloud-restored");
    } catch (failure) {
      setSaveError(
        failure instanceof Error ? failure.message : "The saved Strategy could not be loaded.",
      );
      setSaveStatus("failed");
    } finally {
      setLoadingSavedStrategy(false);
    }
  }

  function persistDraft(
    nextActive: StrategyType,
    nextValues: Record<string, string>,
    immediate = false,
  ) {
    const workspace = isShared
      ? updateStrategyDraft(latestWorkspaceRef.current, {
          activeStrategy: nextActive,
          draftInputs: nextValues,
        })
      : saveStrategyDraft(
          parcelId,
          {
            activeStrategy: nextActive,
            draftInputs: nextValues,
          },
          undefined,
          userId,
        );
    queueCloudSave(workspace, immediate);
    return workspace;
  }

  const n = (key: string) => toNumber(values[key]);
  const setValue = (key: string, value: string) => {
    const normalized =
      isHomeStrategy(active) && /^\d[\d\s]*,\d{1,2}$/.test(value) ? value.replace(",", ".") : value;
    const next = { ...values, [key]: normalized };
    setValues(next);
    persistDraft(active, next);
    setShowChosenState(false);
  };

  const loanAmount =
    n("loanAmount") || Math.max(0, n("purchasePrice") * (1 - n("depositPercent") / 100));
  const monthlyBond =
    n("monthlyBondPayment") ||
    calculateBond({
      loanAmount,
      interestRate: n("interestRate"),
      termYears: n("termYears"),
      extraMonthlyPayment: 0,
      monthlyNoi: 0,
      monthlyRent: n("monthlyRent"),
    }).monthlyBondPayment;
  const acquisition = calculateAcquisition({
    purchasePrice: n("purchasePrice"),
    depositPercent: n("depositPercent"),
    transferDuty: n("transferDuty"),
    conveyancerFees: n("transferCosts") + n("attorneyFees"),
    bondRegistrationFees: n("bondCosts"),
    initiationFees: n("financeFees"),
    inspectionAllowance: n("inspectionCosts"),
    renovationBudget: n("renovationBudget"),
    furnitureBudget: n("furnishingSetupCost"),
    cashBuffer: n("otherAcquisitionCosts"),
  });
  const acquisitionCostsExcludingPurchase =
    n("transferDuty") +
    n("transferCosts") +
    n("bondCosts") +
    n("attorneyFees") +
    n("inspectionCosts") +
    n("financeFees") +
    n("otherAcquisitionCosts");
  const rental = calculateBuyHold({
    purchasePrice: n("purchasePrice"),
    totalCashInvested: acquisition.totalCashRequired || n("deposit"),
    monthlyRent: n("monthlyRent"),
    otherIncome: n("otherIncome"),
    vacancyPercent: n("vacancyPercent"),
    monthlyRates: n("monthlyRates"),
    monthlyLevies: n("monthlyLevies"),
    insurance: n("insurance"),
    utilitiesPaidByOwner: n("utilitiesPaidByOwner"),
    capitalExpenditureReserve: n("maintenanceReserve"),
    maintenancePercent: 0,
    managementPercent: n("propertyManagementPercent"),
    otherMonthlyCosts: n("security") + n("gardenPool") + n("otherMonthlyCosts"),
    monthlyBondPayment: monthlyBond,
    holdingPeriodYears: n("annualHoldingYears"),
    sellingCostPercent: 6,
    loanAmount,
  });
  const flip = calculateFlip({
    purchasePrice: n("purchasePrice"),
    acquisitionCosts:
      n("transferDuty") +
      n("transferCosts") +
      n("bondCosts") +
      n("attorneyFees") +
      n("inspectionCosts") +
      n("otherAcquisitionCosts"),
    renovationBudget: n("renovationBudget"),
    contingencyPercent: n("contingencyPercent"),
    holdingMonths: n("holdingMonths"),
    monthlyHoldingCost: n("monthlyHoldingCost"),
    expectedResalePrice: n("expectedResalePrice"),
    agentCommissionPercent: n("agentCommission"),
    sellingCosts: n("sellingCosts"),
    targetProfit: 0,
    targetRoiPercent: 20,
  });
  const coverageFootprintM2 = n("theoreticalFootprintM2");
  const buildArea = deriveStrategyBuildAreaM2({
    explicitBuildAreaM2: n("buildAreaM2"),
    explicitFloorAreaM2: n("floorAreaM2"),
    coverageFootprintM2,
    numberOfFloors: n("numberOfFloors"),
  });
  const buildAreaM2 = buildArea.buildAreaM2;
  const buildCostModel = calculateBuildCost({
    directBuildCost: n("buildCost"),
    buildAreaM2,
    buildRatePerM2: n("buildCostPerM2"),
  });
  const effectiveBuildCost = buildCostModel.selectedBuildCost;
  const developmentContingencyAmount = effectiveBuildCost * (n("contingencyPercent") / 100);
  const developmentHoldingCost = n("developmentDurationMonths") * n("monthlyHoldingCost");
  const developmentCashRequired = calculateDevelopmentCashRequired({
    landCost: n("landCost"),
    acquisitionCostsExcludingPurchase,
    buildCost: effectiveBuildCost,
    professionalFees: n("professionalFees"),
    municipalPlanningFees: n("municipalPlanningFees"),
    contingency: developmentContingencyAmount,
    holdingFinanceCosts: developmentHoldingCost,
  });
  const developmentSell = calculateDevelopmentToSell({
    landCost: n("landCost"),
    buildCost: effectiveBuildCost,
    professionalFees: n("professionalFees"),
    municipalPlanningFees: n("municipalPlanningFees"),
    contingencyPercent: n("contingencyPercent"),
    developmentDurationMonths: n("developmentDurationMonths"),
    monthlyHoldingCost: n("monthlyHoldingCost"),
    exitSellingCosts: n("exitSellingCosts") + n("sellingCosts"),
    expectedSaleValue: n("expectedSaleValue"),
    acquisitionCosts: acquisitionCostsExcludingPurchase,
    cashInvested: developmentCashRequired,
    buildAreaM2,
  });
  const maximumOffer = calculateMaximumOffer({
    expectedSaleValue: n("expectedSaleValue"),
    sellingCosts: n("exitSellingCosts") + n("sellingCosts"),
    buildCosts: effectiveBuildCost,
    professionalFees: n("professionalFees"),
    municipalPlanningFees: n("municipalPlanningFees"),
    holdingFinanceCosts: developmentSell.totalHoldingCost,
    acquisitionCostsExcludingPurchase,
    contingency: developmentSell.contingencyAmount,
    requiredProfit: n("requiredProfit"),
    targetReturnOnCostPercent: n("targetReturnPercent"),
    targetMarginOnRevenuePercent: n("targetMarginPercent"),
  });
  const residualLandValue = calculateResidualLandValue({
    expectedGdv: n("expectedSaleValue"),
    sellingCosts: n("exitSellingCosts") + n("sellingCosts"),
    requiredDeveloperProfit: maximumOffer.requiredProfit || n("requiredProfit"),
    constructionCost: effectiveBuildCost,
    professionalFees: n("professionalFees"),
    municipalPlanningCosts: n("municipalPlanningFees"),
    contingency: developmentSell.contingencyAmount,
    financeHoldingCosts: developmentSell.totalHoldingCost,
    otherDevelopmentCosts: acquisitionCostsExcludingPurchase,
  });
  const pricePerM2 = calculatePricePerM2({
    landPurchasePrice: n("landCost") || n("purchasePrice"),
    erfAreaM2: n("erfAreaM2"),
    buildCost: effectiveBuildCost,
    buildAreaM2,
    completedValue: n("expectedSaleValue") || n("expectedResalePrice"),
    completedAreaM2: n("floorAreaM2") || buildAreaM2,
  });
  const developmentSensitivity = calculateDevelopmentSensitivity({
    landCost: n("landCost"),
    buildCost: effectiveBuildCost,
    professionalFees: n("professionalFees"),
    municipalPlanningFees: n("municipalPlanningFees"),
    contingencyPercent: n("contingencyPercent"),
    developmentDurationMonths: n("developmentDurationMonths"),
    monthlyHoldingCost: n("monthlyHoldingCost"),
    exitSellingCosts: n("exitSellingCosts") + n("sellingCosts"),
    expectedSaleValue: n("expectedSaleValue"),
    acquisitionCosts: acquisitionCostsExcludingPurchase,
    buildAreaM2,
    cashInvested: developmentCashRequired,
    buildCostDownsidePercent: n("downsideBuildCostPercent"),
    gdvDownsidePercent: n("downsideGdvPercent"),
    durationDownsideMonths: n("downsideDurationMonths"),
    buildCostUpsidePercent: n("upsideBuildCostPercent"),
    gdvUpsidePercent: n("upsideGdvPercent"),
  });
  const developmentRent = calculateDevelopmentToRent({
    landCost: n("landCost"),
    buildCost: effectiveBuildCost,
    professionalFees: n("professionalFees"),
    municipalPlanningFees: n("municipalPlanningFees"),
    contingencyPercent: n("contingencyPercent"),
    developmentDurationMonths: n("developmentDurationMonths"),
    monthlyHoldingCost: n("monthlyHoldingCost"),
    expectedMonthlyRent: n("expectedMonthlyRent"),
    vacancyPercent: n("vacancyPercent"),
    operatingExpenses: n("operatingExpenses"),
    bondPayment: monthlyBond,
  });
  const str = calculateShortTermRental({
    averageDailyRate: n("averageDailyRate"),
    occupancyPercent: n("occupancyPercent"),
    nightsPerMonth: n("nightsPerMonth"),
    platformFeePercent: n("platformFeePercent"),
    cleaningRevenue: n("cleaningRevenue"),
    cleaningCost: n("cleaningCost"),
    utilities: n("utilities"),
    internet: n("internet"),
    linenLaundry: n("linenLaundry"),
    managementPercent: n("strManagementPercent"),
    maintenanceReserve: n("maintenanceReserve"),
    furnishingSetupCost: n("furnishingSetupCost"),
    bondPayment: monthlyBond,
    cashInvested: acquisition.totalCashRequired || n("furnishingSetupCost"),
  });
  const brrrr = calculateBrrrr({
    purchasePrice: n("purchasePrice"),
    renovationBudget: n("renovationBudget"),
    allInCost: n("allInCost"),
    afterRepairValue: n("afterRepairValue"),
    refinanceLtv: n("refinanceLtv"),
    refinanceFees: n("refinanceFees"),
    monthlyRent: n("monthlyRent"),
    monthlyExpenses: n("monthlyExpenses"),
    monthlyDebtService: n("monthlyDebtService") || monthlyBond,
    targetDscr: n("targetDscr"),
  });
  const bond = calculateBond({
    loanAmount,
    interestRate: n("interestRate"),
    termYears: n("termYears"),
    extraMonthlyPayment: 0,
    monthlyNoi: rental.monthlyNoi,
    monthlyRent: n("monthlyRent"),
  });
  const landBankHoldingCost =
    n("holdingMonths") * (n("monthlyHoldingCost") + n("monthlyRates") + n("monthlyLevies"));
  const comparableEvidence = savedMarketEvidence.filter(
    (item) =>
      item.includeInSummary &&
      item.listingRole !== "subject_active_listing" &&
      item.relationship !== "target_asset",
  );
  const subjectListing = savedMarketEvidence.find(
    (item) => item.listingRole === "subject_active_listing",
  );
  const averageComparablePrice =
    comparableEvidence.length > 0
      ? comparableEvidence.reduce((sum, item) => sum + (item.askingPrice ?? 0), 0) /
        comparableEvidence.length
      : 0;
  const biggestUncertainty =
    developmentSell.missingAssumptions[0] ??
    buildCostModel.missingAssumptions[0] ??
    maximumOffer.missingAssumptions[0] ??
    "market support, planning controls and cost evidence";
  const home = isHomeStrategy(active) ? calculateHomeBudget(active, values) : null;
  const invalidHome = Boolean(home && !home.totals);
  const dealSnapshot = buildDealSnapshot({
    active,
    home,
    rental,
    flip,
    developmentSell,
    developmentRent,
    str,
    brrrr,
    bond,
    landBankHoldingCost,
    acquisition,
    buildCostModel,
    maximumOffer,
    residualLandValue,
    developmentSensitivity,
    developmentCashRequired,
    biggestUncertainty,
  });

  const summary = (() => {
    switch (active) {
      case "buy_live":
      case "renovate_live":
        return dealSnapshot.items;
      case "buy_hold":
        return [
          ["Monthly cash flow", formatRand(rental.cashFlowAfterDebt)],
          ["Net yield", formatPercent(rental.netYield)],
          ["Cash-on-cash", formatPercent(rental.cashOnCashReturn)],
          ["Break-even rent", formatRand(rental.breakEvenRent)],
        ];
      case "flip":
        return [
          ["Net profit", formatRand(flip.profit)],
          ["ROI", formatPercent(flip.roi)],
          ["Annualised ROI", formatPercent(flip.annualizedRoi)],
          ["Total project cost", formatRand(flip.totalProjectCost)],
        ];
      case "development_sell":
        return [
          ["Net profit", formatRand(developmentSell.netProfit)],
          ["Return on cost", formatPercent(developmentSell.returnOnCost)],
          ["Margin on revenue", formatPercent(developmentSell.margin)],
          ["Break-even sale price", formatRand(developmentSell.breakEvenSalePrice)],
          ["Maximum justified offer", formatRand(maximumOffer.maximumPurchasePrice)],
          ["Residual land value", formatRand(residualLandValue.residualLandValue)],
          ["Downside profit", formatRand(developmentSensitivity.downside.netProfit)],
          [
            "Build cost method",
            buildCostModel.method === "calculated" ? "Area x rate" : "Direct input",
          ],
        ];
      case "development_rent":
        return [
          ["Monthly cash flow", formatRand(developmentRent.monthlyCashFlow)],
          ["Net yield", formatPercent(developmentRent.netYield)],
          ["Project cost", formatRand(developmentRent.totalProjectCost)],
          ["Break-even rent", formatRand(developmentRent.breakEvenRent)],
        ];
      case "str_airbnb":
        return [
          ["Booked nights", `${str.bookedNights}`],
          ["Monthly net income", formatRand(str.monthlyNetIncome)],
          ["Cash flow", formatRand(str.monthlyCashFlow)],
          ["Break-even occupancy", formatPercent(str.breakEvenOccupancy)],
        ];
      case "brrrr":
        return [
          ["Cash returned", formatRand(brrrr.cashReturned)],
          ["Cash left in deal", formatRand(brrrr.cashLeftInDeal)],
          ["Cash-on-cash", formatPercent(brrrr.cashOnCashReturn)],
          ["Refinance DSCR", brrrr.dscr.toFixed(2)],
        ];
      case "bond":
        return [
          ["Monthly bond payment", formatRand(bond.monthlyBondPayment)],
          ["Annual debt service", formatRand(bond.annualDebtService)],
          ["Total interest", formatRand(bond.totalInterest)],
          ["Break-even occupancy", formatPercent(bond.breakEvenOccupancy)],
        ];
      case "land_bank":
        return [
          ["Holding cost", formatRand(landBankHoldingCost)],
          ["Monthly holding cost", formatRand(n("monthlyHoldingCost"))],
          ["Future value target", formatRand(n("futureValue"))],
          ["Cash required", formatRand(acquisition.totalCashRequired)],
        ];
      case "custom":
        return [
          ["Cash required", formatRand(acquisition.totalCashRequired)],
          ["Custom upside", formatRand(n("customUpside"))],
          ["Monthly rent", formatRand(n("monthlyRent"))],
          ["Bond payment", formatRand(monthlyBond)],
        ];
    }
  })();

  const missingAssumptions = [
    active === "development_sell" ? developmentSell.missingAssumptions : [],
    active === "development_rent" ? developmentRent.missingAssumptions : [],
    active === "str_airbnb" ? str.missingAssumptions : [],
    n("purchasePrice") > 0 || active.startsWith("development") ? [] : ["purchase price"],
  ].flat();
  const riskNotes = [
    "Adjust these assumptions before relying on the result.",
    "This is a planning scenario, not a valuation guarantee.",
    active === "str_airbnb"
      ? "Needs verification: short-term letting rules and seasonality."
      : null,
    active.startsWith("development")
      ? "Needs verification: zoning, services and buildability."
      : null,
  ].filter((note): note is string => Boolean(note));

  function chooseStrategy(id: StrategyType) {
    setActive(id);
    persistDraft(id, values);
    setShowChosenState(false);
    moveTo(inputs);
  }

  function reset() {
    const next = strategyDefaults(defaultPrice, propertyDefaults);
    setValues(next);
    persistDraft(active, next);
    setShowChosenState(false);
  }

  function saveScenario(asNew = false) {
    if (invalidHome) throw new Error("Check the home budget inputs before saving.");
    const option = optionFor(active);
    const input = {
      label: `${option.label} scenario`,
      strategy: active,
      inputs: values,
      summary: summary.map(([label, value]) => ({ label, value })),
    };
    const { scenario, scenarios, workspace } = isShared
      ? chooseStrategyScenario(latestWorkspaceRef.current, input, { asNew })
      : saveStrategyScenario(parcelId, input, { asNew, userId });
    setSavedScenarios(scenarios);
    setChosenScenario(scenario);
    setShowChosenState(true);
    queueCloudSave(workspace, true);
    return scenario;
  }

  async function saveGuidedScenarioAndContinue() {
    if (!guidedReturn) return;
    const queue = cloudSaveQueueRef.current;
    try {
      await completeGuidedStrategyScenario(
        async () => {
          const scenario = saveScenario();
          await queue?.flush();
          if (userId && queue?.getStatus().status !== "saved") {
            throw new Error(
              "Your draft is retained in this browser. Retry saving before continuing.",
            );
          }
          return scenario;
        },
        () => {
          if (queue === cloudSaveQueueRef.current) guidedReturn.onContinue();
        },
      );
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Save failed. Your draft is retained.");
    }
  }

  const activeOption = optionFor(active);
  const guidedAssumptionGroups = isGuided ? splitGuidedAssumptionGroups(active) : null;

  return (
    <div ref={chooser} tabIndex={-1} className="scroll-mt-24 space-y-5 outline-none">
      <section className="rounded-[1.5rem] border border-[#0D1B2A]/10 bg-[#F7FBFF] p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="text-sm font-semibold text-teal-800">
              {isGuided ? "Step 8 · Strategy" : "Strategy Lab"}
            </div>
            <h3 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              1. Choose a strategy
            </h3>
            <p className="mt-2 max-w-2xl text-base leading-6 text-slate-700">
              Tap a plan to jump down to its calculator. Enter your figures, then scroll down to
              review the result and save it to your report.
            </p>
            <p className="mt-2 text-sm text-slate-600">
              Your entries stay in a draft until you save a plan for your report.
            </p>
            {chosenScenario && (
              <p className="mt-3 text-sm font-medium text-teal-800">
                Currently in your report · {chosenScenario.label}
              </p>
            )}
          </div>
          {actionAvailability.showExpertScenarioManagement && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={reset}
                className="rounded-full border border-[#0D1B2A]/10 bg-white px-3 py-2 text-sm font-semibold text-[#0D1B2A] hover:bg-[#fbf8f1]"
              >
                Reset assumptions
              </button>
              <button
                type="button"
                disabled={invalidHome}
                onClick={() => saveScenario()}
                className="min-h-12 rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Save className="mr-1 inline h-3.5 w-3.5" />
                Use this scenario in report
              </button>
              <button
                type="button"
                disabled={invalidHome}
                onClick={() => saveScenario(true)}
                className="rounded-full border border-[#0D1B2A]/10 bg-white px-3 py-2 text-sm font-semibold text-[#0D1B2A] hover:bg-[#fbf8f1]"
              >
                Save as a new scenario
              </button>
            </div>
          )}
        </div>
      </section>

      {actionAvailability.showExpertScenarioManagement && showChosenState && chosenScenario && (
        <section className="rounded-[1.5rem] border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-3 py-1 text-sm font-bold uppercase tracking-[0.16em] text-white">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Scenario chosen
              </div>
              <h4 className="mt-3 text-lg font-semibold text-[#0D1B2A]">{chosenScenario.label}</h4>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {chosenScenario.summary.slice(0, 4).map((item) => (
                  <ResultTile key={item.label} label={item.label} value={item.value} />
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowChosenState(false)}
              className="rounded-full border border-emerald-700/20 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Choose another scenario
            </button>
          </div>
        </section>
      )}

      {[true, false].map((forHome) => (
        <section key={String(forHome)}>
          <h4 className="mb-3 text-base font-bold text-slate-800">
            {forHome ? "A home for me" : "Investment and finance"}
          </h4>
          <div className={cn("grid gap-2 sm:grid-cols-2", !forHome && "xl:grid-cols-3")}>
            {STRATEGY_OPTIONS.filter((option) => isHomeStrategy(option.id) === forHome).map(
              (option) => {
                const Icon =
                  option.id === "buy_live"
                    ? Home
                    : option.id === "renovate_live"
                      ? Hammer
                      : ChartNoAxesCombined;
                const selected =
                  active === option.id &&
                  Boolean(latestWorkspaceRef.current.draftUpdatedAt || chosenScenario);
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => chooseStrategy(option.id)}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:ring-2 focus-visible:ring-teal-700",
                      selected
                        ? "border-[#102638] bg-[#102638] text-white"
                        : "border-slate-200 bg-white text-slate-950 hover:border-teal-600",
                    )}
                  >
                    <Icon
                      className={cn(
                        "mt-1 size-5 shrink-0",
                        selected ? "text-teal-200" : "text-teal-700",
                      )}
                    />
                    <span className="flex-1">
                      <span className="block text-base font-semibold leading-6">
                        {option.label}
                      </span>
                      <span
                        className={cn(
                          "mt-1 block text-sm leading-5",
                          selected ? "text-slate-200" : "text-slate-600",
                        )}
                      >
                        {option.description}
                      </span>
                    </span>
                    {selected ? (
                      <CheckCircle2 className="mt-1 size-5 shrink-0 text-teal-200" />
                    ) : (
                      <ArrowDown className="mt-1 size-4 shrink-0 text-slate-500" />
                    )}
                  </button>
                );
              },
            )}
          </div>
        </section>
      ))}
      <details className="rounded-xl border border-slate-200 bg-white p-3">
        <summary className="cursor-pointer py-2 text-base font-semibold">
          Review saved property details and asking prices
        </summary>
        <section className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
          <PropertyInputFactsPanel facts={propertyInputFacts} values={values} />
          <MarketContextPanel
            subjectListing={subjectListing}
            comparableCount={comparableEvidence.length}
            averageComparablePrice={averageComparablePrice}
          />
        </section>
      </details>
      <section className={cn("grid gap-4", !isGuided && "xl:grid-cols-[1.1fr_0.9fr]")}>
        <div
          ref={inputs}
          tabIndex={-1}
          className="min-w-0 scroll-mt-24 space-y-3 rounded-2xl border border-slate-200 bg-white p-3 outline-none sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => moveTo(chooser)}
                className="min-h-11 text-sm font-semibold text-teal-800 underline underline-offset-4"
              >
                ↑ Change strategy
              </button>
              <h4 className="text-xl font-semibold tracking-tight text-slate-950">
                2. Enter your numbers
              </h4>
              <p className="mt-1 mb-2 text-base font-medium text-teal-800">{activeOption.label}</p>
              <div
                className={cn(
                  "mt-2 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold",
                  saveStatus === "failed"
                    ? "border-red-200 bg-red-50 text-red-700"
                    : saveStatus === "saved" ||
                        saveStatus === "cloud-restored" ||
                        saveStatus === "migrated"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-[#D9E6F2] bg-white text-[#0D1B2A]/68",
                )}
              >
                {userId ? saveStatusCopy(saveStatus, lastSavedAt) : "Draft on this browser only"}
                {userId && (saveStatus === "failed" || saveStatus === "offline") && (
                  <button
                    type="button"
                    onClick={flushStrategySave}
                    className="rounded-full bg-red-600 px-2 py-0.5 text-sm font-bold text-white"
                  >
                    Retry
                  </button>
                )}
              </div>
              {saveError && saveStatus === "failed" && (
                <p role="alert" className="mt-1 text-sm text-red-700">
                  {saveError} Your browser draft is still kept locally.
                </p>
              )}
              {strategyConflict ? (
                <button
                  type="button"
                  disabled={loadingSavedStrategy}
                  onClick={() => void loadSavedStrategy()}
                  className="mt-2 text-sm font-semibold underline"
                >
                  Keep a draft backup and load saved Strategy
                </button>
              ) : null}
              <p className="mt-1 text-sm leading-6 text-[#0D1B2A]/62">
                Check the prefilled numbers before using them. Sample rates are illustrative. Your
                estimate updates below as you type.
              </p>
            </div>
            {isGuided && (
              <button
                type="button"
                onClick={reset}
                className="text-sm font-semibold text-[#0D1B2A]/60 underline decoration-[#0D1B2A]/25 underline-offset-4 hover:text-[#0D1B2A]"
              >
                Reset assumptions
              </button>
            )}
          </div>
          {(home?.groups ?? guidedAssumptionGroups?.primary ?? fieldGroupsFor(active)).map(
            (group) => (
              <FieldGroup
                key={group.title}
                group={group}
                values={values}
                setValue={setValue}
                onBlur={flushStrategySave}
              />
            ),
          )}
          {guidedAssumptionGroups && guidedAssumptionGroups.advanced.length > 0 && (
            <details className="rounded-2xl border border-[#D9E6F2] bg-[#F7FBFF] p-3">
              <summary className="cursor-pointer text-sm font-semibold text-[#0D1B2A]">
                Advanced assumptions
              </summary>
              <p className="mt-1 text-sm leading-5 text-[#0D1B2A]/58">
                Detailed costs, finance overrides and sensitivity inputs use the same draft values.
              </p>
              <div className="mt-3 space-y-3">
                {guidedAssumptionGroups.advanced.map((group) => (
                  <FieldGroup
                    key={group.title}
                    group={group}
                    values={values}
                    setValue={setValue}
                    onBlur={flushStrategySave}
                  />
                ))}
              </div>
            </details>
          )}
          <button
            type="button"
            onClick={() => moveTo(results)}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-3 text-base font-semibold text-white"
          >
            Review my numbers <ArrowDown className="size-4" />
          </button>
        </div>
        <div
          ref={results}
          tabIndex={-1}
          className="@container/results min-w-0 scroll-mt-24 space-y-3 outline-none"
        >
          {home ? (
            <HomeResults budget={home} />
          ) : (
            <>
              {isGuided && (
                <h4 className="text-xl font-semibold tracking-tight">3. Review the result</h4>
              )}
              {active === "buy_hold" && n("monthlyRent") > 0 && (
                <MoneyComparison
                  title="Where the monthly rent goes"
                  rows={[
                    ["Rent after vacancy", rental.effectiveMonthlyIncome],
                    ["Operating costs", rental.monthlyOperatingExpenses],
                    ["Bond repayment", monthlyBond],
                    ["Cash left after debt", rental.cashFlowAfterDebt],
                  ]}
                />
              )}
              {active === "flip" && n("expectedResalePrice") > 0 && n("purchasePrice") > 0 && (
                <MoneyComparison
                  title="Resale after costs"
                  rows={[
                    ["Net sale proceeds", flip.netSaleProceeds],
                    ["Total project cost", flip.totalProjectCost],
                    ["Profit", flip.profit],
                  ]}
                />
              )}
              {active === "bond" && loanAmount > 0 && (
                <MoneyComparison
                  title="Over the bond term"
                  rows={[
                    ["Amount borrowed", loanAmount],
                    ["Total interest", bond.totalInterest],
                  ]}
                />
              )}
              {isGuided && (
                <DealSnapshotPanel activeLabel={activeOption.label} snapshot={dealSnapshot} />
              )}
              <details
                open={!isGuided}
                className="rounded-2xl border border-slate-200 bg-white p-4"
              >
                <summary className="cursor-pointer text-base font-semibold">
                  {isGuided ? "Detailed outputs" : "Planning result"}
                </summary>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {summary.map(([label, value]) => (
                    <ResultTile key={label} label={label} value={value} />
                  ))}
                </div>
              </details>
              <section className="rounded-[1.5rem] border border-[#0D1B2A]/10 bg-white p-4">
                <h4 className="text-sm font-semibold text-[#0D1B2A]">Needs verification</h4>
                <ul className="mt-3 space-y-2 text-sm leading-6 text-[#0D1B2A]/66">
                  {missingAssumptions.length ? (
                    missingAssumptions.map((item) => <li key={item}>Add or verify {item}.</li>)
                  ) : (
                    <li>Core assumptions are present, but still need source verification.</li>
                  )}
                  {riskNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
                {actionAvailability.showExpertScenarioManagement && (
                  <button
                    type="button"
                    disabled={invalidHome}
                    onClick={() => saveScenario()}
                    className="mt-4 w-full rounded-full bg-[#0D1B2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#142941]"
                  >
                    Use this scenario in report
                  </button>
                )}
              </section>
              {active === "development_sell" && (
                <>
                  <SensitivityPanel sensitivity={developmentSensitivity} />
                  <FormulaPanel
                    buildCostModel={buildCostModel}
                    maximumOffer={maximumOffer}
                    residualLandValue={residualLandValue}
                    pricePerM2={pricePerM2}
                  />
                </>
              )}
            </>
          )}
          {home && !isGuided && (
            <button
              type="button"
              disabled={invalidHome}
              onClick={() => saveScenario()}
              className="min-h-12 w-full rounded-xl bg-teal-800 px-4 py-3 font-semibold text-white disabled:opacity-50"
            >
              Use this scenario in report
            </button>
          )}
          <button
            type="button"
            onClick={() => moveTo(inputs)}
            className="min-h-11 font-semibold text-teal-800 underline underline-offset-4"
          >
            ↑ Edit my numbers
          </button>
        </div>
      </section>

      {!isGuided && !home && (
        <DealSnapshotPanel activeLabel={activeOption.label} snapshot={dealSnapshot} />
      )}

      {!isGuided && (
        <div className="rounded-xl border border-dashed border-border bg-muted/30 p-3 text-sm text-muted-foreground">
          {savedScenarios.length > 0
            ? `${savedScenarios.length} saved strategy scenario${savedScenarios.length === 1 ? "" : "s"} on file. Only the chosen scenario feeds the Easy Erf Report.`
            : "Your draft is autosaved, but the Easy Erf Report waits for you to save a chosen scenario."}
          {actionAvailability.showDirectReport && savedScenarios.length > 0 && (
            <button
              type="button"
              onClick={onOpenReport}
              className="mt-3 inline-flex rounded-full bg-[#0D1B2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#142941]"
            >
              Continue to Easy Erf Report
            </button>
          )}
        </div>
      )}
      {isGuided ? (
        <section className="rounded-[1.25rem] border border-[#FF6A00]/25 bg-[#fff8ec] p-4">
          <h4 className="text-xl font-semibold text-slate-950">Ready for your report?</h4>
          <p className="mt-2 text-base leading-6 text-slate-700">
            {invalidHome
              ? "Complete the missing or invalid amounts above before saving."
              : "Save this plan and its figures to your report, then continue to Site Potential."}
            {home?.excluded.length && home.totals ? " Blank costs will be excluded." : null}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => guidedReturn?.onBack()}
              className="inline-flex min-h-10 items-center rounded-full border border-[#0D1B2A]/14 bg-white px-4 py-2 text-sm font-semibold text-[#0D1B2A] hover:border-[#FF6A00]/35"
            >
              Back to Investigation
            </button>
            <button
              type="button"
              onClick={saveGuidedScenarioAndContinue}
              disabled={invalidHome}
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#102638] px-5 py-3 text-base font-semibold text-white disabled:opacity-50"
            >
              Use this scenario and continue
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

interface FieldGroupModel {
  title: string;
  helper: string;
  fields: [string, string][];
}

const GUIDED_ADVANCED_ASSUMPTION_KEYS = new Set([
  "transferDuty",
  "transferCosts",
  "bondCosts",
  "attorneyFees",
  "inspectionCosts",
  "otherAcquisitionCosts",
  "loanAmount",
  "monthlyBondPayment",
  "financeFees",
  "otherIncome",
  "utilitiesPaidByOwner",
  "otherMonthlyCosts",
  "security",
  "gardenPool",
  "agentCommission",
  "sellingCosts",
  "requiredProfit",
  "targetReturnPercent",
  "targetMarginPercent",
  "downsideBuildCostPercent",
  "downsideGdvPercent",
  "downsideDurationMonths",
  "upsideBuildCostPercent",
  "upsideGdvPercent",
]);

export function splitGuidedAssumptionGroups(strategy: StrategyType) {
  if (isHomeStrategy(strategy))
    return { primary: homeFields(strategy), advanced: [] as FieldGroupModel[] };
  const primary: FieldGroupModel[] = [];
  const advanced: FieldGroupModel[] = [];

  for (const group of fieldGroupsFor(strategy)) {
    const primaryFields = group.fields.filter(
      ([, key]) => !GUIDED_ADVANCED_ASSUMPTION_KEYS.has(key),
    );
    const advancedFields = group.fields.filter(([, key]) =>
      GUIDED_ADVANCED_ASSUMPTION_KEYS.has(key),
    );

    if (primaryFields.length > 0) {
      primary.push({ ...group, fields: primaryFields });
    }
    if (advancedFields.length > 0) {
      advanced.push({ ...group, fields: advancedFields });
    }
  }

  return { primary, advanced };
}

function fieldGroupsFor(strategy: StrategyType): FieldGroupModel[] {
  if (isHomeStrategy(strategy)) return homeFields(strategy);
  const purchase: FieldGroupModel = {
    title: "Purchase / acquisition",
    helper: "Use your own purchase and transaction cost assumptions.",
    fields: [
      ["Purchase price", "purchasePrice"],
      ["Transfer duty", "transferDuty"],
      ["Transfer costs", "transferCosts"],
      ["Bond costs", "bondCosts"],
      ["Attorney / conveyancer fees", "attorneyFees"],
      ["Inspection / due diligence", "inspectionCosts"],
      ["Other acquisition costs", "otherAcquisitionCosts"],
    ],
  };
  const finance: FieldGroupModel = {
    title: "Finance",
    helper: "Override loan amount or bond payment if you already have a quote.",
    fields: [
      ["Deposit percent", "depositPercent"],
      ["Loan amount override", "loanAmount"],
      ["Interest rate", "interestRate"],
      ["Loan term years", "termYears"],
      ["Monthly bond payment override", "monthlyBondPayment"],
      ["Finance fees", "financeFees"],
    ],
  };
  const holding: FieldGroupModel = {
    title: "Holding costs",
    helper: "Add monthly ownership costs and the expected hold period.",
    fields: [
      ["Monthly rates / taxes", "monthlyRates"],
      ["Monthly levies", "monthlyLevies"],
      ["Insurance", "insurance"],
      ["Security", "security"],
      ["Garden / pool", "gardenPool"],
      ["Monthly holding cost", "monthlyHoldingCost"],
      ["Holding period months", "holdingMonths"],
    ],
  };

  switch (strategy) {
    case "buy_hold":
      return [
        purchase,
        finance,
        {
          title: "Long-term rental",
          helper: "Enter rent and all regular bills. Use zero for costs that don’t apply.",
          fields: [
            ["Monthly rent", "monthlyRent"],
            ["Monthly rates / taxes", "monthlyRates"],
            ["Monthly levies", "monthlyLevies"],
            ["Insurance", "insurance"],
            ["Security", "security"],
            ["Garden / pool", "gardenPool"],
            ["Other monthly income", "otherIncome"],
            ["Vacancy percent", "vacancyPercent"],
            ["Property management percent", "propertyManagementPercent"],
            ["Maintenance reserve", "maintenanceReserve"],
            ["Utilities paid by owner", "utilitiesPaidByOwner"],
            ["Other monthly costs", "otherMonthlyCosts"],
            ["Holding period years", "annualHoldingYears"],
          ],
        },
      ];
    case "flip":
      return [
        purchase,
        holding,
        {
          title: "Flip / resale",
          helper: "Renovation, contingency and exit costs decide whether the flip is worth it.",
          fields: [
            ["Renovation budget", "renovationBudget"],
            ["Contingency percent", "contingencyPercent"],
            ["Expected resale value", "expectedResalePrice"],
            ["Agent commission percent", "agentCommission"],
            ["Selling costs", "sellingCosts"],
          ],
        },
      ];
    case "development_sell":
      return [
        {
          title: "Property and build envelope",
          helper:
            "Area and coverage may be prefilled from evidence, but editable draft values remain assumptions.",
          fields: [
            ["Erf area m2", "erfAreaM2"],
            ["Coverage percent", "coveragePercent"],
            ["Derived footprint m2", "theoreticalFootprintM2"],
            ["Build area m2", "buildAreaM2"],
            ["Floor area m2", "floorAreaM2"],
            ["Number of floors", "numberOfFloors"],
          ],
        },
        {
          title: "Development costs",
          helper:
            "Use either a direct build cost or build area x rate, plus professional and planning costs.",
          fields: [
            ["Land cost", "landCost"],
            ["Direct build cost", "buildCost"],
            ["Build cost per m2", "buildCostPerM2"],
            ["Professional fees", "professionalFees"],
            ["Municipal / planning fees", "municipalPlanningFees"],
            ["Contingency percent", "contingencyPercent"],
            ["Transfer duty", "transferDuty"],
            ["Transfer costs", "transferCosts"],
            ["Bond costs", "bondCosts"],
            ["Attorney / conveyancer fees", "attorneyFees"],
          ],
        },
        {
          title: "Timing, sale and target",
          helper:
            "Set the resale value, exit costs and the return hurdle for max-offer and residual land value.",
          fields: [
            ["Development duration months", "developmentDurationMonths"],
            ["Monthly holding cost", "monthlyHoldingCost"],
            ["Exit / selling costs", "exitSellingCosts"],
            ["Expected sale value", "expectedSaleValue"],
            ["Required profit", "requiredProfit"],
            ["Target return on cost percent", "targetReturnPercent"],
            ["Target margin on revenue percent", "targetMarginPercent"],
          ],
        },
        {
          title: "Sensitivity",
          helper: "Stress the deal with build-cost, value and duration changes.",
          fields: [
            ["Downside build cost percent", "downsideBuildCostPercent"],
            ["Downside GDV percent", "downsideGdvPercent"],
            ["Downside duration months", "downsideDurationMonths"],
            ["Upside build cost percent", "upsideBuildCostPercent"],
            ["Upside GDV percent", "upsideGdvPercent"],
          ],
        },
      ];
    case "development_rent":
      return [
        {
          title: "Property and build envelope",
          helper:
            "Use verified area where available, and keep unverified coverage/build area as assumptions.",
          fields: [
            ["Erf area m2", "erfAreaM2"],
            ["Coverage percent", "coveragePercent"],
            ["Derived footprint m2", "theoreticalFootprintM2"],
            ["Build area m2", "buildAreaM2"],
            ["Floor area m2", "floorAreaM2"],
          ],
        },
        {
          title: "Development",
          helper: "Include development duration and monthly holding cost before rent starts.",
          fields: [
            ["Land cost", "landCost"],
            ["Direct build cost", "buildCost"],
            ["Build cost per m2", "buildCostPerM2"],
            ["Professional fees", "professionalFees"],
            ["Municipal / planning fees", "municipalPlanningFees"],
            ["Contingency percent", "contingencyPercent"],
            ["Development duration months", "developmentDurationMonths"],
            ["Monthly holding cost", "monthlyHoldingCost"],
          ],
        },
        {
          title: "Completed rental",
          helper: "Do not rely on the rent until it is supported by evidence.",
          fields: [
            ["Expected monthly rent", "expectedMonthlyRent"],
            ["Vacancy percent", "vacancyPercent"],
            ["Operating expenses", "operatingExpenses"],
            ["Bond payment override", "monthlyBondPayment"],
          ],
        },
      ];
    case "str_airbnb":
      return [
        purchase,
        {
          title: "STR / Airbnb",
          helper:
            "Seasonality, rules and actual occupancy need verification before relying on this.",
          fields: [
            ["Average daily rate", "averageDailyRate"],
            ["Occupancy percent", "occupancyPercent"],
            ["Nights per month", "nightsPerMonth"],
            ["Cleaning fee income", "cleaningRevenue"],
            ["Platform fee percent", "platformFeePercent"],
            ["Cleaning cost", "cleaningCost"],
            ["Utilities", "utilities"],
            ["Internet", "internet"],
            ["Linen / laundry", "linenLaundry"],
            ["Management percent", "strManagementPercent"],
            ["Maintenance reserve", "maintenanceReserve"],
            ["Furnishing / setup cost", "furnishingSetupCost"],
            ["Bond payment override", "monthlyBondPayment"],
          ],
        },
      ];
    case "brrrr":
      return [
        purchase,
        finance,
        {
          title: "BRRRR",
          helper: "Check all-in cost, refinance value and rent after renovation.",
          fields: [
            ["Renovation cost", "renovationBudget"],
            ["All-in cost override", "allInCost"],
            ["After repair value", "afterRepairValue"],
            ["Refinance LTV", "refinanceLtv"],
            ["Refinance fees", "refinanceFees"],
            ["Monthly rent", "monthlyRent"],
            ["Monthly expenses", "monthlyExpenses"],
            ["Monthly debt service", "monthlyDebtService"],
            ["Target DSCR", "targetDscr"],
          ],
        },
      ];
    case "bond":
      return [
        purchase,
        finance,
        {
          title: "Rental stress test",
          helper: "Use rent and NOI to check whether debt service is comfortable.",
          fields: [
            ["Monthly rent", "monthlyRent"],
            ["Monthly rates / taxes", "monthlyRates"],
            ["Monthly levies", "monthlyLevies"],
            ["Insurance", "insurance"],
            ["Other monthly costs", "otherMonthlyCosts"],
          ],
        },
      ];
    case "land_bank":
      return [
        purchase,
        holding,
        {
          title: "Future optionality",
          helper: "Land banking needs a clear reason for tying up cash.",
          fields: [
            ["Future value target", "futureValue"],
            ["Annual hold years", "annualHoldingYears"],
            ["Custom upside", "customUpside"],
          ],
        },
      ];
    case "custom":
      return [
        purchase,
        finance,
        {
          title: "Custom scenario",
          helper: "Capture the key assumptions without pretending the model knows the strategy.",
          fields: [
            ["Monthly rent", "monthlyRent"],
            ["Expected resale value", "expectedResalePrice"],
            ["Renovation / build budget", "renovationBudget"],
            ["Custom upside", "customUpside"],
            ["Notes amount / risk allowance", "otherMonthlyCosts"],
          ],
        },
      ];
  }
}

function DealSnapshotPanel({
  activeLabel,
  snapshot,
}: {
  activeLabel: string;
  snapshot: DealSnapshotModel;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <p className="text-sm font-semibold text-teal-800">Deal Snapshot</p>
      <h4 className="mt-1 text-xl font-semibold">{activeLabel}</h4>
      <p className="mt-1 text-sm leading-6 text-slate-600">{snapshot.summary}</p>
      <dl className="mt-3 grid gap-x-6 sm:grid-cols-2">
        {[...snapshot.items, ...snapshot.emphasis].map(([label, value]) => (
          <div
            key={label}
            className="flex flex-wrap items-baseline justify-between gap-x-2 border-t border-slate-100 py-3"
          >
            <dt className="text-sm text-slate-700">{label}</dt>
            <dd className="text-base font-semibold tabular-nums text-slate-950">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm leading-5 text-slate-700">
        <strong>Check first</strong> · {snapshot.uncertainty}
      </p>
    </section>
  );
}

function PropertyInputFactsPanel({
  facts,
  values,
}: {
  facts: StrategyInputFact[];
  values: Record<string, string>;
}) {
  return (
    <section className="rounded-[1.5rem] border border-[#0D1B2A]/10 bg-white p-4">
      <div className="text-sm font-bold uppercase tracking-[0.16em] text-[#64748B]">
        Property-derived inputs
      </div>
      <h4 className="mt-1 text-lg font-semibold text-[#0D1B2A]">
        What Easy Erf can safely prefill
      </h4>
      <p className="mt-1 text-sm leading-6 text-[#0D1B2A]/64">
        These values come from the selected parcel, planning assumptions or a selected Site
        Potential concept. User edits stay as Strategy draft assumptions and do not overwrite the
        official parcel record.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {facts.map((fact) => {
          const draftValue = values[fact.key];
          const draftChanged =
            draftValue?.trim() &&
            fact.originalPropertyValue != null &&
            Number(draftValue) !== fact.originalPropertyValue;
          return (
            <article
              key={fact.key}
              className="rounded-2xl border border-[#D9E6F2] bg-[#F7FBFF] p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#0D1B2A]">{fact.label}</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-[#0D1B2A]">
                    {fact.value == null
                      ? "Not yet verified"
                      : formatNumber(fact.value, ` ${fact.unit}`)}
                  </div>
                </div>
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-sm font-bold uppercase tracking-[0.12em]",
                    INPUT_STATE_TONE[fact.state],
                  )}
                >
                  {INPUT_STATE_LABEL[fact.state]}
                </span>
              </div>
              <div className="mt-3 text-sm leading-5 text-[#0D1B2A]/62">
                <div>Source: {fact.source}</div>
                <div>{fact.evidence}</div>
                {draftChanged && (
                  <div className="mt-1 font-semibold text-[#B24A00]">
                    Draft override: {draftValue} {fact.unit}
                  </div>
                )}
                {fact.warning && (
                  <div className="mt-1 font-semibold text-[#B24A00]">{fact.warning}</div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function MarketContextPanel({
  subjectListing,
  comparableCount,
  averageComparablePrice,
}: {
  subjectListing: SavedMarketEvidence | undefined;
  comparableCount: number;
  averageComparablePrice: number;
}) {
  return (
    <section className="rounded-[1.5rem] border border-[#0D1B2A]/10 bg-[#F7FBFF] p-4">
      <div className="text-sm font-bold uppercase tracking-[0.16em] text-[#64748B]">
        Market context
      </div>
      <h4 className="mt-1 text-lg font-semibold text-[#0D1B2A]">
        Saved evidence, not an automatic valuation
      </h4>
      <div className="mt-4 grid gap-2">
        <ResultTile
          label="Active listing for this erf"
          value={subjectListing?.askingPrice ? formatRand(subjectListing.askingPrice) : "Not saved"}
        />
        <ResultTile label="Comparable evidence" value={`${comparableCount} saved`} />
        <ResultTile
          label="Average comparable asking price"
          value={
            averageComparablePrice > 0 ? formatRand(averageComparablePrice) : "Not enough data"
          }
        />
      </div>
      <p className="mt-3 text-sm leading-5 text-[#0D1B2A]/60">
        Asking prices and comparable evidence help frame the decision, but they are not verified
        valuations. Save supporting evidence before relying on market outputs.
      </p>
    </section>
  );
}

function SensitivityPanel({
  sensitivity,
}: {
  sensitivity: ReturnType<typeof calculateDevelopmentSensitivity>;
}) {
  return (
    <section className="rounded-[1.5rem] border border-[#0D1B2A]/10 bg-white p-4">
      <div className="text-sm font-bold uppercase tracking-[0.16em] text-[#64748B]">
        Sensitivity
      </div>
      <MoneyComparison
        title="Profit under three scenarios"
        rows={[
          ["Downside profit", sensitivity.downside.netProfit],
          ["Base profit", sensitivity.base.netProfit],
          ["Upside profit", sensitivity.upside.netProfit],
        ]}
      />
      <p className="mt-3 text-sm leading-5 text-[#0D1B2A]/60">
        Downside: {sensitivity.assumptions.downside}. Upside: {sensitivity.assumptions.upside}.
      </p>
    </section>
  );
}

function FormulaPanel({
  buildCostModel,
  maximumOffer,
  residualLandValue,
  pricePerM2,
}: {
  buildCostModel: ReturnType<typeof calculateBuildCost>;
  maximumOffer: ReturnType<typeof calculateMaximumOffer>;
  residualLandValue: ReturnType<typeof calculateResidualLandValue>;
  pricePerM2: ReturnType<typeof calculatePricePerM2>;
}) {
  return (
    <section className="rounded-[1.5rem] border border-[#0D1B2A]/10 bg-white p-4">
      <div className="text-sm font-bold uppercase tracking-[0.16em] text-[#64748B]">
        Formula details
      </div>
      <h4 className="mt-1 text-sm font-semibold text-[#0D1B2A]">
        How the core figures are derived
      </h4>
      <div className="mt-3 space-y-2 text-sm leading-5 text-[#0D1B2A]/66">
        <p>{buildCostModel.equation}</p>
        <p>
          Maximum offer subtracts build, professional, planning, holding, acquisition, contingency
          and required profit from expected sale proceeds.
        </p>
        <p>
          Residual land value: GDV less selling costs, target profit, build and other development
          costs = {formatRand(residualLandValue.residualLandValue)}.
        </p>
      </div>
      <div className="mt-3 grid gap-2">
        <ResultTile label="Land price / erf m2" value={formatRand(pricePerM2.landPricePerErfM2)} />
        <ResultTile
          label="Build cost / build m2"
          value={formatRand(pricePerM2.buildCostPerBuildM2)}
        />
        <ResultTile
          label="Completed value / m2"
          value={formatRand(pricePerM2.completedValuePerM2)}
        />
        <ResultTile
          label="Fixed costs before land"
          value={formatRand(maximumOffer.fixedCostsBeforeLand)}
        />
      </div>
    </section>
  );
}

function FieldGroup({
  group,
  values,
  setValue,
  onBlur,
}: {
  group: FieldGroupModel;
  values: Record<string, string>;
  setValue: (key: string, value: string) => void;
  onBlur: () => void;
}) {
  return (
    <section className="rounded-2xl border border-[#D9E6F2] bg-[#F7FBFF] p-3">
      <h5 className="text-sm font-semibold text-[#0D1B2A]">{group.title}</h5>
      <p className="mt-1 text-sm leading-5 text-[#0D1B2A]/58">{group.helper}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {group.fields.map(([label, key]) => (
          <label key={key} className="block">
            <span className="text-sm font-semibold text-slate-700">{label}</span>
            <input
              inputMode="decimal"
              value={values[key] ?? ""}
              onChange={(event) => setValue(key, event.target.value)}
              onBlur={onBlur}
              placeholder="Enter amount"
              className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-950 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/30"
            />
          </label>
        ))}
      </div>
    </section>
  );
}

function ResultTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#D9E6F2] bg-white p-3">
      <div className="text-sm font-medium text-slate-600">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums text-[#0D1B2A]">{value}</div>
    </div>
  );
}
