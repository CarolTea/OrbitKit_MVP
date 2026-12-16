import { Buffer } from "node:buffer";
import { route, transaction } from "./routes.js";
import * as S from "@stellar/stellar-sdk";
import {
  hook,
  smartHook,
  directHook,
  router,
  vault,
  smartAddress,
  target,
  forwarder,
  asset,
  issuer,
  network,
  hex,
  key,
  balance,
  request,
  rpc,
  prepare,
  send,
} from "./chain.js";
export const iris = "https://iris-api-sandbox.circle.com/v2";
export async function check(signer = key()) {
  const a = await balance(signer.publicKey());
  const b = a.balances.find(
    (b) => b.asset_code === "USDC" && b.asset_issuer === issuer,
  );
  if (
    !b?.is_authorized ||
    Number(b.limit) - Number(b.balance) - Number(b.buying_liabilities) < 100
  )
    throw Error("Check Stellar USDC trustline");
}
export async function checkFee(source) {
  const fees = await request(
    iris + "/burn/USDC/fees/" + route(source).domain + "/27",
  );
  if (
    !fees.some(
      (f) => f.finalityThreshold === 2000 && Number(f.minimumFee) === 0,
    )
  )
    throw Error("Demo requires zero Standard fee");
}
export function validate(message, d) {
  const origin = route(d.source ?? "arc");
  const raw = Buffer.from(message.slice(2), "hex");
  const smart = d.treasury === "smart";
  if (
    smart &&
    (d.source == null ||
      d.base !== vault ||
      d.router !== router ||
      d.address !== smartAddress(d.mux))
  )
    throw Error("Message does not match deposit");
  if (d.treasury === "direct" && (!d.source || d.address !== d.base))
    throw Error("Message does not match deposit");
  const payload =
    d.treasury === "direct"
      ? directHook(d.address, d.id)
      : smart
        ? smartHook(d.address)
        : hook(d.address);
  // Circle CCTP v2 header (148 bytes), followed by BurnMessage v2.
  const bytes = (offset) => hex(raw.subarray(offset, offset + 32));
  if (
    raw.length !== 376 + payload.length / 2 ||
    raw.readUInt32BE(0) !== 1 ||
    raw.readUInt32BE(4) !== origin.domain ||
    raw.readUInt32BE(8) !== 27 ||
    bytes(44) !== origin.senderHex ||
    bytes(76) !==
      "da6f9ee0786c812344d82817ef19b648b4af120f8bd10bf658e6b99eacff24b8" ||
    raw.readUInt32BE(140) !== 2000 ||
    raw.readUInt32BE(148) !== 1 ||
    bytes(108) !== target ||
    bytes(184) !== target ||
    bytes(152) !== origin.tokenHex ||
    BigInt("0x" + bytes(216)) !== BigInt(d.units) ||
    BigInt("0x" + bytes(312)) !== 0n ||
    hex(raw.subarray(376)) !== payload
  )
    throw Error("Message does not match deposit");
  return bytes(12);
}
export function verifyEvents(events, d) {
  const decode = (x) => S.scValToNative(S.xdr.ScVal.fromXDR(x, "base64"));
  const rows = events
    .filter(
      (e) => e.txHash === d.stellar && e.inSuccessfulContractCall !== false,
    )
    .map((e) => ({
      contract: e.contractId,
      topics: e.topic.map(decode),
      data: decode(e.value),
    }));
  const amount = BigInt(d.units) * 10n;
  const sac = asset.contractId(network);
  const smart = d.treasury === "smart";
  if (
    smart &&
    (d.base !== vault ||
      d.router !== router ||
      d.address !== smartAddress(d.mux))
  )
    throw Error("Wrong smart destination");
  const mint = rows.some(
    (e) =>
      e.contract === forwarder &&
      e.topics[0] === "mint_and_forward" &&
      e.data.forward_recipient === (smart ? router : d.address) &&
      e.data.token === sac &&
      e.data.amount === amount,
  );
  const transfer = rows.some(
    (e) =>
      e.contract === sac &&
      e.topics[0] === "transfer" &&
      e.topics[1] === (smart ? router : forwarder) &&
      e.topics[2] === d.base &&
      (d.treasury === "direct"
        ? d.address === d.base && e.data === amount
        : e.data.to_muxed_id === BigInt(d.mux) && e.data.amount === amount),
  );
  if (!mint || !transfer) throw Error("Insufficient on-chain evidence");
}
export async function advance(d, save, settle, signer) {
  if (d.stellar) {
    const tx = await rpc("getTransaction", { hash: d.stellar });
    if (tx.status === "FAILED")
      throw Error("Stellar transaction failed. Review before retry.");
    if (tx.status !== "SUCCESS") return;
    const r = await rpc("getEvents", {
      startLedger: tx.ledger,
      endLedger: tx.ledger + 1,
      filters: [
        {
          type: "contract",
          contractIds: [forwarder, asset.contractId(network)],
        },
      ],
      pagination: { limit: 1000 },
    });
    verifyEvents(r.events, d);
    return settle(d);
  }
  const source = d.source ?? "arc";
  const hash = transaction(source, d.sourceTx ?? d.arc);
  const { messages, sourceTxHash } = await request(
    iris + "/messages/" + route(source).domain + "?transactionHash=" + hash,
  ).catch((error) => {
    if (
      error.status === 404 &&
      Date.now() - (d.trackedAt ?? d.created) < 120000
    )
      return { messages: [] };
    throw error;
  });
  if (sourceTxHash && transaction(source, sourceTxHash) !== hash)
    throw Error("Source hash mismatch");
  const msg = messages?.find(
    (m) => m.status === "complete" && m.attestation?.startsWith("0x"),
  );
  if (!msg) {
    if (d.error && messages?.some((m) => m.status === "pending_confirmations"))
      await save({ ...d, error: null });
    return;
  }
  d.error = null;
  d.nonce = validate(msg.message, d);
  if (
    /^0+$/.test(d.nonce) ||
    Buffer.from(msg.message.slice(2), "hex").readUInt32BE(144) < 2000
  )
    throw Error("Awaiting finalized attestation");
  const tx = await prepare(
    signer ?? key(),
    new S.Contract(d.treasury === "smart" ? router : forwarder).call(
      d.treasury === "smart" ? "settle" : "mint_and_forward",
      ...[msg.message, msg.attestation].map((x) =>
        S.xdr.ScVal.scvBytes(Buffer.from(x.slice(2), "hex")),
      ),
      ...(d.treasury === "smart"
        ? [
            new S.Address(d.address).toScVal(),
            S.nativeToScVal(BigInt(d.units) * 10n, { type: "i128" }),
          ]
        : []),
    ),
  );
  d.stellar = hex(tx.hash());
  d.status = "Minting";
  await save(d);
  try {
    await send(tx);
  } catch (e) {
    d.error = "Check submitted hash before retrying";
    await save(d);
    throw e;
  }
}
