import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const html = readFileSync('index.html', 'utf8');
const match = html.match(/<script>([\\s\\S]*?)<\\/script>/i);
assert.ok(match, 'index.html must contain the application script');
new vm.Script(match[1], { filename: 'index.html:inline-script' });
for (const feature of [
  'api.geckoterminal.com/api/v2/networks/solana/new_pools',
  'wss://pumpportal.fun/api/data',
  'getTokenLargestAccounts',
  'a.pct>=4',
  'subscribeNewToken',
  'subscribeMigration',
  'discoverySource'
]) assert.ok(html.includes(feature), 'Missing expected feature: ' + feature);
assert.ok(!/sendTransaction|signTransaction|privateKey/i.test(match[1]), 'Research app must not add wallet signing or trade execution');
console.log('SOL SCOUT ELITE checks passed: inline JavaScript parses and core discovery/safety hooks are present.');
