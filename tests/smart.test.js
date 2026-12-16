import { receiptName } from "../server/routes.js";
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

test("João keeps a single W address across Smart Treasury sources, with one credit per attestation", () => {
  const db = ledger(":memory:");
  const joao = receipts[0].record;
  const hashes = new Set();
  try {
    for (const source of ["arc", "solana", "ethereum"]) {
      const name = receiptName({ ...joao, source });
      const {
        record: r,
        message,
        events,
      } = JSON.parse(
        fs.readFileSync(new URL("../evidence/" + name, import.meta.url)),
      );
      assert.equal(r.source, source);
      assert.equal(r.customer, joao.customer);
      assert.equal(r.address, joao.address);
      assert.equal(r.mux, joao.mux);
      assert.equal(r.router, router);
      assert.equal(r.base, vault);
      assert.equal(r.treasury, "smart");
      assert.equal(validate(message, r), r.nonce);
      verifyEvents(events, r);
      hashes.add(r.stellar);
      assert.equal(db.settle(r), true);
      assert.equal(db.settle({ ...r, id: r.id + "-retry" }), false);
      for (const wrong of [
        "arc",
        "ethereum",
        "solana",
        undefined,
        "unknown",
      ].filter((x) => x !== source)) {
        assert.throws(() => validate(message, { ...r, source: wrong }));
      }
      assert.throws(() =>
        validate(message, {
          ...r,
          mux: 103,
          address: receipts[1].record.address,
        }),
      );
      assert.throws(() => validate(message, { ...r, units: r.units + 1 }));
      assert.throws(() =>
        verifyEvents(events, {
          ...r,
          mux: 103,
          address: receipts[1].record.address,
        }),
      );
    }
    assert.equal(hashes.size, 3);
    assert.equal(db.list().length, 3);
  } finally {
    db.db.close();
  }
});
