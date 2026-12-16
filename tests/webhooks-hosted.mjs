import assert from "node:assert/strict";
import { orbit, OrbitKit } from "../sdk/index.ts";
const baseUrl = process.env.ORBIT_URL;
if (!baseUrl) throw Error("Set ORBIT_URL");
const publicApi = orbit(baseUrl),
  keys = [];
async function workspace() {
  const { key } = await publicApi.workspace();
  keys.push(key);
  return new OrbitKit({ baseUrl, apiKey: key });
}
try {
  const a = await workspace(),
    b = await workspace();
  await assert.rejects(publicApi.webhook(), /key/);
  await assert.rejects(
    a.configureWebhook("http://localhost:3000/hook"),
    /HTTPS/,
  );
  const hook = await a.configureWebhook("demo");
  assert.match(hook.secret, /^[a-f0-9]{64}$/);
  assert.equal((await b.getWebhook()).host, null);
  await assert.rejects(b.testWebhook(), /first/);
  const test = await a.testWebhook();
  const ids = [test.id];
  for (const treasury of ["classic", "smart", "direct"])
    for (const source of ["arc", "ethereum", "solana"]) {
      const d = await a.createDeposit({
        customerId: "customer-test",
        amount: "0.10",
        treasury,
        destinationAddress:
          treasury === "direct"
            ? "GCR62IQJN2GGCTIBYGDLWDU2KLH6N2JOOBCX6XDAH42L7D3QH5QWYC3I"
            : undefined,
      });
      assert((await publicApi.simulate(d.id, source)).fresh);
      assert(!(await publicApi.simulate(d.id, source)).fresh);
      ids.push(d.id);
    }
  for (let i = 0; i < 16; i++) {
    const state = await a.getWebhook();
    assert(!JSON.stringify(state).includes(hook.secret));
    assert.equal(state.deliveries.length, 10);
    assert.deepEqual(new Set(state.deliveries.map((d) => d.id)), new Set(ids));
    const done = state.deliveries.filter(
      (d) => d.status === "delivered" && d.code === 200,
    );
    console.log(
      "Signed deliveries",
      done.length,
      "of 10",
      state.deliveries[0].status,
      state.deliveries[0].code,
    );
    if (done.length === 10) break;
    if (i === 15) throw Error("Delivery timeout");
    await new Promise((r) => setTimeout(r, 6000));
  }
  assert.equal((await b.getWebhook()).deliveries.length, 0);
  assert.notEqual((await a.configureWebhook("demo")).secret, hook.secret);
  await a.disableWebhook();
  assert.equal((await a.getWebhook()).host, null);
} finally {
  for (const key of keys) {
    const res = await fetch(baseUrl + "/v1/revoke", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
      },
      body: "{}",
    });
    console.log("Test workspace revoked", res.ok);
  }
}
