#!/usr/bin/env python3
"""Quota-bounded import of the pinned MIT Solana memecoin cohort via POKOBOT Worker."""
import json, math, os, re, tempfile, time, urllib.error, urllib.request
import pandas as pd

COMMIT="7070d00e1e4492f8604d988549d91785cc5f43f7"
SOURCE=f"https://raw.githubusercontent.com/ian05012/solana-memecoin-dataset/{COMMIT}/data/tokens.parquet"
FEATURES=["time_since_launch_sec","liquidity_usd","market_cap_usd","top10_holder_pct","dev_remaining_pct","rat_position_pct","bundler_pct_holders","insider_pct_holders","smart_money_pct","rug_probability","net_flow_usd","flipper_ratio","insider_holding_ratio","crew_cohesion","smart_earliness"]
LABELS=["max_return_1h","max_return_6h","max_return_24h","max_return_3d","reaches_2x","runner_peak_x","mdd_from_peak"]
MINT=re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")

def clean(v):
    if v is None: return None
    try:
        if pd.isna(v): return None
    except (TypeError,ValueError): pass
    if hasattr(v,"item"):
        try: v=v.item()
        except Exception: pass
    if isinstance(v,(int,float)) and not math.isfinite(float(v)): return None
    return v

def timestamp(v):
    v=clean(v)
    if v is None: return None
    if isinstance(v,pd.Timestamp):
        t=v; t=t.tz_localize("UTC") if t.tzinfo is None else t.tz_convert("UTC")
        return int(t.timestamp()*1000)
    if isinstance(v,str):
        t=pd.Timestamp(v); t=t.tz_localize("UTC") if t.tzinfo is None else t.tz_convert("UTC")
        return int(t.timestamp()*1000)
    n=int(v); return n if n>1_000_000_000_000 else n*1000

def send(url,token,records):
    req=urllib.request.Request(url,data=json.dumps({"records":records},separators=(",",":"),allow_nan=False).encode(),headers={"Authorization":"Bearer "+token,"Content-Type":"application/json","Accept":"application/json","User-Agent":"POKOBOT-research-import/2.0"},method="POST")
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req,timeout=45) as r: out=json.loads(r.read())
            if not out.get("ok"): raise RuntimeError("Worker rejected batch: "+str(out.get("error","unknown")))
            return out
        except urllib.error.HTTPError as e:
            detail=e.read().decode("utf-8","replace")[:400]
            if (e.code==429 or e.code>=500) and attempt<5:
                delay=min(60,2**(attempt+1)); print(f"HTTP {e.code}; retrying in {delay}s",flush=True); time.sleep(delay); continue
            raise RuntimeError(f"Worker import HTTP {e.code}: {detail}") from e
        except urllib.error.URLError:
            if attempt==5: raise
            time.sleep(min(60,2**(attempt+1)))
    raise RuntimeError("Retry limit reached")

def main():
    base=os.environ.get("POKOBOT_WORKER_URL","").strip().rstrip("/")
    token=os.environ.get("HISTORY_IMPORT_TOKEN","").strip()
    if not base.startswith("https://") or not token: raise SystemExit("Set POKOBOT_WORKER_URL and HISTORY_IMPORT_TOKEN.")
    start_raw=os.getenv("START_ROW","0").strip(); limit=int(os.getenv("MAX_RECORDS","25000"))
    if not 1<=limit<=25000: raise SystemExit("MAX_RECORDS must be 1..25000 to respect D1 Free daily write limits.")
    if start_raw.lower()=="auto":
        status_req=urllib.request.Request(base+"/api/history/status",headers={"Authorization":"Bearer "+token,"Accept":"application/json","User-Agent":"POKOBOT-research-import/2.0"})
        with urllib.request.urlopen(status_req,timeout=45) as response:
            status=json.loads(response.read().decode("utf-8"))
        if status.get("ok") is not True: raise SystemExit("Worker research status check failed: "+str(status.get("error","unknown error")))
        imported=int(status.get("count",0)); target=int(status.get("targetRows",44460))
        if imported>=target:
            print(json.dumps({"dataset":"solana-memecoin-dataset","alreadyComplete":True,"imported":imported,"targetRows":target}),flush=True)
            return
        start=imported
        print(f"Resume from Worker D1 count {imported:,} of {target:,} research samples.",flush=True)
    else:
        start=max(0,int(start_raw))
    print("Downloading pinned MIT dataset "+COMMIT,flush=True)
    req=urllib.request.Request(SOURCE,headers={"User-Agent":"POKOBOT-research-import/2.0"})
    with urllib.request.urlopen(req,timeout=120) as r, tempfile.NamedTemporaryFile(suffix=".parquet") as f:
        f.write(r.read()); f.flush(); frame=pd.read_parquet(f.name)
    required={"sample_id","token_address","captured_at",*FEATURES,*LABELS}
    missing=sorted(required-set(frame.columns))
    if missing: raise SystemExit("Dataset schema missing: "+", ".join(missing))
    end=min(len(frame),start+limit); batch=[]; processed=inserted=invalid=0
    for row in frame.iloc[start:end].to_dict(orient="records"):
        mint=str(clean(row.get("token_address")) or "").strip(); sid=str(clean(row.get("sample_id")) or "").strip(); captured=timestamp(row.get("captured_at"))
        if not MINT.fullmatch(mint) or not sid or not captured: invalid+=1; continue
        features={k:clean(row.get(k)) for k in FEATURES}; labels={k:clean(row.get(k)) for k in LABELS}
        batch.append({"dataset":"solana-memecoin-dataset","datasetVersion":"2026-06-30","sampleId":sid,"mint":mint,"capturedAt":captured,"features":features,"labels":labels})
        if len(batch)==25:
            out=send(base+"/api/history/import",token,batch); processed+=int(out.get("processed",len(batch))); inserted+=int(out.get("inserted",0)); batch=[]
            if processed and processed%500<25: print(f"Processed {processed}; inserted {inserted}",flush=True)
    if batch:
        out=send(base+"/api/history/import",token,batch); processed+=int(out.get("processed",len(batch))); inserted+=int(out.get("inserted",0))
    print(json.dumps({"dataset":"solana-memecoin-dataset","commit":COMMIT,"sourceRows":len(frame),"windowStart":start,"windowEndExclusive":end,"processed":processed,"inserted":inserted,"invalidSkipped":invalid,"license":"MIT"}),flush=True)

if __name__=="__main__": main()
