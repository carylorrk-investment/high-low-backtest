import React from "react";
import { STRATEGY_CONFIGS } from "../constants";
import type {
  AssetMeta,
  MetricKey,
  StrategyKey,
  WindowData,
} from "../types";
import {
  formatMetricValue,
  getDistributionQuantiles,
  getStrategyMetric,
  medianOf,
} from "../utils/format";

interface StrategyTableProps {
  asset: AssetMeta;
  windowData: WindowData;
  metric: MetricKey;
  enabledStrategies: Record<StrategyKey, boolean>;
}

export const StrategyTable: React.FC<StrategyTableProps> = ({
  asset,
  windowData,
  metric,
  enabledStrategies,
}) => {
  const cohorts = windowData.cohorts;

  const rows = [
    {
      id: "random_p50",
      label: "每年隨機買入（精確中位數 P50）",
      color: "#a78bfa",
      enabled: true,
      vals: cohorts.map((c) => getDistributionQuantiles(c, metric).p50),
      finalVals: cohorts.map((c) => c.distribution.quantiles.p50),
      irrs: cohorts.map((c) => c.distribution.quantilesIrrPct.p50),
      winVsRandom: null as number | null,
      ratioVsHighest: medianOf(
        cohorts.map(
          (c) =>
            c.distribution.quantiles.p50 / c.strategies.highest.finalValue
        )
      ),
    },
    ...STRATEGY_CONFIGS.map((st) => {
      const vals = cohorts.map((c) => getStrategyMetric(c, st.key, metric));
      const finalVals = cohorts.map((c) => c.strategies[st.key].finalValue);
      const irrs = cohorts.map((c) => c.strategies[st.key].irrPct);
      const wins = cohorts.filter(
        (c) =>
          c.strategies[st.key].finalValue >= c.distribution.quantiles.p50 - 1e-6
      ).length;
      return {
        id: st.key,
        label: st.label,
        color: st.color,
        enabled: enabledStrategies[st.key],
        vals,
        finalVals,
        irrs,
        winVsRandom: cohorts.length > 0 ? (wins / cohorts.length) * 100 : 0,
        ratioVsHighest: medianOf(
          cohorts.map(
            (c) =>
              c.strategies[st.key].finalValue / c.strategies.highest.finalValue
          )
        ),
      };
    }),
  ].sort((a, b) => medianOf(b.finalVals) - medianOf(a.finalVals));

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-white">
            各投資策略跨期統計總覽（{asset.shortName} · 滾動 {windowData.years} 年）
          </h3>
          <p className="text-xs text-slate-400">
            依跨期中位最終資產排序（共 {cohorts.length} 個滾動視窗，每期總本金{" "}
            {asset.currencySymbol}
            {(windowData.principal / 1_000_000).toFixed(1)}M）
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-2.5 pr-4 font-semibold">投資方法</th>
              <th className="px-3 py-2.5 text-right font-semibold">
                中位最終資產
              </th>
              <th className="px-3 py-2.5 text-right font-semibold">
                中位年化 IRR
              </th>
              <th className="px-3 py-2.5 text-right font-semibold">
                最差 / 最佳區間
              </th>
              <th className="px-3 py-2.5 text-right font-semibold">
                相對「買最高」
              </th>
              <th className="pl-3 py-2.5 text-right font-semibold">
                勝過隨機中位率
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {rows.map((r) => {
              const medFinal = medianOf(r.finalVals);
              const medIrr = medianOf(r.irrs);
              const minM = Math.min(...r.vals);
              const maxM = Math.max(...r.vals);
              const leadPct = (r.ratioVsHighest - 1) * 100;
              return (
                <tr
                  key={r.id}
                  className={`transition-colors hover:bg-slate-800/40 ${
                    r.enabled ? "opacity-100" : "opacity-45"
                  }`}
                >
                  <td className="py-2.5 pr-4 font-medium text-slate-100">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: r.color }}
                      />
                      <span>{r.label}</span>
                      {!r.enabled && (
                        <span className="shrink-0 whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          未勾選
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right font-semibold text-white">
                    {formatMetricValue(
                      medFinal,
                      "finalValue",
                      asset.currencySymbol,
                      true
                    )}
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-sky-300">
                    {medIrr >= 0 ? "+" : ""}
                    {medIrr.toFixed(2)}%
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-slate-300">
                    {formatMetricValue(minM, metric, asset.currencySymbol, true)}{" "}
                    ~{" "}
                    {formatMetricValue(maxM, metric, asset.currencySymbol, true)}
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-emerald-300">
                    {leadPct <= 0.01 ? "基準 (1.00×)" : `+${leadPct.toFixed(1)}%`}
                  </td>
                  <td className="font-mono-num pl-3 py-2.5 text-right text-slate-200">
                    {r.winVsRandom === null
                      ? "基準"
                      : `${r.winVsRandom.toFixed(0)}%`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
