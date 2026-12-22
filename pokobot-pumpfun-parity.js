/* POKOBOT Pump.fun-style navigation and mandatory paper-only execution lock. */
(()=>{'use strict';
 const filterFor={explore:'all',new:'new',soon:'soon',migrated:'graduated',trending:'all',movers:'movers',oldest:'oldest',watch:'watch'};
 const scrollTo=id=>{const node=document.getElementById(id);if(!node)return;if(node.closest('details')&&!node.closest('details').open)node.closest('details').open=true;node.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});};
 const activateFilter=(filter)=>{const button=document.querySelector('.launch-tabs [data-pf-filter="'+filter+'"]');if(button)button.click();scrollTo('tokenList');};
 const setActive=(nav,item)=>nav.querySelectorAll('[data-pk-route]').forEach(link=>{const active=link===item;link.classList.toggle('active',active);if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')});
 document.querySelectorAll('.reference-nav,.mobile-nav').forEach(nav=>nav.addEventListener('click',event=>{
  const link=event.target.closest('[data-pk-route]');if(!link)return;
  const route=link.dataset.pkRoute;event.preventDefault();setActive(nav,link);
  if(filterFor[route]){activateFilter(filterFor[route]);return;}
  const targets={wallets:'wallet-cluster',intel:'rugcheck-panel',desk:'personal-workspace',paper:'paperBotPanel'};
  if(targets[route])scrollTo(targets[route]);
 }));
 // Hard-lock real swaps. The replacement button has no inherited event listeners.
 const lockLiveControls=()=>{
  const current=document.getElementById('executeSwapBtn');
  if(current){
   let button=current;
   if(current.dataset.pokobotLiveLock!=='1'){
    button=current.cloneNode(false);button.dataset.pokobotLiveLock='1';current.replaceWith(button);
   }
   if(!button.disabled||button.textContent!=='LIVE TRADING DISABLED') {button.disabled=true;button.textContent='LIVE TRADING DISABLED';}
  }
  const quote=document.getElementById('getTradeQuoteBtn');
  if(quote&&(!quote.disabled||quote.textContent!=='PAPER MODE ONLY')){quote.disabled=true;quote.textContent='PAPER MODE ONLY';}
  document.querySelectorAll('.trade-warning').forEach(note=>{
   const message='LIVE TRADING IS DISABLED IN POKOBOT. This panel is a research-only layout; no wallet signing or real-money orders can be submitted.';
   if(note.textContent!==message)note.textContent=message;
   if(!note.parentElement.querySelector('.pokobot-live-lock')){const lock=document.createElement('div');lock.className='pokobot-live-lock';lock.textContent='LOCKED · PAPER / RESEARCH MODE ONLY';note.after(lock);}
  });
 };
 window.POKOBOT_LIVE_TRADING_LOCKED=true;
 window.executePumpPortalSwap=async()=>{lockLiveControls();return false};
 window.executeJupiterSwap=async()=>{lockLiveControls();return false};
 document.addEventListener('click',event=>{if(event.target.closest('#executeSwapBtn,#getTradeQuoteBtn')){event.preventDefault();event.stopImmediatePropagation();lockLiveControls();}},true);
 document.addEventListener('submit',event=>{if(event.target.querySelector('#executeSwapBtn')){event.preventDefault();event.stopImmediatePropagation();lockLiveControls();}},true);
 const observer=new MutationObserver(lockLiveControls);
 if(document.body)observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled']});
 lockLiveControls();
})();
