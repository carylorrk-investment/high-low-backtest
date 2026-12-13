# High-Low Timing Backtest — 每年買最高 vs 買最低 滾動報酬分佈回測

互動式量化回測專案與 GitHub Pages 網站，靈感源自 [Cary Wu (2020) 的 Facebook 貼文](https://www.facebook.com/cary.wu.1990/posts/pfbid0nqQWtBpqBw44bGcHXa7RvFB7RXPYCV3ygD7hXhpMFZtRzgnha1o6odBpNdyy6ikql)，系統性比較每年固定投入 10 萬元在不同擇時策略下的 **5、10、15、20、30 年滾動報酬分佈**。

🌐 **線上互動網站 (GitHub Pages)**：`https://carylorrk-investment.github.io/high-low-backtest/`

## 核心特色

- **最長年限歷史市場資料（共 9 組美股與台股標的）**：
  - **Shiller S&P 500 含息總報酬（名目 & 實質抗通膨）**：1871–2026（超過 155 年月資料）
  - **S&P 500 指數 (`^GSPC`)**：1928–2026（99 年日資料，對應原文標的）
  - **S&P 500 總報酬指數 (`^SP500TR`)**：1988–2026（39 年含息日資料）
  - **SPY (SPDR S&P 500 ETF)**：1993–2026（34 年含息還原）
  - **QQQ (Invesco Nasdaq-100 ETF)**：1999–2026（28 年含息還原）
  - **元大台灣 50 (`0050.TW`)**：2003/06/30 掛牌首日至今（完整還原歷年 32 次配息與 2025 年 1 拆 4 分割）
  - **臺灣加權股價指數 (`TAIEX`)**：1990–2026（串接 TWSE 證交所 FMTQIK 與 Yahoo Finance `^TWII`，涵蓋 30 年滾動期）
  - **臺灣加權股價報酬指數 (`IR0001`)**：2003/01/02 編製首日至今（TWSE 官方含息報酬指數）
- **7 種投資擇時策略 + 精確全組合隨機分佈**：
  1. 每年買到最高（無敵反指標衰神）
  2. 每年買到最低（超級幸運星）
  3. 每年隨機一天買（**精確 FFT 卷積全組合機率分佈**，計算所有 $\prod m_y$ 種組合如 $10^{72}$ 條路徑，並以每個區間 100,000 次蒙地卡羅交叉驗證）
  4. 每年年初買（第一個交易日投入）
  5. 每年單日最大跌幅日買（當年跌最慘那天進場）
  6. 每年最大回撤谷底日買（當年從高點回檔最深那天）
  7. 每月定期定額（DCA，年預算均分 12 個月投入）
  8. 每年年底買（最後一個交易日投入）
- **豐富互動視覺化**：
  - 滾動時間軸圖表（可自由勾選小提琴分佈、箱型百分位、原文章風格高低區間柱、右軸「買最低 ÷ 買最高」紅虛線、以及任意策略疊加）
  - 點擊任意起始年展開「單一區間精確全組合小提琴分佈」與各策略 PR 百分位
  - 「跨世代策略報酬分佈小提琴圖」對比所有策略在不同出生年代的整體分佈形狀
  - 即時切換「最終資產價值」、「年化報酬率 (IRR %)」、「累積總報酬率 (%)」

## 本機重現與更新資料

### 1. 資料下載與回測（Python）

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 重新下載最新歷史資料並執行回測（自動輸出至 web/public/data/）
.venv/bin/python scripts/run_all.py

# 執行數學與資料完整性單元測試
.venv/bin/pytest -v
```

### 2. 前端開發與建置（React + Vite + TypeScript）

```bash
cd web
npm install
npm run dev      # 本機預覽
npm run build    # 產出靜態網站至 web/dist/
```

### 3. GitHub Pages 自動部署

本專案已內建 `.github/workflows/deploy.yml`，推送至 `main` 分支後會自動建置並部署至 GitHub Pages（需於 Repo Settings → Pages 將 Source 設為 **GitHub Actions**）。

## 免責聲明

本專案所有歷史回測與模擬數據僅供研究與教育參考，過去績效不代表未來報酬，不構成任何投資建議。
