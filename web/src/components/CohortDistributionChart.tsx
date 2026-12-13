import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Sigma } from "lucide-react";
import { STRATEGY_CONFIGS } from "../constants";
import type {
  AssetMeta,
  Cohort,
  MetricKey,
  StrategyKey,
  WindowData,
} from "../types";
import {
  estimatePercentileInCohort,
  formatAxisTick,
  formatMetricValue,
  getDistributionMean,
  getDistributionQuantiles,
  getStrategyMetric,
} from "../utils/format";

interface CohortDistributionChartProps {
  asset: AssetMeta;
  windowData: WindowData;
  cohort: Cohort;
  metric: MetricKey;
  enabledStrategies: Record<StrategyKey, boolean>;
  onSelectStartYear: (year: number) => void;
}

export const CohortDistributionChart: React.FC<CohortDistributionChartProps> = ({
  asset,
  windowData,
  cohort,
  metric,
  enabledStrategies,
  onSelectStartYear,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setWidth(Math.max(300, Math.floor(entry.contentRect.width)));
        }
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const cohorts = windowData.cohorts;
  const currentIndex = cohorts.findIndex((c) => c.startYear === cohort.startYear);

  const q = getDistributionQuantiles(cohort, metric);
  const meanVal = getDistributionMean(cohort, metric);
  const ys = cohort.distribution.violin[metric];
  const ds = cohort.distribution.violin.density;

  const height = 270;
  const pad = { top: 28, right: 24, bottom: 44, left: 24 };
  const plotW = Math.max(120, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const centerY = pad.top + plotH * 0.54;
  const maxHalfH = plotH * 0.4;

  // Domain spans theoretical min (Buy Highest) to theoretical max (Buy Lowest) with slight padding
  const span = Math.max(q.max - q.min, 1e-6);
  const xMin = q.min - span * 0.04;
  const xMax = q.max + span * 0.04;
  const xOf = (v: number) => pad.left + ((v - xMin) / (xMax - xMin)) * plotW;

  // Mirrored horizontal violin SVG path from exact FFT density
  const violinPath = useMemo(() => {
    if (ys.length < 2) return "";
    const topPts: string[] = [];
    const botPts: string[] = [];
    for (let i = 0; i < ys.length; i++) {
      const px = xOf(ys[i]);
      const dy = ds[i] * maxHalfH;
      topPts.push(`${px.toFixed(1)},${(centerY - dy).toFixed(1)}`);
      botPts.unshift(`${px.toFixed(1)},${(centerY + dy).toFixed(1)}`);
    }
    return `M${topPts[0]} L${topPts.slice(1).join(" L")} L${botPts.join(" L")} Z`;
  }, [ys, ds, plotW, xMin, xMax]);

  // IQR shaded sub-polygon
  const iqrPath = useMemo(() => {
    const pts = ys
      .map((y, i) => ({ y, d: ds[i] }))
      .filter((p) => p.y >= q.p25 && p.y <= q.p75);
    if (pts.length < 2) return "";
    const topPts = pts.map(
      (p) => `${xOf(p.y).toFixed(1)},${(centerY - p.d * maxHalfH).toFixed(1)}`
    );
    const botPts = [...pts]
      .reverse()
      .map((p) => `${xOf(p.y).toFixed(1)},${(centerY + p.d * maxHalfH).toFixed(1)}`);
    return `M${topPts[0]} L${topPts.slice(1).join(" L")} L${botPts.join(" L")} Z`;
  }, [ys, ds, q.p25, q.p75, plotW, xMin, xMax]);

  const activeStrategies = STRATEGY_CONFIGS.filter((s) => enabledStrategies[s.key]);

  const xTicks = useMemo(() => {
    const count = 5;
    return Array.from({ length: count + 1 }, (_, i) => q.min + (span * i) / count);
  }, [q.min, span]);

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 sm:p-5 flex flex-col">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Sigma className="h-4 w-4 text-violet-400" />
            <h3 className="text-base font-bold text-white">
              單一區間精確全組合小提琴分佈
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            透過 FFT 卷積精算此 {windowData.years} 年期間共{" "}
            <span className="font-mono-num font-semibold text-violet-300">
              10^{cohort.log10Combinations.toFixed(1)}
            </span>{" "}
            種所有可能買法之真實機率密度（非抽樣近似）
          </p>
        </div>

        {/* Year picker */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentIndex <= 0}
            onClick={() =>
              currentIndex > 0 &&
              onSelectStartYear(cohorts[currentIndex - 1].startYear)
            }
            className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="前一個起始年"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <select
            value={cohort.startYear}
            onChange={(e) => onSelectStartYear(Number(e.target.value))}
            className="font-mono-num rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-sky-300 focus:border-sky-400 focus:outline-none"
          >
            {cohorts.map((c) => (
              <option key={c.startYear} value={c.startYear}>
                {c.startYear}–{c.endYear}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={currentIndex < 0 || currentIndex >= cohorts.length - 1}
            onClick={() =>
              currentIndex >= 0 &&
              currentIndex < cohorts.length - 1 &&
              onSelectStartYear(cohorts[currentIndex + 1].startYear)
            }
            className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="後一個起始年"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Horizontal Violin SVG */}
      <div ref={containerRef} className="w-full select-none">
        <svg width={width} height={height} className="block overflow-visible">
          {/* Center axis line spanning [Highest, Lowest] */}
          <line
            x1={xOf(q.min)}
            x2={xOf(q.max)}
            y1={centerY}
            y2={centerY}
            stroke="#334155"
            strokeWidth={1.5}
          />

          {/* 100K Monte Carlo observed range bar (only shown for finalValue where mcMin/mcMax are exact) */}
          {metric === "finalValue" && (
            <g>
              <line
                x1={xOf(cohort.distribution.monteCarlo.mcMin)}
                x2={xOf(cohort.distribution.monteCarlo.mcMax)}
                y1={centerY}
                y2={centerY}
                stroke="#64748b"
                strokeWidth={3}
                strokeLinecap="round"
              />
              <circle
                cx={xOf(cohort.distribution.monteCarlo.mcMin)}
                cy={centerY}
                r={3}
                fill="#94a3b8"
              />
              <circle
                cx={xOf(cohort.distribution.monteCarlo.mcMax)}
                cy={centerY}
                r={3}
                fill="#94a3b8"
              />
            </g>
          )}

          {/* Full exact FFT Violin */}
          <path
            d={violinPath}
            fill="rgba(139, 92, 246, 0.25)"
            stroke="#a78bfa"
            strokeWidth={1.6}
          />

          {/* Highlighted IQR (P25–P75) */}
          {iqrPath && (
            <path d={iqrPath} fill="rgba(139, 92, 246, 0.45)" stroke="none" />
          )}

          {/* Exact Median line */}
          <line
            x1={xOf(q.p50)}
            x2={xOf(q.p50)}
            y1={centerY - maxHalfH - 8}
            y2={centerY + maxHalfH + 8}
            stroke="#ffffff"
            strokeWidth={2}
          />
          <text
            x={xOf(q.p50)}
            y={centerY - maxHalfH - 12}
            textAnchor="middle"
            className="fill-white text-[10px] font-semibold"
          >
            中位 P50
          </text>

          {/* Strategy vertical pins */}
          {activeStrategies.map((st, idx) => {
            const val = getStrategyMetric(cohort, st.key, metric);
            const px = xOf(val);
            const topOffset = idx % 2 === 0 ? -maxHalfH - 4 : maxHalfH + 4;
            return (
              <g key={st.key}>
                <line
                  x1={px}
                  x2={px}
                  y1={centerY - maxHalfH}
                  y2={centerY + maxHalfH}
                  stroke={st.color}
                  strokeWidth={2}
                  strokeDasharray={st.key === "lowest" || st.key === "highest" ? undefined : "3 2"}
                />
                <circle
                  cx={px}
                  cy={centerY + topOffset * 0.72}
                  r={4.2}
                  fill={st.color}
                  stroke="#020617"
                  strokeWidth={1.2}
                />
              </g>
            );
          })}

          {/* Bottom X-axis */}
          <line
            x1={pad.left}
            x2={pad.left + plotW}
            y1={height - pad.bottom + 8}
            y2={height - pad.bottom + 8}
            stroke="#334155"
          />
          {xTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={xOf(t)}
                x2={xOf(t)}
                y1={height - pad.bottom + 8}
                y2={height - pad.bottom + 13}
                stroke="#475569"
              />
              <text
                x={xOf(t)}
                y={height - pad.bottom + 26}
                textAnchor="middle"
                className="fill-slate-400 text-[10px] font-mono-num"
              >
                {formatAxisTick(t, metric, asset.currencySymbol)}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Key numbers & Strategy PR ranks for this cohort */}
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
        <div className="rounded-lg bg-slate-950/70 px-2.5 py-2 border border-slate-800/80">
          <div className="text-[10px] text-slate-400">隨機精確平均 / 中位</div>
          <div className="font-mono-num mt-0.5 font-semibold text-violet-200">
            {formatMetricValue(meanVal, metric, asset.currencySymbol, true)} /{" "}
            {formatMetricValue(q.p50, metric, asset.currencySymbol, true)}
          </div>
        </div>
        <div className="rounded-lg bg-slate-950/70 px-2.5 py-2 border border-slate-800/80">
          <div className="text-[10px] text-slate-400">90% 隨機落點 (P5–P95)</div>
          <div className="font-mono-num mt-0.5 font-semibold text-slate-200">
            {formatMetricValue(q.p05, metric, asset.currencySymbol, true)} ~{" "}
            {formatMetricValue(q.p95, metric, asset.currencySymbol, true)}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-lg bg-slate-950/70 px-2.5 py-2 border border-slate-800/80">
          <div className="text-[10px] text-slate-400">最低 ÷ 最高 倍數比</div>
          <div className="font-mono-num mt-0.5 font-semibold text-rose-300">
            {cohort.lowestToHighestRatio.toFixed(2)}× (差{" "}
            {formatMetricValue(cohort.lowestMinusHighest, "finalValue", asset.currencySymbol, true)})
          </div>
        </div>
      </div>

      {/* Strategy PR badges inside this exact cohort */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {activeStrategies.map((st) => {
          const val = getStrategyMetric(cohort, st.key, metric);
          const pr = estimatePercentileInCohort(cohort, val, metric);
          return (
            <div
              key={st.key}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1 text-[11px]"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: st.color }}
              />
              <span className="text-slate-300">{st.shortLabel}</span>
              <span className="font-mono-num font-semibold text-white">
                {formatMetricValue(val, metric, asset.currencySymbol, true)}
              </span>
              <span className="font-mono-num rounded bg-slate-800 px-1 text-[10px] text-slate-300">
                PR {pr.toFixed(0)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
};
