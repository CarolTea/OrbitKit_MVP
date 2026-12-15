// Browser-only wallet boundary test. All RPC calls and the Testnet session are mocked.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { hook, target } from "../server/chain.js";
import fs from "node:fs";
const d = JSON.parse(fs.readFileSync("evidence/deposits.json"))[0];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
  args: ["--no-sandbox"],
});
const url = process.env.BASE_URL || "http://127.0.0.1:4173";
try {
  const p = await browser.newPage({ viewport: { width: 375, height: 800 } });
  p.setDefaultTimeout(6000);
  let tracked = false;
  await p.route("**/v1/**", (handler) => {
    const path = new URL(handler.request().url()).pathname;
    if (path.endsWith("/track")) tracked = true;
    return handler.fulfill({
      json: path.endsWith("/preflight")
        ? { bridgeFee: 0 }
        : {
            id: "example",
            mode: "Testnet",
            status: "Awaiting",
            units: 1000000,
            address: d.address,
            mux: d.mux,
            customer: "Ana",
            target: "0x" + target,
            hook: "0x" + hook(d.address),
          },
    });
  });
  await p.route("https://api.devnet.solana.com/**", (handler) => {
    const { id, method } = handler.request().postDataJSON();
    const result = {
      getGenesisHash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
      getTokenAccountBalance: {
        context: { slot: 1 },
        value: {
          amount: "2000000",
          decimals: 6,
          uiAmount: 2,
          uiAmountString: "2",
        },
      },
      getLatestBlockhash: {
        context: { slot: 1 },
        value: {
          blockhash: "11111111111111111111111111111111",
          lastValidBlockHeight: 300,
        },
      },
    }[method];
    return handler.fulfill({ json: { jsonrpc: "2.0", id, result } });
  });
  await p.addInitScript(() => {
    window.solana = {
      connect: async () => ({
        publicKey: "52rfYKBE34DJAoLAYbBqCpUsxozvXuAVcrhM4LdxuFEM",
      }),
      signTransaction: async (tx) => {
        if (
          tx.instructions.length === 1 &&
          tx.instructions[0].data.readUInt32LE(16) === 27
        )
          throw Error("Declined Solana");
        throw Error("Invalid destination");
      },
    };
    let chainId;
    const address = "0x1111111111111111111111111111111111111111";
    window.ethereum = {
      request: async ({ method, params }) => {
        if (method === "wallet_switchEthereumChain") {
          chainId = params[0].chainId;
          return null;
        }
        if (method === "eth_chainId") return chainId;
        if (method === "eth_requestAccounts" || method === "eth_accounts")
          return [address];
        if (method === "eth_call")
          return params[0].data.startsWith("0x70a08231")
            ? "0x" + (2000000).toString(16).padStart(64, "0")
            : "0x" + "0".repeat(64);
        if (method === "eth_sendTransaction")
          throw Object.assign(Error("Declined " + chainId), { code: 4001 });
        throw Error("Unexpected method " + method);
      },
    };
  });
  await p.goto(url + "/?pay=example");
  for (const [source, expected] of [
    ["Solana Devnet", "Declined Solana"],
    ["Ethereum Sepolia", "User rejected"],
    ["Arc Testnet", "User rejected"],
  ]) {
    await p.getByRole("radio", { name: new RegExp(source) }).check();
    await p.getByText("Connect wallet & pay").click();
    await p.getByText("Connect wallet & pay").waitFor();
    const note = await p.getByRole("status").innerText();
    console.log(source, note.slice(0, 120));
    assert.ok(note.includes(expected));
    assert.equal(tracked, false);
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  }
} finally {
  await browser.close();
}
