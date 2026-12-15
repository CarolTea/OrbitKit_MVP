# OrbitKit

USDC deposit links for Stellar apps. One treasury can receive payments for multiple customers from Arc Testnet using Circle CCTP V2. The demo identifies recipients by their Stellar muxed ID, even when amounts match.

**Stellar Hacks · Full Orbit | Testnet prototype | Node.js 24.5+**

![OrbitKit showing two deposits of one USDC](evidence/console.png)

## Start without cloning

Run this command from a trusted project folder with Node.js 24.5+ and npm.

```sh
npx --yes https://raw.githubusercontent.com/CarolTea/OrbitKit_MVP/v0.2.0/packages/console.tgz
```

Open http://127.0.0.1:4173 and select **Customers → Add customer**. Use an opaque customer reference. In **Sandbox**, click the customer to create a payment link. No wallet or account is required. Links on 127.0.0.1 work on this device only. The console stores its database and optional Testnet key under `.orbitkit/.private` in the current directory. Keep that directory private. Restart from the same directory to reuse it.

For Testnet stop the console, run the same npx command with ` setup` appended, then restart it. See the funding notes below. These packages are distributed via a versioned GitHub tag. There is no hosted API or npm registry publication yet.

## Run from source

```sh
npm ci
npm test
npm run build
npm start
```

Open http://127.0.0.1:4173. Click **Verify recorded deposits** to replay the two saved message and event pairs and try each credit twice. The check uses a separate in-memory database. A fresh install starts with an empty operational ledger.

For a wallet-free demo, select **Sandbox → New deposit → Create payment link → Simulate deposit**. Replay the event, close the dialog and confirm the balance stayed the same. Repeat for João. Sandbox data is synthetic and kept separate from Testnet. The QR code opens the same checkout URL, so another device must have access to the server.

## Verify the on-chain run

