(()=>{'use strict';
const nav=document.querySelector('.mobile-nav');
if(nav){nav.addEventListener('click',event=>{const link=event.target.closest('a[data-filter]');if(!link)return;event.preventDefault();const filter=link.dataset.filter,button=document.querySelector('.launch-tabs [data-pf-filter="'+filter+'"]');button?.click();document.querySelector('#tokenList')?.scrollIntoView({behavior:'smooth',block:'start'});});}
const setActive=()=>{const open=document.body.classList.contains('drawer-open');document.querySelectorAll('.mobile-nav a').forEach(a=>a.classList.toggle('active',!open&&a.getAttribute('href')==='#tokenList'&&(!a.dataset.filter||a.dataset.filter==='new')));};
new MutationObserver(setActive).observe(document.body,{attributes:true,attributeFilter:['class']});setActive();
document.addEventListener('keydown',event=>{if(event.key==='/'&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!(event.target instanceof HTMLInputElement)&&!(event.target instanceof HTMLTextAreaElement)){event.preventDefault();const input=document.querySelector('#searchInput');input?.focus();}});
})();