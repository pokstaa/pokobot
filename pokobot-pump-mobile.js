/* Rebuild coin header hierarchy from existing live token data without touching trade logic. */
(()=>{'use strict';
const apply=()=>{
 document.querySelectorAll('.pf-coin-page').forEach(page=>{
  const head=page.querySelector(':scope>.pf-coin-head'),market=page.querySelector(':scope>.pf-market-layout');
  const hero=head?.querySelector('.drawer-hero'),stats=head?.querySelector('.detail-grid');
  if(!head||!market||!hero||!stats)return;
  let cap=hero.querySelector('.pf-market-cap');
  if(!cap){
   const metric=[...stats.querySelectorAll('.detail-metric')].find(x=>/market\s*cap|fdv\s*\/\s*mcap/i.test(x.querySelector('span')?.textContent||''));
   if(metric){
    cap=document.createElement('div');cap.className='pf-market-cap';
    const label=document.createElement('span');label.textContent='MARKET CAP';
    const value=document.createElement('b');value.textContent=metric.querySelector('b')?.textContent||'—';
    cap.append(label,value);hero.append(cap);metric.remove();
   }
  }
  // Header stays concise: token identity and market cap first; remaining metrics follow the chart.
  if(stats.children.length&&stats.parentElement===head)market.after(stats);
  const actions=head.querySelector('.drawer-actions');
  if(actions)market.after(actions);
  if(stats.children.length&&stats.parentElement===market.parentElement)stats.after(document.createComment('secondary token metrics'));
  page.dataset.pkCoinRebuild='2';
 });
};
apply();
new MutationObserver(apply).observe(document.body,{childList:true,subtree:true});
})();