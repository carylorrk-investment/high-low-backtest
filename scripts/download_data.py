#!/usr/bin/env python3
"""Download and normalize the longest clean historical datasets for all target assets.

Assets downloaded into data/raw/:
  - sp500.csv          : Yahoo Finance ^GSPC daily price index (1928-present; 1927 has only 1 day)
  - sp500tr.csv        : Yahoo Finance ^SP500TR daily total return index (1988-present)
  - spy.csv            : Yahoo Finance SPY daily adjusted close (1993-present)
  - qqq.csv            : Yahoo Finance QQQ daily adjusted close (1999-present)
  - shiller_tr.csv     : Robert Shiller S&P Composite nominal total return monthly (1871-present)
  - shiller_real_tr.csv: Robert Shiller S&P Composite real total return monthly (1871-present)
  - 0050.csv           : Yuanta Taiwan Top 50 (0050.TW) split & dividend adjusted TR daily (2003-present)
  - taiex.csv          : TAIEX price index daily via TWSE FMTQIK (1990-1997) + YF ^TWII (1997-present)
  - taiex_tr.csv       : TAIEX Total Return Index (IR0001) daily via FinMind/TWSE (2003-present)
"""

from __future__ import annotations

import datetime
import json
import re
import time
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import xlrd

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
RAW_DIR.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"}


def fetch_yahoo_daily(symbol: str, use_adj: bool = True) -> pd.DataFrame:
    """Download full daily series from Yahoo Finance v8 chart API."""
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
        "?period1=-2208988800&period2=2100000000&interval=1d&events=div,split"
    )
    resp = requests.get(url, headers=HEADERS, timeout=30)
    resp.raise_for_status()
    result = resp.json()["chart"]["result"][0]
    timestamps = result["timestamp"]
    closes = result["indicators"]["quote"][0]["close"]
    adj_closes = (
        result["indicators"]["adjclose"][0]["adjclose"]
        if "adjclose" in result["indicators"]
        else closes
    )
    dates = [
        datetime.datetime.fromtimestamp(t, datetime.UTC).strftime("%Y-%m-%d")
        for t in timestamps
    ]
    prices = adj_closes if use_adj else closes
    df = pd.DataFrame({"date": dates, "price": prices, "raw_close": closes})
    df = df.dropna(subset=["price"])
    df = df[df["price"] > 0]
    df = df.drop_duplicates(subset=["date"], keep="last").sort_values("date").reset_index(drop=True)
    return df[["date", "price"]]


def fetch_shiller() -> tuple[pd.DataFrame, pd.DataFrame]:
    """Download Robert Shiller's ie_data.xls and extract nominal & real total return series."""
    xls_path = RAW_DIR / "ie_data.xls"
    shiller_url = "http://www.econ.yale.edu/~shiller/data/ie_data.xls"
    try:
        page = requests.get("https://shillerdata.com/", headers=HEADERS, timeout=20)
        page.raise_for_status()
        m = re.search(r'(?:https?:)?//[^\s"\'<>]*ie_data\.xls[^\s"\'<>]*', page.text)
        if m:
            found = m.group(0)
            shiller_url = ("https:" + found) if found.startswith("//") else found
    except Exception as exc:
        print(f"Warning: could not scrape shillerdata.com ({exc}), falling back to Yale URL")

    print(f"  Downloading Shiller dataset from {shiller_url}")
    resp = requests.get(shiller_url, headers=HEADERS, timeout=45)
    resp.raise_for_status()
    xls_path.write_bytes(resp.content)

    wb = xlrd.open_workbook(str(xls_path))
    sh = wb.sheet_by_name("Data")

    rows = []
    for r in range(8, sh.nrows):
        val = sh.cell_value(r, 0)
        if not isinstance(val, (int, float)) or val < 1800:
            continue
        p = sh.cell_value(r, 1)
        cpi = sh.cell_value(r, 4)
        real_tr = sh.cell_value(r, 9)
        if not all(isinstance(x, (int, float)) and x > 0 for x in (p, cpi, real_tr)):
            continue
        year = int(val)
        month = int(round((val - year) * 100))
        if not (1 <= month <= 12):
            continue
        rows.append(
            {
                "date": f"{year:04d}-{month:02d}-01",
                "price_only": float(p),
                "cpi": float(cpi),
                "real_tr": float(real_tr),
            }
        )

    df = pd.DataFrame(rows).sort_values("date").reset_index(drop=True)
    # Reconstruct nominal total return price from Shiller's official Real Total Return Price * (CPI / CPI_latest)
    latest_cpi = df["cpi"].iloc[-1]
    df["nominal_tr"] = df["real_tr"] * (df["cpi"] / latest_cpi)

    df_nom = df[["date", "nominal_tr"]].rename(columns={"nominal_tr": "price"})
    df_real = df[["date", "real_tr"]].rename(columns={"real_tr": "price"})
    return df_nom, df_real


