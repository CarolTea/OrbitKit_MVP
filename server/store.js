import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
export function ledger(file) {
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, body TEXT); CREATE TABLE IF NOT EXISTS credits(nonce TEXT PRIMARY KEY,id TEXT UNIQUE,body TEXT, delivered INTEGER DEFAULT 0)",
  );
  const save = (d) =>
    db
      .prepare("INSERT OR REPLACE INTO sessions VALUES(?,?)")
      .run(d.id, JSON.stringify(d));
  const settle = (d) => {
    if (!d.nonce) throw Error("Missing nonce");
    const event = {
      id: d.id,
      type: "deposit.settled",
      treasury: d.treasury ?? "classic",
      ...(d.treasury === "direct" ? { destinationAddress: d.address } : {}),
      mode: d.mode,
      customer: d.customer,
      units: d.units,
      asset: "USDC",
      mux: d.mux,
      source: d.source ?? "arc",
      sourceTx: d.sourceTx ?? d.arc,
      destination: "stellar",
      arc: d.arc,
      stellar: d.stellar,
    };
    db.exec("BEGIN IMMEDIATE");
    try {
      const fresh = db
        .prepare("INSERT OR IGNORE INTO credits(nonce,id,body) VALUES(?,?,?)")
        .run(d.nonce, d.id, JSON.stringify(event)).changes;
      if (fresh) save({ ...d, status: "Settled", error: null });
      db.exec("COMMIT");
      return Boolean(fresh);
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  return {
    db,
    save,
    settle,
    list: () =>
      db
        .prepare("SELECT body FROM sessions ORDER BY rowid DESC")
        .all()
        .map((x) => JSON.parse(x.body)),
  };
}
export const sign = (body, secret) =>
  createHmac("sha256", secret).update(body).digest("hex");
