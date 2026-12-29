# PurePhase Operations

The dashboard uses ADMIN_TOKEN and DB. Generate bundle.txt with node build.mjs. Run node test.mjs on Node 22.13+ for simulated Shippo, Stripe and D1 checks. The UI is served from / and the checkout from /preorder. No credentials belong in Git. Supply only encrypted credentials.

Shipping uses SHIPPO_TOKEN for tests, SHIPPO_LIVE_TOKEN for live quotes. The one-bottle estimate (5 x 2 x 3 in, 12 oz) is replaced by a measured parcel when saved. Rates never purchase postage.

Set each environment's STRIPE_TEST_KEY, STRIPE_TEST_PUBLIC and STRIPE_TEST_WEBHOOK or corresponding STRIPE_LIVE_* variables. Use restricted Checkout Sessions write access. Subscribe /stripe/webhook to checkout.session.completed and checkout.session.expired. Keep test and live signing secrets separate. Set PUBLIC_CHECKOUT=enabled only when ready to expose checkout. Default mode is test. Live additionally requires CHECKOUT_MODE=live and TAX_REVIEWED=yes. STRIPE_TAX=enabled requests automatic tax. Review tax, fulfillment and cancellation terms, abuse controls and real parcel before launch. Use separate staging access and verify live dashboard and orders before selling.

A Checkout Session lasts 35 minutes. Matching signed expiry events release the reservation. Payment status is updated only from verified matching webhooks. Check undelivered events in Stripe. This build does not buy labels, send promotions, or sync refunds.