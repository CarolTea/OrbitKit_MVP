import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate, verifyEvents } from "../server/bridge.js";
import { issuer, directHook, checkDirect } from "../server/chain.js";
import { Keypair } from "@stellar/stellar-sdk";
const read = (name) =>
  JSON.parse(readFileSync("evidence/direct/" + name + "102.json"));
const { record: r } = read("");
test("Direct binds source, recipient, session and amount across three origins", () => {
  const receipts = ["", "ethereum-", "solana-"].map(read);
  assert.deepEqual(
    receipts.map((x) => x.record.source),
    ["arc", "ethereum", "solana"],
  );
  for (const k of ["id", "nonce", "stellar"])
    assert.equal(new Set(receipts.map((x) => x.record[k])).size, 3);
  for (const { record: d, message, events } of receipts) {
    assert.equal(d.address, r.address);
    assert.equal(validate(message, d), d.nonce);
    verifyEvents(events, d);
    const address = Keypair.random().publicKey();
    for (const change of [
      { address, base: address },
      { units: 123 },
      { id: crypto.randomUUID() },
      { source: d.source === "arc" ? "ethereum" : "arc" },
    ])
      assert.throws(() => validate(message, { ...d, ...change }));
    assert.throws(() => verifyEvents(events, { ...d, address, base: address }));
    assert.throws(() => verifyEvents(events, { ...d, units: 123 }));
  }
});
test("Direct rejects invalid accounts and unavailable USDC capacity", async (t) => {
  for (const a of [issuer, "M" + r.address.slice(1), "G123", null])
    assert.throws(() => directHook(a, r.id));
  const b = {
    asset_code: "USDC",
    asset_issuer: issuer,
    is_authorized: true,
    limit: "1.0000000",
    balance: "0.9000000",
    buying_liabilities: "0.0000000",
  };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ account_id: r.address, balances: [b] }),
  );
  await checkDirect(r.address, 100000);
  await assert.rejects(checkDirect(r.address, 100001));
  b.is_authorized = false;
  await assert.rejects(checkDirect(r.address, 1));
  b.asset_code = "X";
  await assert.rejects(checkDirect(r.address, 1));
});
import { OrbitKit, matchesDirectSettlement } from "../sdk/index.ts";
import { event } from "../hosted/webhooks.js";
test("Direct SDK rejects a fallback treasury, address or order substitution and a modified hook", async (t) => {
  const kit = new OrbitKit();
  const input = {
    treasury: "direct",
    customerId: r.customer,
    amount: "0.10",
    mode: "Testnet",
    destinationAddress: r.address,
  };
  const session = { ...r, hook: "0x" + directHook(r.address, r.id) };
  let change = {};
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ...session, ...change }),
  );
  assert.equal((await kit.createDeposit(input)).id, r.id);
  for (change of [
    { treasury: undefined },
    { address: issuer },
    { base: issuer },
    { id: crypto.randomUUID() },
    { hook: "0x" },
    { units: 1 },
    { mode: "Sandbox" },
    { customer: "another" },
  ])
    await assert.rejects(kit.createDeposit(input), /mismatch/);
  await assert.rejects(
    kit.createDeposit({ ...input, destinationAddress: undefined }),
    /Direct requires/,
  );
  await assert.rejects(
    kit.createDeposit({ ...input, treasury: "smart" }),
    /Direct requires/,
  );
});
test("Direct webhook must match the original order, wallet and network", () => {
  const payload = event(r);
  assert(matchesDirectSettlement(payload, r));
  for (const change of [
    { treasury: "classic" },
    { destinationAddress: issuer },
    { mode: "Sandbox" },
    { units: 1 },
    { id: crypto.randomUUID() },
    { source: "ethereum" },
    { stellar: undefined },
    { asset: "XLM" },
    { destination: "another" },
    { customer: "another" },
  ])
    assert(!matchesDirectSettlement({ ...payload, ...change }, r));
});
