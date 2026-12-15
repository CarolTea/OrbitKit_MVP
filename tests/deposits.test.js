import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validate, verifyEvents } from "../server/bridge.js";
import { mux } from "../server/chain.js";
import { ledger, sign } from "../server/store.js";
const read = (f) => JSON.parse(fs.readFileSync("evidence/" + f + ".json"));
const rows = read("deposits");
for (const row of rows) {
  const { message, events } = JSON.parse(
    fs.readFileSync("evidence/" + receiptName(row)),
  );
  test("Confirmed deposit " + (row.source ?? "arc") + " " + row.mux, () => {
    assert.equal(row.address, mux(row.base, row.mux));
    assert.equal(validate(message, row), row.nonce);
    verifyEvents(events, row);
  });
  test(
    "Reject amount mismatch and wrong mux " +
      (row.source ?? "arc") +
      " " +
      row.mux,
    () => {
      assert.throws(() => validate(message, { ...row, units: 3 }));
      assert.throws(() => verifyEvents(events, { ...row, mux: 999 }));
      assert.throws(() => verifyEvents(events.slice(0, 0), row));
      assert.throws(() =>
        validate(
          message,
          rows.find((x) => x.mux !== row.mux),
        ),
      );
    },
  );
}
test("Multiple deposits, one treasury, replay blocked across sessions", () => {
  const l = ledger(":memory:");
  assert.equal(new Set(rows.map((r) => r.base)).size, 1);
  for (const r of rows) {
    assert(l.settle(r));
    assert(!l.settle(r));
    assert(!l.settle({ ...r, id: "other" }));
  }
  assert.deepEqual(
    l.list().map((r) => r.units),
    rows.map(() => 1000000),
  );
  assert.equal(
    l.db.prepare("select count(*) as n from credits").get().n,
    rows.length,
  );
});
test("Webhook signature changes with body", () =>
  assert.notEqual(sign("A", "secret"), sign("B", "secret")));

import { receiptName, transaction } from "../server/routes.js";
import bs58 from "bs58";
const burns = JSON.parse(fs.readFileSync("tests/simulated-burns.json"));
for (const source of ["ethereum", "solana"]) {
  test(source + " VM message matches only its own route to Stellar", () => {
    const d = { ...rows[0], source };
    assert.equal(validate(burns[source], d), "0".repeat(64));
    assert.throws(() => validate(burns[source], rows[0]));
    for (const offset of [4, 8, 44, 76, 108, 140, 152, 184, 216, 312, 380]) {
      const bytes = Buffer.from(burns[source].slice(2), "hex");
      bytes[offset] ^= 1;
      assert.throws(() => validate("0x" + bytes.toString("hex"), d));
    }
  });
}
test("Solana signatures retain case and cannot be used as EVM hashes", () => {
  const sig = bs58.encode(Buffer.alloc(64, 17));
  assert.equal(transaction("solana", sig), sig);
  assert.throws(() => transaction("ethereum", sig));
  assert.throws(() => transaction("solana", rows[0].arc));
  assert.throws(() => transaction("__proto__", sig));
  assert.equal(transaction("ethereum", rows[0].arc), rows[0].arc);
});

test("Iris indexing and pending confirmations do not mark a payment as failed", async (t) => {
  const { advance } = await import("../server/bridge.js");
  const d = {
    ...rows[0],
    stellar: undefined,
    status: "Attesting",
    trackedAt: Date.now(),
    source: "ethereum",
    sourceTx: rows[0].arc,
  };
  const updates = [];
  const save = (x) => updates.push(x);
  const settle = () => assert.fail("Cannot settle before attestation");
  const mocked = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(
      url,
      "https://iris-api-sandbox.circle.com/v2/messages/0?transactionHash=" +
        d.sourceTx,
    );
    return new Response(null, { status: 404 });
  });
  await advance(d, save, settle);
  assert.equal(updates.length, 0);
  await assert.rejects(
    advance({ ...d, trackedAt: Date.now() - 130000 }, save, settle),
    /404/,
  );
  mocked.mock.mockImplementation(async () =>
    Response.json({ messages: [{ status: "pending_confirmations" }] }),
  );
  await advance({ ...d, error: "Upstream HTTP 404" }, save, settle);
  assert.equal(updates[0].error, null);
  assert.equal(updates[0].status, "Attesting");
});
test("Hosted Arc payment settled at the separate Stellar treasury", () => {
  const { row, message, events } = read("hosted-arc");
  assert.notEqual(row.base, rows[0].base);
  assert.equal(row.address, mux(row.base, row.mux));
  assert.equal(validate(message, row), row.nonce);
  verifyEvents(events, row);
});
