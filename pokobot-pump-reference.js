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
  const desired=[];
  for(const source of sources){
   for(const original of source.node.querySelectorAll(':scope > .token-card')){
    const mint=original.dataset.mint||original.dataset.pfMint;if(!mint)continue;
    original.dataset.pfMint=mint;original.removeAttribute('data-mint');
    if(!matches(original,source.kind))continue;
    const card=original.cloneNode(true);card.dataset.mint=mint;card.dataset.pfStatus=source.kind;card.classList.add('pf-coin-row');
    desired.push(card);
   }
  }
  const current=[...feed.querySelectorAll(':scope > .token-card')];
  const same=current.length===desired.length&&current.every((card,i)=>card.dataset.mint&&card.dataset.mint===desired[i]?.dataset.mint);
  if(same){
   current.forEach((card,i)=>{
    const next=desired[i],attrs=new Map([...next.attributes].map(a=>[a.name,a.value]));
    for(const attr of [...card.attributes])if(!attrs.has(attr.name))card.removeAttribute(attr.name);
    for(const [name,value] of attrs)card.setAttribute(name,value);
    card.innerHTML=next.innerHTML;
   });
   return;
  }
  const fragment=document.createDocumentFragment();
  if(desired.length)desired.forEach(card=>fragment.append(card));
  else{const empty=document.createElement('div');empty.className='board-empty pf-feed-empty';empty.textContent='No coins match this view yet.';fragment.append(empty)}
  feed.replaceChildren(fragment);
 }
 tabs.addEventListener('click',event=>{
  const button=event.target.closest('[data-pf-filter]');if(!button)return;
  event.preventDefault();reset?.click();active=button.dataset.pfFilter||'all';
  tabs.querySelectorAll('[data-pf-filter]').forEach(item=>item.classList.toggle('active',item===button));
  if(active==='movers'){
   const sort=document.getElementById('feedSort');
   if(sort&&sort.value!=='momentum'){sort.value='momentum';sort.dispatchEvent(new Event('change',{bubbles:true}))}
  }
  schedule();
 });
 const observer=new MutationObserver(schedule);
 for(const source of sources)observer.observe(source.node,{childList:true,subtree:true});
 reset?.click();
 render();
 window.POKOBOT_PUMP_FEED={refresh:schedule};
})();