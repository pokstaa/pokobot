/* POKOBOT coin-page hierarchy patch: identity -> market cap -> chart -> secondary controls/stats. */
(() => {
  const apply = () => {
    document.querySelectorAll('.pf-coin-page:not([data-pk-hierarchy])').forEach(page => {
      const head = page.querySelector(':scope > .pf-coin-head');
      const market = page.querySelector(':scope > .pf-market-layout');
      const hero = head?.querySelector('.drawer-hero');
      const metrics = head?.querySelector('.detail-grid');
      if (!head || !market || !hero || !metrics) return;
      const capMetric = [...metrics.querySelectorAll('.detail-metric')].find(el =>
        /FDV\s*\/\s*MCAP|MARKET CAP/i.test(el.querySelector('span')?.textContent || '')
      );
      if (capMetric) {
        const cap = document.createElement('div');
        cap.className = 'pf-market-cap';
        cap.innerHTML = '<span>MARKET CAP</span><b></b>';
        cap.querySelector('b').textContent = capMetric.querySelector('b')?.textContent || '—';
        hero.append(cap);
        capMetric.remove();
      }
      const actions = head.querySelector('.drawer-actions');
      if (actions) market.after(actions);
      if (metrics.querySelector('.detail-metric')) (actions || market).after(metrics);
      page.dataset.pkHierarchy = '1';
    });
  };
  const style = document.createElement('style');
  style.textContent = `
    .pf-coin-head .drawer-hero{display:flex;align-items:center;gap:13px;min-width:0}
    .pf-coin-head .drawer-hero>div:not(.pf-market-cap){min-width:0}
    .pf-market-cap{margin-left:auto;flex:none;display:flex;flex-direction:column;gap:4px;padding:9px 12px;border:1px solid #39413b;border-radius:8px;background:#151b17;min-width:112px}
    .pf-market-cap span{font:8px var(--mono,monospace);letter-spacing:.1em;color:#98a49b}
    .pf-market-cap b{font:700 18px var(--mono,monospace);letter-spacing:-.04em;color:#a6f77b;white-space:nowrap}
    .pf-coin-head{padding-bottom:13px}
    .pf-coin-page>.pf-market-layout{padding-top:12px}
    .pf-coin-page>.drawer-actions{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0 0}
    .pf-coin-page>.detail-grid{margin:10px 0 0}
    @media(max-width:520px){
      .pf-coin-head .drawer-hero{gap:9px;flex-wrap:wrap}
      .pf-coin-head .drawer-hero .token-avatar{width:52px;height:52px;flex:none}
      .pf-coin-head .drawer-hero h2{font-size:18px;line-height:1.15}
      .pf-coin-head .drawer-hero p{font-size:10px}
      .pf-market-cap{min-width:0;padding:7px 9px;margin-left:auto}
      .pf-market-cap b{font-size:16px}
      .pf-coin-page>.pf-market-layout{padding-top:9px}
      .pf-coin-page>.detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
    }
  `;
  document.head.append(style);
  apply();
  new MutationObserver(apply).observe(document.body,{childList:true,subtree:true});
})();