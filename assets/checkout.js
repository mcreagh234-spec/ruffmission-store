/* RuffMission on-site checkout — Whop embedded checkout + branded order summary.
   The Whop embed collects email, shipping address and payment; this page renders
   the order summary and loads the plan that matches the bundle the shopper chose. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const PH = 'images/placeholder.svg';
  const CART_KEY = 'tt_cart_v2';

  /* Whop plan id for each bundle tier. Each is one of your "once" prices in Whop. */
  const PLAN_BY_TIER = {
    'solo':       'plan_U7D6hDOcqZsHq', // $29.99 · 1 Grenade
    'two-pack':   'plan_F6btRqs8SJiG7', // $59.99 · 2 + 1 free
    'three-pack': 'plan_7Idvsve4GUzy9', // $89.99 · 3 + 2 free
  };
  const FALLBACK_PLAN = 'plan_U7D6hDOcqZsHq';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (c) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(c / 100);
  const readCart = () => { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } };

  let CAT = null;
  const product = (h) => CAT.products.find((p) => p.handle === h);
  const optVal = (p, n, v) => p.options?.find((o) => o.name === n)?.values.find((x) => x.name === v);
  const lines = () => readCart().filter((l) => product(l.handle) && Array.isArray(l.units));

  function tierOf(l) {
    const p = product(l.handle), b = p.bundles;
    return b?.tiers.find((x) => x.id === l.tier) || null;
  }
  function linePrice(l) {
    const p = product(l.handle), t = tierOf(l);
    return t ? t.price_cents : p.price_cents;
  }

  /* The embed checks out one plan, so the page represents the chosen bundle (first line). */
  function primary() {
    const ls = lines();
    return ls.length ? ls[0] : null;
  }

  function renderSummary(l) {
    const p = product(l.handle), t = tierOf(l);
    const thumb = optVal(p, 'Variant', l.units[0]?.Variant)?.thumb || p.images?.[0] || PH;
    const price = linePrice(l);
    $('.co-lines').innerHTML =
      `<div class="co-line"><div class="co-thumb"><img src="${esc(thumb)}" alt="" onerror="this.src='${PH}'"><span>1</span></div>
        <div class="co-li"><b>${esc(p.title)}</b>${t ? `<small>${esc(t.title)}</small>` : ''}
        ${l.units.map((u, j) => `<small>${l.units.length > 1 ? `#${j + 1} ` : ''}${esc(Object.values(u).join(' / '))}</small>`).join('')}</div>
        <b>${money(price)}</b></div>`;
    $('.co-sub-v').textContent = money(price);
    $('.co-ship-v').textContent = 'FREE';
    $('.co-ship-lbl').textContent = 'Shipping';
    $('.co-total').textContent = money(price);
    $('.co-total-sm').textContent = money(price);
    return price;
  }

  /* Fired by Whop when the payment succeeds (attribute data-whop-checkout-on-complete). */
  window.whopComplete = function (data) {
    try {
      const l = primary(), price = l ? linePrice(l) : 0, p = l ? product(l.handle) : null;
      const receipt = (data && (data.receipt_id || data.receiptId || data.id)) || '';
      sessionStorage.setItem('tt_purchase', JSON.stringify({
        value: price / 100, ids: p ? [p.handle] : [], num: 1, order: receipt,
      }));
    } catch {}
    const receipt = (data && (data.receipt_id || data.receiptId || data.id)) || '';
    location.href = 'thank-you.html' + (receipt ? ('?order=' + encodeURIComponent(receipt)) : '');
  };

  function mountWhop(planId) {
    const host = $('#whop-mount');
    host.innerHTML = '';
    const el = document.createElement('div');
    el.id = 'whop-embedded-checkout';
    el.setAttribute('data-whop-checkout-plan-id', planId);
    el.setAttribute('data-whop-checkout-theme', 'light');
    el.setAttribute('data-whop-checkout-theme-accent-color', 'gold');
    el.setAttribute('data-whop-checkout-on-complete', 'whopComplete');
    host.appendChild(el);
    // The loader auto-initialises any element with data-whop-checkout-plan-id that is
    // present when it runs. Append it after the element so it always finds this one.
    const SRC = 'https://js.whop.com/static/checkout/loader.js';
    if (!document.querySelector(`script[src="${SRC}"]`)) {
      const s = document.createElement('script');
      s.async = true; s.defer = true; s.src = SRC;
      document.head.appendChild(s);
    }
  }

  async function init() {
    try {
      const res = await fetch('data/catalog.json', { cache: 'no-store' });
      CAT = await res.json();
    } catch {
      $('#whop-mount').innerHTML = '<p class="co-loading">Could not load checkout. Please refresh.</p>';
      return;
    }
    const l = primary();
    if (!l) {
      $('.co-wrap').hidden = true; $('.co-sum-toggle').hidden = true; $('.co-empty').hidden = false;
      return;
    }
    renderSummary(l);
    const planId = PLAN_BY_TIER[l.tier] || FALLBACK_PLAN;
    mountWhop(planId);

    const toggle = $('.co-sum-toggle');
    if (toggle) toggle.addEventListener('click', () => {
      const open = document.body.classList.toggle('co-sum-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.querySelector('span').firstChild.textContent = open ? 'Hide order summary ' : 'Show order summary ';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
