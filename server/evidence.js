import { readFileSync, writeFileSync } from "node:fs";
import { rpc, asset, network, forwarder, request } from "./chain.js";
import { validate, verifyEvents, iris } from "./bridge.js";
import { ledger } from "./store.js";
import assert from "node:assert/strict";
const memory = ledger(":memory:");
for (const d of JSON.parse(readFileSync("evidence/deposits.json"))) {
  const msg = (await request(iris + "/messages/26?transactionHash=" + d.arc))
    .messages[0];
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
  console.log(d.customer, tx.ledger, "verified, duplicate rejected");
  writeFileSync(
    "evidence/" + d.mux + ".json",
    JSON.stringify(
      { message: msg.message, ledger: tx.ledger, events },
      null,
      2,
    ),
  );
}
assert.equal(memory.list().length, 2);
