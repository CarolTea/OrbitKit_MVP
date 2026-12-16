import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { orbit, OrbitKit } from "../sdk/index.ts";
const baseUrl = process.env.ORBIT_URL;
if (!baseUrl) throw Error("Set ORBIT_URL");
const destinationAddress = JSON.parse(readFileSync("evidence/direct/102.json"))
  .record.address;
const client = orbit(baseUrl);
const { key } = await client.workspace();
try {
  const kit = new OrbitKit({ baseUrl, apiKey: key });
  const options = {
    customerId: "customer-direct",
    mode: "Testnet",
    amount: "0.10",
    treasury: "direct",
    destinationAddress,
  };
  const d = await kit.createDeposit(options);
  assert.equal(d.address, destinationAddress);
  assert.equal((await kit.getDeposit(d.id)).status, "Awaiting");
  for (const source of ["arc", "ethereum", "solana"]) {
    const result = await client.preflight(d.id, source);
    assert.equal(result.source, source);
    assert.equal(result.bridgeFee, 0);
    console.log(source, "Direct preflight passed");
  }
  await assert.rejects(
    kit.createDeposit({ ...options, destinationAddress: "G123" }),
    /address/,
  );
  assert.equal((await kit.getDeposit(d.id)).status, "Awaiting");
} finally {
  const result = await fetch(baseUrl + "/v1/revoke", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert(result.ok);
  console.log("Test workspace revoked");
}
