# Hosted demo operations

The production URL for the **test networks only** demo is https://orbitkitweb3.vercel.app. The Vercel project serves a Vite build and forwards /v1 requests to the Supabase Edge Function. No private credentials are required on Vercel. Deployment was manual. Pushing a commit to GitHub does not update the running services.

## Reproduce in a separate Supabase project

1. Apply [schema.sql](schema.sql) to an empty project. The orbit schema must stay private. There are no RLS policies for browser roles. Access is restricted to the backend.
2. Run `npm ci` and `node hosted/bundle.mjs` from the repository root. Deploy the files in `artifacts/orbit-edge/` as the function `orbit` with entrypoint `hosted/index.js`. The gateway JWT check is disabled because the handler authenticates workspace bearer keys, one-time worker tickets and public checkout UUIDs. It uses the default SUPABASE_DB_URL with prepared statements disabled.
3. Set PROJECT_REF to the project's reference in [cron.sql](cron.sql) before applying it. The first invocation generates a new Testnet-only signing key in Supabase Vault, requests Friendbot funding and opens the USDC trustline. Never export the seed. Later invocations run every 20 seconds when work is due. The database issues a one-time ticket, and a 100-second lease serializes work for this treasury. Each invocation advances one transfer. The worker persists the Stellar hash before submission. A deposit goes to Review after 240 attempts or on a message mismatch. Inspect Circle and Stellar before taking any recovery action. Never repeat a burn to recover a delayed payment.
4. In vercel.json point the rewrite at that project. Deploy the Vite frontend from index.html, src, sdk, package.json, package-lock.json, tsconfig.json and vercel.json. The hosted flag is set by the build command. Do not upload local working directories, databases or credentials.
5. Check /v1/health and run `ORBIT_URL=https://your-host node tests/hosted.mjs`. The test creates two workspaces and a Sandbox deposit, then revokes its keys. It never signs transactions.

The database retains session records after key revocation. Use random customer references only. Signed webhooks remain local-only. The demo is for low traffic. It does not guarantee uptime, recovery, identity verification or protection against malicious submissions. Supabase free projects may pause after inactivity.
