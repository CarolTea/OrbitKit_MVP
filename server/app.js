import http from "node:http";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { ledger, sign } from "./store.js";
import { target, hook, mux, key } from "./chain.js";
import { check, advance, validate, verifyEvents } from "./bridge.js";
fs.mkdirSync(".private", { recursive: true, mode: 0o700 });
const { db, list, save, settle } = ledger(".private/orbit.db");
const base = fs.existsSync(".private/stellar") ? key().publicKey() : null;
const fake = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 8)).publicKey();
const port = Number(process.env.PORT || 4173);
const ids = { Ana: 101, João: 102, Maria: 103 };
const apiKey = process.env.ORBIT_API_KEY;
const endpoint = process.env.WEBHOOK_URL,
  secret = process.env.WEBHOOK_SECRET;
let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    for (const d of list().filter((d) =>
      ["Attesting", "Minting"].includes(d.status),
    )) {
      try {
        await advance(d, save, settle);
      } catch (e) {
        save({ ...d, error: e.message.slice(0, 145) });
      }
    }
    if (endpoint && secret) {
      for (const ev of db
        .prepare("SELECT * FROM credits WHERE delivered=0 LIMIT 10")
        .all()) {
        const res = await fetch(endpoint, {
          method: "POST",
          body: ev.body,
          headers: {
            "Content-Type": "application/json",
            "X-Orbit-Signature": sign(ev.body, secret),
          },
          signal: AbortSignal.timeout(4000),
          redirect: "error",
        });
        if (res.ok)
          db.prepare("UPDATE credits SET delivered=1 WHERE id=?").run(ev.id);
      }
    }
  } finally {
    busy = false;
  }
}
setInterval(() => tick().catch((e) => console.error(e.message)), 8000);
const type = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  svg: "image/svg+xml",
  zip: "application/zip",
};
http
  .createServer(async (req, res) => {
    const json = (v, status = 200) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(v));
    };
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (!path.startsWith("/v1/")) {
        const file =
          /^\/assets\/[\w.-]+$/.test(path) || path === "/OrbitKit.zip"
            ? "dist" + path
            : "dist/index.html";
        if (!fs.existsSync(file))
          return json({ error: "Run npm run build" }, 404);
        res.writeHead(200, {
          "Content-Type":
            type[file.split(".").pop()] || "application/octet-stream",
        });
        return fs.createReadStream(file).pipe(res);
      }
      if (
        req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host &&
        req.headers.origin !== process.env.PREVIEW_ORIGIN
      )
        return json({ error: "Origin denied" }, 403);
      const admin = !apiKey || req.headers.authorization === "Bearer " + apiKey;
      const [, , resource, id, action] = path.split("/");
      if (resource === "proof" && req.method === "GET") {
        const proof = JSON.parse(fs.readFileSync("evidence/deposits.json"));
        const audit = ledger(":memory:");
        try {
          for (const record of proof) {
            const { message, events } = JSON.parse(
              fs.readFileSync("evidence/" + record.mux + ".json"),
            );
            if (validate(message, record) !== record.nonce)
              throw Error("Nonce mismatch");
            verifyEvents(events, record);
            if (!audit.settle(record) || audit.settle(record))
              throw Error("Replay failure");
          }
          return json(proof);
        } finally {
          audit.db.close();
        }
      }
      if (resource === "chains")
        return json({
          route: "Arc Testnet → Stellar Testnet",
          base,
          customers: ids,
          webhook: !!(endpoint && secret),
        });
      if (resource !== "deposits") return json({ error: "Not found" }, 404);
      if (!id && !admin) return json({ error: "API key required" }, 401);
      const d = id && list().find((x) => x.id === id);
      if (id && !d) return json({ error: "Unknown session" }, 404);
      if (req.method === "GET") return json(d || list());
      if (
        req.method !== "POST" ||
        !req.headers["content-type"]?.startsWith("application/json")
      )
        return json({ error: "JSON POST required" }, 405);
      let data = "";
      for await (const part of req) {
        data += part;
        if (data.length > 2048) throw Error("Request too large");
      }
      const body = JSON.parse(data);
      if (!id) {
        const { mode, customer, units } = body;
        if (
          !["Sandbox", "Testnet"].includes(mode) ||
          !Object.hasOwn(ids, customer) ||
          !Number.isInteger(units) ||
          units < 1000 ||
          units > 100000000
        )
          throw Error("Check mode, customer and amount (0.001 to 100 USDC)");
        if (mode === "Testnet") {
          if (!base) throw Error("Run npm run setup first");
          await check();
        }
        const treasury = mode === "Testnet" ? base : fake;
        const address = mux(treasury, ids[customer]);
        const row = {
          id: randomUUID(),
          customer,
          units,
          mode,
          base: treasury,
          mux: ids[customer],
          address,
          target: "0x" + target,
          hook: "0x" + hook(address),
          status: "Awaiting",
          created: Date.now(),
        };
        save(row);
        return json(row, 201);
      }
      if (action === "simulate" && d.mode === "Sandbox") {
        const fresh = settle({ ...d, nonce: "demo-" + d.id });
        return json({ fresh });
      }
      if (
        action === "track" &&
        d.mode === "Testnet" &&
        d.status === "Awaiting" &&
        /^0x[0-9a-fA-F]{64}$/.test(body.hash)
      ) {
        const arc = body.hash.toLowerCase();
        if (list().some((x) => x.arc === arc))
          throw Error("Burn already tracked");
        save({ ...d, arc, status: "Attesting" });
        return json({ arc });
      }
      throw Error("Unsupported action");
    } catch (e) {
      json({ error: e.message }, 400);
    }
  })
  .listen(port, process.env.HOST || "127.0.0.1", () =>
    console.log("OrbitKit http://127.0.0.1:" + port),
  );
