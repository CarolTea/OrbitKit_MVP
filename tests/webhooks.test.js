import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { verifyWebhook } from "../sdk/index.ts";
import { endpoint, event, sendHook, deliver } from "../hosted/webhooks.js";
const secret = "a".repeat(64),
  url = "https://store.vercel.app/hooks/deposit";
test("Only supported HTTPS paths are valid webhook destinations", () => {
  for (const u of [
    url,
    "https://test.netlify.app/api",
    "https://example.supabase.co/functions/v1/webhook",
  ])
    assert(endpoint(u));
  for (const u of [
    "http://store.vercel.app/ok",
    "https://localhost/test",
    "https://127.0.0.1/test",
    "https://store.vercel.app:444/ok",
    url + "?private=yes",
    url + "#frag",
    "https://user@store.vercel.app/test",
    "https://store.vercel.app.example.org/test",
    "https://store.vercel.app/",
  ])
    assert.equal(endpoint(u), null);
});
test("Hosted signatures reject a different workspace, modified bytes and stale timestamps", async () => {
  let request;
  assert.equal(
    await sendHook(
      url,
      secret,
      { id: "xyz", customer: "João" },
      async (u, o) => {
        request = o;
        return new Response(null, { status: 204 });
      },
    ),
    204,
  );
  assert.equal(request.redirect, "error");
  const headers = new Headers(request.headers),
    raw = request.body;
  assert(await verifyWebhook(raw, headers, secret));
  assert(!(await verifyWebhook(raw, headers, "b".repeat(64))));
  assert(!(await verifyWebhook(raw + " ", headers, secret)));
  const past = String(Math.floor(Date.now() / 1000) - 360);
  headers.set("x-orbit-timestamp", past);
  headers.set(
    "x-orbit-signature",
    createHmac("sha256", secret)
      .update(past + "." + raw)
      .digest("hex"),
  );
  assert(!(await verifyWebhook(raw, headers, secret)));
});
test("Recorded testnet receipts produce the expected webhook fields across all models", () => {
  const read = (f) => JSON.parse(readFileSync("evidence/" + f + ".json"));
  const rows = [
    ...read("deposits"),
    ...["102", "ethereum-102", "solana-102"].map(
      (x) => read("direct/" + x).record,
    ),
    ...["102", "103", "ethereum-102", "solana-102"].map(
      (x) => read("smart/" + x).record,
    ),
  ];
  const combinations = new Set();
  for (const row of rows) {
    const e = event({
      ...row,
      source: row.source ?? "arc",
      sourceTx: row.sourceTx ?? row.arc,
    });
    assert(e.stellar && e.sourceTx);
    assert.equal(e.type, "deposit.settled");
    assert.equal(e.id, row.id);
    assert.equal(e.amount, (row.units / 1e6).toFixed(6));
    if (row.treasury === "direct")
      assert.equal(e.destinationAddress, row.address);
    combinations.add(e.source + e.treasury);
    assert(!("stellar" in event({ ...row, mode: "Sandbox" })));
  }
  assert.equal(combinations.size, 9);
});
test("Webhook delivery retries failures and stops after four attempts", async (t) => {
  const statuses = [],
    requests = [];
  const fake = async (q, ...args) => {
    if (q[0].startsWith("with batch"))
      return [
        {
          id: "same-id",
          attempts: statuses.length + 1,
          payload: { id: "same-id" },
          revision: "active",
        },
      ];
    if (q[0].includes("decrypted_secret"))
      return [{ config: JSON.stringify({ secret, url }) }];
    statuses.push(args[0]);
  };
  t.mock.method(globalThis, "fetch", async (u, o) => {
    requests.push(o.body);
    return new Response(null, { status: 503 });
  });
  for (let i = 0; i < 4; i++) await deliver(fake);
  assert.deepEqual(statuses, ["retrying", "retrying", "retrying", "failed"]);
  assert.equal(new Set(requests).size, 1);
});
