// Read only committed fixtures. Never load a wallet, open the app DB or contact a network.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { validate, verifyEvents } from "../server/bridge.js";
import { mux } from "../server/chain.js";
import { receiptName, transaction } from "../server/routes.js";
import { ledger } from "../server/store.js";
import { routes } from "../sdk/routes.js";

const root = new URL("../evidence/", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), "utf8"));
const records = read("deposits.json");
for (const model of ["direct", "smart"]) {
  for (const file of readdirSync(new URL(model + "/", root))
    .filter((f) => f.endsWith(".json"))
    .sort()) {
    const path = model + "/" + file;
    const { record } = read(path);
    assert.equal(record.treasury, model, path);
    assert.equal(receiptName(record), path, path);
    records.push(record);
  }
}

const models = {
  classic: "Standard",
  direct: "Direct",
  smart: "Smart Treasury",
};
const counts = Object.fromEntries(
  Object.keys(routes).map((source) => [
    source,
    { Standard: 0, Direct: 0, "Smart Treasury": 0 },
  ]),
);
const burns = new Set(),
  mints = new Set();
const db = ledger(":memory:");
try {
  for (const d of records) {
    const file = receiptName(d);
    const { message, ledger: height = d.ledger, events } = read(file);
    const source = d.source ?? "arc";
    const model = d.treasury ?? "classic";
    console.log(file, "·", routes[source].label, "→", models[model]);
    assert.equal(d.mode, "Testnet");
    assert.equal(d.status, "Settled");
    if (model === "classic") assert.equal(d.address, mux(d.base, d.mux));
    const burn = transaction(source, d.sourceTx ?? d.arc);
    assert.match(d.stellar, /^[a-f0-9]{64}$/);
    assert(!burns.has(burn) && !mints.has(d.stellar), "Repeated transaction");
    burns.add(burn);
    mints.add(d.stellar);
    assert.equal(validate(message, d), d.nonce);
    assert(Number.isSafeInteger(height) && height > 0, "Invalid ledger");
    if (d.ledger !== undefined) assert.equal(d.ledger, height);
    verifyEvents(
      events.filter((e) => e.ledger === height),
      d,
    );
    assert(db.settle(d), "First settlement failed");
    assert(!db.settle(d), "Replay accepted");
    counts[source][models[model]]++;
    console.log(
      routes[source].explorer +
        burn +
        (source === "solana" ? "?cluster=devnet" : ""),
    );
    console.log("https://stellar.expert/explorer/testnet/tx/" + d.stellar);
  }
  console.table(counts);
  for (const row of Object.values(counts))
    assert(
      Object.values(row).every((n) => n > 0),
      "Missing route",
    );
  assert.equal(db.list().length, 11);
  console.log(
    "11 recorded deposits checked · 9 routes covered · 11 replays rejected",
  );
} finally {
  db.db.close();
}
