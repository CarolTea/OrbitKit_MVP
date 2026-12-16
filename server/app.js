import { receiptName, route, transaction } from "./routes.js";
import { routes } from "../sdk/routes.js";
import http from "node:http";
import fs from "node:fs";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { ledger, sign } from "./store.js";
import { target, destination, checkDirect, checkSmart, key } from "./chain.js";
import { checkFee, check, advance, validate, verifyEvents } from "./bridge.js";
fs.mkdirSync(".private", { recursive: true, mode: 0o700 });
const { db, list, save, settle } = ledger(".private/orbit.db");
const base = fs.existsSync(".private/stellar") ? key().publicKey() : null;
const fake = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 8)).publicKey();
const port = Number(process.env.PORT || 4173);

const asset = (path) => new URL("../" + path, import.meta.url);
db.exec(`CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY, digest TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS customers(mux INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT,name TEXT, UNIQUE(owner,name));
INSERT OR IGNORE INTO customers VALUES(101,'local','Ana'),(102,'local','João'),(103,'local','Maria');`);
const digest = (key) => createHash("sha256").update(key).digest("hex");
function register(owner, name) {
  if (
    typeof name !== "string" ||
    !/^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,63}$/u.test(name) ||
    name.trim() !== name
  )
    throw Error("Invalid customer ID (1–64 characters)");
  const query = db.prepare(
    "SELECT mux FROM customers WHERE owner=? AND name=?",
  );
  let row = query.get(owner, name);
  if (!row) {
    db.prepare("INSERT INTO customers(owner,name) VALUES(?,?)").run(
      owner,
      name,
    );
    row = query.get(owner, name);
  }
  return { customer: name, mux: row.mux };
}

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
const server = http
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
        if (!fs.existsSync(asset(file)))
          return json({ error: "Run npm run build" }, 404);
        res.writeHead(200, {
          "Content-Type":
            type[file.split(".").pop()] || "application/octet-stream",
        });
        return fs.createReadStream(asset(file)).pipe(res);
      }
      if (
        req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host &&
        req.headers.origin !== process.env.PREVIEW_ORIGIN
      )
        return json({ error: "Origin denied" }, 403);
      const auth = req.headers.authorization;
      const admin = apiKey ? auth === "Bearer " + apiKey : !auth;
      const owner = admin
        ? "local"
        : auth?.startsWith("Bearer ")
          ? db
              .prepare("SELECT id FROM workspaces WHERE digest=?")
              .get(digest(auth.slice(7)))?.id
          : null;
      const [, , resource, id, action] = path.split("/");
      if (resource === "proof" && req.method === "GET") {
        const proof = JSON.parse(
          fs.readFileSync(asset("evidence/deposits.json")),
        );
        for (const folder of ["smart", "direct"])
          for (const file of fs
            .readdirSync(asset("evidence/" + folder + "/"))
            .filter((name) => name.endsWith(".json"))
            .sort())
            proof.push(
              JSON.parse(
                fs.readFileSync(asset("evidence/" + folder + "/" + file)),
              ).record,
            );
        const audit = ledger(":memory:");
        try {
          for (const record of proof) {
            const { message, events } = JSON.parse(
              fs.readFileSync(asset("evidence/" + receiptName(record))),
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
      if (!owner && !(resource === "deposits" && id))
        return json({ error: "API key required" }, 401);
      if (resource === "chains")
        return json({
          route: "Arc / Ethereum / Solana → Stellar Testnet",
          sources: Object.keys(routes),
          destination: "stellar",
          base,
          admin,
          customers: Object.fromEntries(
            db
              .prepare(
                "SELECT name,mux FROM customers WHERE owner=? ORDER BY mux",
              )
              .all(owner)
              .map((r) => [r.name, r.mux]),
          ),
          webhook: !!(endpoint && secret),
        });
      if (
        !["customers", "deposits", "workspaces"].includes(resource) ||
        (resource !== "deposits" && (id || req.method !== "POST"))
      )
        return json({ error: "Not found" }, 404);

      const d = id && list().find((x) => x.id === id);
      if (id && !d) return json({ error: "Unknown session" }, 404);
      if (req.method === "GET")
        return json(d || list().filter((x) => (x.owner ?? "local") === owner));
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
      if (resource === "workspaces") {
        if (!admin) return json({ error: "Operator only" }, 403);
        const key = "ok_test_" + randomBytes(32).toString("hex");
        const workspaceId = randomUUID();
        db.prepare("INSERT INTO workspaces VALUES(?,?)").run(
          workspaceId,
          digest(key),
        );
        return json({ workspaceId, key }, 201);
      }
      if (resource === "customers") return json(register(owner, body.customer));

      if (!id) {
        const { mode, customer, units } = body;
        if (
          !["Sandbox", "Testnet"].includes(mode) ||
          !Number.isInteger(units) ||
          units < 1000 ||
          units > 100000000
        )
          throw Error("Check mode, customer and amount (0.001 to 100 USDC)");
        if (mode === "Testnet") {
          if (!base)
            throw Error("Run orbitkit setup or npm run setup, then restart");
          if (body.treasury !== "direct") await check();
        }
        const treasury = mode === "Testnet" ? base : fake;
        const { mux: muxId } = register(owner, customer);
        const sessionId = randomUUID();
        const dest = destination(
          treasury,
          muxId,
          body.treasury,
          body.destinationAddress,
          sessionId,
        );
        if (mode === "Testnet" && body.treasury === "direct")
          await checkDirect(dest.address, units);
        const row = {
          id: sessionId,
          customer,
          units,
          mode,
          ...dest,
          owner,
          mux: muxId,

          target: "0x" + target,

          status: "Awaiting",
          created: Date.now(),
        };
        save(row);
        return json(row, 201);
      }
      // Reload after reading the request stream so racing POSTs cannot replace a tracked burn.
      const current = list().find((x) => x.id === id);
      const source = body.source === undefined ? "arc" : body.source;
      route(source);
      if (action === "simulate" && current.mode === "Sandbox") {
        if (current.status === "Settled") return json({ fresh: false });
        return json({
          fresh: settle({ ...current, source, nonce: "demo-" + id }),
        });
      }
      if (
        current.mode === "Testnet" &&
        current.status === "Awaiting" &&
        action === "preflight"
      ) {
        await Promise.all([
          checkFee(source),
          current.treasury === "direct"
            ? checkDirect(current.address, current.units)
            : current.treasury === "smart"
              ? checkSmart()
              : check(),
        ]);
        return json({ source, bridgeFee: 0 });
      }
      if (action === "track" && current.mode === "Testnet") {
        const sourceTx = transaction(source, body.hash);
        if (current.status !== "Awaiting") {
          if (current.source === source && current.sourceTx === sourceTx)
            return json({ source, sourceTx });
          throw Error("Already tracking a different payment");
        }
        if (
          list().some(
            (x) =>
              (x.source ?? "arc") === source &&
              (x.sourceTx ?? x.arc) === sourceTx,
          )
        )
          throw Error("Burn already tracked");
        const info = {
          source,
          sourceTx,
          ...(source === "arc" ? { arc: sourceTx } : {}),
        };
        save({
          ...current,
          ...info,
          trackedAt: Date.now(),
          status: "Attesting",
        });
        return json(info);
      }
      throw Error("Unsupported action");
    } catch (e) {
      json({ error: e.message }, 400);
    }
  })
  .listen(port, process.env.HOST || "127.0.0.1", () =>
    console.log("OrbitKit http://127.0.0.1:" + server.address().port),
  );
