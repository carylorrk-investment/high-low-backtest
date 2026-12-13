import React, { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3 } from "lucide-react";
import { STRATEGY_CONFIGS } from "../constants";
import type {
  AssetMeta,
  MetricKey,
  StrategyKey,
  WindowData,
} from "../types";
import {
  computeKde,
  formatAxisTick,
  formatMetricValue,
  getDistributionQuantiles,
  getStrategyMetric,
  percentileOf,
} from "../utils/format";

interface StrategyViolinChartProps {
  asset: AssetMeta;
  windowData: WindowData;
  metric: MetricKey;
  enabledStrategies: Record<StrategyKey, boolean>;
  onSelectStartYear: (year: number) => void;
}

interface ViolinSeries {
  id: string;
  label: string;
  color: string;
  values: { year: number; value: number }[];
  p25: number;
  p50: number;
  p75: number;
  min: number;
  max: number;
  kde: { y: number; density: number }[];
}

const COMPACT_LABELS: Record<string, string> = {
  random_p50: "隨機中位",
  lowest: "買最低",
  highest: "買最高",
  first_day: "年初買",
  max_drop: "最大跌幅",
  max_ytd_dd: "最大回撤",
  monthly_dca: "定期定額",
  last_day: "年底買",
};

export const StrategyViolinChart: React.FC<StrategyViolinChartProps> = ({
  asset,
  windowData,
  metric,
  enabledStrategies,
  onSelectStartYear,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [hoveredDot, setHoveredDot] = useState<{
    seriesLabel: string;
    color: string;
    year: number;
    endYear: number;
    value: number;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setWidth(Math.max(260, Math.floor(entry.contentRect.width)));
        }
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const cohorts = windowData.cohorts;

  const { series, yMin, yMax } = useMemo(() => {
    const raw: { id: string; label: string; color: string; values: { year: number; value: number }[] }[] = [];

    // Include Random Median as baseline violin
    raw.push({
      id: "random_p50",
      label: "每年隨機(中位)",
      color: "#a78bfa",
      values: cohorts.map((c) => ({
        year: c.startYear,
        value: getDistributionQuantiles(c, metric).p50,
      })),
    });

    for (const st of STRATEGY_CONFIGS) {
      if (!enabledStrategies[st.key]) continue;
      raw.push({
        id: st.key,
        label: st.shortLabel,
        color: st.color,
        values: cohorts.map((c) => ({
          year: c.startYear,
          value: getStrategyMetric(c, st.key, metric),
        })),
      });
    }

    let lo = Infinity;
    let hi = -Infinity;
    for (const s of raw) {
      for (const v of s.values) {
        lo = Math.min(lo, v.value);
        hi = Math.max(hi, v.value);
      }
    }
    if (!Number.isFinite(lo)) {
      lo = 0;
      hi = 1;
    }
    const span = Math.max(hi - lo, 1e-6);
    const minVal = metric === "finalValue" ? Math.max(0, lo - span * 0.08) : lo - span * 0.1;
    const maxVal = hi + span * 0.1;

    const computed: ViolinSeries[] = raw.map((s) => {
      const nums = s.values.map((v) => v.value);
      return {
        ...s,
        p25: percentileOf(nums, 25),
        p50: percentileOf(nums, 50),
        p75: percentileOf(nums, 75),
        min: Math.min(...nums),
        max: Math.max(...nums),
        kde: computeKde(nums, Math.min(...nums), Math.max(...nums), 42),
      };
    });

    return { series: computed, yMin: minVal, yMax: maxVal };
  }, [cohorts, metric, enabledStrategies]);

  const isNarrow = width < 480;
  const height = isNarrow ? 360 : 340;
  const pad = {
    top: 20,
    right: 14,
    bottom: isNarrow ? 74 : 56,
    left: isNarrow ? 50 : 62,
  };
  const plotW = Math.max(120, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;

  const slotW = plotW / Math.max(series.length, 1);
  const xOf = (idx: number) => pad.left + (idx + 0.5) * slotW;
  const yOf = (val: number) =>
    pad.top + plotH - ((val - yMin) / Math.max(yMax - yMin, 1e-9)) * plotH;

  const yTicks = useMemo(() => {
    const count = 5;
    return Array.from({ length: count + 1 }, (_, i) => yMin + ((yMax - yMin) * i) / count);
  }, [yMin, yMax]);

  const buildKdePath = (s: ViolinSeries, idx: number) => {
    const cx = xOf(idx);
    const halfMaxW = Math.min(slotW * 0.36, 36);
    if (s.kde.length < 2) return "";
    const rightPts = s.kde.map(
      (p) => `${(cx + p.density * halfMaxW).toFixed(1)},${yOf(p.y).toFixed(1)}`
    );
    const leftPts = [...s.kde]
      .reverse()
      .map((p) => `${(cx - p.density * halfMaxW).toFixed(1)},${yOf(p.y).toFixed(1)}`);
    return `M${rightPts[0]} L${rightPts.slice(1).join(" L")} L${leftPts.join(" L")} Z`;
  };

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 sm:p-5 flex flex-col">
      <div className="mb-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-emerald-400" />
          <h3 className="text-base font-bold text-white">
            跨世代策略報酬分佈小提琴圖
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-slate-400">
          彙總全部 {cohorts.length} 個歷史 {windowData.years} 年滾動期，比較各策略跨不同出生年代之整體報酬分佈形狀（可見各策略小提琴高度重疊，時代紅利遠大於年內擇時）
        </p>
      </div>

      <div ref={containerRef} className="relative w-full select-none">
        <svg width={width} height={height} className="block overflow-visible">
          {/* Y gridlines */}
          {yTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={yOf(t)}
                y2={yOf(t)}
                stroke="#1e293b"
                strokeWidth={1}
              />
              <text
                x={pad.left - 8}
                y={yOf(t) + 4}
                textAnchor="end"
                className="fill-slate-400 text-[11px] font-mono-num"
              >
                {formatAxisTick(t, metric, asset.currencySymbol)}
              </text>
            </g>
          ))}

          {/* Violins */}
          {series.map((s, idx) => {
            const cx = xOf(idx);
            const boxW = Math.min(slotW * 0.14, 12);
            return (
              <g key={s.id}>
                {/* KDE Violin polygon */}
                <path
                  d={buildKdePath(s, idx)}
                  fill={s.color}
                  fillOpacity={0.22}
                  stroke={s.color}
                  strokeWidth={1.5}
                />

                {/* Min-Max Whisker */}
                <line
                  x1={cx}
                  x2={cx}
                  y1={yOf(s.max)}
                  y2={yOf(s.min)}
                  stroke={s.color}
                  strokeWidth={1.2}
                  strokeOpacity={0.8}
                />

                {/* IQR Box */}
                <rect
                  x={cx - boxW / 2}
                  y={yOf(s.p75)}
                  width={boxW}
                  height={Math.max(2, yOf(s.p25) - yOf(s.p75))}
                  fill="#0f172a"
                  stroke={s.color}
                  strokeWidth={1.5}
                  rx={2}
                />

                {/* Median White Dot */}
                <circle
                  cx={cx}
                  cy={yOf(s.p50)}
                  r={3.5}
                  fill="#ffffff"
                  stroke={s.color}
                  strokeWidth={1.5}
                />

                {/* Individual Cohort Dots (deterministic slight horizontal jitter) */}
                {s.values.length <= 80 &&
                  s.values.map((pt, j) => {
                    const jitter =
                      (((pt.year * 2654435761) % 100) / 100 - 0.5) *
                      Math.min(slotW * 0.28, 18);
                    const px = cx + jitter;
                    const py = yOf(pt.value);
                    return (
                      <circle
                        key={`${s.id}-${pt.year}-${j}`}
                        cx={px}
                        cy={py}
                        r={2.4}
                        fill={s.color}
                        fillOpacity={0.6}
                        className="cursor-pointer transition-transform hover:scale-150"
                        onMouseEnter={() =>
                          setHoveredDot({
                            seriesLabel: s.label,
                            color: s.color,
                            year: pt.year,
                            endYear: pt.year + windowData.years - 1,
                            value: pt.value,
                            x: px,
                            y: py,
                          })
                        }
                        onMouseLeave={() => setHoveredDot(null)}
                        onClick={() => onSelectStartYear(pt.year)}
                      />
                    );
                  })}

                {/* X-axis strategy label */}
                {isNarrow ? (
                  <g transform={`translate(${cx}, ${pad.top + plotH + 14}) rotate(-32)`}>
                    <text
                      x={0}
                      y={0}
                      textAnchor="end"
                      className="fill-slate-300 text-[10px] font-medium"
                    >
                      {COMPACT_LABELS[s.id] ?? s.label}
                    </text>
                  </g>
                ) : (
                  <>
                    <text
                      x={cx}
                      y={pad.top + plotH + 18}
                      textAnchor="middle"
                      className="fill-slate-300 text-[11px] font-medium"
                    >
                      {COMPACT_LABELS[s.id] ?? s.label}
                    </text>
                    <text
                      x={cx}
                      y={pad.top + plotH + 34}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px] font-mono-num"
                    >
                      {formatMetricValue(s.p50, metric, asset.currencySymbol, true)}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>

        {hoveredDot && (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border border-slate-700 bg-slate-950/95 px-2.5 py-1.5 text-xs shadow-xl"
            style={{
              left: Math.min(Math.max(8, hoveredDot.x + 10), width - 190),
              top: Math.max(8, hoveredDot.y - 44),
            }}
          >
            <div className="flex items-center gap-1.5 font-semibold text-white">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: hoveredDot.color }}
              />
              {hoveredDot.seriesLabel}
            </div>
            <div className="font-mono-num text-[11px] text-slate-300">
              {hoveredDot.year}–{hoveredDot.endYear}：
              <span className="font-semibold text-white">
                {formatMetricValue(
                  hoveredDot.value,
                  metric,
                  asset.currencySymbol,
                  true
                )}
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