def fetch_0050() -> pd.DataFrame:
    """Build split- & dividend-adjusted total return index for 0050 from 2003-06-30 using FinMind."""
    print("  Downloading 0050 daily prices & dividends from FinMind...")
    p_resp = requests.get(
        "https://api.finmindtrade.com/api/v4/data",
        params={
            "dataset": "TaiwanStockPrice",
            "data_id": "0050",
            "start_date": "2003-06-01",
            "end_date": "2027-01-01",
        },
        headers=HEADERS,
        timeout=45,
    )
    p_resp.raise_for_status()
    p_data = p_resp.json()["data"]

    d_resp = requests.get(
        "https://api.finmindtrade.com/api/v4/data",
        params={
            "dataset": "TaiwanStockDividend",
            "data_id": "0050",
            "start_date": "2003-01-01",
            "end_date": "2027-01-01",
        },
        headers=HEADERS,
        timeout=45,
    )
    d_resp.raise_for_status()
    d_data = d_resp.json()["data"]

    df_p = pd.DataFrame(p_data)[["date", "close"]].copy()
    df_p["close"] = pd.to_numeric(df_p["close"], errors="coerce")
    df_p = df_p.dropna().query("close > 0").drop_duplicates("date").sort_values("date").reset_index(drop=True)

    # Map ex-dividend date -> cash dividend per share
    div_map: dict[str, float] = {}
    for row in d_data:
        ex_date = row.get("CashExDividendTradingDate") or ""
        cash = float(row.get("CashEarningsDistribution") or 0.0) + float(row.get("CashStatutorySurplus") or 0.0)
        if ex_date and cash > 0:
            div_map[ex_date] = div_map.get(ex_date, 0.0) + cash

    # Detect splits explicitly (0050 had a 4:1 stock split effective 2025-06-18 after trading halt)
    splits = {"2025-06-18": 4.0}

    # Iteratively compute exact Total Return Index (base = first close)
    closes = df_p["close"].to_numpy(dtype=float)
    dates = df_p["date"].to_numpy()
    tr = np.empty(len(df_p), dtype=float)
    tr[0] = closes[0]

    for i in range(1, len(df_p)):
        dt = str(dates[i])
        prev_c = closes[i - 1]
        curr_c = closes[i]
        split_mult = splits.get(dt, 1.0)
        div = div_map.get(dt, 0.0)
        # Check for unexpected unrecorded split (>45% overnight drop without split_mult)
        daily_ratio = (curr_c * split_mult + div) / prev_c
        if daily_ratio < 0.55 or daily_ratio > 1.45:
            raise ValueError(f"Unexpected jump in 0050 on {dt}: prev={prev_c}, curr={curr_c}, div={div}, ratio={daily_ratio}")
        tr[i] = tr[i - 1] * daily_ratio

    # Normalize so the last value equals the latest actual close price (standard adjusted close convention)
    tr = tr * (closes[-1] / tr[-1])
    return pd.DataFrame({"date": dates, "price": np.round(tr, 6)})


