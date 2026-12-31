import { chromium } from "playwright";
import { spawn } from "node:child_process";

const target = process.env.POKOBOT_BASE_URL || "http://127.0.0.1:4173/";
const local = ["127.0.0.1","localhost"].includes(new URL(target).hostname);
const server = local ? spawn("python3", ["-m","http.server","4173","--bind","127.0.0.1"], {stdio:"ignore"}) : null;
const pumpDataKey = process.env.PUMPDATA_API_KEY || "";
const pumpDataBase = "https://pumpdata.fun";
const pumpDataHeaders = { Accept: "application/json", ...(pumpDataKey ? { "x-api-key": pumpDataKey } : {}) };
const failures = [];
let browser;
try {
  if (server) await new Promise(resolve => setTimeout(resolve, 800));

  // Verify PumpData itself, not a previously deployed Worker or browser fixture.
  const healthResponse = await fetch("https://pumpdata.fun/status.json", {headers:pumpDataHeaders,signal:AbortSignal.timeout(12000)});
  const health = await healthResponse.json().catch(()=>null);
  if (!healthResponse.ok || !health || typeof health.overall !== "string") throw new Error("PumpData status endpoint failed: HTTP " + healthResponse.status + " " + JSON.stringify(health));
  console.log("PumpData auth mode:", pumpDataKey ? "free-key (no daily cap)" : "keyless (300 calls/day)");
  console.log("Live PumpData source status:", JSON.stringify({overall:health.overall,components:(health.components||[]).map(item=>({name:item.name,level:item.level,as_of:item.as_of}))}));

  const since = Math.floor(Date.now()/1000)-600;
  const [launchResponse, eventResponse, trendResponse] = await Promise.all([
    fetch(pumpDataBase + "/launches/since.json?t=" + since + "&price=1&limit=500", {headers:pumpDataHeaders,signal:AbortSignal.timeout(15000)}),
    fetch(pumpDataBase + "/events/since.json?since=" + since + "&kinds=create,graduation,migration,dev_sell&limit=2000", {headers:pumpDataHeaders,signal:AbortSignal.timeout(15000)}),
    fetch(pumpDataBase + "/trending.json?window=6h", {headers:pumpDataHeaders,signal:AbortSignal.timeout(15000)})
  ]);
  const launchBody = await launchResponse.json().catch(()=>null);
  const eventBody = await eventResponse.json().catch(()=>null);
  const trendBody = await trendResponse.json().catch(()=>null);
  if (!launchResponse.ok || !Array.isArray(launchBody?.columns) || !Array.isArray(launchBody?.launches) || !Number.isFinite(Number(launchBody?.next_since))) {
    throw new Error("Live PumpData launch endpoint failed: HTTP " + launchResponse.status + " " + JSON.stringify(launchBody).slice(0,500));
  }
  if (!eventResponse.ok || !Array.isArray(eventBody?.events) || !Number.isFinite(Number(eventBody?.next_since))) {
    throw new Error("Live PumpData event endpoint failed: HTTP " + eventResponse.status + " " + JSON.stringify(eventBody).slice(0,500));
  }
  if (!trendResponse.ok || !trendBody || (!Array.isArray(trendBody?.new) && !Array.isArray(trendBody?.hot))) {
    throw new Error("Live PumpData trending endpoint failed: HTTP " + trendResponse.status + " " + JSON.stringify(trendBody).slice(0,500));
  }
  const columnIndex = Object.fromEntries(launchBody.columns.map((column,index)=>[column,index]));
  const launchMint = launchBody.launches.map(row => Array.isArray(row) ? row[columnIndex.mint] : row?.mint).find(value => typeof value === "string" && value.length >= 32);
  const namedCreateEvents = eventBody.events.filter(event => event?.kind === "create" && typeof event.mint === "string" && event.name && event.symbol);
  const selectedEvent = namedCreateEvents.at(-1) || null;
  const mint = selectedEvent?.mint || launchMint;
  if (!mint) throw new Error("PumpData returned no real mint in the current launch/event window.");
  if (!selectedEvent) throw new Error("PumpData returned no named create event; launch metadata enrichment cannot be verified.");
  // New launches can legitimately have no hourly history. Select a real mint
  // from PumpData's established trending set that actually has indexed candles.
  const chartCandidates = [...(trendBody.hot||[]),...(trendBody.new||[]),...namedCreateEvents]
    .map(row=>typeof row?.mint==="string"?row.mint:null)
    .filter((value,index,array)=>value&&array.indexOf(value)===index);
  let chartMint = null;
  let candleBody = null;
  let liveCandleRows = [];
  const candleAttempts = [];
  for (const candidate of chartCandidates.slice(0,8)) {
    const response = await fetch(pumpDataBase + "/candles/" + encodeURIComponent(candidate) + ".json?res=1h&limit=60", {headers:pumpDataHeaders,signal:AbortSignal.timeout(15000)});
    const body = await response.json().catch(()=>null);
    const rows = Array.isArray(body?.candles) ? body.candles : [];
    candleAttempts.push({mint:candidate,http:response.status,candles:rows.length});
    if (response.ok && rows.length) {
      chartMint = candidate;
      candleBody = body;
      liveCandleRows = rows;
      break;
    }
  }
  if (!chartMint) throw new Error("PumpData returned no indexed 1h candle history for the first " + Math.min(8,chartCandidates.length) + " trending/create candidates: " + JSON.stringify(candleAttempts));
  console.log("Live PumpData candle contract:",JSON.stringify({mint:chartMint,resolution:"1h",candles:liveCandleRows.length,first:liveCandleRows[0],last:liveCandleRows.at(-1),attempts:candleAttempts}));
  // Probe the deployed Worker against the same real token and pass its actual
  // RPC-backed sample into the browser; do not mock holder balances.
  const holderResponse = await fetch("https://pokobot-intel.calebpoko12.workers.dev/api/holder-profile?token_address=" + encodeURIComponent(chartMint) + "&mode=quick", {signal:AbortSignal.timeout(30000)});
  const holderBody = await holderResponse.json().catch(()=>null);
  const liveHolders = Array.isArray(holderBody?.sample_holders) ? holderBody.sample_holders : [];
  if (!holderResponse.ok || holderBody?.success!==true || holderBody?.mode!=="quick" || !liveHolders.length) {
    throw new Error("Live Worker holder snapshot failed for selected trending mint: HTTP " + holderResponse.status + " " + JSON.stringify(holderBody).slice(0,700));
  }
  console.log("Live Solana RPC holder contract:",JSON.stringify({mint:chartMint,mode:holderBody.mode,source:holderBody.source,sampleWallets:holderBody.sample_wallet_count,rows:liveHolders.length,top10:holderBody.sample_top10_percent}));
  const holderPageResponse=await fetch("https://pokobot-intel.calebpoko12.workers.dev/api/holder-profile?token_address="+encodeURIComponent(chartMint)+"&mode=page&program=0",{signal:AbortSignal.timeout(30000)});
  const holderPageBody=await holderPageResponse.json().catch(()=>null);
  if(!holderPageResponse.ok||holderPageBody?.success!==true||!Array.isArray(holderPageBody.holders)||!Number.isSafeInteger(Number(holderPageBody.account_count))||!/^\d+$/.test(String(holderPageBody.supply_amount||""))||!Number.isInteger(holderPageBody.decimals)){
    throw new Error("Live complete-holder pagination page failed: HTTP "+holderPageResponse.status+" "+JSON.stringify(holderPageBody).slice(0,700));
  }
  console.log("Live complete-holder pagination contract:",JSON.stringify({mint:chartMint,mode:"page",rows:holderPageBody.holders.length,accountCount:holderPageBody.account_count,done:holderPageBody.done,hasNextCursor:!!holderPageBody.next_cursor,programIndex:holderPageBody.program_index,supplyDecimals:holderPageBody.decimals}));
  const expectedOwnerSet=new Set(holderPageBody.holders.map(holder=>holder.owner));
  const expectedTokenAccountSet=new Set(holderPageBody.account_keys||[]);
  if(holderPageBody.next_cursor){
    const seen=new Set([holderPageBody.next_cursor]);let cursor=holderPageBody.next_cursor;
    for(let pageNumber=2;pageNumber<=8&&cursor;pageNumber++){
      const nextUrl="https://pokobot-intel.calebpoko12.workers.dev/api/holders-v2/"+encodeURIComponent(cursor)+"?token_address="+encodeURIComponent(chartMint)+"&mode=page&program="+holderPageBody.program_index+"&page="+pageNumber;
      const nextResponse=await fetch(nextUrl,{signal:AbortSignal.timeout(30000),cache:"no-store"});
      const nextBody=await nextResponse.json().catch(()=>null);
      const nextCursor=nextBody?.next_cursor||null,repeated=!!nextCursor&&seen.has(nextCursor);
      for(const holder of nextBody?.holders||[])if(holder?.owner)expectedOwnerSet.add(holder.owner);
      for(const key of nextBody?.account_keys||[])expectedTokenAccountSet.add(key);
      console.log("Live holder cursor page:",JSON.stringify({page:pageNumber,http:nextResponse.status,rows:nextBody?.holders?.length,accountCount:nextBody?.account_count,cursorUsed:nextBody?.cursor_used,cursorRepeated:nextBody?.cursor_repeated,cycleDetected:repeated,inputPrefix:cursor.slice(0,8),outputPrefix:nextCursor?.slice(0,8)||null,done:nextBody?.done,error:nextBody?.detail||nextBody?.error||null}));
      if(!nextResponse.ok||!nextBody?.success||Number(nextBody.account_count)===0||!nextCursor||repeated)break;
      seen.add(nextCursor);cursor=nextCursor;
    }
  }
  const auditResponse=await fetch("https://pokobot-intel.calebpoko12.workers.dev/api/free/pumpdata/check?mint="+encodeURIComponent(chartMint),{signal:AbortSignal.timeout(20000)});
  const auditBody=await auditResponse.json().catch(()=>null);
  if(!auditResponse.ok||auditBody?.ok!==true||auditBody?.provider!=="PumpData"||!auditBody?.data||typeof auditBody.data!=="object"||!Object.keys(auditBody.data).length){
    throw new Error("Live PumpData pre-buy audit contract failed: HTTP "+auditResponse.status+" "+JSON.stringify(auditBody).slice(0,900));
  }
  console.log("Live PumpData pre-buy audit contract:",JSON.stringify({mint:chartMint,provider:auditBody.provider,fields:Object.keys(auditBody.data),hasBundle:!!(auditBody.data.bundle_at_creation||auditBody.data.bundle),hasDeployer:!!(auditBody.data.deployer||auditBody.data.creator)}));
  const scalarFields=value=>value&&typeof value==="object"&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).filter(([key,val])=>val==null||["string","number","boolean"].includes(typeof val)).slice(0,80)):value;
  console.log("PumpData nested audit evidence:",JSON.stringify({answer:scalarFields(auditBody.data.answer),launch:scalarFields(auditBody.data.launch),now:scalarFields(auditBody.data.now),live:scalarFields(auditBody.data.live),holders:scalarFields(auditBody.data.holders),buy:scalarFields(auditBody.data.buy),holdersFunding:scalarFields(auditBody.data.holders_funding),activity:scalarFields(auditBody.data.activity),flags:auditBody.data.flags}));

  console.log("Live PumpData feed contract:",JSON.stringify({
    launches:launchBody.launches.length,events:eventBody.events.length,namedCreateEvents:namedCreateEvents.length,
    trendingNew:(trendBody.new||[]).length,trendingHot:(trendBody.hot||[]).length,selectedMint:mint,
    selectedLaunchColumnNames:launchBody.columns,selectedEvent
  }));
  browser = await chromium.launch({headless:true});
  const page = await browser.newPage({viewport:{width:390,height:844}});
  const now = Math.floor(Date.now()/1000);
  const candleRowsFor = seconds => Array.from({length:60},(_,i)=>{
    const base=0.000004 + i*0.00000002;
    return [(now-((59-i)*seconds))*1000,base,base*1.08,base*0.96,base*1.03,12+i,0.02+i*0.001];
  });
  const requested = [];
  const openedSockets = [];
  page.on("websocket", socket => openedSockets.push(socket.url()));
  page.on("pageerror", error => failures.push(error.stack || error.message));

  page.on("requestfailed", request => failures.push(request.url() + " · " + (request.failure()?.errorText || "failed")));
  await page.route("**/api/free/pumpdata/**", async route => {
    const url = new URL(route.request().url());
    requested.push(url.pathname + url.search);
    let data = {};
    if (url.pathname.endsWith("/launches")) data = launchBody;
    else if (url.pathname.endsWith("/events")) data = eventBody;
    else if (url.pathname.endsWith("/trending")) data = trendBody;
    else if (url.pathname.endsWith("/price")) {
      const response = await fetch(pumpDataBase + "/price.json?mints=" + encodeURIComponent(url.searchParams.get("mints")||""), {headers:pumpDataHeaders,signal:AbortSignal.timeout(12000)});
      data = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error("Live PumpData price lookup failed: HTTP " + response.status);
    }
    else if (url.pathname.endsWith("/candles")) data = url.searchParams.get("res")==="1h" && url.searchParams.get("mint")===chartMint ? candleBody : (url.searchParams.get("res")==="1s" ? {candles:candleRowsFor(1)} : {candles:[]});
    else if (url.pathname.endsWith("/check")) { await route.continue(); return; }
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({ok:true,provider:"PumpData",data})});
  });
  await page.route("**/api/holder-profile**", route => {
    const url=new URL(route.request().url());
    const body=url.searchParams.get("mode")==="page"?holderPageBody:holderBody;
    return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(body)});
  });
  await page.route("**/api/coin-brief**", route => route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({ok:false,error:"QA fixture: AI disabled"})}));
  await page.goto(target,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.querySelector("#coinRows .coin-row"),null,{timeout:25000});
  const feedText=await page.locator("#coinRows").innerText();
  const rowCount=await page.locator("#coinRows .coin-row").count();
  if (!rowCount || feedText.includes("POKOBOT QA Coin")) throw new Error("Real PumpData launches did not populate the New Pairs feed.");
  const legacyAuditPanels=await page.locator("#coinRows .coin-audit").count();
  if(legacyAuditPanels)throw new Error("New Pairs still renders the legacy expandable audit instead of inline Pump.fun metrics: "+legacyAuditPanels);
  const inlineSignalRows=await page.locator("#coinRows .coin-row .coin-extra").count();
  const inlineSignalSamples=(await page.locator("#coinRows .coin-row .coin-extra").allInnerTexts()).slice(0,5);
  console.log("PumpData inline audit coverage:",JSON.stringify({rows:rowCount,rowsWithVerifiedSignals:inlineSignalRows,samples:inlineSignalSamples}));
  const selectedEventVisible=await page.locator('#coinRows [data-coin-mint="'+selectedEvent.mint+'"]').count()>0;
  if(selectedEventVisible&&!feedText.includes(selectedEvent.symbol)&&!feedText.includes(selectedEvent.name))console.warn("PumpData event metadata not visible in this feed sample:",JSON.stringify({mint:selectedEvent.mint,name:selectedEvent.name,symbol:selectedEvent.symbol}));
  const title=await page.title();
  console.log("Real PumpData browser feed rendered:",JSON.stringify({title,rowCount,selectedMint:mint,feed:feedText.slice(0,500),requests:requested.slice(0,8)}));

  // Discover is a separate screen, not a feed filter on the New Pairs screen.
  // Activate its bottom-nav route before looking for #trendingRows.
  await page.locator('[data-screen="trending"]:visible').first().click();
  // Resolve the exact live candle-backed mint in the rendered Discover list.
  await page.waitForFunction(mint=>document.querySelector('#trendingRows [data-coin-mint="'+mint+'"]'),chartMint,{timeout:15000});
  await page.locator('#trendingRows [data-coin-mint="'+chartMint+'"] .coin-name').click();
  await page.waitForFunction(()=>document.querySelector("#detailScreen")?.classList.contains("active"),null,{timeout:10000}).catch(async error=>{
    const state=await page.evaluate(()=>({screen:document.querySelector("#detailScreen")?.className,activeScreen:document.querySelector(".screen.active")?.id,selectedTitle:document.querySelector("#detailTitle")?.textContent,rows:document.querySelectorAll("#coinRows [data-coin-mint]").length}));
    throw new Error("Trending token did not open its coin page: "+JSON.stringify({chartMint,state,error:String(error)}));
  });
  for (const tab of ["Holders","About","Intel","Pairs"]) {
    await page.locator('[data-detail-tab="'+tab+'"]').click();
    if (!(await page.locator('[data-detail-tab="'+tab+'"]').evaluate(node=>node.classList.contains("active")))) throw new Error("Detail tab failed to activate: "+tab);
  }
  await page.locator('[data-detail-tab="About"]').click();
  await page.waitForFunction(()=>{const cards=[...document.querySelectorAll('[data-detail-panel="About"] .audit-metric')];return cards.length===6&&cards.every(card=>card.querySelector("small")?.textContent.trim())},null,{timeout:10000});
  const aboutAudit=await page.evaluate(()=>({cards:document.querySelectorAll('[data-detail-panel="About"] .audit-metric').length,labels:[...document.querySelectorAll('[data-detail-panel="About"] .audit-metric > span')].map(node=>node.textContent.trim()),values:[...document.querySelectorAll('[data-detail-panel="About"] .audit-metric > b')].map(node=>node.textContent.trim()),sources:[...document.querySelectorAll('[data-detail-panel="About"] .audit-metric > small')].map(node=>node.textContent.trim()),bubblemap:!!document.querySelector('[data-detail-panel="About"] [data-about-holders]')}));
  if(aboutAudit.cards!==6||aboutAudit.sources.length!==6||!aboutAudit.bubblemap)throw new Error("Pump.fun About audit layout or metric provenance is incomplete: "+JSON.stringify(aboutAudit));
  console.log("Pump.fun reference audit layout verified:",JSON.stringify(aboutAudit));
  await page.locator('[data-detail-tab="Intel"]').click();
  await page.waitForFunction(()=>{const node=document.querySelector('[data-detail-panel="Intel"] .research-cohort');return !!node&&!node.textContent.includes('Checking imported historical snapshots')},null,{timeout:15000});
  const researchCohortText=await page.locator('[data-detail-panel="Intel"] .research-cohort').innerText();
  if(/(?:^|\\n)\\s*UNAVAILABLE\\s*(?:\\n|$)|Historical archive unavailable:|database binding is not configured/i.test(researchCohortText))throw new Error("Imported research cohort endpoint is unavailable: "+researchCohortText);
  if(!/MATCHED COHORT|SMALL COHORT|NEEDS MORE LIVE METRICS|NO MATCHING SAMPLES/i.test(researchCohortText))throw new Error("Historical research cohort did not resolve to a recognised state: "+researchCohortText);
  console.log("Historical research cohort lookup rendered:",JSON.stringify(researchCohortText.slice(0,500)));
  // A completed first page legitimately has no next_cursor. Probe continuation only
  // when the live RPC response actually supplies one; never dereference null.
  if(typeof holderPageBody.next_cursor==="string"&&holderPageBody.next_cursor.length){
    const browserCursorProbe=await page.evaluate(async({mint,program,cursor})=>{
      const url=new URL("https://pokobot-intel.calebpoko12.workers.dev/api/holders-v2/"+encodeURIComponent(cursor));
      url.searchParams.set("token_address",mint);url.searchParams.set("mode","page");url.searchParams.set("program",String(program));url.searchParams.set("page","browser-probe");
      const response=await fetch(url.toString(),{cache:"no-store",signal:AbortSignal.timeout(15000)});
      const raw=await response.text();let body=null;try{body=JSON.parse(raw)}catch{}
      return {http:response.status,responseUrl:response.url,contentType:response.headers.get("content-type"),rawPrefix:raw.slice(0,220),program:body?.program_index,cursorUsed:body?.cursor_used,cursorRepeated:body?.cursor_repeated,accountCount:body?.account_count,inputPrefix:cursor.slice(0,8),outputPrefix:body?.next_cursor?.slice(0,8)||null,error:body?.detail||body?.error||null};
    },{mint:chartMint,program:holderPageBody.program_index,cursor:holderPageBody.next_cursor});
    console.log("Browser-context holder cursor probe:",JSON.stringify(browserCursorProbe));
    if(browserCursorProbe.http!==200||browserCursorProbe.cursorRepeated)throw new Error("Live holder cursor continuation failed: "+JSON.stringify(browserCursorProbe));
  }else{
    console.log("Browser-context holder cursor probe skipped: first page reports terminal pagination",JSON.stringify({done:holderPageBody.done,rows:holderPageBody.holders.length,accountCount:holderPageBody.account_count}));
  }
  await page.locator('[data-detail-tab="Holders"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-detail-panel="Holders"] .holder-source')?.textContent.includes("ON-CHAIN"),null,{timeout:30000}).catch(async error=>{
    const holderPanel=page.locator('[data-detail-panel="Holders"]');
    const state=await holderPanel.innerText().catch(()=> "");
    const pageDebug=await holderPanel.getAttribute("data-holder-last-page").catch(()=>null);
    throw new Error("Complete Solana holder scan did not finish rendering: "+JSON.stringify({state,pageDebug,expectedRows:holderPageBody.holders.length,error:String(error)}));
  });
  const holderRows=await page.locator('[data-detail-panel="Holders"] .holder-list li').count();
  const expectedFullWallets=expectedOwnerSet.size,firstPageWallets=new Set(holderPageBody.holders.map(holder=>holder.owner)).size,holderCountDelta=Math.abs(holderRows-expectedFullWallets),liveDriftTolerance=5;
  if(holderRows<=firstPageWallets||holderCountDelta>liveDriftTolerance)throw new Error("Complete holder UI row count did not match the multi-page live RPC owner set: "+JSON.stringify({holderRows,firstPageWallets,expectedFullWallets,holderCountDelta,liveDriftTolerance,tokenAccounts:expectedTokenAccountSet.size}));
  console.log("Live complete holder list rendered:",JSON.stringify({mint:chartMint,rows:holderRows,firstPageWallets,expectedFullWallets,liveDriftTolerance,tokenAccounts:expectedTokenAccountSet.size,source:"Solana RPC · paginated"}));
  const oneHourRequest = page.waitForRequest(request => request.url().includes("/candles") && request.url().includes("res=1h") && request.url().includes(encodeURIComponent(chartMint)), {timeout:10000});
  await page.locator('[data-range="1h"]').click();
  await oneHourRequest;
  await page.waitForFunction(()=>document.querySelector(".chart-placeholder .chart-readout")?.textContent.includes("1h · PumpData"),null,{timeout:15000}).catch(async error=>{
    const state=await page.evaluate(()=>({detail:document.querySelector("#detailScreen")?.className,range:document.querySelector('[data-range].active')?.dataset.range,chart:document.querySelector(".chart-placeholder")?.innerText||"",selectedTitle:document.querySelector("#detailTitle")?.textContent}));
    throw new Error("PumpData chart did not render: "+JSON.stringify({state,requests:requested,failures,error:String(error)}));
  });
  const chart=await page.locator(".chart-placeholder").first().evaluate(node=>{
    const svg=node.querySelector("svg");
    const bodies=[...(svg?.querySelectorAll("rect")||[])].filter(rect=>rect.getAttribute("opacity")!==".4").map(rect=>({x:Number(rect.getAttribute("x")),width:Number(rect.getAttribute("width"))})).filter(rect=>rect.width>0&&rect.width<30).sort((a,b)=>a.x-b.x);
    const xs=bodies.map(rect=>rect.x);
    const gaps=xs.slice(1).map((x,i)=>x-(xs[i]+bodies[i].width));
    const step=xs.length>1?xs.slice(1).reduce((sum,x,i)=>sum+x-xs[i],0)/(xs.length-1):0;
    return {hasSvg:!!svg,readout:node.querySelector(".chart-readout")?.textContent||"",candleBodies:bodies.length,meanSlotWidth:step,meanGap:gaps.length?gaps.reduce((a,b)=>a+b,0)/gaps.length:0,largestGap:gaps.length?Math.max(...gaps):0,meanBodyWidth:bodies.length?bodies.reduce((sum,rect)=>sum+rect.width,0)/bodies.length:0};
  });
  if (!chart.hasSvg || !chart.readout.includes("1h · PumpData") || !/candles/.test(chart.readout)) throw new Error("PumpData 1h chart did not render at the requested range: "+JSON.stringify({chart,requests:requested,failures}));
  if (chart.candleBodies<10 || chart.meanGap>chart.meanSlotWidth*0.04 || chart.largestGap>chart.meanSlotWidth*0.06 || chart.meanBodyWidth<chart.meanSlotWidth*0.94) throw new Error("Candlestick bodies are visibly separated instead of filling their time slots: "+JSON.stringify(chart));
  const oneSecondRequestPromise = page.waitForRequest(request => request.url().includes("/candles") && request.url().includes("res=1s"), {timeout:10000});
  await page.locator('[data-range="1s"]').click();
  const oneSecondRequest = await oneSecondRequestPromise;
  await page.waitForFunction(()=>document.querySelector(".chart-placeholder .chart-readout")?.textContent.includes("1s · PumpData"),null,{timeout:15000});
  const gestureCheck=await page.evaluate(()=>{
    const getSvg=()=>document.querySelector(".token-chart .chart-placeholder svg");
    const initial=getSvg();
    if(!initial) return {ok:false,reason:"chart SVG missing"};
    const rect=initial.getBoundingClientRect(),y=rect.top+rect.height*.5,x1=rect.left+rect.width*.35,x2=rect.left+rect.width*.65;
    const count=()=>[...(getSvg()?.querySelectorAll("rect")||[])].filter(node=>node.getAttribute("opacity")!==".4"&&Number(node.getAttribute("width"))>0&&Number(node.getAttribute("width"))<30).length;
    const pointer=(type,id,x)=>new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:"touch",clientX:x,clientY:y});
    const before=count();
    initial.dispatchEvent(pointer("pointerdown",101,x1));
    getSvg().dispatchEvent(pointer("pointerdown",102,x2));
    document.dispatchEvent(pointer("pointermove",102,x2+55));
    const afterPinch=count();
    document.dispatchEvent(pointer("pointerup",102,x2+55));
    const beforePan=getSvg()?.innerHTML||"";
    document.dispatchEvent(pointer("pointermove",101,x1-45));
    const afterPan=getSvg()?.innerHTML||"";
    document.dispatchEvent(pointer("pointerup",101,x1-45));
    return {ok:afterPinch>0&&afterPinch<before&&afterPan!==beforePan,before,afterPinch,panChanged:afterPan!==beforePan};
  });
  if(!gestureCheck.ok)throw new Error("Chart pinch zoom or one-finger pan failed after pinch handoff: "+JSON.stringify(gestureCheck));
  console.log("Chart touch gesture regression verified:",JSON.stringify(gestureCheck));
  if (openedSockets.length) throw new Error("HTTP-only build unexpectedly opened a WebSocket: "+JSON.stringify(openedSockets));
  console.log("PumpData chart and HTTP-only transport verified:",JSON.stringify({chart,oneSecondRequest:oneSecondRequest.url(),websockets:openedSockets}));

  await page.setViewportSize({width:1440,height:900});
  const desktop=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,detail:document.body.classList.contains("token-open")}));
  if (desktop.width>desktop.viewport+2 || !desktop.detail) throw new Error("Desktop layout failed: "+JSON.stringify(desktop));
  await page.setViewportSize({width:844,height:390});
  const landscape=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,detail:document.body.classList.contains("token-open")}));
  if (landscape.width>landscape.viewport+2 || !landscape.detail) throw new Error("Landscape layout failed: "+JSON.stringify(landscape));
  if (failures.some(message=>!message.includes("net::ERR_ABORTED"))) throw new Error("Browser runtime/network failures: "+JSON.stringify(failures.slice(-12)));
  console.log("POKOBOT HTTP-only PumpData browser smoke: PASS",JSON.stringify({desktop,landscape,requests:requested.length}));
} finally {
  if (browser) await browser.close();
  if (server) server.kill("SIGTERM");
}
