import assert from 'node:assert/strict';
import {runSpecialistWorkers} from '../../workers/x-intel/src/agents/coordinator.js';
const now=Date.now();
const tokens=[
 {mint:'MintAlpha11111111111111111111111111111111',name:'Alpha',narrative:'AI Agents',first_seen_at:now-3600000,last_seen_at:now-60000,latest_liquidity:85000,latest_volume1h:45000,latest_price_change1h:12,latest_buys1h:90,latest_sells1h:25},
 {mint:'MintBeta111111111111111111111111111111111',name:'Beta',narrative:'AI Agents',first_seen_at:now-7200000,last_seen_at:now-120000,latest_liquidity:5000,latest_volume1h:40000,latest_price_change1h:-18,latest_buys1h:10,latest_sells1h:40},
 {mint:'MintGamma1111111111111111111111111111111',name:'Gamma',narrative:'UNCLASSIFIED',first_seen_at:now-300000,last_seen_at:now-300000,latest_liquidity:30000,latest_volume1h:9000,latest_price_change1h:3,latest_buys1h:20,latest_sells1h:10}
];
const events=[
 {wallet:'WalletA111111111111111111111111111111111',mint:tokens[0].mint,trade_type:'buy',observed_at:now-30000,sol_amount:1},
 {wallet:'WalletA111111111111111111111111111111111',mint:tokens[0].mint,trade_type:'buy',observed_at:now-15000,sol_amount:.2},
 {wallet:'WalletA111111111111111111111111111111111',mint:tokens[1].mint,trade_type:'buy',observed_at:now-20000,sol_amount:2},
 {wallet:'WalletA111111111111111111111111111111111',mint:tokens[2].mint,trade_type:'buy',observed_at:now-10000,sol_amount:.5},
 {wallet:'WalletB111111111111111111111111111111111',mint:tokens[1].mint,trade_type:'sell',observed_at:now-5000,sol_amount:.2},
 {wallet:'WalletB111111111111111111111111111111111',mint:tokens[0].mint,trade_type:'buy',observed_at:now-25000,sol_amount:.4},
 {wallet:'WalletB111111111111111111111111111111111',mint:tokens[1].mint,trade_type:'buy',observed_at:now-15000,sol_amount:.3}
];
const snapshots=[{mint:tokens[0].mint,observed_at:now-60000,price:0.00001},{mint:tokens[0].mint,observed_at:now-30000,price:0.000012,volume1h:200},{mint:tokens[0].mint,observed_at:now,price:0.000011},{mint:tokens[1].mint,observed_at:now-60000,price:0.00002,volume1h:200},{mint:tokens[1].mint,observed_at:now,price:0.00001},{mint:tokens[0].mint,observed_at:now-20*60000,volume1h:100},{mint:tokens[1].mint,observed_at:now-20*60000,volume1h:100},{mint:tokens[0].mint,observed_at:now-10*60000,volume1h:200},{mint:tokens[1].mint,observed_at:now-10000,volume1h:200}];
const result=runSpecialistWorkers(tokens,events,snapshots,now);
assert.equal(result.ok,true);
assert.equal(result.workers.length,10,'Ten independent specialist roles are executed');
assert.equal(result.market.scanned,3);
assert.equal(result.market.freshScanned,3,'Live market leaders only include observations within the 15-minute freshness window');
assert.equal(result.wallets.uniqueWallets,2);
assert.equal(result.wallets.repeatBuyers,1,'Repeated cross-token buyer is surfaced');
assert.equal(result.wallets.repeatedCoBuyPairs.length,1,'Wallet radar detects two wallets repeatedly buying the same launches');
assert.equal(result.wallets.repeatedCoBuyPairs[0].sharedLaunches,2,'Co-buy evidence requires two shared mints');
assert.equal(result.wallets.repeatedCoBuyPairs[0].confidence,'LOW','Two shared launches remain a low-confidence research lead');
assert.ok(result.wallets.repeatedCoBuyPairs[0].evidence.includes('does not establish shared funding'),'Co-buy correlation is not presented as proof of common control');
assert.equal(result.narratives.trackedNarratives,1,'Unclassified tokens are not invented into narratives');
const aiNarrative=result.narratives.leaders.find(x=>x.name==='AI Agents');
assert.equal(aiNarrative.accelerationStatus,'OBSERVED','Narrative acceleration requires two observed time windows');
assert.equal(aiNarrative.volumeAccelerationPct,100,'Narrative acceleration compares latest observed rolling volume per mint across adjacent windows');
assert.ok(result.risk.flaggedCount>=1,'Risk worker flags low liquidity and downside momentum');
const walletConcentration=result.risk.leaders.find(x=>x.mint===tokens[0].mint);assert.ok(walletConcentration?.flags.includes('OBSERVED_BUY_FLOW_CONCENTRATION'),'Risk sentinel flags highly concentrated observed buy flow');assert.equal(walletConcentration.observedBuyFlowSharePct,75,'Wallet flow concentration is calculated from persisted observed SOL buys only');
assert.equal(result.risk.leaders[0].mint,tokens[1].mint,'Primary risk findings are ordered by measured severity, not database recency');assert.ok(result.consensus.riskOverlap>=1,'Primary and independent risk replica compare severity-ranked findings');
const staleArchive=runSpecialistWorkers([{mint:'OldA1111111111111111111111111111111111',name:'Old A',last_seen_at:now-7200000,latest_liquidity:50000,latest_volume1h:1000,latest_price_change1h:1,latest_buys1h:4,latest_sells1h:2},{mint:'OldB1111111111111111111111111111111111',name:'Old B',last_seen_at:now-5400000,latest_liquidity:60000,latest_volume1h:2000,latest_price_change1h:2,latest_buys1h:5,latest_sells1h:2},{mint:'FreshC111111111111111111111111111111111',name:'Fresh C',last_seen_at:now-60000,latest_liquidity:30000,latest_volume1h:1000,latest_price_change1h:1,latest_buys1h:3,latest_sells1h:1}],[],[],now);assert.equal(staleArchive.dataQuality.staleTokenRows,2,'Historical archive age remains visible');assert.equal(staleArchive.dataQuality.freshTokenRows,1,'Fresh token rows are counted separately');assert.equal(staleArchive.dataQuality.health,'OBSERVED','Old retained archive rows must not degrade a fresh live token feed');assert.deepEqual(staleArchive.market.leaders.map(x=>x.mint),['FreshC111111111111111111111111111111111'],'Live market leaders exclude old archive-only observations');assert.equal(staleArchive.market.archiveLeaders.length,3,'Historical market rankings remain available separately');assert.equal(staleArchive.replicas.market.leaders.length,1,'Independent market replica applies the same live freshness boundary');assert.equal(staleArchive.risk.staleOnlyCount,2,'Stale-only rows are reported separately from measured risk');assert.equal(staleArchive.risk.flaggedCount,0,'Stale-only archive rows do not inflate measured risk flags');
const staleRisk=runSpecialistWorkers([{mint:'OldRisk1111111111111111111111111111111111',name:'Old Risk',last_seen_at:now-7200000,latest_liquidity:5000,latest_volume1h:50000,latest_price_change1h:-30,latest_buys1h:1,latest_sells1h:10}],[],[],now);assert.equal(staleRisk.risk.flaggedCount,0,'Old risk observations are excluded from current measured risk counts');assert.equal(staleRisk.risk.archiveFlaggedCount,1,'Old measured risk remains accessible in archive counts');assert.equal(staleRisk.replicas.risk.flaggedCount,0,'Risk replica excludes stale-only observations from current risk counts');assert.equal(staleRisk.replicas.risk.archiveFlaggedCount,1,'Risk replica preserves stale findings in archive counts');assert.equal(staleRisk.risk.staleObservationCount,1,'Stale risk evidence remains explicitly visible');
const missingOnly=runSpecialistWorkers([{mint:'MissingLiq1111111111111111111111111111111',name:'Missing Liquidity',last_seen_at:now,latest_liquidity:null,latest_volume1h:100,latest_buys1h:1,latest_sells1h:1,latest_price_change1h:0}],[],[],now);assert.equal(missingOnly.risk.flaggedCount,0,'Unknown liquidity must not be counted as a measured risk flag');assert.equal(missingOnly.risk.unknownCount,1,'Missing liquidity is surfaced in a separate unknown-evidence count');assert.equal(missingOnly.replicas.risk.flaggedCount,0,'Independent risk replica must not convert missing liquidity into measured risk');assert.equal(missingOnly.replicas.risk.unknownCount,1,'Risk replica reports missing liquidity separately');
assert.ok(result.replicas.market.leaders.length>0&&result.replicas.risk.leaders.length>0,'Duplicate market and risk replicas independently score the same snapshot');
assert.equal(result.crypto.scanned,3,'Crypto intelligence ranks observed token fundamentals');
assert.equal(result.charts.tokensAnalysed,2,'Chart intelligence analyses timestamped snapshots');
assert.equal(result.charts.leaders.find(x=>x.mint===tokens[0].mint).trend,'UP','Chart trend is derived from observed price snapshots');
assert.equal(result.newPairs.newWithin24h,3,'New-pair agent ranks first-observed launches');
const aged=runSpecialistWorkers([{mint:'OldPool111111111111111111111111111111111',name:'Old Pool',first_seen_at:now-60000,last_seen_at:now,latest_liquidity:50000,latest_volume1h:1000}],[ ],[{mint:'OldPool111111111111111111111111111111111',observed_at:now,age_seconds:172800}],now);assert.equal(aged.newPairs.leaders[0].ageBasis,'PAIR_CREATED','New-pair agent prefers observed pool creation age over first-seen time');assert.equal(aged.newPairs.leaders[0].stage,'ESTABLISHED','Recently indexed older pools must not be mislabeled as fresh launches');
assert.equal(result.coverage.tokenRows,3);
assert.equal(result.coverage.chartSnapshotRows,9);
assert.equal(result.dataQuality.tokenRows,3,'Data-quality sentinel audits the shared token set');assert.equal(result.workers.find(x=>x.role==='data-quality-sentinel').scanned,3,'Server agent telemetry reports data-quality token scans');assert.equal(result.replicas.risk.scanned,3,'Risk replica telemetry reports the full token sample scanned');
assert.ok(result.dataQuality.metricCompletenessPct>0,'Data-quality sentinel reports observed field completeness');
assert.match(result.architecture,/without keeping one million processes alive, without duplicate provider polling, or multiplying provider requests/);
console.log('Specialist worker smoke test passed: ten agents, two replicas, shared seven-day snapshot, crypto, chart, new-pair, wallet, narrative and risk checks.');
