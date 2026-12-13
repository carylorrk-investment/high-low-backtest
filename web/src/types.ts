export type StrategyKey =
  | "lowest"
  | "highest"
  | "first_day"
  | "max_drop"
  | "max_ytd_dd"
  | "monthly_dca"
  | "last_day";

export type MetricKey = "finalValue" | "irrPct" | "totalReturnPct";

export interface AssetMeta {
  id: string;
  name: string;
  shortName: string;
  category: string;
  currency: string;
  currencySymbol: string;
  frequency: "daily" | "monthly";
  totalReturn: boolean;
  source: string;
  description: string;
  startDate: string;
  endDate: string;
  rows: number;
  validStartYear: number;
  validEndYear: number;
  validYearsCount: number;
  availableWindows: number[];
}

export interface Manifest {
  generatedAt: string;
  annualContribution: number;
  mcTrials: number;
  windows: number[];
  assets: AssetMeta[];
}

export interface StrategyMetrics {
  finalValue: number;
  totalReturnPct: number;
  multiple: number;
  irrPct: number;
}

export interface Quantiles {
  min: number;
  p01: number;
  p05: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
}

export interface MonteCarloStats {
  trials: number;
  mcMin: number;
  mcMax: number;
  mcMean: number;
  mcStd: number;
  mcP01: number;
  mcP05: number;
  mcP25: number;
  mcP50: number;
  mcP75: number;
  mcP95: number;
  mcP99: number;
}

export interface CohortDistribution {
  mean: number;
  std: number;
  meanIrrPct: number;
  meanReturnPct: number;
  quantiles: Quantiles;
  quantilesIrrPct: Quantiles;
  quantilesReturnPct: Quantiles;
  violin: {
    finalValue: number[];
    irrPct: number[];
    totalReturnPct: number[];
    density: number[];
  };
  monteCarlo: MonteCarloStats;
}

export interface Cohort {
  startYear: number;
  endYear: number;
  endDate: string;
  principal: number;
  log10Combinations: number;
  strategies: Record<StrategyKey, StrategyMetrics>;
  lowestToHighestRatio: number;
  lowestMinusHighest: number;
  distribution: CohortDistribution;
}

export interface WindowSummary {
  medianRatio: number;
  meanRatio: number;
  maxRatio: number;
  maxRatioYear: number;
  minRatio: number;
  minRatioYear: number;
  eraSpreadRatio: number;
  bestCohortYear: number;
  worstCohortYear: number;
}

export interface WindowData {
  years: number;
  principal: number;
  cohortCount: number;
  firstStartYear: number;
  lastStartYear: number;
  summary: WindowSummary;
  cohorts: Cohort[];
}

export interface AssetBacktestData {
  asset: AssetMeta;
  annualContribution: number;
  mcTrials: number;
  windows: Record<string, WindowData>;
}

export interface StrategyConfig {
  key: StrategyKey;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  dash?: string;
  defaultEnabled: boolean;
}
