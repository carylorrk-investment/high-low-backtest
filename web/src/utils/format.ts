import type { Cohort, MetricKey, Quantiles, StrategyKey } from "../types";

export function getStrategyMetric(
  cohort: Cohort,
  strategy: StrategyKey,
  metric: MetricKey
): number {
  return cohort.strategies[strategy][metric];
}

export function getDistributionQuantiles(
  cohort: Cohort,
  metric: MetricKey
): Quantiles {
  if (metric === "irrPct") return cohort.distribution.quantilesIrrPct;
  if (metric === "totalReturnPct") return cohort.distribution.quantilesReturnPct;
  return cohort.distribution.quantiles;
}

export function getDistributionMean(cohort: Cohort, metric: MetricKey): number {
  if (metric === "irrPct") return cohort.distribution.meanIrrPct;
  if (metric === "totalReturnPct") return cohort.distribution.meanReturnPct;
  return cohort.distribution.mean;
}

export function formatMetricValue(
  value: number,
  metric: MetricKey,
  currencySymbol: string,
  compact = false
): string {
  if (metric === "finalValue") {
    const millions = value / 1_000_000;
    if (compact) {
      if (Math.abs(millions) >= 100) return `${currencySymbol}${millions.toFixed(0)}M`;
      if (Math.abs(millions) >= 10) return `${currencySymbol}${millions.toFixed(1)}M`;
      return `${currencySymbol}${millions.toFixed(2)}M`;
    }
    const wan = value / 10_000;
    if (Math.abs(millions) >= 1) {
      return `${currencySymbol}${millions.toFixed(2)}M (${wan.toFixed(0)}萬)`;
    }
    return `${currencySymbol}${wan.toFixed(1)}萬`;
  }
  const sign = value > 0 ? "+" : "";
  if (metric === "irrPct") {
    return `${sign}${value.toFixed(2)}%`;
  }
  return `${sign}${value.toFixed(1)}%`;
}

export function formatAxisTick(
  value: number,
  metric: MetricKey,
  currencySymbol: string
): string {
  if (metric === "finalValue") {
    const m = value / 1_000_000;
    if (m === 0) return "0";
    if (Math.abs(m) >= 10) return `${currencySymbol}${m.toFixed(0)}M`;
    return `${currencySymbol}${m.toFixed(1)}M`;
  }
  if (metric === "irrPct") {
    return `${value.toFixed(0)}%`;
  }
  return `${value.toFixed(0)}%`;
}

export function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function percentileOf(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/** Estimate percentile rank (0..100) of value `v` within a cohort's exact violin density. */
export function estimatePercentileInCohort(
  cohort: Cohort,
  value: number,
  metric: MetricKey
): number {
  const q = getDistributionQuantiles(cohort, metric);
  const knots: [number, number][] = [
    [q.min, 0],
    [q.p01, 1],
    [q.p05, 5],
    [q.p10, 10],
    [q.p25, 25],
    [q.p50, 50],
    [q.p75, 75],
    [q.p90, 90],
    [q.p95, 95],
    [q.p99, 99],
    [q.max, 100],
  ];
  if (value <= knots[0][0]) return 0;
  if (value >= knots[knots.length - 1][0]) return 100;
  for (let i = 0; i < knots.length - 1; i++) {
    const [v0, p0] = knots[i];
    const [v1, p1] = knots[i + 1];
    if (value >= v0 && value <= v1) {
      if (v1 === v0) return 0.5 * (p0 + p1);
      return p0 + ((value - v0) / (v1 - v0)) * (p1 - p0);
    }
  }
  return 50;
}

/** Smooth Gaussian KDE for cross-era strategy violin plots. */
export function computeKde(
  samples: number[],
  minVal: number,
  maxVal: number,
  steps = 48
): { y: number; density: number }[] {
  if (samples.length === 0) return [];
  const n = samples.length;
  const mean = samples.reduce((a, b) => a + b, 0) / n;
  const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  const span = Math.max(maxVal - minVal, 1e-6);
  // Silverman's rule of thumb with safe floor
  const bw = Math.max(1.06 * std * Math.pow(n, -0.2), span * 0.045);

  const pts: { y: number; density: number }[] = [];
  let maxD = 0;
  for (let i = 0; i <= steps; i++) {
    const y = minVal + (span * i) / steps;
    let sum = 0;
    for (let j = 0; j < n; j++) {
      const z = (y - samples[j]) / bw;
      sum += Math.exp(-0.5 * z * z);
    }
    const d = sum / (n * bw);
    if (d > maxD) maxD = d;
    pts.push({ y, density: d });
  }
  return pts.map((p) => ({
    y: p.y,
    density: maxD > 0 ? p.density / maxD : 0,
  }));
}
