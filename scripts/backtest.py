#!/usr/bin/env python3
"""Rolling annual lump-sum timing backtest & exact all-combinations distribution engine.

For each asset in data/raw/metadata.json and each rolling horizon N in [5, 10, 15, 20, 30]:
  - Evaluates every N-year calendar window [Y, Y+N-1] with annual investment C = 100,000.
  - Computes 8 deterministic / benchmark timing strategies:
      1. highest     : Buy on Annual High (每年買到最高 — 無敵反指標衰神)
      2. lowest      : Buy on Annual Low (每年買到最低 — 超級幸運星)
      3. first_day   : Buy on First Trading Day of Year (每年年初買)
      4. max_drop    : Buy on Biggest Single-Day Drop of Year (每年單日最大跌幅日買)
      5. max_ytd_dd  : Buy on Deepest YTD Drawdown Day of Year (每年最大回撤日買)
      6. monthly_dca : Monthly DCA across all months of each year (每月定期定額)
      7. last_day    : Buy on Last Trading Day of Year (每年年底買)
      8. random      : Random Day per Year (每年隨機一天買)
  - Computes the EXACT probability distribution over ALL prod(m_y) possible random-day paths
    via FFT convolution of linearly-interpolated annual PMFs (exact mean, exact variance,
    exact quantiles, exact violin PDF profile), and cross-validates with 100,000-trial
    Monte Carlo simulation per cohort.
"""

from __future__ import annotations

import json
import math
import shutil
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import brentq

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
PROCESSED_DIR = ROOT / "data" / "processed"
WEB_DATA_DIR = ROOT / "web" / "public" / "data"

ANNUAL_CONTRIBUTION = 100_000.0
WINDOWS = [5, 10, 15, 20, 30]
FFT_GRID_BINS = 4096
MC_TRIALS = 100_000
VIOLIN_POINTS = 33
RNG_SEED = 20261213


def solve_annual_irr(final_value: float, n_years: int, contribution: float = ANNUAL_CONTRIBUTION) -> float:
    """Solve annualized IRR r for investing `contribution` at the start of each of N years
    and ending with `final_value` at the end of year N:
        sum_{k=1..N} contribution * (1 + r)^k = final_value
    Returns percentage (e.g. 9.52 for 9.52%).
    """
    if final_value <= 0:
        return -100.0
    total_principal = contribution * n_years
    if abs(final_value - total_principal) < 1e-6:
        return 0.0

    exponents = np.arange(1, n_years + 1, dtype=float)

    def f(r: float) -> float:
        return float(np.sum(contribution * np.power(1.0 + r, exponents)) - final_value)

    low, high = -0.95, 5.0
    while f(high) < 0 and high < 100.0:
        high *= 2.0
    if f(low) > 0:
        return -95.0
    return float(brentq(f, low, high, xtol=1e-9) * 100.0)


