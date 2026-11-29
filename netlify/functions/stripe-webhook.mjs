// Stripe tells the shop when a checkout is paid, so the pieces are marked Sold automatically.
import { json, store } from "../lib/shop.mjs";
import { verifyStripeSignature, pieceIdsFromSession } from "../lib/checkout-core.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const secret = process.env.STRIPE_WEBHOOK_SECRET || "";
  if (!secret) return json({ error: "STRIPE_WEBHOOK_SECRET isn't set" }, 503);

  const payload = await req.text();
  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret)) {
    return json({ error: "Bad signature" }, 400);
  }
  let event;
  try { event = JSON.parse(payload); } catch { return json({ error: "Bad payload" }, 400); }

  const session = event && event.data && event.data.object;
  const ids = pieceIdsFromSession(session);
  if (!ids.length) return json({ received: true }); // not a cart checkout (e.g. an old payment link)

  const s = store();
  const holds = (await s.get("holds", { type: "json" })) || {};
  let holdsChanged = false;
  for (const id of Object.keys(holds)) {
    if (holds[id].sid === session.id) { delete holds[id]; holdsChanged = true; }
  }

  const paid =
    (event.type === "checkout.session.completed" && session.payment_status === "paid") ||
    event.type === "checkout.session.async_payment_succeeded";
  if (paid) {
    const sold = (await s.get("sold", { type: "json" })) || {};
    const at = new Date().toISOString();
    for (const id of ids) if (!sold[id]) sold[id] = { at, session: session.id };
    await s.setJSON("sold", sold);
  }
  if (holdsChanged) await s.setJSON("holds", holds);
  return json({ received: true });
};

export const config = { path: "/api/stripe-webhook" };
