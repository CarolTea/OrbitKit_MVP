# OrbitKit

**Your app runs on Stellar. Your customers don’t have to.**

[Watch the checkout demo](https://orbitkit-stellar.vercel.app/#video) · [Webhooks](#hosted-webhooks) · [Compare plans](#hosted-service-and-pricing) · [Smart Treasury](#smart-treasury) · [Landing page](https://orbitkit-stellar.vercel.app/) · [Pitch deck (PDF)](https://drive.google.com/file/d/1qO8SvfQuIiHE_qh-8uTCezOEed6R9fOx/view?usp=drive_link) · [Try the simulation](https://orbitkit-stellar.vercel.app/#demo) · [Hosted console](https://orbitkitweb3.vercel.app/) · [Verify transactions](#verify-the-on-chain-run)

**Stellar Hacks · Full Orbit · Testnet MVP**

[Install the SDK from npm](https://www.npmjs.com/package/@orbitkitweb3/sdk/v/0.7.0) · [Direct wallet deposits](#direct)

OrbitKit lets apps accept USDC from three networks and match each deposit to the right customer on Stellar Testnet. Circle CCTP V2 moves the USDC. Your app chooses how to receive it.

- **Standard** uses a shared Stellar account with a distinct muxed ID for each customer.
- **[Direct](#direct)** sends USDC to the customer’s own Stellar wallet. No shared treasury or second payout.
- **[Smart Treasury](#smart-treasury) · Experimental** gives each customer a distinct deposit address on one shared Soroban vault. João deposited from all three networks using ID 102. Maria used ID 103 in the same vault. [Verify the four deposits](#smart-treasury).

| Source | Direct | Standard | Smart Treasury | Wallet and network costs |
|---|---|---|---|---|
| Arc Testnet | [1 verified deposit](#direct) | 2 verified deposits | [2 verified deposits](#smart-treasury) | EVM wallet, USDC |
| Ethereum Sepolia | [1 verified deposit](#direct) | 1 verified deposit | [1 verified deposit](#smart-treasury) | EVM wallet, Sepolia ETH |
| Solana Devnet | [1 verified deposit](#direct) | 1 verified deposit | [1 verified deposit](#smart-treasury) | Phantom-compatible wallet, Devnet SOL for gas and rent |

[Standard receipts](evidence/deposits.json) and [Smart Treasury receipts](evidence/smart) document testnet transactions. [Sandbox simulations](tests/simulated-burns.json) require no wallet. Fiat purchases and payouts are outside this prototype.

## Quick start

Choose the [console](https://github.com/CarolTea/OrbitKit_MVP/tree/v0.7.0/packages) to try the checkout or the [SDK](https://github.com/CarolTea/OrbitKit_MVP/tree/v0.7.0/sdk) to integrate hosted webhooks into your app.

With Node.js 24.5+ and npm, run the local console in a trusted folder.

```sh
npx --yes https://raw.githubusercontent.com/CarolTea/OrbitKit_MVP/v0.7.0/packages/console.tgz
```

Open http://127.0.0.1:4173 and choose **Sandbox**. [Run the walkthrough](#start-without-cloning), [integrate the SDK](#integrate) or [build from source](#run-from-source).

## Who uses OrbitKit?

Wallet and remittance teams building on Stellar can let customers make a first deposit without leaving the app to find a bridge. Developers integrate one checkout and track which customer balance to credit across all supported origins.

**How it works**

1. The backend creates a deposit with an internal customer reference and amount. OrbitKit returns a checkout link.
2. The customer selects a source network and approves the transfer in their wallet. Circle CCTP moves native USDC to Stellar on the test networks.
3. With Direct, record the receipt and refresh the wallet balance. With a shared treasury, check settlement before crediting the customer once. A Stellar muxed ID identifies the account to credit within the shared treasury. It does not prove the payer’s identity.

In the [recorded run](#verify-the-on-chain-run), João kept ID 102 on Arc and Ethereum. Maria used ID 103 on Solana. All four deposits reached the same Stellar account. The hosted Arc receipt below belongs to a separate test treasury.

### Example of a local on-ramp

Imagine Maria buys USDC with Brazilian reais through a provider that only delivers to Solana. Once she has USDC and enough SOL for fees in a compatible wallet, she could choose Solana in OrbitKit to fund a Stellar app. The provider handles the fiat purchase. This is an illustrative use case. The MVP starts with test USDC and has no fiat or Pix integration.

### Hosted service and pricing

**All three models are free to try on testnet.** The prices below are proposals for a future hosted service. No plan is for sale yet.

Customers use the same checkout on Arc, Ethereum and Solana. All three models match deposits to customer IDs. With Direct, the wallet already holds the funds. The choice is where the USDC settles on Stellar.

| | Direct | Standard | Smart Treasury (experimental) |
|---|---|---|---|
| Choose this when | Your users hold their own funds. | Your team already manages funds in a Stellar account. | Your protocol needs funds to arrive in a smart contract. |
| Where USDC lands | The customer’s Stellar wallet | One shared Stellar account | One shared Soroban vault |
| How the app identifies each customer | Verified wallet (`G…`) and deposit ID | A muxed account address (`M…`) | A muxed contract address (`W…`) |
| Proposed monthly fee | **$49 + 0.1% of settled volume** | **$20 + 0.1% of settled volume** | **$99 + 0.1% of settled volume** |
| Example at $100,000 settled per month | $49 + $100 = **$149** | $20 + $100 = **$120** | $99 + $100 = **$199** |

All three models include hosted checkout, settlement tracking and signed webhooks with no setup fee. Network fees are separate. The [Smart Treasury demo](#smart-treasury) uses a shared vault controlled by the test operator. Customers cannot withdraw funds or set individual spending rules.

### Team

We encountered the funding problem while building PigFi on Stellar. **Carol Tavares** (CEO, Product) and **Maycon Rodrigues** (CTO, Engineering) built OrbitKit at ChatPay Go Labs / PigFi.

![OrbitKit showing two deposits of one USDC](evidence/console.png)

## Direct

A customer with USDC on Solana can fund their own Stellar wallet. The app creates a checkout and the customer signs on the source network. Circle’s Stellar forwarder delivers USDC to the specified account. OrbitKit needs no private key for that wallet.

**Try it without a wallet** in the [console](https://orbitkitweb3.vercel.app/). Choose Sandbox → New deposit → Direct → Use sample wallet. A simulation does not move USDC.

Install the [SDK](#integrate) on your backend. Use the address verified for the signed-in customer. Never let a checkout visitor choose or replace the destination.

```js
import { OrbitKit } from "@orbitkitweb3/sdk";

const kit = new OrbitKit({
  baseUrl: "https://orbitkitweb3.vercel.app",
  apiKey: process.env.ORBIT_API_KEY
});

const deposit = await kit.createDeposit({
  customerId: "customer-42",
  amount: "0.10",
  mode: "Testnet",
  treasury: "direct",
  destinationAddress: process.env.VERIFIED_STELLAR_ADDRESS
});
console.log(deposit.checkoutUrl);
```

Use an active Stellar Testnet G account with an authorized USDC trustline and sufficient capacity. OrbitKit checks these conditions on creation and before payment. Keep the trustline open until settlement. These checks cannot establish ownership or guarantee the account will still accept funds after the burn. If settlement stalls, keep the source hash and investigate before trying another transfer.

The CCTP hook binds the recipient and a unique deposit ID to the message. Two equal payments to one wallet can be distinguished even on the same network. The `mux` field here is a workspace reference only. The wallet receives a transfer from the Stellar USDC asset contract during `invoke_host_function`. A history feed filtered to classic `payment` operations can miss it.

Verify the [signed webhook](#hosted-webhooks), match the saved deposit ID, mode, amount, source and `destinationAddress`, then record the receipt once. Refresh the on-chain balance. Adding a second internal credit would count the funds twice.

### Direct testnet receipts

Three independent deposits of 0.10 test USDC to [one test wallet](https://stellar.expert/explorer/testnet/account/GCR62IQJN2GGCTIBYGDLWDU2KLH6N2JOOBCX6XDAH42L7D3QH5QWYC3I). [Inspect the messages and events](evidence/direct).

| Source transaction | Stellar settlement | Ledger |
|---|---|---|
| [Arc Testnet](https://explorer.testnet.arc.io/tx/0xb2d66eaa6a9e555a6714b0958f143c0786f44bea6eaee8f90756e4fdfde8f135) | [5e1b0085…8546a907](https://stellar.expert/explorer/testnet/tx/5e1b008594608d4bbf570e5535d256ecf8e015508938a8cbd2d3ee838546a907) | 6281631 |
| [Ethereum Sepolia](https://sepolia.etherscan.io/tx/0x66e0c7ddec2eac10e38ccbc9a76ae4646963376c41ed3d4904805c295921af5f) | [1e6e8527…6c441163](https://stellar.expert/explorer/testnet/tx/1e6e8527f6eb70fb2c596ca84f051961609243db5a662e801c567ed86c441163) | 6281809 |
| [Solana Devnet](https://explorer.solana.com/tx/TYVFVfWSrkq5dZmbysXmosXj83DwFCyTkYeNjJAQMAD5V8t6GhaNw1kL9fmzC6bPVv41jJBw1k8apRAnu7miA6s?cluster=devnet) | [b41d1e65…4d62a1f9](https://stellar.expert/explorer/testnet/tx/b41d1e65cc9ff5031f0a492858b7c51e93e4a918ff6e9f892655c3f94d62a1f9) | 6281633 |

## Smart Treasury

**Experimental · Test networks only.** Choose **New deposit → Destination → Smart Treasury**. The default remains a Stellar account. Both modes are free to try. Sandbox simulates the checkout. For an actual test transfer choose Testnet and use only faucet USDC. The vault is shared and controlled by the test operator.

After initializing the backend SDK as described [below](#use-the-hosted-api), request a smart deposit with

```js
const smart = await kit.createDeposit({
  customerId: 'user-42', amount: '1.00',
  treasury: 'smart', mode: 'Sandbox'
})
console.log(smart.checkoutUrl)
```

João sent 1 test USDC from Arc and 0.10 each from Ethereum and Solana. All three deposits reached the **same Soroban vault** with the same muxed contract address (ID 102). Maria’s 1 test USDC went to the same vault with ID 103. The app recorded four separate credits. The router reads the W address covered by Circle’s attestation and forwards only the newly received amount. The SDK returns a customer reference and the app reconciles the Stellar event.

| Demo customer | Muxed contract ID | Test USDC | Source transaction | Stellar Testnet | Evidence |
|---|---:|---:|---|---|---|
| João | 102 | 1.00 | [Arc Testnet](https://explorer.testnet.arc.io/tx/0x04faf0718e0310b1811573b4a937c8a5bea9e1c5c9406dd3d3845b468d26df17) | [Ledger 6268415](https://stellar.expert/explorer/testnet/tx/0129a49f47639daa9ef615b116b732b6e40453c535801136d9b454c8c04e288e) | [JSON](evidence/smart/102.json) |
| Maria | 103 | 1.00 | [Arc Testnet](https://explorer.testnet.arc.io/tx/0x41993583b3e9e02f7e93a0a894446adf82e54e2f19833fbafc22cb44fe3e2040) | [Ledger 6268418](https://stellar.expert/explorer/testnet/tx/4c7d166ffa66e1219b274323704aaef5194426ff51daac73a435a2f8217402d8) | [JSON](evidence/smart/103.json) |
| João | 102 | 0.10 | [Ethereum Sepolia](https://sepolia.etherscan.io/tx/0x8ef7d6ce30150f0bfb054f5be6fdc6c8334c0339d92f139dc1349390f57a23e8) | [Ledger 6270134](https://stellar.expert/explorer/testnet/tx/d88679eff1f0e2fa6bd7f2147ac6c1b01046d71cc8edd68090f4de62cc34755e) | [JSON](evidence/smart/ethereum-102.json) |
| João | 102 | 0.10 | [Solana Devnet](https://explorer.solana.com/tx/2vrRFsTCRCZmZN6DvGcDcJyDmAomrtPWpBYZi3599XyE7D5bG8jiNj8UU7DNd7WZhwkxPGXNtghhgBjEKvs2nZJS?cluster=devnet) | [Ledger 6269968](https://stellar.expert/explorer/testnet/tx/fd83b43554259c851ff3cb37291b16f197453e4e57559e76a6050e078a1b0d1d) | [JSON](evidence/smart/solana-102.json) |

[Contract source, build instructions and security limits](contracts/README.md) · [Demo video](evidence/OrbitKit-demo.mp4)

The mint and final transfer are atomic inside the Stellar router call. The burn on the source network is separate. Direct W forwarding failed in an earlier test. Do not bypass the router or repeat a burn to recover a delay.

## Use the hosted API

Open [OrbitKit Cloud](https://orbitkitweb3.vercel.app/) and select **Create free workspace**. Save the key when it appears. Anyone holding it can access that workspace. The dashboard keeps it in session storage until sign-out or tab closure. Store it in your backend secret manager as `ORBIT_API_KEY`. Use **Developers → Revoke workspace key** to invalidate access permanently.

Install `npm install @orbitkitweb3/sdk@0.7.0` and run this in your backend.

```js
import { OrbitKit } from '@orbitkitweb3/sdk'
const kit = new OrbitKit({
  baseUrl: 'https://orbitkitweb3.vercel.app',
  apiKey: process.env.ORBIT_API_KEY,
})
const deposit = await kit.createDeposit({ customerId: 'user-42', amount: '1.25' })
console.log(deposit.checkoutUrl)
```

Use `origin="https://orbitkitweb3.vercel.app"` on the React component. Pass only the session ID to the browser. The default mode is Sandbox. Set `mode: 'Testnet'` for test assets. Standard and Smart Treasury use shared destinations without withdrawals in the demo. Direct settles in the specified Stellar Testnet wallet. Use opaque references and never submit personal data. Session links provide bearer access to that checkout. Enable [signed settlement webhooks](#hosted-webhooks) or check `kit.getDeposit(deposit.id)` on the backend. The public demo limits writes to 30 per minute and 300 per day per workspace. Free hosting can pause after inactivity.

[API status](https://orbitkitweb3.vercel.app/v1/health) · [Hosted Arc burn](https://explorer.testnet.arc.io/tx/0xc063c90fae7052d8c86e6fcde868aec9ae4b23178846be840ea273f1dc264260) · [Stellar settlement](https://stellar.expert/explorer/testnet/tx/483961c9f716089ee3c0a110329d47686e021149ea7284d3a634436f20d4159b) · [Hosted receipt](evidence/hosted-arc.json) · [Operations](hosted/README.md)

## Hosted webhooks

**Get a signed POST when a deposit settles.** In [OrbitKit Cloud](https://orbitkitweb3.vercel.app/), open **Developers → Settlement webhooks**. Both treasury models and all three source networks share this feature. Configuration is per workspace, independent of the Sandbox/Testnet switch.

1. Choose **Use demo receiver** and **Send test event**. Look for `webhook.test` and HTTP 200 in Delivery history. This built-in endpoint checks signatures without crediting a customer.
2. Simulate a deposit in Sandbox. A new `deposit.settled` entry appears. Replaying the checkout must not create another credit.
3. To receive events yourself, enter a public HTTPS path on a project you control under `*.vercel.app`, `*.netlify.app` or `*.supabase.co` (one subdomain, default port, no query string or redirects). Store the one-time signing secret on your server as `ORBIT_WEBHOOK_SECRET`. It is different from your workspace key.

The hosted API accepts authenticated `GET /v1/webhook` for status and the latest 20 deliveries, and `POST /v1/webhook` with actions `configure` (include `url`), `test` and `disable`. The SDK exposes `kit.configureWebhook(url)`, `kit.testWebhook()`, `kit.getWebhook()` and `kit.disableWebhook()`. Configuring again rotates the secret. Replacement, disabling or revoking access cancels pending deliveries. A request already in flight may still arrive.

### Verify the request on your server

This example uses a Fetch API request handler. Supply your own database function for `recordOnce`. Return success only after committing the event. Keep the original request body intact until verification.

```js
import { verifyWebhook, matchesDirectSettlement } from '@orbitkitweb3/sdk'

export async function POST(request) {
  const raw = await request.text()
  const valid = await verifyWebhook(raw, request.headers, process.env.ORBIT_WEBHOOK_SECRET)
  if (!valid) return new Response(null, { status: 401 })
  const event = JSON.parse(raw)
  if (event.type === 'deposit.settled' && event.mode === 'Testnet') {
    // Direct-only receiver. These two functions belong to your application.
    // Load the original SDK response from your own database.
    const expected = await loadSavedDeposit(event.id)
    if (!expected || !matchesDirectSettlement(event, expected)) {
      return new Response(null, { status: 400 })
    }
    // Store once by unique deposit ID. The wallet already received the funds.
    await recordOnce(event.id, event)
  }
  return new Response(null, { status: 204 })
}
```

For Standard and Smart Treasury, use your own checks for the expected model, customer, amount, asset and deposit ID. The Direct helper checks the event against a saved Testnet session after signature verification.

The hosted signature is a hex HMAC-SHA256 over `X-Orbit-Timestamp` (Unix seconds), a dot and the raw UTF-8 JSON, using the secret as text. The SDK checks `X-Orbit-Signature` and a five-minute timestamp window. Deduplicate by `id` even after verification. Test events and Sandbox settlements must never fund a real balance.

Settlement events include the deposit `id`, `customer`, `mux`, `source`, `destination`, `treasury` (`classic`, `direct` or `smart`), `asset`, decimal `amount`, integer `units` (1 USDC = 1,000,000), and `mode`. Direct includes `destinationAddress`. Testnet includes `sourceTx` and `stellar`. A notification confirms the app's settlement record, not who controls the paying wallet.

The worker checks for queued events about every 20 seconds. Non-2xx responses and timeouts retry after at least 30 seconds, 2 minutes and 10 minutes. After four unsuccessful attempts, check `kit.getDeposit(id)` for reconciliation. Do not repeat the transfer. The demo can pause during inactivity.

## Start without cloning

Run this command from a trusted project folder with Node.js 24.5+ and npm.

```sh
npx --yes https://raw.githubusercontent.com/CarolTea/OrbitKit_MVP/v0.7.0/packages/console.tgz
```

Open http://127.0.0.1:4173 and select **Customers → Add customer**. Use an opaque customer reference. In **Sandbox**, click the customer to create a payment link. No wallet or account is required. Links on 127.0.0.1 work on this device only. The console stores its database and optional Testnet key under `.orbitkit/.private` in the current directory. Keep that directory private. Restart from the same directory to reuse it.

For Testnet stop the console, run the same npx command with ` setup` appended, then restart it. See the funding notes below. The local console uses an independent ledger. [Versioned GitHub archives](https://github.com/CarolTea/OrbitKit_MVP/tree/v0.7.0/packages) are also available.

## Run from source

Use Node.js 24.5+ and npm. If you already cloned the repository, start with `npm ci` in the project root.

```sh
git clone https://github.com/CarolTea/OrbitKit_MVP.git
cd OrbitKit_MVP
npm ci
npm test
npm run build
npm start
```

Open http://127.0.0.1:4173. Click **Verify recorded deposits** to replay the saved message and event pairs and try each credit twice. The check uses a separate in-memory database. A fresh install starts with an empty operational ledger.

For a wallet-free demo, select **Sandbox → New deposit → Create payment link → Simulate deposit**. Replay the event, close the dialog and confirm the balance stayed the same. Repeat for João and Maria, selecting a different network each time. Open Deposits to compare origins and customer IDs. Sandbox data is synthetic and kept separate from Testnet. The QR code opens the same checkout URL, so another device must have access to the server.

## Verify the on-chain run

Each deposit below delivered 1 test USDC to [one Stellar treasury](https://stellar.expert/explorer/testnet/account/GD5C3B7FQJS5RQ7EIPIIOT6EWKQTLGNN7KAE42FB4AFWHGEQT3SNVC5O). The names are demo labels. The same customer keeps the same muxed ID across networks.

| Recipient | Mux ID | Origin | Source burn | Stellar Testnet mint | Ledger |
|---|---:|---|---|---|---:|
| Ana | 101 | Arc Testnet | [0x35fd…35902](https://explorer.testnet.arc.io/tx/0x35fd703ad022db3be98d4a00e97193d5a06a4d28433d6702c6e23183a2a35902) | [42501a…8e260](https://stellar.expert/explorer/testnet/tx/42501a4a4a5dc463099d071408511aab994219dc31cab7ff0cd428435688e260) | 6262767 |
| João | 102 | Arc Testnet | [0xaed3…cb403](https://explorer.testnet.arc.io/tx/0xaed3182e40f3669ca36f9a1ccfe4289363196edec609fb486c73ee28fbecb403) | [679013…22a12](https://stellar.expert/explorer/testnet/tx/679013de4a36869bdcb9898f22057164b35f84c31794524018ae4517aa122a12) | 6262770 |
| Maria | 103 | Solana Devnet | [2NHzzT…XNEHL](https://explorer.solana.com/tx/2NHzzTPdaoV4p4eVskf2Ef9ocFu1L7imiwBfYpBTyx98ReMFaXYEgTuBbCafn4aiiVWsLfHoFZraUxRWXqgXNEHL?cluster=devnet) | [874811…ff025](https://stellar.expert/explorer/testnet/tx/874811fbaa589e980937d77cbb4dd998f5a30b34ceefeda2a482999d088ff025) | 6263328 |
| João | 102 | Ethereum Sepolia | [0xf3b0…b5677](https://sepolia.etherscan.io/tx/0xf3b0d78318eafba765534d8bb7c49a3068c7acbcdead5eab7fadca56405b5677) | [7c4376…8313f](https://stellar.expert/explorer/testnet/tx/7c43761682d6090f95432738c3b946a26a94c368f81d6d3782fb53985f68313f) | 6263451 |

Run `npm run verify` to query Circle Iris and Stellar RPC directly while these transactions remain in the RPC retention window. This refreshes the evidence fixtures. Testnet resets and history expiry may make live queries unavailable. The offline tests check recorded fields and ledger constraints, without independently validating Circle signatures. Circle's contracts perform attestation verification during settlement.

## Run a fresh cross-chain deposit

1. Stop the app, run `npm run setup`, then `npm start`. Setup creates a disposable Stellar key in .private/stellar, requests Friendbot XLM and opens the Circle USDC trustline. Keep the entire .private directory local.
2. Fund the chosen network with test USDC from [Circle Faucet](https://faucet.circle.com). Allow extra USDC on Arc, ETH on Sepolia or [SOL on Devnet](https://faucet.solana.com). Use only test keys.
3. Select Testnet and create a 1 USDC link for Ana. Select the source at checkout. For Arc or Ethereum use an injected EVM wallet and approve the allowance if prompted. For Solana use Phantom in Devnet mode with USDC in the associated token account. Confirm one burn per session. Keep the tab open until the hash is recorded. No second burn is needed once a hash exists.
4. The server polls Iris every eight seconds and signs the Stellar mint with the local test account. Compare the two network links after settlement. Repeat with João.
5. For a headless run, a pre-funded disposable Arc Testnet key may instead be stored locally in .private/arc (0x hex, mode 600). Run `node --use-env-proxy --use-system-ca server/arc-proof.ts Ana` once per intended 1 USDC transfer. This script signs and sends immediately.

The checkout checks that Circle offers a zero-fee Standard burn for the chosen route before signing. Network finality varies. A session is for one payer. Opening the same link in multiple wallets and signing twice can burn twice even though the ledger credits only once. Amounts range from 0.001 to 100 test USDC with up to six decimal places. Gas is separate. No custom Soroban deployment is required.

## Integrate

For local development keep the console running. For hosted use follow [the hosted guide](#use-the-hosted-api). In another terminal inside your app install the SDK. The second package is optional for apps using React 18+.

```sh
npm install @orbitkitweb3/sdk@0.7.0
npm install @orbitkitweb3/react@0.5.0
```

Save this as `deposit.mjs` and run `node deposit.mjs` on your backend.

```js
import { OrbitKit } from '@orbitkitweb3/sdk'
const kit = new OrbitKit({ apiKey: process.env.ORBIT_API_KEY })
const deposit = await kit.createDeposit({ customerId: 'user-42', amount: '1.25' })
console.log(deposit.checkoutUrl)
```

The default mode is Sandbox. Use `mode: 'Testnet'` after setup. Use a decimal string between 0.001 and 100 USDC with up to six decimal places. The first deposit registers the customer automatically. Subsequent deposits reuse that customer reference within the workspace. Direct still requires the verified G address on each request. Use `kit.getDeposit(deposit.id)` to check status. Pass only the session ID to your React app.

```jsx
import { OrbitDeposit } from '@orbitkitweb3/react'
export function Checkout({ sessionId }) {
  return <OrbitDeposit sessionId={sessionId} />
}
```

For a different server set the SDK's `baseUrl` and the component's `origin`. Some wallets require the standalone checkout. Session URLs are bearer links. With ORBIT_API_KEY set, listing and creating sessions requires a bearer token. Enter it under Developers for a local console. Without it the local demo is open. Do not expose this server to the public.

Use **Developers → Create workspace key** as operator. Save the key on your backend and use **Set console key** to view that workspace. Only a SHA-256 digest is stored in the database. Clear the console key to return to the open local demo, or supply the operator key if configured. Keep keys out of frontend code. Anyone with a checkout link can read that deposit and use its checkout actions.

| Method | Path | Action |
|---|---|---|
| POST | /v1/workspaces | Operator creates a workspace with an empty JSON object and gets its key once |
| POST | /v1/customers | Register or look up a customer using JSON with a customer field |
| POST | /v1/deposits | JSON containing customer, units, mode and optional treasury (classic, direct or smart, with destinationAddress required for direct) |
| GET | /v1/deposits | List workspace sessions |
| GET | /v1/deposits/:id | Read checkout state |
| POST | /v1/deposits/:id/preflight | Check account trustline or pinned vault and router, plus Standard fees |
| POST | /v1/deposits/:id/track | Send source and hash (case-sensitive base58 signature for Solana, 0x hash for EVM) |
| POST | /v1/deposits/:id/simulate | Sandbox credit or replay with empty JSON object |
| GET | /v1/chains | Testnet configuration |
| GET | /v1/proof | Verify stored examples in isolation |

For all three models use `arc`, `ethereum` or `solana` as the source for simulation, preflight and tracking. Legacy requests default to Arc. A settled webhook includes `source`, `destination` and, on Testnet, `sourceTx` and `stellar`.

**Local console only.** The local signature format differs from hosted webhooks. Set WEBHOOK_URL and WEBHOOK_SECRET together for an optional, trusted endpoint. Verify X-Orbit-Signature as the hex HMAC-SHA256 of the raw JSON body. Deduplicate by event id, check mode and ignore Sandbox events in any live integration. The SQLite outbox retries until a 2xx response. Delivery is at least once.

## Settlement and scope

The same Stellar forwarder is used for mintRecipient and destinationCaller. The standard hook contains the full M address. Direct encodes the G address and deposit UUID. Smart Treasury uses a router C address with a W suffix. The worker checks the Circle message against the session and verifies both mint_and_forward and the USDC SAC transfer event, including to_muxed_id for shared destinations and the 6 to 7 decimal conversion. A unique nonce and session ID prevent replayed credits. Session and outbox updates commit together.

This MVP assumes a trusted single operator, one worker and shared treasury infrastructure. The local console uses one operator webhook. Hosted webhook settings are isolated by workspace. Workspace keys separate customer lists and deposit history. It lacks production tenant isolation, production key management, full handling of wrong hashes or externally completed mints, independent verification of source order ownership and automatic remediation of failed submissions. If a transfer stalls, inspect the recorded hashes and Circle status before taking action. Never reburn to recover a pending transfer. Muxed IDs are public and share one balance. They do not create separate wallets. No mainnet, fiat PIX or exchange services are included.

Optional browser test after starting the server: `npx playwright install chromium` then `node tests/browser.mjs`. It adds Sandbox sessions across all three models. Run `node tests/wallet.mjs` to check mocked wallet rejection on mobile without broadcasting. Set CHROMIUM to use a system executable. The independent `npm run proof` exercise uses Friendbot XLM and requires setup. It does not perform a CCTP transfer.

[Circle Stellar integration](https://developers.circle.com/cctp/references/stellar) · [Circle quickstart](https://developers.circle.com/cctp/quickstarts/transfer-usdc-stellar-arc) · [Stellar muxed accounts](https://developers.stellar.org/docs/build/guides/transactions/pooled-accounts-muxed-accounts-memos)
