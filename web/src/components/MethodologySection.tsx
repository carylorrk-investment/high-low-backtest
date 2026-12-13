import React from "react";
import { BookOpen, Database, ExternalLink, FlaskConical } from "lucide-react";
import { ORIGINAL_POST_URL, STRATEGY_CONFIGS } from "../constants";
import type { AssetMeta } from "../types";

interface MethodologySectionProps {
  assets: AssetMeta[];
  mcTrials: number;
}

export const MethodologySection: React.FC<MethodologySectionProps> = ({
  assets,
  mcTrials,
}) => {
  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/50 p-5 sm:p-6 space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Methodology */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <FlaskConical className="h-4 w-4 text-violet-400" />
            <h3>回測方法與「精確全組合小提琴分佈」數學原理</h3>
          </div>
          <div className="space-y-2 text-xs leading-relaxed text-slate-300">
            <p>
              本專案靈感源自{" "}
              <a
                href={ORIGINAL_POST_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-sky-400 underline decoration-sky-400/40 underline-offset-2 hover:text-sky-300"
              >
                Cary Wu 2020 年 Facebook 原文
                <ExternalLink className="h-3 w-3" />
              </a>
              ：假設投資人每年固定存下 10 萬元並於當年單筆投入市場，持續滾動 N 年（5 / 10 / 15 / 20 / 30 年），於第 N 年最後一個交易日結算總資產價值與等值年化報酬率（IRR）。
            </p>
            <p>
              <strong className="text-violet-300">精確全組合分佈（FFT 卷積）：</strong>
              若每年隨機選一天進場，30 年共有約 252<sup>30</sup> ≈ 10<sup>72</sup> 種組合，無法暴力窮舉。但由於各年度最終貢獻{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5 text-violet-200">
                X_y = C × (P_T / P_y)
              </code>{" "}
              彼此獨立，總資產{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5 text-violet-200">
                V = Σ X_y
              </code>{" "}
              的真實機率密度函數即為各年離散機率分佈的精確卷積。本專案以快速傅立葉轉換（FFT Convolution）精確算得全部組合的解析分佈、中位數與小提琴密度曲線，並於每個滾動期皆額外以{" "}
              <strong className="text-slate-100">{mcTrials.toLocaleString()} 次蒙地卡羅隨機模擬</strong>
              交叉驗證誤差小於 1%。
            </p>
            <p>
              <strong className="text-sky-300">年化報酬率（IRR）定義：</strong>
              假設每年年初已備妥 10 萬資金（等待進場期間現金報酬為 0%），求解滿足{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5 text-sky-200">
                Σ 10萬 × (1 + r)^k = 最終資產
              </code>{" "}
              之等值年化內部報酬率，使最終資產與年化報酬嚴格單調對應，如實反映等待回檔的現金機會成本。
            </p>
          </div>
        </div>

        {/* Strategy definitions */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <BookOpen className="h-4 w-4 text-sky-400" />
            <h3>投資策略定義說明</h3>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {STRATEGY_CONFIGS.map((s) => (
              <li key={s.key} className="flex items-start gap-2">
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                <span>
                  <strong className="text-slate-100">{s.label}：</strong>
                  {s.description}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Data sources table */}
      <div className="border-t border-slate-800/80 pt-4">
        <div className="mb-2.5 flex items-center gap-2 text-sm font-bold text-white">
          <Database className="h-4 w-4 text-emerald-400" />
          <h3>歷史資料來源與涵蓋區間</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2 pr-3">標的</th>
                <th className="px-3 py-2">頻率 / 含息</th>
                <th className="px-3 py-2">起訖日期</th>
                <th className="pl-3 py-2">資料來源與處理說明</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {assets.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 pr-3 font-medium text-slate-100">
                    {a.name}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {a.frequency === "daily" ? "日資料" : "月資料"} ·{" "}
                    <span
                      className={
                        a.totalReturn ? "text-emerald-400" : "text-slate-400"
                      }
                    >
                      {a.totalReturn ? "含息" : "不含息"}
                    </span>
                  </td>
                  <td className="font-mono-num px-3 py-2 whitespace-nowrap text-slate-300">
                    {a.startDate} ~ {a.endDate}
                  </td>
                  <td className="pl-3 py-2 text-slate-400">{a.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
