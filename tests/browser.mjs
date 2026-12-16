import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1350, height: 850 } });
  p.setDefaultTimeout(5000);
  const url = process.env.BASE_URL || "http://127.0.0.1:4173";
  await p.goto(url);
  await p.waitForLoadState("networkidle");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.getByText("Sandbox", { exact: true }).click();
  await p.getByText("New deposit").click();
  await p.getByText("Create payment link").click();
  await p.getByText("Simulate deposit").click();
  await p.getByText("Replay event").click();
  await p.getByText("Duplicate ignored. Balance unchanged.").waitFor();
  await p.getByLabel("Close").click();
  for (const source of ["Ethereum Sepolia", "Solana Devnet"]) {
    await p.getByText("New deposit").click();
    await p.getByText("Create payment link").click();
    await p.getByRole("radio", { name: new RegExp(source) }).check();
    await p.getByText("Simulate deposit").click();
    await p.getByText("Deposit settled").waitFor();
    await p.locator(".checkout .route").filter({ hasText: source }).waitFor();
    await p.getByLabel("Close").click();
  }
  for (const source of ["Arc Testnet", "Ethereum Sepolia", "Solana Devnet"]) {
    await p.getByText("New deposit").click();
    await p.getByLabel("Destination").selectOption("smart");
    await p.getByText("Create payment link").click();
    await p.getByText("Simulate deposit").waitFor();
    assert.equal(await p.getByRole("radio").count(), 3);
    await p.getByRole("radio", { name: new RegExp(source) }).check();
    await p.getByText("Simulate deposit").click();
    await p.getByText("Deposit settled").waitFor();
    await p.locator(".checkout .route").filter({ hasText: source }).waitFor();
    await p.getByLabel("Close").click();
  }
  await p.getByText("New deposit").click();
  await p.getByLabel("Destination").selectOption("direct");
  await p.getByText("Use sample wallet").click();
  await p.getByText("Create payment link").click();
  await p.getByText("Direct · Verify", { exact: false }).waitFor();
  await p.getByText("Simulate deposit").click();
  await p.getByText("Deposit settled").waitFor();
  await p.getByLabel("Close").click();
  await p.setViewportSize({ width: 375, height: 800 });
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  const proof = await (await p.request.get(url + "/v1/proof")).json();
  assert.ok(proof.length >= 2);
  await p.getByText("Verify recorded deposits").click();
  await p
    .locator(".record")
    .nth(proof.length - 1)
    .waitFor();
  for (const row of proof) {
    const record = p
      .locator(".record")
      .filter({ has: p.locator('a[href*="' + row.stellar + '"]') });
    assert.equal(await record.count(), 1);
    assert.equal(
      await record
        .locator('a[href*="' + (row.sourceTx ?? row.arc) + '"]')
        .count(),
      1,
    );
    assert.match(await record.innerText(), /Unique nonce/);
  }
  console.log(proof.length, "pairs of public explorer links checked");
  await p.getByText("Developers").click();
  await p.getByText("Developer quickstart").waitFor();
  console.log("Three checkout routes, replay, mobile width and SDK guide OK");
} finally {
  await browser.close();
}
