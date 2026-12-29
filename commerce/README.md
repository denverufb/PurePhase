# PurePhase Operations

Run node test.mjs with Node 22.13+ and node build.mjs before deploying bundle.txt to the Worker. Bind DB to D1 and apply schema.sql. Configure ADMIN_PASSWORD as an encrypted Worker secret. Login creates an hour-long secure session. ADMIN_TOKEN no longer authenticates.

Use PUBLIC_CHECKOUT=test with CHECKOUT_MODE unset to open /preorder in sandbox mode. Remove PUBLIC_CHECKOUT to close. Keep SHIPPO_TOKEN, STRIPE_TEST_KEY, STRIPE_TEST_PUBLIC and STRIPE_TEST_WEBHOOK separate from SHIPPO_LIVE_TOKEN and the equivalent STRIPE_LIVE_* settings. Each webhook points to /stripe/webhook for checkout.session.completed and checkout.session.expired. No secrets or private addresses belong in Git.

Keep live checkout disabled until shipping, tax, fulfillment and end-to-end tests have been reviewed. The provisional 12 oz parcel is for testing. Quotes do not purchase postage.
