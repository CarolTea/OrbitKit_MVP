import { chromium } from "playwright";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const site = "https://orbitkit-stellar.vercel.app";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--no-sandbox"],
});
try {
  const seen = [];
  const p = await browser.newPage({ viewport: { width: 360, height: 800 } });
  await p.addInitScript(() =>
    Object.defineProperty(navigator, "webdriver", { get: () => false }),
  );
  await p.route("**/*", async (route) => {
    const r = route.request(),
      url = new URL(r.url());
    if (
      url.origin === site &&
      [
        "/",
        "/metrics.js",
        "/mark-light.svg",
        "/logo-dark.svg",
        "/orbit.svg",
        "/Manrope.ttf",
        "/style.css",
        "/demo-preview.jpg",
      ].includes(url.pathname)
    )
      return route.fulfill({
        path: resolve("landing", url.pathname.slice(1) || "index.html"),
      });
    if (url.pathname === "/functions/v1/orbit-metrics") {
      seen.push(JSON.parse(r.postData()));
      return route.fulfill({
        status: 202,
        headers: { "Access-Control-Allow-Origin": site },
        body: "{}",
      });
    }
    return route.abort();
  });
  await p.goto(
    site + "/?utm_source=whatsapp&utm_campaign=stellar&email=private#demo",
  );
  await p.selectOption("#type", "direct");
  await p.selectOption("#source", { label: "Ethereum Sepolia" });
  await p.click("#run");
  await p.waitForSelector("#run[data-done=yes]");
  await p.evaluate(() => {
    document.addEventListener("click", (e) => e.preventDefault());
    for (const host of [
      "github.com",
      "www.npmjs.com",
      "orbitkitweb3.vercel.app",
    ])
      document.querySelector('a[href^="https://' + host + '"]').click();
  });
  await p.waitForTimeout(200);
  assert.deepEqual(seen.map((e) => e.kind).sort(), [
    "console",
    "finish",
    "github",
    "npm",
    "start",
    "visit",
  ]);
  assert(!JSON.stringify(seen).includes("private"));
  const start = seen.find((e) => e.kind === "start");
  assert.equal(start.network, "ethereum");
  assert.equal(start.model, "direct");
  assert.equal(start.id, seen.find((e) => e.kind === "finish").id);
  assert(
    seen.every(
      (e) =>
        e.campaign === "stellar" &&
        e.channel === "whatsapp" &&
        e.visitor === start.visitor,
    ),
  );
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.goto(site + "/?utm_source=unrecognized");
  await p.waitForTimeout(200);
  assert.equal(seen.at(-1).channel, "other");
  assert.equal(seen.at(-1).visitor, start.visitor);
  assert.notEqual(seen.at(-1).page, start.page);
  const count = seen.length;
  await p.goto(site + "/?internal=1");
  await p.goto(site + "/");
  await p.click("#run");
  await p.waitForSelector("#run[data-done=yes]");
  assert.equal(seen.length, count);
  console.log(
    "Campaign, checkout, clicks, identifier reuse, internal opt-out and mobile width passed without sending analytics.",
  );
} finally {
  await browser.close();
}
