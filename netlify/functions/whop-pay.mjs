// Whop on-site checkout backend.
//   GET  → { ok, accountId, plans: { solo, two-pack, three-pack } }  (plan for each bundle, matched by real Whop price)
//   POST { items:[{tier,qty}], confirmationToken, ... } → charges the whole cart as Whop line items; returns { ok, id, status, clientSecret }
// Netlify environment variable (Site configuration → Environment variables):
//   WHOP_API_KEY   your Whop API key (secret — never put it in the site's code)
import { WhopClient } from '@whop/sdk';

// The three "once" prices of the RuffMission product in Whop.
const PLAN_IDS = ['plan_7Idvsve4GUzy9', 'plan_F6btRqs8SJiG7', 'plan_U7D6hDOcqZsHq'];

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (v, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '') || undefined;
const errMsg = (e) => {
  const b = e?.body; const m = (b && (b.error?.message || b.message)) || e?.message || 'Payment failed.';
  return String(m).slice(0, 300);
};

let cache = null; // { at, accountId, plans }
async function config(client, origin) {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return cache;
  const cat = await (await fetch(`${origin}/data/catalog.json`)).json();
  const tiers = cat.products.find((p) => p.featured)?.bundles?.tiers || cat.products[0].bundles.tiers;
  const plans = {}; let accountId = null;
  for (const id of PLAN_IDS) {
    const p = await client.plans.retrieve({ id });
    accountId = accountId || p.account?.id;
    const cents = Math.round(Number(p.initial_price) * 100);
    const t = tiers.find((x) => x.price_cents === cents);
    if (t) plans[t.id] = id;
    else console.warn(`Whop plan ${id} costs ${p.initial_price}, which matches no bundle price in catalog.json`);
  }
  cache = { at: Date.now(), accountId, plans };
  return cache;
}

export default async (req) => {
  const key = (process.env.WHOP_API_KEY || '').trim();
  if (!key) return json(500, { ok: false, error: 'Checkout is not configured yet (missing WHOP_API_KEY).' });
  const client = new WhopClient({ token: key });
  const origin = new URL(req.url).origin;

  let cfg;
  try { cfg = await config(client, origin); }
  catch (e) { console.error('Whop config failed', e?.statusCode, e?.body || e); return json(502, { ok: false, error: 'Could not reach the payment provider. Please try again.' }); }

  if (req.method === 'GET') return json(200, { ok: true, accountId: cfg.accountId, plans: cfg.plans });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'Method not allowed' });

  let b;
  try { b = await req.json(); } catch { return json(400, { ok: false, error: 'Bad request' }); }
  // Cart: [{ tier, qty }] → Whop line items (one per bundle, quantities summed).
  const qty = {};
  for (const it of Array.isArray(b.items) ? b.items.slice(0, 20) : [{ tier: b.tier, qty: 1 }]) {
    const q = Math.max(1, Math.min(10, Math.floor(Number(it?.qty) || 1)));
    if (!cfg.plans[it?.tier]) return json(400, { ok: false, error: 'A bundle in your cart is not available. Please contact us.' });
    qty[it.tier] = Math.min(20, (qty[it.tier] || 0) + q);
  }
  const line_items = Object.entries(qty).map(([tier, quantity]) => ({ variant_id: cfg.plans[tier], quantity }));
  if (!line_items.length) return json(400, { ok: false, error: 'Your cart is empty.' });
  const summary = Object.entries(qty).map(([t, q]) => `${q}x ${t}`).join(', ');
  if (!clean(b.confirmationToken)) return json(400, { ok: false, error: 'Missing payment details.' });
  const a = b.address || {};
  if (!clean(a.line1) || !clean(a.country, 2) || !clean(b.email)) return json(400, { ok: false, error: 'Please fill in your email and delivery address.' });

  try {
    const p = await client.payments.create({
      account_id: cfg.accountId,
      line_items,
      confirmation_token: clean(b.confirmationToken, 500),
      email: clean(b.email),
      shipping_address: { name: clean(b.name), line1: clean(a.line1), line2: clean(a.line2), city: clean(a.city), state: clean(a.state), postal_code: clean(a.postal_code, 20), country: clean(a.country, 2) },
      metadata: { store: 'ruffmission', cart: summary.slice(0, 200), phone: clean(b.phone, 40) || null },
      return_url: `${origin}/thank-you.html`,
    });
    return json(200, { ok: true, id: p.id, status: p.status, clientSecret: p.client_secret || null });
  } catch (e) {
    console.error('Whop payment failed', e?.statusCode, JSON.stringify(e?.body || e?.message));
    let msg = errMsg(e);
    if (/one per order/i.test(msg)) msg = 'Only one of each bundle can be bought per order right now. Please lower the quantity or contact us.';
    return json(402, { ok: false, error: msg });
  }
};
