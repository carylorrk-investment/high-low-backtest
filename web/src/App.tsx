import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ExternalLink, Github, Loader2 } from "lucide-react";
import { ControlPanel, type DisplayOptions } from "./components/ControlPanel";
import { SummaryCards } from "./components/SummaryCards";
import { RollingChart } from "./components/RollingChart";
import { CohortDistributionChart } from "./components/CohortDistributionChart";
import { StrategyViolinChart } from "./components/StrategyViolinChart";
import { StrategyTable } from "./components/StrategyTable";
import { MethodologySection } from "./components/MethodologySection";
import { ORIGINAL_POST_URL, STRATEGY_CONFIGS } from "./constants";
import type {
  AssetBacktestData,
  Manifest,
  MetricKey,
  StrategyKey,
} from "./types";

const DEFAULT_STRATEGIES: Record<StrategyKey, boolean> = Object.fromEntries(
  STRATEGY_CONFIGS.map((s) => [s.key, s.defaultEnabled])
) as Record<StrategyKey, boolean>;

const DEFAULT_DISPLAY: DisplayOptions = {
  showViolin: true,
  showBoxPlot: true,
  showRangeBars: true,
  showRatioLine: true,
};

export function App() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string>("sp500");
  const [selectedWindow, setSelectedWindow] = useState<number>(30);
  const [metric, setMetric] = useState<MetricKey>("finalValue");
  const [enabledStrategies, setEnabledStrategies] =
    useState<Record<StrategyKey, boolean>>(DEFAULT_STRATEGIES);
  const [displayOptions, setDisplayOptions] =
    useState<DisplayOptions>(DEFAULT_DISPLAY);
  const [selectedStartYear, setSelectedStartYear] = useState<number>(1970);
  const [assetData, setAssetData] = useState<AssetBacktestData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const cacheRef = useRef<Map<string, AssetBacktestData>>(new Map());

  // 1. Load manifest on mount
  useEffect(() => {
    let active = true;
    fetch("./data/manifest.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<Manifest>;
      })
      .then((m) => {
        if (!active) return;
        setManifest(m);
      })
      .catch((err) => {
        if (!active) return;
        setError(`無法載入回測清單：${String(err)}`);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // 2. Load selected asset data (cached)
  useEffect(() => {
    if (!manifest) return;
    let active = true;

    const cached = cacheRef.current.get(selectedAssetId);
    if (cached) {
      setAssetData(cached);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    fetch(`./data/${selectedAssetId}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<AssetBacktestData>;
      })
      .then((data) => {
        if (!active) return;
        cacheRef.current.set(selectedAssetId, data);
        setAssetData(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(`無法載入 ${selectedAssetId} 回測資料：${String(err)}`);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [manifest, selectedAssetId]);

  // Ensure selectedWindow is valid for current asset
  const availableWindows = assetData?.asset.availableWindows ?? [5, 10, 15, 20, 30];
  const effectiveWindow = useMemo(() => {
    if (availableWindows.includes(selectedWindow)) return selectedWindow;
    return availableWindows[availableWindows.length - 1] ?? 10;
  }, [availableWindows, selectedWindow]);

  useEffect(() => {
    if (assetData && !assetData.asset.availableWindows.includes(selectedWindow)) {
      const fallback =
        assetData.asset.availableWindows[assetData.asset.availableWindows.length - 1];
      if (fallback) setSelectedWindow(fallback);
    }
  }, [assetData, selectedWindow]);

  const windowData = assetData?.windows[String(effectiveWindow)] ?? null;

  // Keep selectedStartYear valid for current windowData
  const effectiveCohort = useMemo(() => {
    if (!windowData || windowData.cohorts.length === 0) return null;
    const exact = windowData.cohorts.find(
      (c) => c.startYear === selectedStartYear
    );
    if (exact) return exact;
    // Default to 1970 for S&P 500 30Y (iconic FB post peak), otherwise most recent cohort
    const c1970 = windowData.cohorts.find((c) => c.startYear === 1970);
    return c1970 ?? windowData.cohorts[windowData.cohorts.length - 1];
  }, [windowData, selectedStartYear]);

  const handleToggleStrategy = (key: StrategyKey) => {
    setEnabledStrategies((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleDisplayOption = (key: keyof DisplayOptions) => {
    setDisplayOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleApplyPreset = (preset: "default" | "classic" | "all") => {
    if (preset === "default") {
      setEnabledStrategies(DEFAULT_STRATEGIES);
      setDisplayOptions(DEFAULT_DISPLAY);
    } else if (preset === "classic") {
      setEnabledStrategies({
        lowest: true,
        highest: true,
        first_day: false,
        max_drop: false,
        max_ytd_dd: false,
        monthly_dca: false,
        last_day: false,
      });
      setDisplayOptions({
        showViolin: false,
        showBoxPlot: true,
        showRangeBars: true,
        showRatioLine: true,
      });
      setMetric("finalValue");
    } else if (preset === "all") {
      setEnabledStrategies({
        lowest: true,
        highest: true,
        first_day: true,
        max_drop: true,
        max_ytd_dd: true,
        monthly_dca: true,
        last_day: true,
      });
      setDisplayOptions({
        showViolin: true,
        showBoxPlot: true,
        showRangeBars: true,
        showRatioLine: true,
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Subtle atmospheric top gradient */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-gradient-to-b from-sky-500/10 via-violet-500/5 to-transparent" />

      <div className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Header */}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-800/80 pb-5">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-[11px] font-medium text-sky-300">
              <Activity className="h-3.5 w-3.5" />
              <span>精確 FFT 全組合分佈 · 100,000 次蒙地卡羅驗證</span>
            </div>
            <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              每年買最高 vs 買最低：滾動報酬分佈回測
            </h1>
            <p className="mt-1 max-w-3xl text-xs sm:text-sm text-slate-400">
              測試長期每年投入固定資金，不同擇時方式（買最高、買最低、年初買、最大跌幅日買、定期定額、每年隨機）在美股與台股百年歷史下的真實滾動報酬分佈。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={ORIGINAL_POST_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60 hover:text-sky-300 transition-colors"
            >
              <span>靈感來源 Facebook 原文</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://github.com/carylorrk-investment/high-low-backtest"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white transition-colors"
            >
              <Github className="h-3.5 w-3.5" />
              <span>GitHub</span>
            </a>
          </div>
        </header>

        {/* Controls */}
        {manifest && (
          <ControlPanel
            assets={manifest.assets}
            selectedAssetId={selectedAssetId}
            onSelectAsset={setSelectedAssetId}
            availableWindows={availableWindows}
            allWindows={manifest.windows}
            selectedWindow={effectiveWindow}
            onSelectWindow={setSelectedWindow}
            metric={metric}
            onSelectMetric={setMetric}
            enabledStrategies={enabledStrategies}
            onToggleStrategy={handleToggleStrategy}
            displayOptions={displayOptions}
            onToggleDisplayOption={handleToggleDisplayOption}
            onApplyPreset={handleApplyPreset}
          />
        )}

        {/* Error / Loading state */}
        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
            {error}
          </div>
        )}

        {loading && !windowData && (
          <div className="flex h-72 items-center justify-center gap-2 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
            <span>載入歷史回測與精確分佈數據中…</span>
          </div>
        )}

        {/* Main Content */}
        {assetData && windowData && effectiveCohort && (
          <>
            <SummaryCards
              asset={assetData.asset}
              windowData={windowData}
              metric={metric}
            />

            <RollingChart
              asset={assetData.asset}
              windowData={windowData}
              metric={metric}
              enabledStrategies={enabledStrategies}
              displayOptions={displayOptions}
              selectedStartYear={effectiveCohort.startYear}
              onSelectStartYear={setSelectedStartYear}
            />

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <CohortDistributionChart
                asset={assetData.asset}
                windowData={windowData}
                cohort={effectiveCohort}
                metric={metric}
                enabledStrategies={enabledStrategies}
                onSelectStartYear={setSelectedStartYear}
              />

              <StrategyViolinChart
                asset={assetData.asset}
                windowData={windowData}
                metric={metric}
                enabledStrategies={enabledStrategies}
                onSelectStartYear={setSelectedStartYear}
              />
            </div>

            <StrategyTable
              asset={assetData.asset}
              windowData={windowData}
              metric={metric}
              enabledStrategies={enabledStrategies}
            />
          </>
        )}

        {/* Methodology & Sources */}
        {manifest && (
          <MethodologySection
            assets={manifest.assets}
            mcTrials={manifest.mcTrials}
          />
        )}

        <footer className="border-t border-slate-800/70 pt-4 pb-8 text-center text-xs text-slate-500">
          歷史回測僅供量化研究與理財教育參考，不構成任何投資建議。資料更新時間：
          {manifest?.generatedAt.slice(0, 10) ?? "—"}
        </footer>
      </div>
    </div>
  );
}

export default App;
