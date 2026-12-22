/* POKOBOT Pump.fun-style coin feed presentation.
   Reuses the existing live card renderer and delegated wallet/watchlist actions. */
(()=>{'use strict';
 const feed=document.getElementById('pfCoinFeed');
 const reset=document.getElementById('pfResetFeed');
 const tabs=document.querySelector('.launch-tabs');
 const sources=[['new','newTokenCards'],['soon','migrationTokenCards'],['graduated','migratedTokenCards']]
  .map(([kind,id])=>({kind,node:document.getElementById(id)})).filter(x=>x.node);
 if(!feed||!tabs||!sources.length)return;
 let active='all',queued=false;
 const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render()})};
 const matches=(card,status)=>{
  if(active==='all'||active==='movers')return true;
  if(active==='new'||active==='soon'||active==='graduated')return status===active;
  if(active==='watch')return !!card.querySelector('.star-btn.saved');
  if(active==='diamond')return !!card.querySelector('.research-diamond_hands');
  if(active==='hot')return !!card.querySelector('.research-hot');
  if(active==='superhot')return !!card.querySelector('.research-super_hot');
  if(active==='risky')return !!card.querySelector('.research-risky')||/\bFLAG/.test(card.textContent);
  return true;
 };
 function render(){
  const existing=new Map([...feed.querySelectorAll('.pf-coin-row[data-mint]')].map(card=>[card.dataset.mint,card]));
  const desired=[];
  for(const source of sources){
   for(const original of source.node.querySelectorAll(':scope > .token-card')){
    const mint=original.dataset.mint||original.dataset.pfMint;if(!mint)continue;
    original.dataset.pfMint=mint;original.removeAttribute('data-mint');
    if(!matches(original,source.kind))continue;
    let card=existing.get(mint);
    if(card){
     existing.delete(mint);card.innerHTML=original.innerHTML;
     card.className=original.className+' pf-coin-row';
    }else{
     card=original.cloneNode(true);card.classList.add('pf-coin-row');
    }
    card.dataset.mint=mint;card.dataset.pfStatus=source.kind;desired.push(card);
   }
  }
  for(const stale of existing.values())stale.remove();
  if(!desired.length){
   let empty=feed.querySelector('.pf-feed-empty');
   if(!empty){empty=document.createElement('div');empty.className='board-empty pf-feed-empty';empty.textContent='No coins match this view yet.'}
   feed.replaceChildren(empty);return;
  }
  feed.querySelector('.pf-feed-empty')?.remove();
  let cursor=feed.firstElementChild;
  for(const card of desired){
   if(card!==cursor)feed.insertBefore(card,cursor);
   cursor=card.nextElementSibling;
  }
 }
 tabs.addEventListener('click',event=>{
  const button=event.target.closest('[data-pf-filter]');if(!button)return;
  event.preventDefault();reset?.click();active=button.dataset.pfFilter||'all';
  tabs.querySelectorAll('[data-pf-filter]').forEach(item=>item.classList.toggle('active',item===button));
  if(active==='movers'||active==='oldest'||active==='all'){
   const sort=document.getElementById('feedSort');
   const mode=active==='movers'?'momentum':active==='oldest'?'oldest':'radar';
   if(sort&&sort.value!==mode){sort.value=mode;sort.dispatchEvent(new Event('change',{bubbles:true}))}
  }
  schedule();
 });
 const observer=new MutationObserver(schedule);
 for(const source of sources)observer.observe(source.node,{childList:true,subtree:true});
 reset?.click();
 render();
 window.POKOBOT_PUMP_FEED={refresh:schedule};
})();