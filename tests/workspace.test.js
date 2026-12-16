import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { orbit, OrbitKit } from "../sdk/index.ts";
test(
  "Workspace keys, stable mux IDs, public checkout and replay",
  { timeout: 15000 },
  async (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "orbitkit-"));
    const child = spawn(
      process.execPath,
      [join(process.cwd(), "server/app.js")],
      {
        cwd,
        env: { HOST: "127.0.0.1", PORT: "0", ORBIT_API_KEY: "test-root" },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    t.after(() => child.kill());
    const [line] = await once(child.stdout, "data");
    const url = line.toString().trim().split(" ").at(-1);
    const root = orbit(url, "test-root");
    await assert.rejects(orbit(url).config(), /API key/);
    const a = await root.workspace(),
      b = await root.workspace();
    const first = orbit(url, a.key),
      second = orbit(url, b.key);
    await assert.rejects(first.workspace(), /Operator/);
    const sdk = new OrbitKit({ baseUrl: url, apiKey: a.key });
    const d = await sdk.createDeposit({
      customerId: "abc",
      amount: "1.000001",
    });
    assert.equal(d.units, 1000001);
    assert.equal(d.mode, "Sandbox");
    assert.equal((await sdk.registerCustomer("abc")).mux, d.mux);
    assert.notEqual((await second.customer("abc")).mux, d.mux);
    assert.equal((await second.list()).length, 0);
    assert.equal((await first.list()).length, 1);
    assert.equal((await root.list()).length, 0);
    await assert.rejects(
      sdk.createDeposit({ customerId: "abc", amount: "1.0000001" }),
    );
    await assert.rejects(first.customer(" abc"));
    assert.ok((await fetch(url + "/v1/proof")).ok);
    const checkout = orbit(url);
    const direct = {
      customerId: "abc",
      amount: "0.1",
      treasury: "direct",
      destinationAddress:
        "GCR62IQJN2GGCTIBYGDLWDU2KLH6N2JOOBCX6XDAH42L7D3QH5QWYC3I",
    };
    await assert.rejects(
      sdk.createDeposit({ ...direct, destinationAddress: "G123" }),
    );
    for (const source of ["arc", "ethereum", "solana"]) {
      const d = await sdk.createDeposit(direct);
      assert.equal(d.address, direct.destinationAddress);
      assert.equal((await checkout.simulate(d.id, source)).fresh, true);
      assert.equal((await checkout.simulate(d.id, source)).fresh, false);
    }
    const smart = await sdk.createDeposit({
      customerId: "abc",
      amount: "1",
      treasury: "smart",
    });
    assert.equal(smart.mux, d.mux);
    assert.match(smart.address, /^W/);
    assert.match(smart.router, /^C/);
    for (const source of ["ethereum", "solana"]) {
      const next = await sdk.createDeposit({
        customerId: "abc",
        amount: "0.10",
        treasury: "smart",
      });
      assert.equal(next.address, smart.address);
      assert.equal(next.router, smart.router);
      assert.equal((await checkout.simulate(next.id, source)).fresh, true);
      assert.equal((await checkout.simulate(next.id, "arc")).fresh, false);
      assert.equal((await sdk.getDeposit(next.id)).source, source);
    }
    assert.equal((await checkout.simulate(smart.id)).fresh, true);
    assert.equal((await checkout.simulate(smart.id)).fresh, false);
    assert.equal((await checkout.simulate(d.id)).fresh, true);
    assert.equal((await checkout.simulate(d.id)).fresh, false);
    assert.equal((await sdk.getDeposit(d.id)).status, "Settled");
    assert.equal((await first.config()).destination, "stellar");
    for (const source of ["ethereum", "solana"]) {
      const deposit = await sdk.createDeposit({
        customerId: "abc",
        amount: "1.000001",
      });
      await assert.rejects(
        checkout.simulate(deposit.id, "unknown"),
        /Unsupported source/,
      );
      assert.equal((await checkout.simulate(deposit.id, source)).fresh, true);
      assert.equal((await checkout.simulate(deposit.id, "arc")).fresh, false);
      const paid = await sdk.getDeposit(deposit.id);
      assert.equal(paid.source, source);
      assert.equal(paid.address, d.address);
    }
  },
);
