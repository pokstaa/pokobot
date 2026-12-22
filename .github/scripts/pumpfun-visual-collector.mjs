import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const base = process.env.PUMPFUN_BOARD_URL || 'https://pump.fun/board';
const durationMs = Number(process.env.COLLECT_DURATION_MS || 240000);
const maxScrolls = Number(process.env.MAX_SCROLLS || 80);
const outDir = 'artifacts/pumpfun-visual';
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  recordVideo: { dir: outDir, size: { width: 390, height: 844 } }
});
const page = await context.newPage();
const seen = new Map();
const snapshots = [];
const startedAt = Date.now();
const mintPattern = /[1-9A-HJ-NP-Za-km-z]{32,44}/;
const normalize = (s='') => s.replace(/\\s+/g, ' ').trim().slice(0, 220);

try {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  for (let n = 0; n < maxScrolls && Date.now() - startedAt < durationMs; n++) {
    const rows = await page.evaluate(() => {
      const anchors = [...document.querySelectorAll('a[href]')];
      const candidates = anchors.map(a => {
        const card = a.closest('tr,[data-testid],article,[class*="coin"],[class*="token"],[class*="row"]') || a;
        const text = (card.innerText || a.innerText || '').replace(/\\s+/g, ' ').trim();
        const href = a.href || '';
        const img = card.querySelector('img');
        return { href, text: text.slice(0, 220), image: img?.currentSrc || img?.src || '' };
      }).filter(x => /\\/(coin|token)\\//i.test(x.href) || /pump\\.fun\\/[A-Za-z0-9]{32,44}/i.test(x.href));
      return candidates;
    });
    const now = new Date().toISOString();
    for (const row of rows) {
      const mint = row.href.match(mintPattern)?.[0] || row.text.match(mintPattern)?.[0];
      if (!mint) continue;
      const prior = seen.get(mint);
      seen.set(mint, {
        mint, url: row.href, visibleText: normalize(row.text), image: row.image || prior?.image || '',
        firstSeenAt: prior?.firstSeenAt || now, lastSeenAt: now,
        observations: (prior?.observations || 0) + 1, captureSource: 'pump.fun rendered mobile board'
      });
    }
    snapshots.push({ at: now, scrollY: await page.evaluate(() => scrollY), linksObserved: rows.length, uniqueMints: seen.size });
    await page.screenshot({ path: `${outDir}/board-${String(n).padStart(3,'0')}.jpg`, type: 'jpeg', quality: 55, fullPage: false }).catch(() => {});
    await page.evaluate(() => window.scrollBy(0, Math.max(520, Math.floor(innerHeight * 0.78))));
    await page.waitForTimeout(1800);
  }
  const previous = await readFile('data/pumpfun-visual-feed.json', 'utf8').then(JSON.parse).catch(() => ({ tokens: [] }));
  const merged = new Map((previous.tokens || []).map(t => [t.mint, t]));
  for (const t of seen.values()) merged.set(t.mint, { ...merged.get(t.mint), ...t });
  const tokens = [...merged.values()].sort((a,b) => Date.parse(b.lastSeenAt)-Date.parse(a.lastSeenAt)).slice(0, 250);
  await mkdir('data', { recursive: true });
  await writeFile('data/pumpfun-visual-feed.json', JSON.stringify({
    source: 'Pump.fun rendered website (mobile Chromium capture)',
    capturedAt: new Date().toISOString(), captureDurationMs: Date.now()-startedAt,
    uniqueCapturedThisRun: seen.size, tokens, snapshots
  }, null, 2));
  console.log(JSON.stringify({ captured: seen.size, retained: tokens.length, snapshots: snapshots.length }));
} finally {
  await context.close();
  await browser.close();
}