def exact_fft_sum_distribution(
    year_values_list: list[np.ndarray],
    grid_bins: int = FFT_GRID_BINS,
) -> dict:
    """Compute exact distribution of V = sum_{y=1..N} X_y where X_y is uniformly drawn
    from year_values_list[y], using linear-interpolated PMFs and FFT convolution.

    Returns dict with exact analytical mean/std, exact quantiles, and smooth violin density.
    """
    n_years = len(year_values_list)
    mins = np.array([float(v.min()) for v in year_values_list])
    maxs = np.array([float(v.max()) for v in year_values_list])
    exact_min = float(mins.sum())
    exact_max = float(maxs.sum())
    exact_mean = float(sum(float(v.mean()) for v in year_values_list))
    exact_var = float(sum(float(v.var(ddof=0)) for v in year_values_list))
    exact_std = math.sqrt(max(exact_var, 0.0))

    total_span = exact_max - exact_min
    if total_span <= 1e-9:
        q = {k: exact_mean for k in ["min", "p01", "p05", "p10", "p25", "p50", "p75", "p90", "p95", "p99", "max"]}
        return {
            "mean": exact_mean,
            "std": 0.0,
            "quantiles": q,
            "violin": {"y": [exact_mean], "d": [1.0]},
        }

    step = total_span / grid_bins
    # Total support in bins is <= grid_bins + n_years; pick power-of-2 FFT length strictly larger
    min_len = grid_bins + n_years + 32
    fft_len = 1 << (min_len - 1).bit_length()

    spec = np.ones(fft_len // 2 + 1, dtype=np.complex128)
    for y, vals in enumerate(year_values_list):
        shifted = (vals - mins[y]) / step
        idx_low = np.floor(shifted).astype(np.int64)
        frac = shifted - idx_low
        w = 1.0 / len(vals)
        pmf = np.zeros(fft_len, dtype=np.float64)
        np.add.at(pmf, idx_low, w * (1.0 - frac))
        np.add.at(pmf, idx_low + 1, w * frac)
        spec *= np.fft.rfft(pmf)

    conv = np.fft.irfft(spec, n=fft_len)
    # Trim to valid support [0, grid_bins + n_years]
    max_idx = min(grid_bins + n_years + 2, fft_len)
    conv = np.maximum(conv[:max_idx], 0.0)
    total_prob = conv.sum()
    if total_prob > 0:
        conv /= total_prob

    grid_vals = exact_min + np.arange(len(conv), dtype=np.float64) * step
    cdf = np.cumsum(conv)
    cdf[-1] = 1.0

    def quantile(p: float) -> float:
        return float(np.interp(p, cdf, grid_vals))

    quantiles = {
        "min": exact_min,
        "p01": quantile(0.01),
        "p05": quantile(0.05),
        "p10": quantile(0.10),
        "p25": quantile(0.25),
        "p50": quantile(0.50),
        "p75": quantile(0.75),
        "p90": quantile(0.90),
        "p95": quantile(0.95),
        "p99": quantile(0.99),
        "max": exact_max,
    }

    # Build smooth compact violin density profile spanning [p001, p999] (trimmed extreme zero tails)
    v_lo = quantile(0.0005)
    v_hi = quantile(0.9995)
    if v_hi <= v_lo:
        v_lo, v_hi = exact_min, exact_max

    edges = np.linspace(v_lo, v_hi, VIOLIN_POINTS + 1)
    # Compute exact probability mass in each violin bin using the exact CDF
    cdf_edges = np.interp(edges, grid_vals, cdf)
    bin_probs = np.diff(cdf_edges)
    centers = 0.5 * (edges[:-1] + edges[1:])
    max_density = float(bin_probs.max()) if bin_probs.max() > 0 else 1.0
    norm_density = bin_probs / max_density

    return {
        "mean": exact_mean,
        "std": exact_std,
        "quantiles": quantiles,
        "violin": {
            "y": [round(float(v), 2) for v in centers],
            "d": [round(float(d), 4) for d in norm_density],
        },
    }


def monte_carlo_validation(
    year_values_list: list[np.ndarray],
    rng: np.random.Generator,
    n_trials: int = MC_TRIALS,
) -> dict:
    """Run vectorized Monte Carlo simulation (100,000 random-day paths) to cross-check FFT
    and capture realistic 100K-lifetime extremes (comparable to the original Facebook post).
    """
    totals = np.zeros(n_trials, dtype=np.float64)
    for vals in year_values_list:
        idx = rng.integers(0, len(vals), size=n_trials)
        totals += vals[idx]
    p01, p05, p25, p50, p75, p95, p99 = np.percentile(totals, [1, 5, 25, 50, 75, 95, 99])
    return {
        "trials": n_trials,
        "mcMin": round(float(totals.min()), 2),
        "mcMax": round(float(totals.max()), 2),
        "mcMean": round(float(totals.mean()), 2),
        "mcStd": round(float(totals.std()), 2),
        "mcP01": round(float(p01), 2),
        "mcP05": round(float(p05), 2),
        "mcP25": round(float(p25), 2),
        "mcP50": round(float(p50), 2),
        "mcP75": round(float(p75), 2),
        "mcP95": round(float(p95), 2),
        "mcP99": round(float(p99), 2),
    }


def prepare_annual_slices(df: pd.DataFrame, frequency: str) -> dict[int, dict]:
    """Group price series by calendar year and precompute strategy purchase prices for every valid year."""
    df = df.copy()
    df["dt"] = pd.to_datetime(df["date"])
    df = df.sort_values("dt").reset_index(drop=True)
    df["year"] = df["dt"].dt.year
    df["month"] = df["dt"].dt.month
    df["pct_change"] = df["price"].pct_change()

    min_obs = 100 if frequency == "daily" else 10
    annual: dict[int, dict] = {}

    for year, grp in df.groupby("year", sort=True):
        if len(grp) < min_obs:
            continue
        prices = grp["price"].to_numpy(dtype=np.float64)
        dates = grp["date"].to_numpy()
        returns = grp["pct_change"].to_numpy(dtype=np.float64)

        # 1. Highest price of year (worst timing)
        idx_high = int(np.argmax(prices))
        # 2. Lowest price of year (best timing)
        idx_low = int(np.argmin(prices))
        # 3. First trading day of year
        idx_first = 0
        # 4. Last trading day of year
        idx_last = len(prices) - 1
        # 5. Biggest single-day/month percentage drop of year
        valid_ret = np.where(np.isnan(returns), np.inf, returns)
        idx_max_drop = int(np.argmin(valid_ret))
        if np.isinf(valid_ret[idx_max_drop]):
            idx_max_drop = 0
        # 6. Deepest YTD drawdown from running peak within the calendar year
        running_peak = np.maximum.accumulate(prices)
        ytd_dd = (prices - running_peak) / running_peak
        idx_max_dd = int(np.argmin(ytd_dd))
        # 7. Monthly DCA: first trading day of each available month in the year
        month_first_prices = grp.groupby("month", sort=True)["price"].first().to_numpy(dtype=np.float64)

        annual[int(year)] = {
            "year": int(year),
            "count": int(len(prices)),
            "prices": prices,
            "end_price": float(prices[-1]),
            "end_date": str(dates[-1]),
            "start_date": str(dates[0]),
            "highest_price": float(prices[idx_high]),
            "lowest_price": float(prices[idx_low]),
            "first_day_price": float(prices[idx_first]),
            "last_day_price": float(prices[idx_last]),
            "max_drop_price": float(prices[idx_max_drop]),
            "max_ytd_dd_price": float(prices[idx_max_dd]),
            "monthly_dca_prices": month_first_prices,
        }

    return annual


def compute_asset_backtest(asset_meta: dict, df: pd.DataFrame, rng: np.random.Generator) -> dict:
    """Run all rolling window backtests for a single asset."""
    annual = prepare_annual_slices(df, asset_meta["frequency"])
    years = sorted(annual.keys())
    if not years:
        raise ValueError(f"No valid calendar years for asset {asset_meta['id']}")

    # Ensure consecutive years check
    year_set = set(years)
    windows_output: dict[str, dict] = {}
    available_windows: list[int] = []

    for n in WINDOWS:
        cohorts = []
        for start_y in years:
            win_years = list(range(start_y, start_y + n))
            if not all(y in year_set for y in win_years):
                continue

            end_y = start_y + n - 1
            end_price = annual[end_y]["end_price"]
            principal = ANNUAL_CONTRIBUTION * n

            def eval_strategy(price_key: str) -> dict:
                shares = sum(ANNUAL_CONTRIBUTION / annual[y][price_key] for y in win_years)
                val = shares * end_price
                ret_pct = (val / principal - 1.0) * 100.0
                irr_pct = solve_annual_irr(val, n)
                return {
                    "finalValue": round(val, 2),
                    "totalReturnPct": round(ret_pct, 2),
                    "multiple": round(val / principal, 4),
                    "irrPct": round(irr_pct, 2),
                }

            # Monthly DCA shares
            dca_shares = 0.0
            for y in win_years:
                mp = annual[y]["monthly_dca_prices"]
                per_month = ANNUAL_CONTRIBUTION / len(mp)
                dca_shares += float(np.sum(per_month / mp))
            dca_val = dca_shares * end_price

            strategies = {
                "highest": eval_strategy("highest_price"),
                "lowest": eval_strategy("lowest_price"),
                "first_day": eval_strategy("first_day_price"),
                "max_drop": eval_strategy("max_drop_price"),
                "max_ytd_dd": eval_strategy("max_ytd_dd_price"),
                "last_day": eval_strategy("last_day_price"),
                "monthly_dca": {
                    "finalValue": round(dca_val, 2),
                    "totalReturnPct": round((dca_val / principal - 1.0) * 100.0, 2),
                    "multiple": round(dca_val / principal, 4),
                    "irrPct": round(solve_annual_irr(dca_val, n), 2),
                },
            }

            # Exact all-combinations distribution via FFT convolution
            year_values_list = [ANNUAL_CONTRIBUTION * (end_price / annual[y]["prices"]) for y in win_years]
            log10_combinations = sum(math.log10(len(v)) for v in year_values_list)
            fft_dist = exact_fft_sum_distribution(year_values_list)
            mc_dist = monte_carlo_validation(year_values_list, rng)

            # Verify FFT vs Monte Carlo agreement on median & mean
            rel_mean_err = abs(fft_dist["mean"] - mc_dist["mcMean"]) / max(fft_dist["mean"], 1.0)
            rel_p50_err = abs(fft_dist["quantiles"]["p50"] - mc_dist["mcP50"]) / max(fft_dist["quantiles"]["p50"], 1.0)
            if rel_mean_err > 0.01 or rel_p50_err > 0.015:
                raise RuntimeError(
                    f"FFT/MC mismatch for {asset_meta['id']} {n}Y {start_y}: "
                    f"mean_err={rel_mean_err:.4%}, p50_err={rel_p50_err:.4%}"
                )

            # Precompute IRR equivalents for key quantiles & violin y-axis
            q_vals = fft_dist["quantiles"]
            q_irr = {k: round(solve_annual_irr(v, n), 2) for k, v in q_vals.items()}
            q_ret = {k: round((v / principal - 1.0) * 100.0, 2) for k, v in q_vals.items()}
            violin_y = fft_dist["violin"]["y"]
            violin_irr = [round(solve_annual_irr(v, n), 2) for v in violin_y]
            violin_ret = [round((v / principal - 1.0) * 100.0, 2) for v in violin_y]

            high_v = strategies["highest"]["finalValue"]
            low_v = strategies["lowest"]["finalValue"]

            cohorts.append({
                "startYear": start_y,
                "endYear": end_y,
                "endDate": annual[end_y]["end_date"],
                "principal": principal,
                "log10Combinations": round(log10_combinations, 1),
                "strategies": strategies,
                "lowestToHighestRatio": round(low_v / high_v, 4),
                "lowestMinusHighest": round(low_v - high_v, 2),
                "distribution": {
                    "mean": round(fft_dist["mean"], 2),
                    "std": round(fft_dist["std"], 2),
                    "meanIrrPct": round(solve_annual_irr(fft_dist["mean"], n), 2),
                    "meanReturnPct": round((fft_dist["mean"] / principal - 1.0) * 100.0, 2),
                    "quantiles": {k: round(v, 2) for k, v in q_vals.items()},
                    "quantilesIrrPct": q_irr,
                    "quantilesReturnPct": q_ret,
                    "violin": {
                        "finalValue": violin_y,
                        "irrPct": violin_irr,
                        "totalReturnPct": violin_ret,
                        "density": fft_dist["violin"]["d"],
                    },
                    "monteCarlo": mc_dist,
                },
            })

        if cohorts:
            available_windows.append(n)
            ratios = [c["lowestToHighestRatio"] for c in cohorts]
            med_vals = [c["distribution"]["quantiles"]["p50"] for c in cohorts]
            windows_output[str(n)] = {
                "years": n,
                "principal": ANNUAL_CONTRIBUTION * n,
                "cohortCount": len(cohorts),
                "firstStartYear": cohorts[0]["startYear"],
                "lastStartYear": cohorts[-1]["startYear"],
                "summary": {
                    "medianRatio": round(float(np.median(ratios)), 4),
                    "meanRatio": round(float(np.mean(ratios)), 4),
                    "maxRatio": round(float(np.max(ratios)), 4),
                    "maxRatioYear": cohorts[int(np.argmax(ratios))]["startYear"],
                    "minRatio": round(float(np.min(ratios)), 4),
                    "minRatioYear": cohorts[int(np.argmin(ratios))]["startYear"],
                    "eraSpreadRatio": round(float(max(med_vals) / min(med_vals)), 4),
                    "bestCohortYear": cohorts[int(np.argmax(med_vals))]["startYear"],
                    "worstCohortYear": cohorts[int(np.argmin(med_vals))]["startYear"],
                },
                "cohorts": cohorts,
            }

    return {
        "asset": {
            **asset_meta,
            "validStartYear": years[0],
            "validEndYear": years[-1],
            "validYearsCount": len(years),
            "availableWindows": available_windows,
        },
        "annualContribution": ANNUAL_CONTRIBUTION,
        "mcTrials": MC_TRIALS,
        "windows": windows_output,
    }


def main() -> None:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    WEB_DATA_DIR.mkdir(parents=True, exist_ok=True)

    meta = json.loads((RAW_DIR / "metadata.json").read_text(encoding="utf-8"))
    rng = np.random.default_rng(RNG_SEED)
    manifest_assets = []

    for asset_meta in meta["assets"]:
        asset_id = asset_meta["id"]
        df = pd.read_csv(RAW_DIR / asset_meta["file"])
        print(f"Backtesting {asset_id:16s} ({len(df):6d} rows, {asset_meta['startDate']} -> {asset_meta['endDate']})...")
        result = compute_asset_backtest(asset_meta, df, rng)

        out_path = PROCESSED_DIR / f"{asset_id}.json"
        out_path.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        shutil.copy2(out_path, WEB_DATA_DIR / f"{asset_id}.json")

        size_kb = out_path.stat().st_size / 1024
        wins_str = ", ".join(f"{w}Y({result['windows'][str(w)]['cohortCount']})" for w in result["asset"]["availableWindows"])
        print(f"  -> saved {out_path.name} ({size_kb:.1f} KB) | windows: {wins_str}")
        manifest_assets.append(result["asset"])

    manifest = {
        "generatedAt": meta["generatedAt"],
        "annualContribution": ANNUAL_CONTRIBUTION,
        "mcTrials": MC_TRIALS,
        "windows": WINDOWS,
        "assets": manifest_assets,
    }
    for target_dir in (PROCESSED_DIR, WEB_DATA_DIR):
        (target_dir / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
    print("Backtest complete! All JSON files copied to web/public/data/.")


if __name__ == "__main__":
    main()
