import assert from "node:assert/strict";
import { OrbitKit, orbit } from "../sdk/index.ts";
const baseUrl = process.env.ORBIT_URL;
if (!baseUrl) throw Error("Set ORBIT_URL to the demo origin");
const api = orbit(baseUrl);
const keys = [];
async function create() {
  const { key } = await api.workspace();
  keys.push(key);
  return new OrbitKit({ baseUrl, apiKey: key });
}
try {
  const a = await create(),
    b = await create();
  await assert.rejects(api.list(), /key/);
  const first = await a.registerCustomer("test-42");
  assert.notEqual((await b.registerCustomer("test-42")).mux, first.mux);
  const d = await a.createDeposit({ customerId: "test-42", amount: "1.25" });
  assert.equal(d.mux, first.mux);
  assert.equal((await orbit(baseUrl, keys[1]).list()).length, 0);
  assert.equal((await orbit(baseUrl, keys[0]).list()).length, 1);
  assert.equal((await fetch(d.checkoutUrl)).status, 200);
  const smart = await a.createDeposit({
    customerId: "test-42",
    amount: "1",
    treasury: "smart",
  });
  assert.equal(smart.mux, first.mux);
  assert.match(smart.address, /^W/);
  for (const source of ["ethereum", "solana"]) {
    const next = await a.createDeposit({
      customerId: "test-42",
      amount: "0.10",
      treasury: "smart",
    });
    assert.equal(next.address, smart.address);
    assert.equal(next.router, smart.router);
    assert.equal((await api.simulate(next.id, source)).fresh, true);
    assert.equal((await api.simulate(next.id, "arc")).fresh, false);
    assert.equal((await a.getDeposit(next.id)).source, source);
  }
  assert.equal((await api.simulate(smart.id)).fresh, true);
  assert.equal((await api.simulate(smart.id)).fresh, false);
  const attempts = await Promise.all(
    Array.from({ length: 4 }, () => api.simulate(d.id, "solana")),
  );
  assert.equal(attempts.filter((r) => r.fresh).length, 1);
  assert.equal((await a.getDeposit(d.id)).status, "Settled");
  console.log(
    "Workspace isolation, checkout and concurrent settlement verified",
  );
} finally {
  for (const key of keys) {
    const response = await fetch(baseUrl + "/v1/revoke", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
      },
      body: "{}",
    });
    assert.ok(response.ok);
    await assert.rejects(orbit(baseUrl, key).list(), /key/);
  }
}
