import * as S from "@stellar/stellar-sdk";
import {
  key,
  prepare,
  request,
  send,
  wait,
  mux,
  network,
  sleep,
  rpc,
} from "./chain.js";
import assert from "node:assert/strict";
const source = S.Keypair.random(),
  base = key().publicKey();
await request("https://friendbot.stellar.org/?addr=" + source.publicKey(), {
  signal: AbortSignal.timeout(50000),
});
await sleep(3000);
const contract = new S.Contract(S.Asset.native().contractId(network));
for (const id of ["101", "102"]) {
  const address = mux(base, id);
  const tx = await prepare(
    source,
    contract.call(
      "transfer",
      new S.Address(source.publicKey()).toScVal(),
      new S.Address(address).toScVal(),
      S.nativeToScVal(1000000n, { type: "i128" }),
    ),
  );
  const hash = await send(tx);
  console.log("Submitted", hash);
  const receipt = await wait(hash);
  const events = (
    await rpc("getEvents", {
      startLedger: receipt.ledger,
      endLedger: receipt.ledger + 1,
      filters: [{ type: "contract", contractIds: [contract.contractId()] }],
    })
  ).events;
  const decode = (x) => S.scValToNative(S.xdr.ScVal.fromXDR(x, "base64"));
  const event = events.find(
    (e) => e.txHash === hash && decode(e.topic[0]) === "transfer",
  );
  assert.equal(decode(event.topic[2]), base);
  const data = decode(event.value);
  assert.equal(data.to_muxed_id, BigInt(id));
  assert.equal(data.amount, 1000000n);
  console.log({ base, address, hash, ledger: receipt.ledger, data });
}
