import { route, receiptName, transaction } from "./routes.js";
import { readFileSync, writeFileSync } from "node:fs";
import { rpc, asset, network, forwarder, request } from "./chain.js";
import { validate, verifyEvents, iris } from "./bridge.js";
import { ledger } from "./store.js";
import assert from "node:assert/strict";
const memory = ledger(":memory:");
const records = JSON.parse(readFileSync("evidence/deposits.json"));
for (const d of records) {
  const source = d.source ?? "arc";
  const hash = transaction(source, d.sourceTx ?? d.arc);
  const response = await request(
    iris + "/messages/" + route(source).domain + "?transactionHash=" + hash,
  );
  if (response.sourceTxHash)
    assert.equal(transaction(source, response.sourceTxHash), hash);
  const msg = response.messages.find(
    (m) =>
      m.status === "complete" && m.eventNonce?.replace(/^0x/, "") === d.nonce,
  );
  assert.ok(msg, "No matching Circle attestation");
  assert.equal(validate(msg.message, d), d.nonce);
  const tx = await rpc("getTransaction", { hash: d.stellar });
  assert.equal(tx.status, "SUCCESS");
  const events = (
    await rpc("getEvents", {
      startLedger: tx.ledger,
      endLedger: tx.ledger + 1,
      filters: [
        {
          type: "contract",
          contractIds: [forwarder, asset.contractId(network)],
        },
      ],
      pagination: { limit: 1000 },
    })
  ).events.filter((e) => e.txHash === d.stellar);
  verifyEvents(events, d);
  assert(memory.settle(d));
  assert(!memory.settle(d));
  console.log(source, d.customer, tx.ledger, "verified, duplicate rejected");
  writeFileSync(
    "evidence/" + receiptName(d),
    JSON.stringify(
      { message: msg.message, ledger: tx.ledger, events },
      null,
      2,
    ),
  );
}
assert.equal(memory.list().length, records.length);
