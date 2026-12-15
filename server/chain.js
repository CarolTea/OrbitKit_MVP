import { Buffer } from "node:buffer";
import * as S from "@stellar/stellar-sdk";
import fs from "node:fs";
export const forwarder =
  "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ";
export const issuer =
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const network = S.Networks.TESTNET;
export const asset = new S.Asset("USDC", issuer);
export const hex = (x) => Buffer.from(x).toString("hex");
export const target = hex(S.StrKey.decodeContract(forwarder));
export const mux = (base, id) =>
  new S.MuxedAccount(new S.Account(base, "0"), String(id)).accountId();
export function hook(address) {
  if (!S.StrKey.isValidMed25519PublicKey(address))
    throw Error("Expected M address");
  const header = Buffer.alloc(32);
  header.writeUInt32BE(address.length, 28);
  return hex(Buffer.concat([header, Buffer.from(address)]));
}
export const key = () =>
  S.Keypair.fromSecret(fs.readFileSync(".private/stellar", "utf8").trim());
export async function request(url, options = {}) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    ...options,
  });
  if (!r.ok)
    throw Object.assign(Error("Upstream HTTP " + r.status), {
      status: r.status,
    });
  return r.json();
}
export async function rpc(method, params = {}) {
  const r = await request("https://soroban-testnet.stellar.org", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (r.error) throw Error(r.error.message);
  return r.result;
}
export const balance = (base) =>
  request("https://horizon-testnet.stellar.org/accounts/" + base);
export async function prepare(k, op, contract = true) {
  const account = await balance(k.publicKey());
  let tx = new S.TransactionBuilder(
    new S.Account(k.publicKey(), account.sequence),
    { fee: "10000", networkPassphrase: network },
  )
    .addOperation(op)
    .setTimeout(120)
    .build();
  if (contract) {
    const sim = await rpc("simulateTransaction", { transaction: tx.toXDR() });
    if (sim.error)
      throw Error("Stellar simulation failed: " + sim.error.slice(0, 130));
    tx = S.rpc.assembleTransaction(tx, sim).build();
  }
  tx.sign(k);
  return tx;
}
export async function send(tx) {
  const r = await rpc("sendTransaction", { transaction: tx.toXDR() });
  if (!["PENDING", "DUPLICATE"].includes(r.status))
    throw Error("Stellar submit " + r.status);
  return r.hash;
}
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export async function wait(hash) {
  for (let i = 0; i < 24; i++) {
    await sleep(2500);
    const tx = await rpc("getTransaction", { hash });
    if (tx.status === "FAILED") throw Error("Failed " + hash);
    if (tx.status === "SUCCESS") return tx;
  }
  throw Error("Check pending transaction " + hash);
}
