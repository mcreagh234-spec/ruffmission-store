/* RuffMission on-site checkout — Whop Elements embedded checkout + branded order summary.
   The Whop embed collects email, shipping address and payment; this page renders
   the order summary and loads the plan that matches the bundle the shopper chose. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const PH = 'images/placeholder.svg';
  const CART_KEY = 'tt_cart_v2';

  /* Whop plan id for each bundle tier. Each is one of your "once" prices in Whop. */
  const PLAN_BY_TIER = {
    'solo':       'plan_7Idvsve4GUzy9', // $29.99 · 1 Grenade
    'two-pack':   'plan_F6btRqs8SJiG7', // $59.99 · 2 + 1 free
    'three-pack': 'plan_U7D6hDOcqZsHq', // $89.99 · 3 + 2 free (confirmed $89.99)
  };
  const FALLBACK_PLAN = 'plan_7Idvsve4GUzy9';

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

  const ELEMENTS_SRC = 'https://cdn.whop.com/elements/amber/elements.js';
  const loadElements = () => new Promise((res, rej) => {
    if (window.WhopElements) return res();
    const s = document.createElement('script');
    s.src = ELEMENTS_SRC; s.setAttribute('data-whop-elements', '');
    s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  });

  /* If the embed can't load, still let the shopper pay via the plan's direct Whop link. */
  function fallback(planId) {
    $('#whop-mount').innerHTML = `<div style="padding:2rem 1rem;text-align:center">
      <a class="co-btn" href="https://whop.com/checkout/${esc(planId)}" style="display:inline-block;text-decoration:none">Continue to secure checkout</a></div>`;
  }

  async function mountWhop(planId, l) {
    // Remember what is being bought, so the thank-you page can fire the Purchase pixel.
    try {
      const p = product(l.handle);
      sessionStorage.setItem('tt_pending', JSON.stringify({ value: linePrice(l) / 100, ids: [p.handle], num: 1 }));
    } catch {}
    const returnUrl = location.origin + '/thank-you.html';
    try {
      await loadElements();
      const whop = window.WhopElements();
      const checkout = whop.checkout.create({
        plan: planId,
        returnUrl,
        metadata: { store: 'ruffmission', bundle: l.tier || 'solo' },
        onComplete: () => { location.href = returnUrl + '?status=succeeded'; },
      });
      $('#whop-mount').innerHTML = '';
      checkout.create('checkout').mount('#whop-mount');
    } catch (e) {
      console.error('Whop embed failed', e);
      fallback(planId);
    }
  }

  async function init() {
    try {
      const res = await fetch('data/catalog.json');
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
    const st = new URLSearchParams(location.search).get('status');
    if (st && st !== 'succeeded') $('.co-whop .co-sub').insertAdjacentHTML('afterend', `<p class="co-error" role="alert">${st === 'canceled' ? 'Payment was canceled.' : 'Your payment didn\u2019t go through.'} Please try again.</p>`);
    mountWhop(planId, l);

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
