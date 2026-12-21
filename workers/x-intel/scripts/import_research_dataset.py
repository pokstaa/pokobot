#!/usr/bin/env python3
"""Import the MIT-licensed Solana memecoin research snapshot dataset into POKOBOT D1.

Source: https://github.com/ian05012/solana-memecoin-dataset
Dataset window: 2026-06-10 through 2026-06-30. The import keeps pre-detection
features separate from post-detection forward-return labels to avoid leakage.
"""
import argparse
import json
import math
import os
import sys
import time
import urllib.request
from pathlib import Path

DATA_URL = "https://raw.githubusercontent.com/ian05012/solana-memecoin-dataset/7070d00e1e4492f8604d988549d91785cc5f43f7/data/tokens.parquet"
SOURCE_URL = "https://github.com/ian05012/solana-memecoin-dataset/tree/7070d00e1e4492f8604d988549d91785cc5f43f7"
DATASET = "solana-memecoin-dataset"
VERSION = "2026-06-30@7070d00"
FEATURES = [
    "time_since_launch_sec","market_cap_usd","liquidity_usd","volume_h24",
    "holder_count","top10_holder_pct","dev_remaining_pct","rat_position_pct",
    "sniper_count","new_wallet_count","smart_money_count","smart_money_pct",
    "cluster_count","cluster_max_pct","cluster_top3_pct","bundler_pct_holders",
    "fresh_wallet_pct","insider_pct_holders","sniper_pct_holders","kol_pct_holders",
    "mint_disabled","freeze_disabled","lp_burned_pct","rug_probability",
    "price_change_1h","price_change_6h","unique_buyers","unique_sellers",
    "active_wallets","buy_usd_1h","sell_usd_1h","net_flow_usd",
    "trade_buy_sell_ratio","smart_buy_1h","kol_buy_1h","flipper_ratio",
    "seller_loss_ratio","bundler_ratio","top_holder_ratio","insider_cluster_size",
    "insider_holding_ratio","insider_net_usd","known_smart_count",
    "known_insider_count","smart_ratio","early_smart_ratio","smart_earliness",
    "crew_cohesion","buy_early","buy_late","buy_total","buy_last10","sell_late",
    "n_early","n_late","buyers_early","buyers_late","smart_entry_rec"
]
LABELS = ["max_return_1h","max_return_6h","max_return_24h","max_return_3d",
          "reaches_2x","runner_peak_x","staged_exit_return","scalp_exit_return",
          "close_return_1h","mdd_from_peak","time_to_peak_sec"]

def clean(value):
    if value is None:
        return None
    try:
        if hasattr(value, "to_pydatetime"):
            value = value.to_pydatetime()
        if hasattr(value, "timestamp"):
            return int(value.timestamp() * 1000)
        if isinstance(value, bool):
            return int(value)
        number = float(value)
        if not math.isfinite(number):
            return None
        return int(number) if number.is_integer() else number
    except (TypeError, ValueError, OverflowError):
        return None

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--parquet", help="Local tokens.parquet path; downloads source file if omitted")
    parser.add_argument("--worker", default=os.getenv("POKOBOT_WORKER_URL", "").rstrip("/"))
    parser.add_argument("--token", default=os.getenv("HISTORY_IMPORT_TOKEN", ""))
    parser.add_argument("--batch-size", type=int, default=20)
    parser.add_argument("--start-row", type=int, default=0, help="Zero-based dataset row offset for resumable multi-day imports")
    parser.add_argument("--max-records", type=int, default=25000, help="Maximum rows to import in this run; default keeps the free D1 daily write budget in mind")
    parser.add_argument("--pause", type=float, default=0.05)
    args = parser.parse_args()
    if not args.worker or not args.token:
        parser.error("Set POKOBOT_WORKER_URL and HISTORY_IMPORT_TOKEN, or pass --worker and --token")
    if not 1 <= args.batch_size <= 25:
        parser.error("--batch-size must be between 1 and 25")
    if args.start_row < 0 or args.max_records < 1:
        parser.error("--start-row must be non-negative and --max-records must be positive")
    if args.max_records > 25000:
        parser.error("--max-records cannot exceed 25000 on the D1 Free tier; use a second run after the daily reset")

    try:
        import pandas as pd
    except ImportError:
        sys.exit("Install dependencies first: python -m pip install pandas pyarrow")

    parquet = Path(args.parquet or "tokens.parquet")
    if not parquet.exists():
        print("Downloading MIT-licensed research snapshot dataset…", flush=True)
        urllib.request.urlretrieve(DATA_URL, parquet)
    frame = pd.read_parquet(parquet)
    dataset_rows = len(frame)
    if args.start_row >= dataset_rows:
        sys.exit(f"--start-row {args.start_row:,} is beyond dataset size {dataset_rows:,}")
    frame = frame.iloc[args.start_row:args.start_row + args.max_records].copy()
    print(f"Import window: rows {args.start_row:,}–{args.start_row + len(frame) - 1:,} of {dataset_rows:,}", flush=True)
    required = {"sample_id", "token_address", "captured_at"}
    missing = required - set(frame.columns)
    if missing:
        sys.exit("Dataset schema mismatch; missing columns: " + ", ".join(sorted(missing)))

    def records():
        for row in frame.to_dict(orient="records"):
            mint = str(row.get("token_address") or "").strip()
            if not mint:
                continue
            captured = clean(row.get("captured_at"))
            if captured is None:
                continue
            features = {key: clean(row.get(key)) for key in FEATURES if key in frame.columns}
            labels = {key: clean(row.get(key)) for key in LABELS if key in frame.columns}
            yield {
                "dataset": DATASET, "datasetVersion": VERSION,
                "sampleId": str(row.get("sample_id")),
                "mint": mint, "symbol": str(row.get("symbol") or "")[:24],
                "capturedAt": captured, "features": features, "labels": labels,
                "sourceUrl": SOURCE_URL, "license": "MIT"
            }

    iterator = iter(records())
    total = inserted = 0
    while True:
        batch = []
        try:
            for _ in range(args.batch_size):
                batch.append(next(iterator))
        except StopIteration:
            pass
        if not batch:
            break
        body = json.dumps({"records": batch}, separators=(",", ":")).encode()
        request = urllib.request.Request(
            args.worker + "/api/history/import", data=body, method="POST",
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + args.token}
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                result = json.loads(response.read().decode())
        except Exception as exc:
            sys.exit(f"Import stopped after {total} records. Retry is safe (sample IDs are idempotent): {exc}")
        if not result.get("ok"):
            sys.exit("Worker rejected import batch: " + str(result.get("error")))
        total += len(batch)
        inserted += int(result.get("inserted") or 0)
        if total % 1000 < args.batch_size or total == len(frame):
            print(f"Processed {total:,}/{len(frame):,}; newly inserted {inserted:,}", flush=True)
        if args.pause:
            time.sleep(args.pause)
    print(f"Complete. Processed {total:,} rows; newly inserted {inserted:,}. Dataset rows available: {dataset_rows:,}. Next start row: {args.start_row + total:,}. Re-running the same range is idempotent.")

if __name__ == "__main__":
    main()
