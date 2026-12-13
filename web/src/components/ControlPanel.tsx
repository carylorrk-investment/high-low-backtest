import React from "react";
import { Check, Layers, RotateCcw, Sparkles } from "lucide-react";
import { METRIC_CONFIGS, STRATEGY_CONFIGS } from "../constants";
import type { AssetMeta, MetricKey, StrategyKey } from "../types";

export interface DisplayOptions {
  showViolin: boolean;
  showBoxPlot: boolean;
  showRangeBars: boolean;
  showRatioLine: boolean;
}

interface ControlPanelProps {
  assets: AssetMeta[];
  selectedAssetId: string;
  onSelectAsset: (id: string) => void;
  availableWindows: number[];
  allWindows: number[];
  selectedWindow: number;
  onSelectWindow: (w: number) => void;
  metric: MetricKey;
  onSelectMetric: (m: MetricKey) => void;
  enabledStrategies: Record<StrategyKey, boolean>;
  onToggleStrategy: (key: StrategyKey) => void;
  displayOptions: DisplayOptions;
  onToggleDisplayOption: (key: keyof DisplayOptions) => void;
  onApplyPreset: (preset: "default" | "classic" | "all") => void;
}

export const ControlPanel: React.FC<ControlPanelProps> = ({
  assets,
  selectedAssetId,
  onSelectAsset,
  availableWindows,
  allWindows,
  selectedWindow,
  onSelectWindow,
  metric,
  onSelectMetric,
  enabledStrategies,
  onToggleStrategy,
  displayOptions,
  onToggleDisplayOption,
  onApplyPreset,
}) => {
  const usAssets = assets.filter((a) => a.category === "美股");
  const twAssets = assets.filter((a) => a.category === "台股");
  const currentAsset = assets.find((a) => a.id === selectedAssetId);

  const renderAssetButton = (a: AssetMeta) => {
    const active = a.id === selectedAssetId;
    return (
      <button
        key={a.id}
        type="button"
        onClick={() => onSelectAsset(a.id)}
        className={`group flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
          active
            ? "border-sky-400/80 bg-sky-500/15 text-white shadow-[0_0_20px_-6px_rgba(56,189,248,0.6)]"
            : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:bg-slate-800/80"
        }`}
      >
        <div className="flex w-full items-center justify-between gap-1.5">
          <span className="truncate text-sm font-semibold tracking-tight">{a.shortName}</span>
          <span
            className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium ${
              a.totalReturn
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-slate-700/70 text-slate-300"
            }`}
          >
            {a.totalReturn ? "含息" : "不含息"}
          </span>
        </div>
        <span className="font-mono-num mt-0.5 text-[11px] text-slate-400">
          {a.validStartYear}–{a.validEndYear} ({a.validYearsCount}年
          {a.frequency === "monthly" ? "·月" : ""})
        </span>
      </button>
    );
  };

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 sm:p-5 backdrop-blur-sm">
      <div className="space-y-5">
        {/* Row 1: Asset Selection */}
        <div>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              1. 選擇回測標的（最長可用歷史資料）
            </h2>
            {currentAsset && (
              <span className="text-xs text-slate-400">
                資料區間：
                <span className="font-mono-num text-slate-200">
                  {currentAsset.startDate} ~ {currentAsset.endDate}
                </span>
                （共 {currentAsset.rows.toLocaleString()} 筆
                {currentAsset.frequency === "daily" ? "交易日" : "月"}資料）
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-10 shrink-0 text-xs font-medium text-sky-400">美股</span>
              <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {usAssets.map(renderAssetButton)}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-10 shrink-0 text-xs font-medium text-amber-400">台股</span>
              <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {twAssets.map(renderAssetButton)}
              </div>
            </div>
          </div>
        </div>

        {/* Row 2: Rolling Window & Metric */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-800/80 pt-4 lg:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                2. 滾動投資年數 (Rolling Window)
              </h2>
              <span className="text-[11px] text-slate-500">每年投入 10 萬，年底結算</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {allWindows.map((w) => {
                const supported = availableWindows.includes(w);
                const active = selectedWindow === w;
                return (
                  <button
                    key={w}
                    type="button"
                    disabled={!supported}
                    title={supported ? `滾動 ${w} 年` : `${currentAsset?.shortName ?? ""} 歷史資料不足 ${w} 年`}
                    onClick={() => supported && onSelectWindow(w)}
                    className={`font-mono-num rounded-lg border px-3.5 py-2 text-sm font-semibold transition-all ${
                      !supported
                        ? "cursor-not-allowed border-slate-800/60 bg-slate-950/40 text-slate-600 line-through"
                        : active
                        ? "cursor-pointer border-sky-400 bg-sky-500/20 text-sky-200 shadow-sm"
                        : "cursor-pointer border-slate-700/80 bg-slate-900 text-slate-300 hover:border-slate-500 hover:text-white"
                    }`}
                  >
                    {w} 年
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                3. 縱軸評估指標
              </h2>
              <span className="text-[11px] text-slate-500">可即時切換絕對金額或報酬率</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {METRIC_CONFIGS.map((m) => {
                const active = metric === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => onSelectMetric(m.key)}
                    className={`cursor-pointer rounded-lg border px-3 py-2 text-xs sm:text-sm font-medium transition-all ${
                      active
                        ? "border-violet-400 bg-violet-500/20 text-violet-100"
                        : "border-slate-700/80 bg-slate-900 text-slate-300 hover:border-slate-500 hover:text-white"
                    }`}
                  >
                    {m.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Row 3: Distribution & Strategy Checkboxes */}
        <div className="border-t border-slate-800/80 pt-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Layers className="h-3.5 w-3.5 text-sky-400" />
              4. 勾選顯示的投資方法與分佈圖層
            </h2>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onApplyPreset("classic")}
                className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-200 hover:border-slate-500"
              >
                <Sparkles className="h-3 w-3 text-rose-400" />
                原文章經典模式
              </button>
              <button
                type="button"
                onClick={() => onApplyPreset("all")}
                className="cursor-pointer rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-200 hover:border-slate-500"
              >
                全選策略
              </button>
              <button
                type="button"
                onClick={() => onApplyPreset("default")}
                className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-300 hover:border-slate-500"
              >
                <RotateCcw className="h-3 w-3" />
                重設預設
              </button>
            </div>
          </div>

          {/* Distribution layer toggles */}
          <div className="mb-3 flex flex-wrap gap-2">
            {(
              [
                {
                  key: "showViolin" as const,
                  label: "每年隨機小提琴分佈 (FFT 全組合)",
                  accent: "#a78bfa",
                },
                {
                  key: "showBoxPlot" as const,
                  label: "隨機箱型圖 (P5–P95 / IQR / 中位)",
                  accent: "#e2e8f0",
                },
                {
                  key: "showRangeBars" as const,
                  label: "高低區間背景柱 (原文章風格)",
                  accent: "#34d399",
                },
                {
                  key: "showRatioLine" as const,
                  label: "右軸：買最低 ÷ 買最高 倍數比",
                  accent: "#fb7185",
                },
              ] as const
            ).map((opt) => {
              const checked = displayOptions[opt.key];
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onToggleDisplayOption(opt.key)}
                  className={`cursor-pointer inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                    checked
                      ? "border-violet-400/60 bg-violet-500/15 text-slate-100"
                      : "border-slate-800 bg-slate-950/50 text-slate-500 hover:border-slate-700 hover:text-slate-300"
                  }`}
                >
                  <span
                    className={`flex h-3.5 w-3.5 items-center justify-center rounded border ${
                      checked ? "border-transparent" : "border-slate-600"
                    }`}
                    style={checked ? { backgroundColor: opt.accent } : undefined}
                  >
                    {checked && <Check className="h-2.5 w-2.5 text-slate-950 stroke-[3]" />}
                  </span>
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Strategy toggles */}
          <div className="flex flex-wrap gap-2">
            {STRATEGY_CONFIGS.map((st) => {
              const checked = enabledStrategies[st.key];
              return (
                <button
                  key={st.key}
                  type="button"
                  title={st.description}
                  onClick={() => onToggleStrategy(st.key)}
                  className={`cursor-pointer inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                    checked
                      ? "border-slate-600 bg-slate-800/90 text-slate-100"
                      : "border-slate-800/80 bg-slate-950/40 text-slate-500 hover:border-slate-700 hover:text-slate-300"
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full transition-opacity"
                    style={{
                      backgroundColor: st.color,
                      opacity: checked ? 1 : 0.25,
                    }}
                  />
                  <span>{st.label}</span>
                  {checked && <Check className="h-3 w-3 text-slate-300" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
