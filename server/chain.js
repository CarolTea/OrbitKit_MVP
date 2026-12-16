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

// Protocol 30 testnet deployment. Only the C address goes to Circle.
// The attested suffix binds the final W address to this deposit.
export const vault = "CD5MPMCUOFCBVZ3B5ZCBQAO7O6NWSTJPIS46JIVVNSIPG6DPUCRJHEMP";
export const router =
  "CDADBUDHQBPGNV3GXEASLSTENJRZ7IJWVSL7Z5APYA3LF3FETZE3JDZY";
export function smartAddress(id) {
  if (!Number.isSafeInteger(id) || id < 1) throw Error("Invalid mux ID");
  const bytes = Buffer.alloc(40);
  bytes.set(S.StrKey.decodeContract(vault));
  bytes.writeBigUInt64BE(BigInt(id), 32);
  return S.StrKey.encodeMuxedContract(bytes);
}
export function smartHook(address) {
  if (
    !S.StrKey.isValidMuxedContract(address) ||
    !Buffer.from(S.StrKey.decodeMuxedContract(address))
      .subarray(0, 32)
      .equals(Buffer.from(S.StrKey.decodeContract(vault)))
  )
    throw Error("Invalid vault");
  const header = Buffer.alloc(32);
  header.writeUInt32BE(router.length, 28);
  return hex(Buffer.concat([header, Buffer.from(router + address)]));
}
export function destination(
  base,
  id,
  treasury = "classic",
  destinationAddress,
  sessionId,
) {
  if (treasury === "direct") {
    const address = destinationAddress;
    return {
      treasury,
      address,
      base: address,
      hook: "0x" + directHook(address, sessionId),
    };
  }
  if (destinationAddress !== undefined)
    throw Error("Destination address requires Direct");
  if (treasury === "smart") {
    const address = smartAddress(id);
    return {
      treasury,
      router,
      base: vault,
      address,
      hook: "0x" + smartHook(address),
    };
  }
  if (treasury !== "classic") throw Error("Invalid treasury");
  const address = mux(base, id);
  return { base, address, hook: "0x" + hook(address) };
}
export async function checkSmart() {
  const pinned = [
    "87e7758d73a8b4bef574bb10d3e76874503bf02d44fddec792b10978dc225423",
    "d6f0650d1ba1129f03e38830df37e95bca770971d861a97811a6995753455dcd",
  ];
  const keys = [router, vault].map((c) =>
    new S.Contract(c).getFootprint().toXDR("base64"),
  );
  const r = await rpc("getLedgerEntries", { keys });
  keys.forEach((key, i) => {
    const row = r.entries.find((e) => e.key === key);
    if (
      !row ||
      row.liveUntilLedgerSeq <= r.latestLedger + 500 ||
      hex(
        S.xdr.LedgerEntryData.fromXDR(row.xdr, "base64").contractData.val
          .instance.executable.wasmHash.value,
      ) !== pinned[i]
    )
      throw Error("Smart Treasury unavailable. Do not burn.");
  });
}

// Circle forwards only the length-prefixed G address. Bind the trailing
// 16 bytes to this deposit to distinguish equal payments to one wallet.
export function directHook(address, sessionId) {
  if (
    typeof address !== "string" ||
    !S.StrKey.isValidEd25519PublicKey(address) ||
    address === issuer ||
    S.StrKey.decodeEd25519PublicKey(address).every((x) => x === 0)
  )
    throw Error("Use a valid Stellar G address");
  if (
    typeof sessionId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      sessionId,
    )
  )
    throw Error("Invalid deposit ID");
  const header = Buffer.alloc(32);
  header.writeUInt32BE(address.length, 28);
  return hex(
    Buffer.concat([
      header,
      Buffer.from(address),
      Buffer.from(sessionId.replaceAll("-", ""), "hex"),
    ]),
  );
}
export async function checkDirect(address, units) {
  const a = await balance(address).catch(() => {
    throw Error(
      "Wallet unavailable. Check Stellar Testnet activation before paying.",
    );
  });
  const b = a.balances.find(
    (v) => v.asset_code === "USDC" && v.asset_issuer === issuer,
  );
  const scale = (x) => BigInt(x.replace(".", ""));
  if (
    a.account_id !== address ||
    !b?.is_authorized ||
    scale(b.limit) - scale(b.balance) - scale(b.buying_liabilities) <
      BigInt(units) * 10n
  )
    throw Error(
      "Check the wallet’s Stellar Testnet USDC trustline and available capacity",
    );
}
