/* POKOBOT — mobile coin hierarchy mapped to the Pump.fun reference recording.
   Reorganises existing evidence and trade UI; does not fabricate callouts or pair data. */
(()=>{'use strict';
 const drawer=document.querySelector('#drawerContent');
 const mobile=window.matchMedia('(max-width:760px)');
 const byPanel=(panels,name)=>panels?.querySelector('[data-pf-panel="'+name+'"]')||null;
 const byTab=(tabs,name)=>tabs?.querySelector('[data-pf-tab="'+name+'"]')||null;
 const ensureCallouts=(tabs,panels,scout)=>{
  let button=byTab(tabs,'Callouts'),panel=byPanel(panels,'Callouts');
  if(!button){button=document.createElement('button');button.type='button';button.textContent='Callouts';button.dataset.pfTab='Callouts';tabs.insertBefore(button,tabs.firstChild)}
  if(!panel){panel=document.createElement('div');panel.className='pf-tab-panel';panel.dataset.pfPanel='Callouts';panels.insertBefore(panel,panels.firstChild)}
  const callout=[...(scout?.querySelectorAll('.detail-section')||[])].find(x=>/Official Pump\.fun callouts/i.test(x.textContent));
  if(callout&&callout.parentElement!==panel)panel.append(callout);
  return{button,panel};
 };
 const apply=()=>{
  const page=drawer?.querySelector('.pf-coin-page');if(!page)return;
  const tabs=page.querySelector('.pf-coin-tabs'),panels=page.querySelector('.pf-coin-panels'),market=page.querySelector('.pf-market-layout'),side=page.querySelector('.pf-market-side');
  if(!tabs||!panels||!market)return;
  const tradeTab=byTab(tabs,'Trades'),tradePanel=byPanel(panels,'Trades');
  const infoTab=byTab(tabs,'Coin Info'),infoPanel=byPanel(panels,'Coin Info');
  const scoutTab=byTab(tabs,'Scout Intel'),scoutPanel=byPanel(panels,'Scout Intel');
  const pairsTab=byTab(tabs,'Pairs'),pairsPanel=byPanel(panels,'Pairs');
  const tradeCard=side?.querySelector(':scope > .trade-card')||page.querySelector('.pf-tab-panel .trade-card');
  const poolInfo=infoPanel?.querySelector('.pf-pool-info')||pairsPanel?.querySelector('.pf-pool-info');
  if(mobile.matches){
   const c=ensureCallouts(tabs,panels,scoutPanel);
   if(tradeTab&&tradePanel){tradeTab.textContent='Pairs';tradeTab.dataset.pfTab='Pairs';tradePanel.dataset.pfPanel='Pairs';if(!pairsPanel){pairsPanel=tradePanel}if(!pairsTab){pairsTab=tradeTab}}
   if(infoTab&&infoPanel){infoTab.textContent='About';infoTab.dataset.pfTab='About';infoPanel.dataset.pfPanel='About'}
   if(poolInfo&&pairsPanel&&poolInfo.parentElement!==pairsPanel)pairsPanel.append(poolInfo);
   if(tradeCard&&pairsPanel&&tradeCard.parentElement!==pairsPanel)pairsPanel.prepend(tradeCard);
   const cta=(()=>{let b=page.querySelector('.pf-mobile-trade-cta');if(!b){b=document.createElement('button');b.type='button';b.className='pf-mobile-trade-cta';b.textContent='OPEN TRADING PANEL';b.addEventListener('click',()=>{const target=byTab(tabs,'Pairs');target?.click();document.body.classList.add('pf-mobile-trade-open');setTimeout(()=>pairsPanel?.scrollIntoView({behavior:'smooth',block:'start'}),30)});page.append(b)}return b})();
   c.button.setAttribute('aria-label','View official callouts and creator activity');
   c.panel.setAttribute('aria-label','Official callouts');
   if(!page.dataset.videoReferenceApplied){page.dataset.videoReferenceApplied='1';}
  }else{
   const calloutPanel=byPanel(panels,'Callouts'),calloutTab=byTab(tabs,'Callouts');
   const callout=calloutPanel?.querySelector('.detail-section');
   if(callout&&scoutPanel)scoutPanel.append(callout);
   calloutPanel?.remove();calloutTab?.remove();
   const pair=byPanel(panels,'Pairs'),pairButton=byTab(tabs,'Pairs');
   const card=pair?.querySelector('.trade-card');if(card&&side&&card.parentElement!==side)side.append(card);
   const pool=pair?.querySelector('.pf-pool-info');if(pool&&infoPanel)infoPanel.append(pool);
   if(tradeTab&&tradePanel){tradeTab.textContent='Trades';tradeTab.dataset.pfTab='Trades';tradePanel.dataset.pfPanel='Trades'}
   if(infoTab&&infoPanel){infoTab.textContent='Coin Info';infoTab.dataset.pfTab='Coin Info';infoPanel.dataset.pfPanel='Coin Info'}
   if(pairButton&&pairButton!==tradeTab)pairButton.remove();
   page.querySelector('.pf-mobile-trade-cta')?.remove();
   document.body.classList.remove('pf-mobile-trade-open');
   delete page.dataset.videoReferenceApplied;
  }
 };
 if(drawer)new MutationObserver(apply).observe(drawer,{childList:true,subtree:true});
 mobile.addEventListener?.('change',apply);
 document.addEventListener('click',e=>{if(e.target.closest('.pf-coin-tabs button'))document.body.classList.remove('pf-mobile-trade-open')});
 document.querySelector('#mobileSearch')?.addEventListener('click',()=>{document.body.classList.remove('show-intel');const input=document.querySelector('#searchInput');input?.focus();window.scrollTo({top:0,behavior:'smooth'})});
 apply();
})();