def fetch_taiex() -> pd.DataFrame:
    """Download longest daily TAIEX (1990-01-04 to present): TWSE FMTQIK (1990-1997) + YF ^TWII (1997-present)."""
    print("  Downloading Yahoo Finance ^TWII (1997-present)...")
    df_yf = fetch_yahoo_daily("^TWII", use_adj=False)
    yf_start = df_yf["date"].iloc[0]
    print(f"    YF ^TWII starts on {yf_start} ({len(df_yf)} rows)")

    # Fetch TWSE FMTQIK monthly from 1990-01 through 1997-07 to extend back to 1990-01-04
    print("  Downloading TWSE FMTQIK monthly (1990-01 to 1997-07)...")
    twse_rows = []
    cache_path = RAW_DIR / "_twse_fmtqik_1990_1997.csv"
    if cache_path.exists():
        df_twse = pd.read_csv(cache_path)
    else:
        for year in range(1990, 1998):
            max_month = 7 if year == 1997 else 12
            for month in range(1, max_month + 1):
                date_str = f"{year:04d}{month:02d}01"
                url = f"https://www.twse.com.tw/exchangeReport/FMTQIK?response=json&date={date_str}"
                for attempt in range(3):
                    try:
                        r = requests.get(url, headers=HEADERS, timeout=20)
                        j = r.json()
                        if j.get("stat") == "OK":
                            for row in j.get("data", []):
                                roc_date = row[0].strip()
                                parts = roc_date.split("/")
                                g_year = int(parts[0]) + 1911
                                iso = f"{g_year:04d}-{int(parts[1]):02d}-{int(parts[2]):02d}"
                                close_val = float(row[4].replace(",", ""))
                                if close_val > 0:
                                    twse_rows.append({"date": iso, "price": close_val})
                        break
                    except Exception as exc:
                        if attempt == 2:
                            print(f"    Warning: failed FMTQIK {date_str}: {exc}")
                        time.sleep(1.5)
                time.sleep(0.18)
        df_twse = pd.DataFrame(twse_rows).drop_duplicates("date").sort_values("date").reset_index(drop=True)
        df_twse.to_csv(cache_path, index=False)

    # Verify overlap on 1997-07-02
    overlap = pd.merge(df_twse, df_yf, on="date", suffixes=("_twse", "_yf"))
    if not overlap.empty:
        max_diff_pct = (np.abs(overlap["price_twse"] - overlap["price_yf"]) / overlap["price_yf"]).max() * 100
        print(f"    TWSE/YF overlap ({len(overlap)} days): max diff = {max_diff_pct:.4f}%")

    df_pre = df_twse[df_twse["date"] < yf_start]
    df = pd.concat([df_pre, df_yf], ignore_index=True)
    df = df.drop_duplicates("date").sort_values("date").reset_index(drop=True)
    return df


def fetch_taiex_tr() -> pd.DataFrame:
    """Download official TAIEX Total Return Index (IR0001, 2003-01-02 to present) via FinMind."""
    print("  Downloading TAIEX Total Return Index (IR0001) from FinMind...")
    resp = requests.get(
        "https://api.finmindtrade.com/api/v4/data",
        params={
            "dataset": "TaiwanStockTotalReturnIndex",
            "data_id": "TAIEX",
            "start_date": "2003-01-01",
            "end_date": "2027-01-01",
        },
        headers=HEADERS,
        timeout=45,
    )
    resp.raise_for_status()
    data = resp.json()["data"]
    df = pd.DataFrame(data)[["date", "price"]].copy()
    df["price"] = pd.to_numeric(df["price"], errors="coerce")
    df = df.dropna().query("price > 0").drop_duplicates("date").sort_values("date").reset_index(drop=True)
    return df


