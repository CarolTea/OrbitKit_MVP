import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { destination, smartAddress, vault, router } from "../server/chain.js";
import { validate, verifyEvents } from "../server/bridge.js";
import { ledger } from "../server/store.js";
const receipts = [102, 103].map((id) =>
  JSON.parse(
    fs.readFileSync(
      new URL("../evidence/smart/" + id + ".json", import.meta.url),
    ),
  ),
);
test("One router, one vault, two distinct attested W recipients", () => {
  const db = ledger(":memory:");
  try {
    for (const [i, { record: r, message, events }] of receipts.entries()) {
      assert.equal(r.mux, 102 + i);
      const dest = destination(null, r.mux, "smart");
      assert.equal(r.base, vault);
      assert.equal(r.router, router);
      assert.equal(r.address, dest.address);
      assert.ok(message.endsWith(dest.hook.slice(2)));
      assert.equal(validate(message, r), r.nonce);
      verifyEvents(events, r);
      const credit = { ...r, id: String(r.mux), mode: "Testnet" };
      assert.ok(db.settle(credit));
      assert.equal(db.settle({ ...credit, id: "duplicate" }), false);
    }
    assert.equal(db.list().length, 2);
  } finally {
    db.db.close();
  }
});
test("Reject swapped W, wrong vault, amount, route, missing transfer and wrong receipt", () => {
  const [{ record: r, message, events }, other] = receipts;
  for (const change of [
    { mux: 103, address: smartAddress(103) },
    { router: vault },
    { base: router },
    { units: 2000000 },
    { source: "ethereum" },
  ])
    assert.throws(() => validate(message, { ...r, ...change }));
  assert.throws(() => verifyEvents(other.events, r));
  assert.throws(() => verifyEvents(events, { ...r, mux: 103 }));
  assert.throws(() =>
    verifyEvents(
      events.filter((e) => e.contractId === router),
      r,
    ),
  );
  assert.throws(() => destination(null, 102, "unknown"));
});
