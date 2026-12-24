/* POKOBOT — mobile coin hierarchy mapped to the Pump.fun reference recording.
   Reorganises existing evidence and trade UI; does not fabricate callouts or pair data. */
(()=>{'use strict';
 const drawer=document.querySelector('#drawerContent');
 const mobile=window.matchMedia('(max-width:760px)');
 const byPanel=(panels,name)=>panels?.querySelector('[data-pf-panel="'+name+'"]')||null;
 const byTab=(tabs,name)=>tabs?.querySelector('[data-pf-tab="'+name+'"]')||null;
 const ensureTab=(tabs,panels,name,afterTab,afterPanel)=>{
  let button=byTab(tabs,name),panel=byPanel(panels,name);
  if(!button){button=document.createElement('button');button.type='button';button.textContent=name;button.dataset.pfTab=name;tabs.insertBefore(button,afterTab?.nextSibling||null)}
  if(!panel){panel=document.createElement('div');panel.className='pf-tab-panel';panel.dataset.pfPanel=name;panels.insertBefore(panel,afterPanel?.nextSibling||null)}
  return{button,panel};
 };
 const apply=()=>{
  const page=drawer?.querySelector('.pf-coin-page');if(!page)return;
  const tabs=page.querySelector('.pf-coin-tabs'),panels=page.querySelector('.pf-coin-panels'),side=page.querySelector('.pf-market-side');
  if(!tabs||!panels)return;
  if(mobile.matches){
   const tradesTab=byTab(tabs,'Trades'),tradesPanel=byPanel(panels,'Trades');
   const infoTab=byTab(tabs,'Coin Info'),infoPanel=byPanel(panels,'Coin Info');
   const scoutPanel=byPanel(panels,'Scout Intel');
   ensureTab(tabs,panels,'Callouts',null,null);
   const pairs=ensureTab(tabs,panels,'Pairs',infoTab,infoPanel);
   const calloutsPanel=byPanel(panels,'Callouts');
   const callout=document.querySelector('#cmdCallouts')?.closest('.detail-section');
   if(callout&&calloutsPanel&&callout.parentElement!==calloutsPanel)calloutsPanel.append(callout);
   if(infoTab&&infoTab.textContent.trim()!=='About')infoTab.textContent='About';
   const poolInfo=infoPanel?.querySelector('.pf-pool-info');
   if(poolInfo&&poolInfo.parentElement!==pairs.panel)pairs.panel.append(poolInfo);
   const actions=page.querySelector('.drawer-actions'),watchButton=actions?.querySelector('#detailWatch')||page.querySelector('#detailWatch'),hero=page.querySelector('.pf-coin-head .drawer-hero');
   if(watchButton&&hero&&watchButton.parentElement!==hero)hero.append(watchButton);
   const tradeCard=side?.querySelector(':scope > .trade-card')||page.querySelector('.pf-tab-panel .trade-card');
   if(tradeCard&&tradesPanel&&tradeCard.parentElement!==tradesPanel)tradesPanel.prepend(tradeCard);
   if(!page.dataset.videoDefaultTabApplied){const holderTab=byTab(tabs,'Holders'),holderPanel=byPanel(panels,'Holders');if(holderTab&&holderPanel){tabs.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b===holderTab));panels.querySelectorAll('.pf-tab-panel').forEach(p=>p.classList.toggle('active',p===holderPanel));page.dataset.videoDefaultTabApplied='1'}}
   if(!page.querySelector('.pf-mobile-trade-cta')){
    const b=document.createElement('button');b.type='button';b.className='pf-mobile-trade-cta';b.textContent='OPEN TRADING PANEL';
    b.addEventListener('click',()=>{tradesTab?.click();setTimeout(()=>tradesPanel?.scrollIntoView({behavior:'smooth',block:'start'}),30)});
    page.append(b);
   }
   page.dataset.videoReferenceApplied='1';
  }else{
   const calloutsPanel=byPanel(panels,'Callouts'),calloutsTab=byTab(tabs,'Callouts'),scoutPanel=byPanel(panels,'Scout Intel');
   const callout=calloutsPanel?.querySelector('.detail-section');
   if(callout&&scoutPanel)scoutPanel.append(callout);
   calloutsPanel?.remove();calloutsTab?.remove();
   const pairsPanel=byPanel(panels,'Pairs'),pairsTab=byTab(tabs,'Pairs');
   const infoPanel=byPanel(panels,'Coin Info');
   const poolInfo=pairsPanel?.querySelector('.pf-pool-info');
   if(poolInfo&&infoPanel)infoPanel.append(poolInfo);
   const actions=page.querySelector('.drawer-actions'),watchButton=page.querySelector('#detailWatch');
   if(watchButton&&actions&&watchButton.parentElement!==actions)actions.prepend(watchButton);
   const tradesPanel=byPanel(panels,'Trades'),tradeCard=tradesPanel?.querySelector('.trade-card');
   if(tradeCard&&side&&tradeCard.parentElement!==side)side.append(tradeCard);
   pairsPanel?.remove();pairsTab?.remove();
   const infoTab=byTab(tabs,'Coin Info');
   if(infoTab&&infoTab.textContent.trim()!=='Coin Info')infoTab.textContent='Coin Info';
   page.querySelector('.pf-mobile-trade-cta')?.remove();
   delete page.dataset.videoReferenceApplied;
  }
 };
 if(drawer)new MutationObserver(apply).observe(drawer,{childList:true,subtree:true});
 mobile.addEventListener?.('change',apply);
 apply();
})();