# PurePhase Operations

Run node test.mjs with Node 22.13+ in a clean process. The build compiles admin assets into bundle.txt. The Worker requires D1 binding DB with schema.sql and encrypted ADMIN_PASSWORD, STRIPE_LIVE_KEY, STRIPE_LIVE_PUBLIC, STRIPE_LIVE_WEBHOOK and SHIPPO_LIVE_TOKEN. Keep the old sandbox webhook signing key for outstanding expirations. Never commit credentials.

Set STORE_LAUNCH to live-mo only for paid preorders with the Missouri registration in Stripe Tax. Remove it to close new checkouts. Open Stripe sessions may still complete. The public site calls /store from https://www.purephase.shop only. Purchases use the Stripe skin care tax code, $14.99 in USD, one bottle per order and Shippo rates using the stored parcel or the approved 12 oz estimate. Stripe collects the final address. Compare flagged orders before shipping. Buy labels separately. Update tracking after dispatch. Refunds must be handled and reconciled separately in Stripe.

Deploy the public site as a Cloudflare Pages direct upload to purephase-storefront. The archive root must contain the site's public assets and _headers, never the commerce folder. DNS is managed in Hostinger. GitHub updates alone do not update the Pages deployment.
