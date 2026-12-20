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
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(() => {
    class MockWebSocket {
      static OPEN=1; static CONNECTING=0; static CLOSING=2; static CLOSED=3;
      constructor(url){this.url=url;this.readyState=0;setTimeout(()=>{this.readyState=1;this.onopen?.()},0)}
      send(raw){
        let msg; try{msg=JSON.parse(raw)}catch{return}
        if(msg.method==='subscribeNewToken') setTimeout(()=>this.onmessage?.({data:JSON.stringify({txType:'create',mint:'So11111111111111111111111111111111111111112',name:'SOL SCOUT TEST TOKEN',symbol:'SST',traderPublicKey:'11111111111111111111111111111111'})}),5);
      }
      close(){this.readyState=3;this.onclose?.()}
    }
    window.WebSocket=MockWebSocket;
    window.fetch=async (url)=>{
      const u=String(url);
      if(u.includes('geckoterminal.com')) return new Response(JSON.stringify({data:[],included:[]}),{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('token-pairs/v1/solana/')) return new Response(JSON.stringify([{pairAddress:'TESTPAIR123',dexId:'raydium',liquidity:{usd:25000}}]),{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('dexscreener.com')) return new Response('[]',{status:200,headers:{'content-type':'application/json'}});
      if(u.includes('api.mainnet-beta.solana.com')) return new Response(JSON.stringify({jsonrpc:'2.0',id:1,result:'ok'}),{status:200,headers:{'content-type':'application/json'}});
      return new Response('{}',{status:200,headers:{'content-type':'application/json'}});
    };
  });
  await page.goto('http://127.0.0.1:4173/index.html',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('h1');
  assert.equal(await page.locator('h1').innerText(),'SOL SCOUT ELITE');
  await page.waitForFunction(()=>document.querySelector('#connection')?.textContent==='Connected · events received');
  await page.waitForFunction(()=>document.querySelector('#tokenRows')?.innerText.includes('SOL SCOUT TEST TOKEN'));
  assert.ok(await page.locator('#refreshPairs').isVisible(), 'Manual live refresh control should be visible');
  assert.ok((await page.locator('#pairRefreshStatus').innerText()).includes('25 seconds'), 'Fast automatic refresh interval should be disclosed');
  await page.locator('#refreshPairs').click();
  await page.waitForFunction(()=>document.querySelector('#pairRefreshStatus')?.innerText.includes('Updated'));

  await page.locator('#tokenRows [data-open-mint]').first().click();
  await page.waitForSelector('#detail:not(.hidden)');
  await page.waitForFunction(()=>document.querySelector('#tokenChart iframe')?.getAttribute('src')?.includes('TESTPAIR123'));
  assert.ok((await page.locator('#chartStatus').innerText()).includes('raydium'), 'Selected token should show its chart venue');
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
  await page.locator('#rbBankroll').fill('500');
  await page.locator('#runRiskBudget').click();
  await page.waitForFunction(()=>document.querySelector('#riskBudgetResult')?.innerText.includes('Illustrative position ceiling'));
  assert.deepEqual(errors,[], 'Browser runtime errors: '+errors.join('; '));
  console.log('Browser smoke test passed: page booted, simulated launch stream populated, token Open action displayed its pair chart, break-even and risk-budget calculators worked, no uncaught browser errors.');
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
