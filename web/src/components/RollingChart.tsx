import React, { useEffect, useMemo, useRef, useState } from "react";
import { MousePointerClick } from "lucide-react";
import { METRIC_CONFIGS, STRATEGY_CONFIGS } from "../constants";
import type {
  AssetMeta,
  Cohort,
  MetricKey,
  StrategyKey,
  WindowData,
} from "../types";
import type { DisplayOptions } from "./ControlPanel";
import {
  formatAxisTick,
  formatMetricValue,
  getDistributionQuantiles,
  getStrategyMetric,
} from "../utils/format";

interface RollingChartProps {
  asset: AssetMeta;
  windowData: WindowData;
  metric: MetricKey;
  enabledStrategies: Record<StrategyKey, boolean>;
  displayOptions: DisplayOptions;
  selectedStartYear: number;
  onSelectStartYear: (year: number) => void;
}

export const RollingChart: React.FC<RollingChartProps> = ({
  asset,
  windowData,
  metric,
  enabledStrategies,
  displayOptions,
  selectedStartYear,
  onSelectStartYear,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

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
  const height = 460;
  const isNarrow = width < 480;
  const pad = {
    top: 26,
    right: displayOptions.showRatioLine ? (isNarrow ? 54 : 66) : 20,
    bottom: 48,
    left: isNarrow ? 52 : 68,
  };
  const plotW = Math.max(100, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;

  const { yMin, yMax, rMin, rMax } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    let rl = Infinity;
    let rh = -Infinity;
    for (const c of cohorts) {
      const q = getDistributionQuantiles(c, metric);
      lo = Math.min(lo, q.min);
      hi = Math.max(hi, q.max);
      rl = Math.min(rl, c.lowestToHighestRatio);
      rh = Math.max(rh, c.lowestToHighestRatio);
    }
    if (!Number.isFinite(lo)) {
      lo = 0;
      hi = 1;
    }
    const span = Math.max(hi - lo, 1e-6);
    const computedMin = metric === "finalValue" ? 0 : Math.floor((lo - span * 0.08) * 10) / 10;
    const computedMax = hi + span * 0.08;
    const rSpan = Math.max(rh - rl, 0.05);
    return {
      yMin: computedMin,
      yMax: computedMax,
      rMin: Math.max(1.0, rl - rSpan * 0.15),
      rMax: rh + rSpan * 0.12,
    };
  }, [cohorts, metric]);

  const n = cohorts.length;
  const slotW = plotW / Math.max(n, 1);
  const xOf = (idx: number) => pad.left + (idx + 0.5) * slotW;
  const yOf = (val: number) =>
    pad.top + plotH - ((val - yMin) / Math.max(yMax - yMin, 1e-9)) * plotH;
  const yRatioOf = (r: number) =>
    pad.top + plotH - ((r - rMin) / Math.max(rMax - rMin, 1e-9)) * plotH;

  // Nice Y ticks
  const yTicks = useMemo(() => {
    const count = 6;
    const ticks: number[] = [];
    for (let i = 0; i <= count; i++) {
      ticks.push(yMin + ((yMax - yMin) * i) / count);
    }
    return ticks;
  }, [yMin, yMax]);

  const rTicks = useMemo(() => {
    const count = 5;
    const ticks: number[] = [];
    for (let i = 0; i <= count; i++) {
      ticks.push(rMin + ((rMax - rMin) * i) / count);
    }
    return ticks;
  }, [rMin, rMax]);

  // X ticks: avoid overlapping year labels
  const maxXLabels = Math.max(4, Math.floor(plotW / 54));
  const xStep = Math.max(1, Math.ceil(n / maxXLabels));

  const metricMeta = METRIC_CONFIGS.find((m) => m.key === metric)!;
  const activeStrategies = STRATEGY_CONFIGS.filter((s) => enabledStrategies[s.key]);

  // Build SVG path for a strategy polyline
  const buildStrategyPath = (key: StrategyKey) => {
    return cohorts
      .map((c, idx) => {
        const x = xOf(idx).toFixed(1);
        const y = yOf(getStrategyMetric(c, key, metric)).toFixed(1);
        return `${idx === 0 ? "M" : "L"}${x},${y}`;
      })
      .join(" ");
  };

  const ratioPath = useMemo(() => {
    return cohorts
      .map((c, idx) => {
        const x = xOf(idx).toFixed(1);
        const y = yRatioOf(c.lowestToHighestRatio).toFixed(1);
        return `${idx === 0 ? "M" : "L"}${x},${y}`;
      })
      .join(" ");
  }, [cohorts, plotW, rMin, rMax]);

  // Build exact FFT violin SVG path for a single cohort
  const buildViolinPath = (c: Cohort, idx: number) => {
    const cx = xOf(idx);
    const halfMaxW = Math.min(Math.max(slotW * 0.42, 2.2), 18);
    const ys = c.distribution.violin[metric];
    const ds = c.distribution.violin.density;
    if (!ys || ys.length < 2) return "";

    const rightPts: string[] = [];
    const leftPts: string[] = [];
    for (let i = 0; i < ys.length; i++) {
      const py = yOf(ys[i]);
      const dx = ds[i] * halfMaxW;
      rightPts.push(`${(cx + dx).toFixed(1)},${py.toFixed(1)}`);
      leftPts.unshift(`${(cx - dx).toFixed(1)},${py.toFixed(1)}`);
    }
    return `M${rightPts[0]} L${rightPts.slice(1).join(" L")} L${leftPts.join(" L")} Z`;
  };

  const handleMouseMove = (e: React.MouseEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const idx = Math.floor((relX / plotW) * n);
    if (idx >= 0 && idx < n) {
      setHoveredIdx(idx);
    }
  };

  const hoveredCohort = hoveredIdx !== null ? cohorts[hoveredIdx] : null;
  const selectedIdx = cohorts.findIndex((c) => c.startYear === selectedStartYear);

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-white">
            {asset.name} — 滾動 {windowData.years} 年各起始年份報酬與分佈
          </h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
            <MousePointerClick className="h-3.5 w-3.5 text-sky-400 shrink-0" />
            <span>
              橫軸為投入起始年（{windowData.firstStartYear}–{windowData.lastStartYear}），每個年份皆疊加
              <strong className="text-violet-300">精確全組合小提琴分佈</strong>
              ；點擊任意年份可在下方展開該區間的完整機率密度剖析。
            </span>
          </p>
        </div>

        {/* Compact inline legend */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
          {displayOptions.showViolin && (
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-violet-400/60 border border-violet-300" />
              隨機小提琴分佈
            </span>
          )}
          {displayOptions.showRatioLine && (
            <span className="inline-flex items-center gap-1 text-rose-300">
              <span className="inline-block w-4 border-t-2 border-dashed border-rose-400" />
              最低÷最高倍數 (右軸)
            </span>
          )}
        </div>
      </div>

      <div ref={containerRef} className="relative w-full select-none">
        <svg
          width={width}
          height={height}
          className="overflow-visible block"
          role="img"
          aria-label={`${asset.shortName} ${windowData.years}年滾動報酬分佈圖`}
        >
          {/* Horizontal grid lines & Left Y-axis */}
          {yTicks.map((t, i) => {
            const py = yOf(t);
            return (
              <g key={i}>
                <line
                  x1={pad.left}
                  x2={pad.left + plotW}
                  y1={py}
                  y2={py}
                  stroke="#1e293b"
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 8}
                  y={py + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[11px] font-mono-num"
                >
                  {formatAxisTick(t, metric, asset.currencySymbol)}
                </text>
              </g>
            );
          })}

          {/* Zero baseline if metric can be negative */}
          {metric !== "finalValue" && yMin < 0 && yMax > 0 && (
            <line
              x1={pad.left}
              x2={pad.left + plotW}
              y1={yOf(0)}
              y2={yOf(0)}
              stroke="#475569"
              strokeWidth={1.2}
              strokeDasharray="4 4"
            />
          )}

          {/* Left Y-axis title */}
          <text
            transform={`translate(16, ${pad.top + plotH / 2}) rotate(-90)`}
            textAnchor="middle"
            className="fill-slate-400 text-[11px] font-medium"
          >
            {metricMeta.unitLabel(asset.currencySymbol)}
          </text>

          {/* Right Y-axis for Lowest/Highest Ratio */}
          {displayOptions.showRatioLine && (
            <g>
              {rTicks.map((rt, i) => {
                const py = yRatioOf(rt);
                return (
                  <text
                    key={i}
                    x={pad.left + plotW + 8}
                    y={py + 4}
                    textAnchor="start"
                    className="fill-rose-400/90 text-[11px] font-mono-num"
                  >
                    {rt.toFixed(2)}×
                  </text>
                );
              })}
              {!isNarrow && (
                <text
                  transform={`translate(${width - 12}, ${pad.top + plotH / 2}) rotate(90)`}
                  textAnchor="middle"
                  className="fill-rose-400/90 text-[11px] font-medium"
                >
                  買最低 ÷ 買最高
                </text>
              )}
            </g>
          )}

          {/* Selected Year Highlight Band */}
          {selectedIdx >= 0 && (
            <rect
              x={xOf(selectedIdx) - Math.max(slotW * 0.48, 3)}
              y={pad.top}
              width={Math.max(slotW * 0.96, 6)}
              height={plotH}
              fill="rgba(56, 189, 248, 0.10)"
              stroke="rgba(56, 189, 248, 0.45)"
              strokeWidth={1}
              rx={2}
            />
          )}

          {/* Layer 1: Original FB-style High/Low Range Bars */}
          {displayOptions.showRangeBars &&
            cohorts.map((c, idx) => {
              const cx = xOf(idx);
              const bw = Math.min(Math.max(slotW * 0.72, 2), 28);
              const yLow = yOf(getStrategyMetric(c, "lowest", metric));
              const yHigh = yOf(getStrategyMetric(c, "highest", metric));
              const yBase = yOf(Math.max(yMin, 0));
              return (
                <g key={`bar-${c.startYear}`}>
                  {/* Floor up to Highest (Worst timing) */}
                  {metric === "finalValue" && (
                    <rect
                      x={cx - bw / 2}
                      y={yHigh}
                      width={bw}
                      height={Math.max(0, yBase - yHigh)}
                      fill="rgba(16, 185, 129, 0.16)"
                      rx={1}
                    />
                  )}
                  {/* Band between Highest and Lowest */}
                  <rect
                    x={cx - bw / 2}
                    y={yLow}
                    width={bw}
                    height={Math.max(1, yHigh - yLow)}
                    fill="rgba(244, 63, 94, 0.22)"
                    rx={1}
                  />
                </g>
              );
            })}

          {/* Layer 2: Exact FFT Violin Shapes per starting year */}
          {displayOptions.showViolin &&
            cohorts.map((c, idx) => (
              <path
                key={`violin-${c.startYear}`}
                d={buildViolinPath(c, idx)}
                fill="rgba(167, 139, 250, 0.36)"
                stroke="rgba(196, 181, 253, 0.75)"
                strokeWidth={slotW > 10 ? 0.9 : 0.6}
              />
            ))}

          {/* Layer 3: Box & Whisker (P5-P95, P25-P75, Median) */}
          {displayOptions.showBoxPlot &&
            cohorts.map((c, idx) => {
              const cx = xOf(idx);
              const q = getDistributionQuantiles(c, metric);
              const boxW = Math.min(Math.max(slotW * 0.32, 2.5), 10);
              const yP05 = yOf(q.p05);
              const yP25 = yOf(q.p25);
              const yP50 = yOf(q.p50);
              const yP75 = yOf(q.p75);
              const yP95 = yOf(q.p95);
              return (
                <g key={`box-${c.startYear}`}>
                  <line
                    x1={cx}
                    x2={cx}
                    y1={yP95}
                    y2={yP05}
                    stroke="#e2e8f0"
                    strokeOpacity={0.75}
                    strokeWidth={1}
                  />
                  <rect
                    x={cx - boxW / 2}
                    y={yP75}
                    width={boxW}
                    height={Math.max(1.5, yP25 - yP75)}
                    fill="#1e1b4b"
                    fillOpacity={0.85}
                    stroke="#e2e8f0"
                    strokeWidth={0.9}
                    rx={1}
                  />
                  <line
                    x1={cx - boxW / 2}
                    x2={cx + boxW / 2}
                    y1={yP50}
                    y2={yP50}
                    stroke="#ffffff"
                    strokeWidth={1.6}
                  />
                </g>
              );
            })}

          {/* Layer 4: Checked Strategy Lines */}
          {activeStrategies.map((st) => (
            <g key={`line-${st.key}`}>
              <path
                d={buildStrategyPath(st.key)}
                fill="none"
                stroke={st.color}
                strokeWidth={st.key === "lowest" || st.key === "highest" ? 2 : 1.75}
                strokeDasharray={st.dash}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {n <= 35 &&
                cohorts.map((c, idx) => (
                  <circle
                    key={c.startYear}
                    cx={xOf(idx)}
                    cy={yOf(getStrategyMetric(c, st.key, metric))}
                    r={hoveredIdx === idx ? 4.2 : 2.3}
                    fill={st.color}
                    stroke="#020617"
                    strokeWidth={0.8}
                  />
                ))}
            </g>
          ))}

          {/* Layer 5: Right-axis Red Dashed Ratio Line */}
          {displayOptions.showRatioLine && (
            <path
              d={ratioPath}
              fill="none"
              stroke="#fb7185"
              strokeWidth={1.8}
              strokeDasharray="5 3"
              opacity={0.92}
            />
          )}

          {/* X-axis baseline & Year Ticks */}
          <line
            x1={pad.left}
            x2={pad.left + plotW}
            y1={pad.top + plotH}
            y2={pad.top + plotH}
            stroke="#334155"
            strokeWidth={1}
          />
          {cohorts.map((c, idx) => {
            const isLast = idx === n - 1;
            const isRegular = idx % xStep === 0 && n - 1 - idx >= Math.ceil(xStep * 0.65);
            if (!isLast && !isRegular) return null;
            const cx = xOf(idx);
            return (
              <g key={`xt-${c.startYear}`}>
                <line
                  x1={cx}
                  x2={cx}
                  y1={pad.top + plotH}
                  y2={pad.top + plotH + 5}
                  stroke="#475569"
                />
                <text
                  x={cx}
                  y={pad.top + plotH + 18}
                  textAnchor="middle"
                  className="fill-slate-400 text-[11px] font-mono-num"
                >
                  {c.startYear}
                </text>
              </g>
            );
          })}
          <text
            x={pad.left + plotW / 2}
            y={height - 6}
            textAnchor="middle"
            className="fill-slate-500 text-[11px]"
          >
            投入起始年份（滾動 {windowData.years} 年）
          </text>

          {/* Hover Vertical Crosshair */}
          {hoveredIdx !== null && (
            <line
              x1={xOf(hoveredIdx)}
              x2={xOf(hoveredIdx)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="#94a3b8"
              strokeWidth={1}
              strokeDasharray="3 3"
              pointerEvents="none"
            />
          )}

          {/* Transparent Interactive Overlay for Hover & Click */}
          <rect
            x={pad.left}
            y={pad.top}
            width={plotW}
            height={plotH}
            fill="transparent"
            className="cursor-crosshair"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredIdx(null)}
            onClick={() => {
              if (hoveredIdx !== null && cohorts[hoveredIdx]) {
                onSelectStartYear(cohorts[hoveredIdx].startYear);
              }
            }}
          />
        </svg>

        {/* Floating Tooltip */}
        {hoveredCohort && hoveredIdx !== null && (
          <div
            className="pointer-events-none absolute top-3 z-20 w-72 rounded-xl border border-slate-700 bg-slate-950/95 p-3 shadow-2xl backdrop-blur-md"
            style={{
              left:
                xOf(hoveredIdx) > width * 0.56
                  ? Math.max(8, xOf(hoveredIdx) - 304)
                  : Math.min(width - 296, xOf(hoveredIdx) + 16),
            }}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
              <span className="font-mono-num text-sm font-bold text-white">
                {hoveredCohort.startYear} – {hoveredCohort.endYear}
              </span>
              <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-rose-300">
                最低/最高 {hoveredCohort.lowestToHighestRatio.toFixed(2)}×
              </span>
            </div>

            <div className="mt-2 space-y-1 text-xs">
              {activeStrategies.map((st) => (
                <div key={st.key} className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: st.color }}
                    />
                    {st.shortLabel}
                  </span>
                  <span className="font-mono-num font-semibold text-slate-100">
                    {formatMetricValue(
                      getStrategyMetric(hoveredCohort, st.key, metric),
                      metric,
                      asset.currencySymbol,
                      true
                    )}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-2 border-t border-slate-800 pt-1.5 text-[11px] text-slate-400 space-y-0.5">
              <div className="flex justify-between">
                <span>隨機中位 (P50)</span>
                <span className="font-mono-num text-violet-300 font-semibold">
                  {formatMetricValue(
                    getDistributionQuantiles(hoveredCohort, metric).p50,
                    metric,
                    asset.currencySymbol,
                    true
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span>隨機 90% 區間 (P5–P95)</span>
                <span className="font-mono-num text-slate-300">
                  {formatMetricValue(
                    getDistributionQuantiles(hoveredCohort, metric).p05,
                    metric,
                    asset.currencySymbol,
                    true
                  )}{" "}
                  ~{" "}
                  {formatMetricValue(
                    getDistributionQuantiles(hoveredCohort, metric).p95,
                    metric,
                    asset.currencySymbol,
                    true
                  )}
                </span>
              </div>
              <div className="pt-0.5 text-[10px] text-sky-400">
                點擊圖表可固定剖析 {hoveredCohort.startYear} 年精確分佈
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
