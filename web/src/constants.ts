import type { MetricKey, StrategyConfig } from "./types";

export const ORIGINAL_POST_URL =
  "https://www.facebook.com/cary.wu.1990/posts/pfbid0nqQWtBpqBw44bGcHXa7RvFB7RXPYCV3ygD7hXhpMFZtRzgnha1o6odBpNdyy6ikql";

export const STRATEGY_CONFIGS: StrategyConfig[] = [
  {
    key: "lowest",
    label: "每年買到最低",
    shortLabel: "買最低 (幸運星)",
    description: "每年精準買在當年最低價日（理論上限，超級幸運星）",
    color: "#10b981",
    defaultEnabled: true,
  },
  {
    key: "highest",
    label: "每年買到最高",
    shortLabel: "買最高 (衰神)",
    description: "每年精準買在當年最高價日（理論下限，無敵反指標衰神）",
    color: "#f43f5e",
    defaultEnabled: true,
  },
  {
    key: "first_day",
    label: "每年年初買",
    shortLabel: "年初買",
    description: "每年第一個交易日直接單筆投入（資金最早進入市場）",
    color: "#38bdf8",
    defaultEnabled: true,
  },
  {
    key: "max_drop",
    label: "每年單日最大跌幅日買",
    shortLabel: "最大跌幅日買",
    description: "每年等到當年單日（月資料為單月）百分比跌幅最慘那天進場",
    color: "#f59e0b",
    defaultEnabled: true,
  },
  {
    key: "max_ytd_dd",
    label: "每年最大回撤谷底日買",
    shortLabel: "最大回撤日買",
    description: "每年買在從當年高點起算回撤幅度（YTD Drawdown）最深那天",
    color: "#c084fc",
    dash: "4 3",
    defaultEnabled: false,
  },
  {
    key: "monthly_dca",
    label: "每月定期定額 (DCA)",
    shortLabel: "每月定期定額",
    description: "將每年 10 萬資金均分 12 份，於每月首個交易日分批投入",
    color: "#22d3ee",
    dash: "6 3",
    defaultEnabled: true,
  },
  {
    key: "last_day",
    label: "每年年底買",
    shortLabel: "年底買",
    description: "每年拖延到最後一個交易日才投入市場",
    color: "#94a3b8",
    dash: "2 3",
    defaultEnabled: false,
  },
];

export const STRATEGY_MAP = Object.fromEntries(
  STRATEGY_CONFIGS.map((s) => [s.key, s])
) as Record<StrategyConfig["key"], StrategyConfig>;

export const METRIC_CONFIGS: {
  key: MetricKey;
  label: string;
  shortLabel: string;
  unitLabel: (currencySymbol: string) => string;
}[] = [
  {
    key: "finalValue",
    label: "最終資產價值（每年投入 10 萬）",
    shortLabel: "最終價值",
    unitLabel: (sym) => `最終價值 (${sym} 百萬)`,
  },
  {
    key: "irrPct",
    label: "年化報酬率 (IRR %)",
    shortLabel: "年化 IRR %",
    unitLabel: () => "年化內部報酬率 (%)",
  },
  {
    key: "totalReturnPct",
    label: "累積總報酬率 (%)",
    shortLabel: "總報酬率 %",
    unitLabel: () => "累積總報酬率 (%)",
  },
];
