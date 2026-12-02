// Cart checkout: turns the pieces in a shopper's cart into one Stripe Checkout page.
import { json, store, readCatalog, stripeApi } from "../lib/shop.mjs";
import { MAX_ITEMS, HOLD_MINUTES, buyable, settings, buildSessionParams } from "../lib/checkout-core.mjs";

async function expire(sid) {
  try { await stripeApi(`/checkout/sessions/${encodeURIComponent(sid)}/expire`, { method: "POST" }); } catch {}
}

export default async (req) => {
  const s = store();
  const origin = new URL(req.url).origin;

  if (req.method === "GET") {
    const { enabled, tax } = settings(process.env, null);
    return json({ enabled, tax }); // the page reads the shipping charge from Shop details
  }
  if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405);

  let body = {};
  try { body = await req.json(); } catch {}
  const cfg0 = settings(process.env, null);
  if (!cfg0.enabled) return json({ error: "Card checkout isn't switched on yet.", code: "not_configured" }, 503);

  const holds = (await s.get("holds", { type: "json" })) || {};
  const now = Date.now();
  let holdsChanged = false;
  function dropSession(sid) {
    for (const id of Object.keys(holds)) if (holds[id].sid === sid) { delete holds[id]; holdsChanged = true; }
  }

  // The shopper came back from Stripe without paying, or is starting over: free their pieces.
  for (const sid of [body.release, body.prev]) {
    if (typeof sid === "string" && /^cs_[A-Za-z0-9_]{10,200}$/.test(sid)) { await expire(sid); dropSession(sid); }
  }
  if (body.release && !body.ids) {
    if (holdsChanged) await s.setJSON("holds", holds);
    return json({ released: true });
  }

  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((x) => typeof x === "string"))] : [];
  if (!ids.length) return json({ error: "Your cart is empty." }, 400);
  if (ids.length > MAX_ITEMS) return json({ error: `Please check out ${MAX_ITEMS} pieces or fewer at a time.` }, 400);

  let catalog;
  try { catalog = await readCatalog(req); } catch { return json({ error: "The shop couldn't load. Please try again." }, 502); }
  const byId = new Map((catalog.products || []).map((p) => [p && p.id, p]));
  const sold = ids.filter((id) => !buyable(byId.get(id)));
  if (sold.length) return json({ error: "Some pieces in your cart are no longer available.", sold }, 409);

  // One-of-a-kind pieces: if someone else has this piece open in checkout, wait for them.
  const busy = [];
  for (const id of ids) {
    const h = holds[id];
    if (!h) continue;
    if (h.until < now) { delete holds[id]; holdsChanged = true; continue; }
    let status = "open";
    try { status = (await stripeApi(`/checkout/sessions/${encodeURIComponent(h.sid)}`)).status; } catch {}
    if (status === "open") busy.push(id);
    else dropSession(h.sid);
  }
  if (busy.length) {
    if (holdsChanged) await s.setJSON("holds", holds);
    return json({ error: "Someone is checking out with this piece right now. Please try again in a little while.", busy }, 409);
  }

  const items = ids.map((id) => byId.get(id));
  const cfg = settings(process.env, catalog);
  let session;
  try {
    session = await stripeApi("/checkout/sessions", { method: "POST", body: buildSessionParams({ items, origin, cfg, now }) });
  } catch (e) {
    console.error("Stripe checkout failed:", e.message);
    const detail = `${e.status || ""} ${e.message || ""}`.replace(/(sk|rk|pk|whsec)_[A-Za-z0-9_*]+/g, "[key]").trim().slice(0, 240);
    return json({ error: "Checkout couldn't start. Please try again, or email the shop.", detail }, 502);
  }
  const until = now + HOLD_MINUTES * 60 * 1000;
  for (const id of ids) holds[id] = { sid: session.id, until };
  await s.setJSON("holds", holds);
  return json({ url: session.url, id: session.id });
};

export const config = { path: "/api/checkout" };
