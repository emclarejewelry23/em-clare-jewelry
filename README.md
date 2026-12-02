# e.m. clare jewelry — website

The shop site for e.m. clare jewelry, hosted on Netlify.

- **Shoppers** browse the collection, add pieces to a cart and pay through Stripe Checkout.
- **Jennifer** taps **Shop login** at the bottom of the site, enters the shop password, and uses the same Manage shop panel she used on Claude: add pieces, upload photos, edit text, then **Publish changes**.
- Her published changes and uploaded photos are saved in Netlify (Netlify Blobs). The site doesn't need to be redeployed when she edits.

## What's in here

| Path | What it is |
| --- | --- |
| `public/index.html` | The whole storefront and the shop manager |
| `public/logo.webp` | Logo |
| `public/seed/` | Starting catalog (Jennifer's 30 pieces) and photos, used until her first publish on Netlify |
| `netlify/functions/` | Small server pieces: login, save the shop, upload photos, serve photos, cart checkout, Stripe webhook |
| `netlify.toml`, `package.json` | Netlify settings |

## One-time setup (about 20 minutes)

1. **Put the code on GitHub.** Create a private repository named `em-clare-jewelry` and upload this folder's contents, keeping the folder structure.
2. **Create the Netlify site.** At netlify.com, sign up (Jennifer's email is fine, so she owns it), choose **Add new project → Import an existing project → GitHub**, and pick the repository. Leave the build settings as they are and deploy.
3. **Set the shop password.** In Netlify, open the site, then **Project configuration → Environment variables → Add a variable**:
   - Key: `ADMIN_PASSWORD`
   - Value: a password of 8 or more characters that only Jennifer (and you) know
   Then go to **Deploys → Trigger deploy → Deploy project** so the password takes effect.
4. **Test it.** Open the site, tap **Shop login** at the bottom, sign in, change something small, and tap **Publish changes**. Open the site in a private window to confirm shoppers see it.
5. **Connect the domain.** In Netlify, **Domain management → Add a domain**. Buy one through Netlify or point an existing one at Netlify. HTTPS is set up automatically.
6. **Choose a plan.** The Free plan pauses the site if it runs out of monthly credits. For a store, the Personal plan is the safer choice.

Never send the shop password by text or email. Share it in person or by phone, and change it in Netlify (step 3) if it's ever exposed. Changing it signs everyone out.

## Payments (Stripe cart checkout)

Shoppers add pieces to a cart and pay in one Stripe Checkout. Each piece's name, price and main photo are sent to Stripe automatically, so new pieces need no extra setup. Paid pieces are marked **Sold** on the site automatically, and a piece in someone's checkout is held for 30 minutes so it can't sell twice.

The cart only appears once the two settings below are in Netlify. Until then, each piece's **Checkout link** (a Stripe Payment Link) is used as before.

1. **Stripe key.** In Stripe: **Developers → API keys → Create restricted key**. Name it "Website cart" and give it **Write** access to *Checkout Sessions*, *Products*, *Prices* and *Shipping rates* (everything else: None). Copy the key (starts with `rk_live_`) straight into Netlify: **Project configuration → Environment variables → Add a variable**, key `WEBSITE_CART_3` (the site also reads `WEBSITE_CART_2`, `WEBSITE_CART` or `STRIPE_SECRET_KEY`, preferring the newest name that holds a complete key). Use the full key from **Reveal**, not the shortened `rk_live_…` preview in the key list.
2. **Webhook.** In Stripe: **Developers → Webhooks → Add endpoint**. URL: `https://emclarejewelry.com/api/stripe-webhook`. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`. Save, click **Reveal** under *Signing secret*, and add it in Netlify as `STRIPE_WEBHOOK_SECRET`.
3. **Redeploy** (Deploys → Trigger deploy) so the settings take effect.

Whenever either value is changed later (for example, a new Stripe key), redeploy again. Running functions keep the old value until the next deploy.

Optional:
- **Shipping charge:** Jennifer sets it in **Manage shop → Shop details** (0 = free shipping).
- **Sales tax:** after Stripe Tax is set up with her Texas registration, add `STRIPE_AUTOMATIC_TAX` = `on` in Netlify and redeploy.

Never paste Stripe keys into email, text or chat; copy them directly from Stripe into Netlify.

## Backups

Each publish keeps the previous version under the key `catalog-previous` in the `shop` blob store, viewable in Netlify under **Blobs**.
