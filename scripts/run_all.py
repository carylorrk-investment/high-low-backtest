#!/usr/bin/env python3
"""Run the full data pipeline: download -> backtest -> copy processed JSON to web/public/data."""

from download_data import main as download_main
from backtest import main as backtest_main


def main() -> None:
    download_main()
    backtest_main()


if __name__ == "__main__":
    main()
