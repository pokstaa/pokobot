import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const root = process.cwd();
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json','.json':'application/json','.svg':'image/svg+xml'};
const server = createServer((req,res)=>{
  const pathname = decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const file = resolve(root, '.' + pathname);
  if (!file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  if (!existsSync(file)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream','cache-control':'no-store'});
  res.end(readFileSync(file));
});
await new Promise(resolve=>server.listen(4173,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  await page.route('https://dexscreener.com/**',route=>route.abort());
  await page.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({status:200,contentType:'application/javascript',body:"window.LightweightCharts={CandlestickSeries:{},createChart:function(el){const node=document.createElement('div');node.className='mock-chart-surface';node.style.cssText='width:100%;height:280px;min-height:220px';el.appendChild(node);return{addSeries:function(){return{setData:function(data){window.__chartCandles=data},update:function(){}}},timeScale:function(){return{fitContent:function(){},getVisibleLogicalRange:function(){return null},setVisibleLogicalRange:function(){},scrollToRealTime:function(){}}},applyOptions:function(){},remove:function(){node.remove()}}}};"}));
  await page.route('https://unpkg.com/@solana/web3.js@1.99.0/lib/index.iife.min.js',route=>route.fulfill({status:200,contentType:'application/javascript',body:`window.solanaWeb3={LAMPORTS_PER_SOL:1000000000,Connection:class{async getBalance(){return 5000000000}async getLatestBlockhash(){return{blockhash:'TESTBLOCK',lastValidBlockHeight:100}}async confirmTransaction(){return{value:{err:null}}}},PublicKey:class{constructor(v){if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v))throw Error('Invalid public key');this.v=v}toString(){return this.v}toBase58(){return this.v}equals(x){return x.v===this.v}},Transaction:class{constructor(x){Object.assign(this,x)}add(x){this.instruction=x;return this}},SystemProgram:{transfer:x=>x},VersionedTransaction:{deserialize:()=>({serialize:()=>new Uint8Array([1,2,3])})}};`}));
  await page.route('https://images.test/**',route=>route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/9ZsAAAAASUVORK5CYII=','base64')}));
  const errors = [];
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  await page.addInitScript(() => {
    class MockWebSocket {
      static OPEN=1; static CONNECTING=0; static CLOSING=2; static CLOSED=3;
      constructor(url){this.url=url;this.readyState=0;setTimeout(()=>{this.readyState=1;this.onopen?.()},0)}
      send(raw){
        let msg; try{msg=JSON.parse(raw)}catch{return}
        if(msg.method==='subscribeNewToken') setTimeout(()=>this.onmessage?.({data:JSON.stringify({txType:'create',mint:'So11111111111111111111111111111111111111112',name:'SOL SCOUT TEST TOKEN',symbol:'SST',uri:'https://metadata.test/token.json',traderPublicKey:'11111111111111111111111111111111'})}),5);
        if(msg.method==='subscribeTokenTrade') setTimeout(()=>this.onmessage?.({data:JSON.stringify({txType:'buy',mint:msg.keys[0],traderPublicKey:'11111111111111111111111111111111',tokenAmount:25,solAmount:1.25,signature:'TESTBUY123'})}),5);
      }
      close(){this.readyState=3;this.onclose?.()}
    }
    window.WebSocket=MockWebSocket;
    window.phantom={solana:{isPhantom:true,publicKey:null,connect:async()=>({publicKey:{toString:()=> '11111111111111111111111111111111'}}),disconnect:async()=>{},signAndSendTransaction:async()=>({signature:'TESTTRANSFERSIG'}),signTransaction:async tx=>tx}};
    window.fetch=async (url,options={})=>{
      const u=String(url);
      if(u.includes('metadata.test/token.json')) return new Response(JSON.stringify({image:'https://images.test/sol-scout.png',description:'An AI agent research token with autonomous data tools and on-chain analytics.'}),{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('metadata.test/token.json')) return new Response(JSON.stringify({image:'https://images.test/sol-scout.png',description:'An AI agent research token with autonomous data tools and on-chain analytics.'}),{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('intel.test/api/x-intel')) return new Response(JSON.stringify({ok:true,posts:[{id:'123',text:'SOL SCOUT TEST TOKEN has shipped an AI agent research dashboard.',created_at:new Date().toISOString(),author:{name:'Test Researcher',username:'test_researcher',verified:true,followers_count:1200},metrics:{like_count:12,retweet_count:3,reply_count:2},url:'https://x.com/test_researcher/status/123'}],count:1,searchWindow:'last 7 days',projectPosts:[{id:'123'}],ai:{available:true,grade:'HOT',gradeReason:'One retrieved public post describes an AI agent research dashboard; the sample is too small for a strong attention grade.',riskLevel:'MEDIUM',riskReason:'Small sample size; no independent creator history was verified.',narrative:'AI agent tooling',summary:'Public posts describe an AI research dashboard. This is a small sample, not proof of product quality.',momentum:'mixed · low sample',risks:['Small sample size'],evidence:['One retrieved post describes a dashboard']}}),{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('intel.test/api/pump-callouts')) return new Response(JSON.stringify({ok:true,configured:true,mint:'So11111111111111111111111111111111111111112',data:{callouts:[{calloutId:'CALLOUT123',coinMint:'So11111111111111111111111111111111111111112',createdAt:Date.now(),multiple:2.4,tailBuyers:4,tailVolumeUsd:150,paidV1Usd:2,paidV2Usd:null,author:{userName:'testcaller',userId:'test-caller-id'}}]}}),{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('/ohlcv/')) {window.__ohlcvRequestUrl=u;return new Response(JSON.stringify({data:{attributes:{ohlcv_list:[[Math.floor(Date.now()/1000)-120,0.000009,0.000012,0.000008,0.000011,1200],[Math.floor(Date.now()/1000)-60,0.000011,0.000013,0.000010,0.000012,1800]]}}}),{status:200,headers:{'content-type':'application/json'}})}
      if(u.includes('geckoterminal.com')) return new Response(JSON.stringify({data:[],included:[]}),{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('token-pairs/v1/solana/')) {const mint=decodeURIComponent(u.split('/').pop());return new Response(JSON.stringify([{pairAddress:'TESTPAIR123',dexId:'raydium',baseToken:{address:mint,name:'SOL SCOUT TEST TOKEN',symbol:'SST'},priceUsd:'0.00001',liquidity:{usd:25000}}]),{status:200,headers:{'content-type':'application/json'}})}
      if(u.includes('dexscreener.com')) return new Response('[]',{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('api.jup.ag/swap/v2/order')) return new Response(JSON.stringify({transaction:'AQID',requestId:'TESTORDER',lastValidBlockHeight:'100',inAmount:'50000000',outAmount:'250000000',priceImpactPct:'0.8',router:'metis',routePlan:[{swapInfo:{label:'Raydium'}}]}),{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('api.jup.ag/swap/v2/execute')) return new Response(JSON.stringify({status:'Success',signature:'TESTSWAPSIG'}),{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('api.jup.ag/tokens/v2/search')) {const mint=new URL(u).searchParams.get('query');return new Response(JSON.stringify([{id:mint,name:'SOL SCOUT TEST TOKEN',symbol:'SST',decimals:6,isVerified:false,organicScore:72,organicScoreLabel:'high',audit:{mintAuthorityDisabled:true,freezeAuthorityDisabled:true,topHoldersPercentage:12.5},holderCount:1000,liquidity:50000,mcap:100000}]),{status:200,headers:{'content-type':'application/json'}})}
      if(u.includes('api.mainnet-beta.solana.com')) {const body=options.body?JSON.parse(options.body):{};let result='ok';if(body.method==='getAccountInfo')result={value:{owner:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',data:[btoa('\\0'.repeat(82)),'base64']}};if(body.method==='getTokenSupply')result={value:{amount:'1000000000',decimals:6,uiAmount:1000,uiAmountString:'1000'}};if(body.method==='getTokenLargestAccounts')result={value:[{address:'TokenAccount111111111111111111111111111111',amount:'100000000',uiAmount:100}]};if(body.method==='getMultipleAccounts')result={value:[{data:{parsed:{info:{owner:'11111111111111111111111111111111'}}}}]};return new Response(JSON.stringify({jsonrpc:'2.0',id:1,result}),{status:200,headers:{'content-type':'application/json'}})}
      return new Response('{}',{status:200,headers:{'content-type':'application/json'}});
    };
  });
  await page.goto('http://127.0.0.1:4173/index.html',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('h1');
  assert.equal(await page.locator('.brand-product h1').innerText(),'POKO.BOT');
  assert.ok(await page.locator('.brand-owner').innerText()==='POKO','Header brand should read POKO / SOL SCOUT');
  assert.ok(await page.locator('.hero').isVisible(),'Hero should be visible, not hidden by a legacy CSS override');
  assert.ok(await page.locator('#wallet-desk').count()===1,'Poko Bot wallet desk must be present');
  const desktopShell=await page.locator('.layout').evaluate(el=>({width:el.getBoundingClientRect().width,section:el.querySelector(':scope > section')?.getBoundingClientRect().width,layoutHeight:el.getBoundingClientRect().height,sectionHeight:el.querySelector(':scope > section')?.getBoundingClientRect().height,panelHeight:el.querySelector(':scope > section > .panel')?.getBoundingClientRect().height,feed:el.querySelector('.pump-feed-grid')?.getBoundingClientRect().height}));
  assert.ok(desktopShell.width-desktopShell.section<4,'Desktop feed must use the full layout width: '+JSON.stringify(desktopShell));
  assert.ok(desktopShell.feed>=120,'Desktop Pump.fun feed must have a visible scroll viewport: '+JSON.stringify(desktopShell));
  await page.waitForFunction(()=>document.querySelector('#connection')?.textContent==='Connected · events received');
  await page.locator('#dockTools').click();
  await page.locator('#walletConnect').click();
  await page.waitForFunction(()=>document.querySelector('#walletAddress')?.textContent==='111111…111111');
  assert.ok((await page.locator('#walletBalance').innerText()).includes('5.0000 SOL'),'Wallet balance should refresh after connection');
  await page.locator('#trackConnectedWallet').click();
  assert.ok((await page.locator('#wallets').innerText()).includes('Observed 0 buys / 0 sells'),'Connected wallet should be addable to tracked wallet list');
  assert.equal(await page.locator('#wallets [data-send-wallet]').count(),1,'Tracked wallet should expose a send SOL shortcut');
  await page.locator('#wallets [data-send-wallet]').click();
  assert.equal(await page.locator('#transferRecipient').inputValue(),'11111111111111111111111111111111','Send shortcut should prefill recipient');
  await page.locator('#transferRecipient').fill('22222222222222222222222222222222');
  await page.locator('#transferAmount').fill('0.01');
  page.on('dialog',dialog=>dialog.accept());
  await page.locator('#transferSol').click();
  await page.waitForFunction(()=>document.querySelector('#transferStatus')?.innerText.includes('Confirmed'));
  await page.locator('#quickBuyMint').fill('So11111111111111111111111111111111111111112');
  await page.locator('#quickBuyMint').fill('22222222222222222222222222222222');
  await page.locator('#quickBuyQuote').click();
  await page.waitForFunction(()=>document.querySelector('#quickBuyApprove')?.disabled===false);
  assert.ok((await page.locator('#riskGateResult').innerText()).includes('High-risk flags found'),'Quick buy must run the exact-mint risk gate before quote review');
  assert.ok((await page.locator('#quickBuyReview').innerText()).includes('Jupiter fee'),'Quick-buy review should include Jupiter fee information');
  await page.locator('#quickBuyApprove').click();
  await page.waitForFunction(()=>document.querySelector('#quickBuyStatus')?.innerText.includes('SWAP CONFIRMED'));
  await page.locator('#dockPairs').click();
  await page.waitForFunction(()=>document.querySelector('#tokenRows')?.innerText.includes('SOL SCOUT TEST TOKEN'));
  await page.waitForFunction(()=>document.querySelector('#tokenRows')?.innerText.includes('$SST') && document.querySelector('#tokenRows')?.innerText.includes('Pump.fun bonding curve'));
  await page.waitForFunction(()=>document.querySelector('#tokenRows img.token-avatar')?.getAttribute('src')==='https://images.test/sol-scout.png');
  assert.ok(await page.locator('#tokenRows .token-avatar').count()>=1,'Launch row should prioritize actual token artwork');
  assert.ok(await page.locator('#tokenRows .x-fast').count()>=1,'Launch rows should expose a one-tap X narrative search');
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(100);
  const mobileShell=await page.locator('.layout').evaluate(el=>({width:el.getBoundingClientRect().width,section:el.querySelector(':scope > section')?.getBoundingClientRect().width,layoutHeight:el.getBoundingClientRect().height,sectionHeight:el.querySelector(':scope > section')?.getBoundingClientRect().height,panelHeight:el.querySelector(':scope > section > .panel')?.getBoundingClientRect().height,feed:el.querySelector('.pump-feed-grid')?.getBoundingClientRect().height}));
  assert.ok(mobileShell.width-mobileShell.section<4,'Mobile feed must use the full layout width: '+JSON.stringify(mobileShell));
  assert.ok(mobileShell.feed>=160,'Mobile Pump.fun feed must have a usable scroll viewport: '+JSON.stringify(mobileShell));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=window.innerHeight+1),'Mobile app shell must not scroll as a whole');
  assert.equal(await page.locator('.pump-feed-grid').evaluate(el=>getComputedStyle(el).overflowY),'auto','New Pairs feed must own vertical scrolling on mobile');
  assert.equal(await page.locator('#tokenRows .pump-coin-card[data-mint]').first().evaluate(el=>getComputedStyle(el).display),'flex','Mobile launch cards should use readable stacked cards');
  await page.locator('[data-feed-filter="fresh"]').click();
  assert.equal(await page.locator('#tokenRows .pump-coin-card[data-mint]').count(),1,'Fresh filter should retain a just-launched token');
  await page.locator('[data-feed-filter="liquid"]').click();
  assert.equal(await page.locator('#tokenRows .pump-coin-card[data-mint]').count(),1,'Liquidity filter should use indexed pool liquidity');
  await page.locator('[data-feed-filter="all"]').click();
  await page.setViewportSize({width:1280,height:720});
  assert.ok((await page.locator('#dexQueueStatus').innerText()).includes('Pair fast lane'),'Dex pair queue status should be visible');
  await page.waitForFunction(()=>document.querySelector('#blackboxRows')?.innerText.includes('SOL SCOUT TEST TOKEN'));
  assert.equal(await page.locator('#bbCount').innerText(),'1','New launch should be recorded in the local opportunity black box');
  await page.locator('#dockTools').click();
  await page.locator('#bbRefresh').click();
  await page.waitForFunction(()=>document.querySelector('#blackboxRows')?.innerText.includes('Baseline Token price'));
  assert.ok((await page.locator('#bbStatus').innerText()).includes('Updated 1 records'),'Black box should sample the token market data');
  await page.locator('#dockPairs').click();
  const xSearchLink=page.locator('#tokenRows .x-fast').first();
  assert.ok(await xSearchLink.count()>=1,'Launch cards should expose a direct X narrative search link');
  assert.ok(await xSearchLink.getAttribute('href').then(h=>h.includes('x.com/search')),'X narrative search should open a real X search URL');
  assert.ok(await page.locator('#walletProviderSelect option').count()>=1,'Wallet provider selector should be available for external wallets');
  assert.ok(await page.locator('#refreshPairs').isVisible(), 'Manual live refresh control should be visible');
  assert.ok((await page.locator('#pairRefreshStatus').innerText()).includes('12 seconds'), 'Faster automatic refresh interval should be disclosed');
  await page.locator('#refreshPairs').click();
  await page.waitForFunction(()=>document.querySelector('#pairRefreshStatus')?.innerText.includes('Updated'));

  await page.locator('#tokenRows [data-open-mint]').first().click();
  await page.waitForSelector('#detail:not(.hidden)');
  assert.ok((await page.locator('#coinIntelDesk').innerText()).includes('COIN NARRATIVE') && (await page.locator('#coinIntelDesk').innerText()).includes('X CREATOR INVESTIGATOR'),'Token detail should show narrative and creator research panels');
  for (const id of ['pulse','feeLens','narratives','blackboxRows','wallet-desk','wallet-cluster','supply-alert','prebuy-gate','exit-reality','scenario-lab','liquidity-watch','holder-shift','break-even','risk-budget','social-scanner','source-diagnostics']) assert.ok(await page.locator('#tokenWorkspace').locator('#'+id).count()===1,'Token workspace must contain '+id);
  await page.locator('#dockTools').click();
  await page.locator('#pumpIntelEndpoint').fill('https://intel.test');
  await page.locator('#savePumpIntelEndpoint').evaluate(el=>el.click());
  await page.locator('#dockTools').click();
  await page.locator('#cmdCallouts').click();
  await page.waitForFunction(()=>document.querySelector('#calloutResult')?.innerText.includes('Official Pump.fun callouts'));
  assert.ok((await page.locator('#calloutResult').innerText()).includes('@testcaller'),'Token screen should render the official caller identity returned by the secure backend');
  assert.ok((await page.locator('#calloutResult').innerText()).includes('2.40×'),'Token screen should render reported peak multiple');
  assert.ok((await page.locator('#calloutResult').innerText()).includes('tailers 4'),'Token screen should render attributed tailer counts');
  assert.equal(await page.locator('#xWorkerUrl').count(),0,'Paid X Worker setup must stay out of the free app');
  assert.ok(await page.locator('#runXIntel').isVisible(),'On-demand X research action should be available in token detail');
  await page.locator('#runXIntel').click();
  await page.waitForFunction(()=>document.querySelector('#xIntelStatus')?.innerText.includes('Deep research complete'));
  assert.ok((await page.locator('#xIntelResult').innerText()).includes('DEEP RESEARCH · ATTENTION'),'X research should render its evidence-led attention and risk brief');
  await page.locator('#exitMint').fill('So11111111111111111111111111111111111111112');
  await page.locator('#exitSize').fill('20');
  await page.locator('#runExitCheck').click();
  await page.waitForFunction(()=>{const text=document.querySelector('#exitQuoteResult')?.innerText||'';return text.length>0&&!text.includes('Waiting for pool data')&&!text.includes('Preparing a read-only Jupiter sell-route quote')},{timeout:10000}).catch(async()=>{throw new Error('Exit quote did not resolve. Current result: '+await page.locator('#exitQuoteResult').innerText())});
  assert.ok((await page.locator('#exitQuoteResult').innerText()).includes('JUPITER ROUTE FOUND'),'Jupiter quote should resolve successfully. Actual result: '+await page.locator('#exitQuoteResult').innerText());
  assert.ok((await page.locator('#exitQuoteResult').innerText()).includes('0.250000 SOL'),'Read-only Jupiter quote output should render');
  assert.ok((await page.locator('#exitQuoteResult').innerText()).includes('Raydium'),'Quote route label should render');
  await page.locator('#dockTools').click();
  await page.locator('#jupiterCheck').click();
  await page.waitForFunction(()=>document.querySelector('#jupiterResult')?.innerText.includes('Organic Score'));
  assert.ok((await page.locator('#jupiterResult').innerText()).includes('12.50%'),'Jupiter holder concentration should render');
  assert.ok((await page.locator('#jupiterResult').innerText()).includes('NOT JUPITER VERIFIED'),'Jupiter verification status should render explicitly');
  await page.locator('[data-chart-range="minute:5"]').click();
  await page.waitForFunction(()=>window.__chartCandles?.length===2,{timeout:15000});
  await page.waitForSelector('#chartCanvas .mock-chart-surface');
  assert.ok(await page.evaluate(()=>window.__chartCandles?.length===2),'GeckoTerminal OHLCV candles should populate the TradingView chart');
  assert.ok(await page.evaluate(()=>window.__ohlcvRequestUrl?.includes('token=So11111111111111111111111111111111111111112')),'OHLCV request must chart the selected token, not assume the pool base side');
  assert.ok((await page.locator('#chartStatus').innerText()).includes('raydium'), 'Selected token should show its chart venue');
  await page.waitForFunction(()=>document.querySelector('#buyerRows')?.innerText.includes('2.5000%'));
  await page.waitForFunction(()=>document.querySelector('#holderOwnerRows')?.innerText.includes('10.00%'));
  assert.ok(await page.locator('#holderOwnerRows .holder-card').count()>=1,'Top holders must render as visual Pump.fun-style cards');
  assert.ok(await page.locator('#holderOwnerRows .holder-avatar').count()>=1,'Every visible holder card must have an avatar image');
  assert.ok(await page.locator('#holderOwnerRows .holder-avatar').first().getAttribute('src').then(src=>src.startsWith('data:image/svg+xml')),'Wallets without Pump.fun profile photos must get a generated identicon avatar');
  assert.ok((await page.locator('#holderOwnerRows').innerText()).includes('at ≥4%'),'Holder leaderboard must show the 4% concentration threshold');
  await page.locator('#buyerLabelAddress').fill('11111111111111111111111111111111');
  await page.locator('#buyerLabelName').fill('Alpha Whale');
  await page.locator('#saveBuyerLabel').click();
  await page.waitForFunction(()=>document.querySelector('#buyerRows')?.innerText.includes('Alpha Whale') && document.querySelector('#holderOwnerRows')?.innerText.includes('Alpha Whale'));
  await page.locator('#closeDetail').click();
  // Close the toolkit drawer opened for the Jupiter check before interacting with the feed.
  if(await page.locator('#scoutToolkit.drawer-open').count()) await page.locator('#dockTools').click();
  await page.setViewportSize({width:390,height:844});
  await page.locator('#tokenRows .narrative-trigger').first().click();
  await page.waitForFunction(()=>document.querySelector('#tokenRows .narrative-peek')?.classList.contains('is-open'));
  const buyerBounds=await page.locator('#buyerTracker').evaluate(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right}});
  const mobileViewport=await page.evaluate(()=>({width:document.documentElement.clientWidth,body:document.body.scrollWidth,document:document.documentElement.scrollWidth}));
  assert.ok(buyerBounds.left>=0 && buyerBounds.right<=390, 'Buyer tracker should fit an iPhone-width viewport: '+JSON.stringify({buyerBounds,mobileViewport}));
  await page.locator('#dockTools').click();
  const scenarios=[['organic','No configured warning fired'],['wash','High turnover / thin pool'],['whale','Top account concentration'],['selloff','Liquidity down 68%'],['unknown','Need more data']];
  for (const [value,expected] of scenarios) {
    await page.locator('#scenarioPick').selectOption(value);
    await page.locator('#runScenario').click();
    await page.waitForFunction((needle)=>document.querySelector('#scenarioResult')?.innerText.includes(needle),expected);
  }
  await page.locator('#beTarget').fill('20');
  await page.locator('#runBreakEven').click();
  await page.waitForFunction(()=>document.querySelector('#breakEvenResult')?.innerText.includes('Estimated break-even price move'));
  await page.locator('#testSources').click();
  await page.waitForFunction(()=>document.querySelector('#sourceTestResult')?.innerText.includes('Solana RPC: reachable'));
  await page.waitForFunction(()=>document.querySelector('#sourceTestResult')?.innerText.includes('Holder-account RPC method: supported'));
  assert.ok(await page.locator('#holderRpcHealth').innerText().then(t=>t.includes('Supported')),'Holder-account RPC capability should be reported separately');
  await page.locator('#rpcEndpointInput').fill('ftp://not-an-rpc.example');
  await page.locator('#saveRpcEndpoint').click();
  assert.ok((await page.locator('#rpcEndpointStatus').innerText()).includes('not saved'),'Unsafe RPC protocols should be rejected');
  await page.locator('#rpcEndpointInput').fill('https://rpc.example.test/?api-key=demo');
  await page.locator('#saveRpcEndpoint').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('ss_rpc_endpoint')),'https://rpc.example.test/?api-key=demo','Custom RPC URL should be stored locally');
  await page.locator('#rpcEndpointInput').fill('');
  await page.locator('#saveRpcEndpoint').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('ss_rpc_endpoint')),null,'Clearing custom RPC should restore the default endpoint');
  await page.locator('#rbBankroll').fill('500');
  await page.locator('#runRiskBudget').click();
  await page.waitForFunction(()=>document.querySelector('#riskBudgetResult')?.innerText.includes('Illustrative position ceiling'));
  assert.deepEqual(errors,[], 'Browser runtime errors: '+errors.join('; '));
  console.log('Browser smoke test passed: simulated launch and buy streams populated, buyer supply share and resolved holder ownership rendered, wallet labels appeared across both views, token chart and calculators worked, no uncaught browser errors.');
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
