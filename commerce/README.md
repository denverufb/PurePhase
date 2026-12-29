# PurePhase operations

Staging only. Checkout, Stripe payments, live labels and domain changes are disabled. The admin shell has no data until authenticated. No private addresses or keys belong in Git.

Run node test.mjs (Node 22.13+) inside commerce for SQLite tests and mocked rate responses. Run node build.mjs to bundle the UI before deploying the Worker.

Bind a dedicated D1 database as DB, apply schema.sql, and configure ADMIN_TOKEN (random, at least 32 characters) and SHIPPO_TOKEN (test only) as encrypted Worker secrets. Protect the deployment with Cloudflare Access before accepting any customer data. Use measured parcels including packed weight. Samples are separate from actual orders. No rate lookup buys postage.

The next payment integration requires server-created Stripe Checkout sessions with validated shipping quotes and verified payment events. A standalone buy button is not connected to this service.