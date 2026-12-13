import React from "react";
import { Award, CalendarRange, Scale, TrendingUp } from "lucide-react";
import type { AssetMeta, MetricKey, WindowData } from "../types";
import {
  formatMetricValue,
  getDistributionQuantiles,
  medianOf,
} from "../utils/format";

interface SummaryCardsProps {
  asset: AssetMeta;
  windowData: WindowData;
  metric: MetricKey;
}

export const SummaryCards: React.FC<SummaryCardsProps> = ({
  asset,
  windowData,
  metric,
}) => {
  const { cohorts, summary, years, principal } = windowData;
  const randomMedians = cohorts.map(
    (c) => getDistributionQuantiles(c, metric).p50
  );
  const overallRandomMedian = medianOf(randomMedians);
  const overallMinMedian = Math.min(...randomMedians);
  const overallMaxMedian = Math.max(...randomMedians);

  const firstDayBeatsRandom = cohorts.filter(
    (c) => c.strategies.first_day.finalValue >= c.distribution.quantiles.p50
  ).length;
  const firstDayBeatsMaxDrop = cohorts.filter(
    (c) => c.strategies.first_day.finalValue >= c.strategies.max_drop.finalValue
  ).length;
  const maxDropBeatsRandom = cohorts.filter(
    (c) => c.strategies.max_drop.finalValue >= c.distribution.quantiles.p50
  ).length;

  const pct = (count: number) =>
    cohorts.length > 0 ? `${((count / cohorts.length) * 100).toFixed(0)}%` : "—";

  const medianRatioPct = ((summary.medianRatio - 1) * 100).toFixed(1);

  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {/* Card 1: Lowest / Highest Ratio */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>幸運星 ÷ 衰神 中位倍數</span>
          <Scale className="h-4 w-4 text-rose-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono-num text-2xl font-bold text-rose-300">
            {summary.medianRatio.toFixed(2)}×
          </span>
          <span className="font-mono-num text-xs font-medium text-rose-400/90">
            (+{medianRatioPct}%)
          </span>
        </div>
        <p className="mt-1.5 text-xs text-slate-400">
          歷年區間{" "}
          <span className="font-mono-num text-slate-200">
            {summary.minRatio.toFixed(2)}×
          </span>
          （{summary.minRatioYear}）~{" "}
          <span className="font-mono-num text-slate-200">
            {summary.maxRatio.toFixed(2)}×
          </span>
          （{summary.maxRatioYear}）
        </p>
      </div>

      {/* Card 2: Random Median across cohorts */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>每年隨機買入 跨期中位表現</span>
          <TrendingUp className="h-4 w-4 text-violet-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono-num text-2xl font-bold text-violet-200">
            {formatMetricValue(overallRandomMedian, metric, asset.currencySymbol, true)}
          </span>
          <span className="text-xs text-slate-400">
            (總投入 {asset.currencySymbol}
            {(principal / 1_000_000).toFixed(1)}M)
          </span>
        </div>
        <p className="mt-1.5 text-xs text-slate-400">
          最差期{" "}
          <span className="font-mono-num text-slate-200">
            {formatMetricValue(overallMinMedian, metric, asset.currencySymbol, true)}
          </span>{" "}
          / 最佳期{" "}
          <span className="font-mono-num text-slate-200">
            {formatMetricValue(overallMaxMedian, metric, asset.currencySymbol, true)}
          </span>
        </p>
      </div>

      {/* Card 3: Birth year vs Timing */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>「選對年代」vs「年內神擇時」</span>
          <CalendarRange className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono-num text-2xl font-bold text-emerald-300">
            {summary.eraSpreadRatio.toFixed(2)}×
          </span>
          <span className="text-xs text-slate-400">
            vs 擇時 {summary.medianRatio.toFixed(2)}×
          </span>
        </div>
        <p className="mt-1.5 text-xs text-slate-400">
          最佳起始年{" "}
          <span className="font-mono-num text-emerald-300">
            {summary.bestCohortYear}
          </span>{" "}
          ÷ 最差起始年{" "}
          <span className="font-mono-num text-amber-300">
            {summary.worstCohortYear}
          </span>
          （共 {cohorts.length} 個 {years} 年區間）
        </p>
      </div>

      {/* Card 4: First Day vs Max Drop win rates */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>實戰策略勝率（勝過隨機中位）</span>
          <Award className="h-4 w-4 text-sky-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-3">
          <div>
            <span className="text-[11px] text-sky-400">年初買 </span>
            <span className="font-mono-num text-xl font-bold text-sky-200">
              {pct(firstDayBeatsRandom)}
            </span>
          </div>
          <span className="text-slate-600">|</span>
          <div>
            <span className="text-[11px] text-amber-400">最大跌幅日 </span>
            <span className="font-mono-num text-xl font-bold text-amber-200">
              {pct(maxDropBeatsRandom)}
            </span>
          </div>
        </div>
        <p className="mt-1.5 text-xs text-slate-400">
          年初直接投入有{" "}
          <span className="font-mono-num font-semibold text-sky-300">
            {pct(firstDayBeatsMaxDrop)}
          </span>{" "}
          的時期勝過等單日最大跌幅才買
        </p>
      </div>
    </section>
  );
};