Two burns of 1 USDC from the same Arc wallet arrived at [one Stellar treasury](https://stellar.expert/explorer/testnet/account/GD5C3B7FQJS5RQ7EIPIIOT6EWKQTLGNN7KAE42FB4AFWHGEQT3SNVC5O). The names below are demo labels for recipients. An address does not establish the payer's identity.

| Recipient | Mux ID | Arc Testnet burn | Stellar Testnet mint | Ledger |
|---|---:|---|---|---:|
| Ana | 101 | [35fd…5902](https://explorer.testnet.arc.io/tx/0x35fd703ad022db3be98d4a00e97193d5a06a4d28433d6702c6e23183a2a35902) | [4250…e260](https://stellar.expert/explorer/testnet/tx/42501a4a4a5dc463099d071408511aab994219dc31cab7ff0cd428435688e260) | 6262767 |
| João | 102 | [aed3…b403](https://explorer.testnet.arc.io/tx/0xaed3182e40f3669ca36f9a1ccfe4289363196edec609fb486c73ee28fbecb403) | [6790…2a12](https://stellar.expert/explorer/testnet/tx/679013de4a36869bdcb9898f22057164b35f84c31794524018ae4517aa122a12) | 6262770 |

Run `npm run verify` to query Circle Iris and Stellar RPC directly while these transactions remain in the RPC retention window. This refreshes the evidence fixtures. Testnet resets and history expiry may make live queries unavailable. The offline tests check recorded fields and ledger constraints, without independently validating Circle signatures. Circle's contracts perform attestation verification during settlement.

## Run a fresh cross-chain deposit

1. Stop the app, run `npm run setup`, then `npm start`. Setup creates a disposable Stellar key in .private/stellar, requests Friendbot XLM and opens the Circle USDC trustline. Keep the entire .private directory local.
2. Fund an **Arc Testnet** browser wallet with free test USDC from [Circle Faucet](https://faucet.circle.com). Leave some for Arc gas. Use only test keys.
3. Select Testnet and create a 1 USDC link for Ana. Open the checkout with an injected EVM wallet, approve the allowance if prompted and confirm the burn. Keep the tab open until the hash is recorded. No second burn is needed once a hash exists.
4. The server polls Iris every eight seconds and signs the Stellar mint with the local test account. Compare the two network links after settlement. Repeat with João.
5. For a headless run, a pre-funded disposable Arc Testnet key may instead be stored locally in .private/arc (0x hex, mode 600). Run `node --use-env-proxy --use-system-ca server/arc-proof.ts Ana` once per intended 1 USDC transfer. This script signs and sends immediately.

Only the Arc Testnet → Stellar Testnet route and zero-fee Standard burns are enabled. Amounts range from 0.001 to 100 test USDC with up to six decimal places. Gas is separate. No custom Soroban deployment is required.

## Integrate

Keep the console running. In another terminal inside your app install the SDK. The second package is optional for apps using React 18+.

```sh
npm install https://raw.githubusercontent.com/CarolTea/OrbitKit_MVP/v0.2.0/packages/sdk.tgz
npm install https://raw.githubusercontent.com/CarolTea/OrbitKit_MVP/v0.2.0/packages/react.tgz
```

Save this as `deposit.mjs` and run `node deposit.mjs` on your backend.

```js
import { OrbitKit } from '@orbitkit/sdk'
const kit = new OrbitKit({ apiKey: process.env.ORBIT_API_KEY })
const deposit = await kit.createDeposit({ customerId: 'user-42', amount: '1.25' })
console.log(deposit.checkoutUrl)
```

The default mode is Sandbox. Use `mode: 'Testnet'` after setup. Use a decimal string between 0.001 and 100 USDC with up to six decimal places. The first deposit registers the customer automatically. Subsequent deposits reuse the same muxed ID within that workspace. Use `kit.getDeposit(deposit.id)` to check status. Pass only the session ID to your React app.

```jsx
import { OrbitDeposit } from '@orbitkit/react'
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
| POST | /v1/deposits | JSON containing customer, units and mode |
| GET | /v1/deposits | List workspace sessions |
| GET | /v1/deposits/:id | Read checkout state |
| POST | /v1/deposits/:id/track | Attach the Arc burn hash as JSON field hash |
| POST | /v1/deposits/:id/simulate | Sandbox credit or replay with empty JSON object |
| GET | /v1/chains | Testnet configuration |
| GET | /v1/proof | Verify stored examples in isolation |

Set WEBHOOK_URL and WEBHOOK_SECRET together for an optional, trusted endpoint. Verify X-Orbit-Signature as the hex HMAC-SHA256 of the raw JSON body. Deduplicate by event id, check mode and ignore Sandbox events in any live integration. The SQLite outbox retries until a 2xx response. Delivery is at least once.

## Settlement and scope

The same Stellar forwarder is used for mintRecipient and destinationCaller. The hook contains the full M address. The worker checks the Circle message against the session and verifies both mint_and_forward and the USDC SAC transfer event, including to_muxed_id and the 6 to 7 decimal conversion. A unique nonce and session ID prevent replayed credits. Session and outbox updates commit together.

This MVP assumes a trusted single operator, one worker and a shared treasury and webhook. Workspace keys separate customer lists and deposit history. It lacks production tenant isolation, production key management, full handling of wrong hashes or externally completed mints, independent verification of source order ownership and automatic remediation of failed submissions. If a transfer stalls, inspect the recorded hashes and Circle status before taking action. Never reburn to recover a pending transfer. Muxed IDs are public and share one balance. They do not create separate wallets. No mainnet, fiat PIX or exchange services are included.

Optional browser test after starting the server: `npx playwright install chromium` then `node tests/browser.mjs`. It adds one Sandbox session. Set CHROMIUM to use a system executable. The independent `npm run proof` exercise uses Friendbot XLM and requires setup. It does not perform a CCTP transfer.

[Circle Stellar integration](https://developers.circle.com/cctp/references/stellar) · [Circle quickstart](https://developers.circle.com/cctp/quickstarts/transfer-usdc-stellar-arc) · [Stellar muxed accounts](https://developers.stellar.org/docs/build/guides/transactions/pooled-accounts-muxed-accounts-memos)
