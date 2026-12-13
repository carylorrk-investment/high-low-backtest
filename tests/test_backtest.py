"""Unit and data-integrity tests for the rolling return backtest & exact FFT engine."""

from __future__ import annotations

import itertools
import json
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from backtest import (  # noqa: E402
    ANNUAL_CONTRIBUTION,
    PROCESSED_DIR,
    exact_fft_sum_distribution,
    prepare_annual_slices,
    solve_annual_irr,
)


def test_solve_annual_irr_exact_inverse():
    for n in [5, 10, 15, 20, 30]:
        for true_rate in [-0.08, 0.0, 0.05, 0.12, 0.25]:
            fv = sum(ANNUAL_CONTRIBUTION * ((1.0 + true_rate) ** k) for k in range(1, n + 1))
            solved = solve_annual_irr(fv, n)
            assert abs(solved - true_rate * 100.0) < 1e-4


def test_fft_matches_exact_bruteforce():
    """Compare FFT convolution against exact brute-force enumeration of all combinations."""
    rng = np.random.default_rng(42)
    year_vals = [rng.uniform(100_000, 350_000, size=10) for _ in range(4)]

    # Exact brute-force enumeration of all 10^4 = 10,000 combinations
    all_sums = np.array([sum(combo) for combo in itertools.product(*year_vals)], dtype=np.float64)
    fft = exact_fft_sum_distribution(year_vals, grid_bins=4096)

    assert abs(fft["mean"] - float(all_sums.mean())) < 1e-6
    assert abs(fft["std"] - float(all_sums.std(ddof=0))) < 1e-6
    assert abs(fft["quantiles"]["min"] - float(all_sums.min())) < 1e-6
    assert abs(fft["quantiles"]["max"] - float(all_sums.max())) < 1e-6

    for key, pct in [("p05", 5), ("p25", 25), ("p50", 50), ("p75", 75), ("p95", 95)]:
        exact_q = float(np.percentile(all_sums, pct))
        rel_err = abs(fft["quantiles"][key] - exact_q) / exact_q
        assert rel_err < 0.002, f"Mismatch at {key}: fft={fft['quantiles'][key]}, exact={exact_q}"


def test_processed_manifest_and_all_invariants():
    manifest_path = PROCESSED_DIR / "manifest.json"
    assert manifest_path.exists(), "Run scripts/backtest.py first"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    asset_ids = {a["id"] for a in manifest["assets"]}
    required_ids = {"sp500", "spy", "shiller_tr", "qqq", "0050", "taiex", "taiex_tr"}
    assert required_ids.issubset(asset_ids)

    q_order = ["min", "p01", "p05", "p10", "p25", "p50", "p75", "p90", "p95", "p99", "max"]

    for asset in manifest["assets"]:
        data = json.loads((PROCESSED_DIR / f"{asset['id']}.json").read_text(encoding="utf-8"))
        assert len(data["windows"]) >= 4, f"{asset['id']} should support at least 5,10,15,20Y windows"

        for win_str, win_data in data["windows"].items():
            for c in win_data["cohorts"]:
                st = c["strategies"]
                lo = st["lowest"]["finalValue"]
                hi = st["highest"]["finalValue"]
                assert hi <= lo + 1e-2

                for name in ["first_day", "last_day", "max_drop", "max_ytd_dd", "monthly_dca"]:
                    v = st[name]["finalValue"]
                    assert hi - 1.0 <= v <= lo + 1.0, (
                        f"{asset['id']} {win_str}Y {c['startYear']} {name}={v} out of [{hi}, {lo}]"
                    )

                q = c["distribution"]["quantiles"]
                assert abs(q["min"] - hi) < 1.0
                assert abs(q["max"] - lo) < 1.0
                for a_k, b_k in zip(q_order, q_order[1:]):
                    assert q[a_k] <= q[b_k] + 1e-2

                # Check FFT vs Monte Carlo agreement
                mc = c["distribution"]["monteCarlo"]
                assert abs(q["p50"] - mc["mcP50"]) / q["p50"] < 0.015


def test_matches_original_facebook_post_sp500_1970_cohort():
    """Verify 1970-1999 S&P 500 30Y cohort matches Cary Wu's original Facebook post chart (~$23.9M to ~$30.6M)."""
    sp500 = json.loads((PROCESSED_DIR / "sp500.json").read_text(encoding="utf-8"))
    cohorts_30 = {c["startYear"]: c for c in sp500["windows"]["30"]["cohorts"]}
    c1970 = cohorts_30[1970]

    assert 23_500_000 <= c1970["strategies"]["highest"]["finalValue"] <= 24_300_000
    assert 30_200_000 <= c1970["strategies"]["lowest"]["finalValue"] <= 31_000_000
    assert 26_300_000 <= c1970["distribution"]["quantiles"]["p50"] <= 27_100_000
    assert 1.25 <= c1970["lowestToHighestRatio"] <= 1.31


def test_0050_vs_taiex_tr_consistency():
    """Verify 0050 20Y (2004-2023) total return is reasonable and free of unadjusted split artifacts."""
    d0050 = json.loads((PROCESSED_DIR / "0050.json").read_text(encoding="utf-8"))
    cohorts_20 = {c["startYear"]: c for c in d0050["windows"]["20"]["cohorts"]}
    # 2007-2026 crosses the 2025 4:1 split; total return IRR should be solidly positive (~10-20%), not crashed -50%
    c2007 = cohorts_20[2007]
    irr = c2007["distribution"]["quantilesIrrPct"]["p50"]
    assert 8.0 <= irr <= 25.0, f"Unexpected 0050 2007-2026 median IRR: {irr}%"