def main() -> None:
    datasets: list[dict] = []

    print("[1/9] Downloading S&P 500 (^GSPC)...")
    sp500 = fetch_yahoo_daily("^GSPC", use_adj=False)
    sp500.to_csv(RAW_DIR / "sp500.csv", index=False)
    datasets.append({
        "id": "sp500",
        "name": "S&P 500 指數 (^GSPC)",
        "shortName": "S&P 500",
        "category": "美股",
        "currency": "USD",
        "currencySymbol": "$",
        "frequency": "daily",
        "totalReturn": False,
        "source": "Yahoo Finance (^GSPC)",
        "description": "美國標準普爾 500 股價指數（不含配息），與原始 Facebook 文章使用相同標的，提供近百年每日收盤資料。",
        "file": "sp500.csv",
    })

    print("[2/9] Downloading S&P 500 Total Return (^SP500TR)...")
    sp500tr = fetch_yahoo_daily("^SP500TR", use_adj=False)
    sp500tr.to_csv(RAW_DIR / "sp500tr.csv", index=False)
    datasets.append({
        "id": "sp500tr",
        "name": "S&P 500 總報酬指數 (^SP500TR)",
        "shortName": "S&P 500 含息",
        "category": "美股",
        "currency": "USD",
        "currencySymbol": "$",
        "frequency": "daily",
        "totalReturn": True,
        "source": "Yahoo Finance (^SP500TR)",
        "description": "標準普爾 500 含息總報酬指數（股息再投入），1988 年起每日資料。",
        "file": "sp500tr.csv",
    })

    print("[3/9] Downloading SPY...")
    spy = fetch_yahoo_daily("SPY", use_adj=True)
    spy.to_csv(RAW_DIR / "spy.csv", index=False)
    datasets.append({
        "id": "spy",
        "name": "SPY (SPDR S&P 500 ETF)",
        "shortName": "SPY",
        "category": "美股",
        "currency": "USD",
        "currencySymbol": "$",
        "frequency": "daily",
        "totalReturn": True,
        "source": "Yahoo Finance (SPY Adjusted Close)",
        "description": "全球最具代表性的 S&P 500 ETF，採用含息還原收盤價（Adjusted Close），1993 年上市至今。",
        "file": "spy.csv",
    })

    print("[4/9 & 5/9] Downloading Shiller S&P 500 (Nominal & Real TR)...")
    shiller_nom, shiller_real = fetch_shiller()
    shiller_nom.to_csv(RAW_DIR / "shiller_tr.csv", index=False)
    shiller_real.to_csv(RAW_DIR / "shiller_real_tr.csv", index=False)
    datasets.append({
        "id": "shiller_tr",
        "name": "Shiller S&P 500 含息總報酬 (1871–)",
        "shortName": "Shiller 含息",
        "category": "美股",
        "currency": "USD",
        "currencySymbol": "$",
        "frequency": "monthly",
        "totalReturn": True,
        "source": "Robert Shiller Online Data (ie_data.xls)",
        "description": "諾貝爾經濟學獎得主 Robert Shiller 整理的超長歷史月資料（1871 年至今超過 155 年），名目含息總報酬（每月股息再投入）。",
        "file": "shiller_tr.csv",
    })
    datasets.append({
        "id": "shiller_real_tr",
        "name": "Shiller S&P 500 實質含息 / 抗通膨 (1871–)",
        "shortName": "Shiller 實質",
        "category": "美股",
        "currency": "USD (Real)",
        "currencySymbol": "$",
        "frequency": "monthly",
        "totalReturn": True,
        "source": "Robert Shiller Online Data (Real TR Price)",
        "description": "經美國 CPI 通膨調整後的超長 S&P 500 實質含息總報酬（1871 年至今），反映扣除通膨後的真實購買力成長。",
        "file": "shiller_real_tr.csv",
    })

    print("[6/9] Downloading QQQ...")
    qqq = fetch_yahoo_daily("QQQ", use_adj=True)
    qqq.to_csv(RAW_DIR / "qqq.csv", index=False)
    datasets.append({
        "id": "qqq",
        "name": "QQQ (Invesco Nasdaq-100 ETF)",
        "shortName": "QQQ",
        "category": "美股",
        "currency": "USD",
        "currencySymbol": "$",
        "frequency": "daily",
        "totalReturn": True,
        "source": "Yahoo Finance (QQQ Adjusted Close)",
        "description": "追蹤那斯達克 100 指數的科技成長 ETF，採用含息還原收盤價（Adjusted Close），1999 年上市至今。",
        "file": "qqq.csv",
    })

    print("[7/9] Downloading 臺灣 50 (0050.TW)...")
    tw0050 = fetch_0050()
    tw0050.to_csv(RAW_DIR / "0050.csv", index=False)
    datasets.append({
        "id": "0050",
        "name": "元大台灣 50 (0050.TW 含息還原)",
        "shortName": "臺灣 50 (0050)",
        "category": "台股",
        "currency": "TWD",
        "currencySymbol": "NT$",
        "frequency": "daily",
        "totalReturn": True,
        "source": "TWSE / FinMind (2003-06-30 掛牌至今，含 32 次配息與 2025 年 1拆4 分割還原)",
        "description": "台灣最具代表性的市值型 ETF，自 2003/06/30 掛牌首日起完整還原歷年現金股息再投入與 2025 年 4:1 分割。",
        "file": "0050.csv",
    })

    print("[8/9] Downloading 臺指 (TAIEX)...")
    taiex = fetch_taiex()
    taiex.to_csv(RAW_DIR / "taiex.csv", index=False)
    datasets.append({
        "id": "taiex",
        "name": "臺灣加權股價指數 (臺指 / TAIEX)",
        "shortName": "臺指 (TAIEX)",
        "category": "台股",
        "currency": "TWD",
        "currencySymbol": "NT$",
        "frequency": "daily",
        "totalReturn": False,
        "source": "TWSE 臺灣證券交易所 FMTQIK (1990–1997) + Yahoo Finance ^TWII (1997–)",
        "description": "台灣發行量加權股價指數（不含息），串接證交所官方 1990 年起歷史資料，完整涵蓋超過 36 年，可回測 30 年滾動區間。",
        "file": "taiex.csv",
    })

    print("[9/9] Downloading 臺灣報酬指數 (IR0001)...")
    taiex_tr = fetch_taiex_tr()
    taiex_tr.to_csv(RAW_DIR / "taiex_tr.csv", index=False)
    datasets.append({
        "id": "taiex_tr",
        "name": "臺灣加權股價報酬指數 (IR0001 含息)",
        "shortName": "臺灣報酬指數",
        "category": "台股",
        "currency": "TWD",
        "currencySymbol": "NT$",
        "frequency": "daily",
        "totalReturn": True,
        "source": "TWSE 臺灣證券交易所 MFI94U / FinMind (2003-01-02 編製至今)",
        "description": "台灣證交所官方編製之發行量加權股價報酬指數（含息再投入），自 2003 年基期起完整每日資料。",
        "file": "taiex_tr.csv",
    })

    # Attach exact date ranges & counts
    for meta in datasets:
        df = pd.read_csv(RAW_DIR / meta["file"])
        meta["startDate"] = str(df["date"].iloc[0])
        meta["endDate"] = str(df["date"].iloc[-1])
        meta["rows"] = int(len(df))
        print(f"  OK {meta['id']:16s}: {meta['rows']:6d} rows ({meta['startDate']} -> {meta['endDate']})")

    (RAW_DIR / "metadata.json").write_text(
        json.dumps({"generatedAt": datetime.datetime.now(datetime.UTC).isoformat(), "assets": datasets}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print("All datasets downloaded and saved to data/raw/.")


if __name__ == "__main__":
    main()
