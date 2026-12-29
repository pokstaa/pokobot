#!/usr/bin/env python3
"""Import the pinned MIT Solana memecoin research snapshots into POKOBOT D1."""
from __future__ import annotations
import json, math, os, re, subprocess, tempfile, urllib.request
from pathlib import Path
import pandas as pd

COMMIT = "7070d00e1e4492f8604d988549d91785cc5f43f7"
SOURCE = f"https://raw.githubusercontent.com/ian05012/solana-memecoin-dataset/{COMMIT}/data/tokens.parquet"
SOURCE_URL = f"https://github.com/ian05012/solana-memecoin-dataset/tree/{COMMIT}"
MINT_RE = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
FEATURE_KEYS = [
 "time_since_launch_sec","liquidity_usd","market_cap_usd","top10_holder_pct",
 "dev_remaining_pct","rat_position_pct","bundler_pct_holders","insider_pct_holders",
 "smart_money_pct","rug_probability","net_flow_usd","flipper_ratio",
 "insider_holding_ratio","crew_cohesion","smart_earliness"
]
LABEL_KEYS = ["max_return_1h","max_return_6h","max_return_24h","max_return_3d","reaches_2x","runner_peak_x","mdd_from_peak"]

def clean(v):
    if v is None: return None
    try:
        if pd.isna(v): return None
    except (TypeError, ValueError): pass
    if hasattr(v, "item"):
        try: v = v.item()
        except Exception: pass
    if isinstance(v, (int, float)):
        if not math.isfinite(float(v)): return None
        return v
    if isinstance(v, pd.Timestamp):
        return int(v.timestamp() * 1000)
    return v

def sql(v):
    v=clean(v)
    if v is None: return "NULL"
    if isinstance(v, bool): return "1" if v else "0"
    if isinstance(v, (int,float)): return str(v)
    return "'" + str(v).replace("'", "''").replace("\x00","") + "'"

def main():
    with tempfile.TemporaryDirectory(prefix="pokobot-research-") as td:
        parquet=Path(td)/"tokens.parquet"
        print("Downloading pinned MIT research snapshot release…", flush=True)
        req=urllib.request.Request(SOURCE, headers={"User-Agent":"POKOBOT-research-import/1.0"})
        with urllib.request.urlopen(req, timeout=90) as response, parquet.open("wb") as out:
            while True:
                chunk=response.read(1024*1024)
                if not chunk: break
                out.write(chunk)
        frame=pd.read_parquet(parquet)
        required={"sample_id","token_address","captured_at",*FEATURE_KEYS,*LABEL_KEYS}
        missing=sorted(required-set(frame.columns))
        if missing: raise SystemExit("Pinned dataset schema missing columns: "+", ".join(missing))
        print(f"Validated {len(frame):,} source rows; filtering invalid mint/timestamp records…", flush=True)
        statements=[]
        cols="dataset,dataset_version,sample_id,mint,captured_at,time_since_launch_sec,liquidity_usd,market_cap_usd,top10_holder_pct,dev_remaining_pct,rat_position_pct,bundler_pct_holders,insider_pct_holders,smart_money_pct,rug_probability,net_flow_usd,flipper_ratio,insider_holding_ratio,crew_cohesion,smart_earliness,max_return_1h,max_return_6h,max_return_24h,max_return_3d,reaches_2x,runner_peak_x,mdd_from_peak,features_json,labels_json,source_url,license"
        inserted_candidates=0
        for row in frame.to_dict(orient="records"):
            mint=str(clean(row.get("token_address")) or "").strip()
            sample_id=str(clean(row.get("sample_id")) or "").strip()
            captured=clean(row.get("captured_at"))
            if not MINT_RE.fullmatch(mint) or not sample_id or captured is None: continue
            if isinstance(captured,str):
                stamp=pd.Timestamp(captured)
                stamp=stamp.tz_localize("UTC") if stamp.tzinfo is None else stamp.tz_convert("UTC")
                captured=int(stamp.timestamp()*1000)
            elif isinstance(captured,(int,float)):
                captured=int(captured if captured>1e12 else captured*1000)
            features={k:clean(row.get(k)) for k in FEATURE_KEYS}
            labels={k:clean(row.get(k)) for k in LABEL_KEYS}
            values=[
              "solana-memecoin-dataset","2026-06-30",sample_id,mint,captured,
              *[features[k] for k in FEATURE_KEYS],
              *[labels[k] for k in LABEL_KEYS],
              json.dumps(features,separators=(",",":"),allow_nan=False),
              json.dumps(labels,separators=(",",":"),allow_nan=False),
              SOURCE_URL,"MIT"
            ]
            statements.append("INSERT OR IGNORE INTO history_research_examples ("+cols+") VALUES ("+",".join(sql(v) for v in values)+");")
            inserted_candidates+=1
        if not statements: raise SystemExit("No valid research rows survived validation.")
        batch_size=int(os.environ.get("D1_IMPORT_BATCH_SIZE","200"))
        worker_dir=Path("workers/x-intel").resolve()
        batches=(len(statements)+batch_size-1)//batch_size
        print(f"Importing {len(statements):,} validated rows in {batches} idempotent D1 batches…", flush=True)
        for index in range(batches):
            batch=statements[index*batch_size:(index+1)*batch_size]
            sql_file=Path(td)/f"batch-{index:04d}.sql"
            sql_file.write_text("\n".join(batch), encoding="utf-8")
            subprocess.run(["npx","--yes","wrangler@4","d1","execute","pokobot-history","--remote","--yes","--file",str(sql_file)],cwd=worker_dir,check=True,stdout=subprocess.DEVNULL)
            if (index+1)%10==0 or index+1==batches:
                print(f"Imported batch {index+1}/{batches}", flush=True)
        print(json.dumps({"sourceRows":len(frame),"validRows":inserted_candidates,"batches":batches,"dataset":"solana-memecoin-dataset","commit":COMMIT,"license":"MIT"}),flush=True)

if __name__=="__main__":
    main()
