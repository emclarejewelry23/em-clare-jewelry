// Pure helpers for cart checkout (no Netlify imports, so they can be tested on their own).
import crypto from "node:crypto";

export const MAX_ITEMS = 25;
export const HOLD_MINUTES = 31; // Stripe's shortest checkout lifetime is 30 minutes

export function cents(price) {
  const n = Number(price);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

// A piece can go in the cart when it's listed, not sold, and has a price.
export function buyable(p) {
  return Boolean(p && typeof p === "object" && !p.hidden && p.status !== "sold" && cents(p.price) > 0);
}

// The Stripe key lives in Netlify. Newest name wins: WEBSITE_CART_3, then WEBSITE_CART_2,
// WEBSITE_CART and STRIPE_SECRET_KEY. A value that isn't a complete key (e.g. the shortened
// "rk_live_51Ab...XyZ" preview copied from Stripe's key list) is skipped in favour of one that is.
const KEY_NAMES = ["WEBSITE_CART_3", "WEBSITE_CART_2", "WEBSITE_CART", "STRIPE_SECRET_KEY"];
const FULL_KEY = /^(sk|rk)_(live|test)_[A-Za-z0-9]{20,}$/;
export function stripeKey(env) {
  const vals = KEY_NAMES.map((n) => String((env && env[n]) || "").trim()).filter(Boolean);
  return vals.find((v) => FULL_KEY.test(v)) || vals[0] || "";
}

export function settings(env, catalog) {
  const fee = Number(catalog && catalog.shop && catalog.shop.shippingFee);
  return {
    enabled: FULL_KEY.test(stripeKey(env)),
    shippingCents: Number.isFinite(fee) && fee > 0 ? Math.round(fee * 100) : 0,
    tax: String(env.STRIPE_AUTOMATIC_TAX || "").toLowerCase() === "on",
  };
}

// Same rule the storefront uses to show photos, but as a full https address Stripe can load.
export function absUrl(origin, path) {
  if (!path) return "";
  if (/^https:\/\//i.test(path)) return path;
  if (path.startsWith("/")) return origin + path;
  return origin + "/_blob/" + path;
}

// Pieces the webhook has marked sold are kept in a small separate list so they never
// collide with Jennifer's own edits. This lays that list over the catalog.
export function applySold(catalog, sold) {
  if (!catalog || !sold || !Object.keys(sold).length) return catalog;
  return {
    ...catalog,
    products: (catalog.products || []).map((p) => (p && sold[p.id] ? { ...p, status: "sold" } : p)),
  };
}

export function buildSessionParams({ items, origin, cfg, now = Date.now() }) {
  const p = new URLSearchParams();
  p.set("mode", "payment");
  items.forEach((it, i) => {
    const k = `line_items[${i}]`;
    p.set(`${k}[quantity]`, "1");
    p.set(`${k}[price_data][currency]`, "usd");
    p.set(`${k}[price_data][unit_amount]`, String(cents(it.price)));
    if (cfg.tax) p.set(`${k}[price_data][tax_behavior]`, "exclusive");
    p.set(`${k}[price_data][product_data][name]`, String(it.name || "e.m. clare jewelry").trim().slice(0, 250) || "e.m. clare jewelry");
    const img = absUrl(origin, (it.photos || [])[0]);
    if (img) p.set(`${k}[price_data][product_data][images][0]`, img);
    p.set(`${k}[price_data][product_data][metadata][piece_id]`, it.id);
  });
  p.set("shipping_address_collection[allowed_countries][0]", "US");
  p.set("billing_address_collection", "required");
  const s = "shipping_options[0][shipping_rate_data]";
  p.set(`${s}[type]`, "fixed_amount");
  p.set(`${s}[fixed_amount][amount]`, String(cfg.shippingCents));
  p.set(`${s}[fixed_amount][currency]`, "usd");
  p.set(`${s}[display_name]`, cfg.shippingCents ? "Shipping" : "Free shipping");
  if (cfg.tax) {
    p.set(`${s}[tax_behavior]`, "exclusive");
    p.set("automatic_tax[enabled]", "true");
  }
  p.set("custom_fields[0][key]", "notes");
  p.set("custom_fields[0][label][type]", "custom");
  p.set("custom_fields[0][label][custom]", "Notes (e.g., gold or silver clasp)");
  p.set("custom_fields[0][type]", "text");
  p.set("custom_fields[0][optional]", "true");
  p.set("metadata[piece_ids]", items.map((i) => i.id).join(","));
  p.set("success_url", origin + "/?order=thanks");
  p.set("cancel_url", origin + "/?order=canceled&sid={CHECKOUT_SESSION_ID}#shop");
  p.set("expires_at", String(Math.floor(now / 1000) + HOLD_MINUTES * 60));
  return p;
}

// Checks the Stripe-Signature header (https://docs.stripe.com/webhooks#verify-manually).
export function verifyStripeSignature(payload, header, secret, now = Date.now(), toleranceSec = 300) {
  if (!header || !secret) return false;
  let t = "";
  const sigs = [];
  for (const part of String(header).split(",")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === "t") t = v;
    else if (k === "v1") sigs.push(v);
  }
  if (!/^\d+$/.test(t) || !sigs.length) return false;
  if (Math.abs(now / 1000 - Number(t)) > toleranceSec) return false;
  const want = Buffer.from(crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex"));
  return sigs.some((s) => {
    const got = Buffer.from(s);
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  });
}

export function pieceIdsFromSession(session) {
  const raw = session && session.metadata && session.metadata.piece_ids;
  return raw ? String(raw).split(",").map((s) => s.trim()).filter(Boolean) : [];
}
