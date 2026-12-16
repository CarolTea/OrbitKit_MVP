import { Buffer } from "node:buffer";
import bs58 from "bs58";
import { routes } from "../sdk/routes.js";
export function route(source) {
  if (typeof source !== "string" || !Object.hasOwn(routes, source))
    throw Error("Unsupported source");
  const r = routes[source];
  const hex = (value) =>
    source === "solana"
      ? Buffer.from(bs58.decode(value)).toString("hex")
      : value.slice(2).padStart(64, "0");
  return { ...r, senderHex: hex(r.messenger), tokenHex: hex(r.token) };
}
export function transaction(source, hash) {
  route(source);
  if (typeof hash === "string") {
    if (source === "solana") {
      if (
        /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(hash) &&
        bs58.decode(hash).length === 64
      )
        return hash;
    } else if (/^0x[0-9a-fA-F]{64}$/.test(hash)) return hash.toLowerCase();
  }
  throw Error("Invalid source transaction");
}
export function receiptName(d) {
  const source = d.source ?? "arc";
  route(source);
  if (!Number.isSafeInteger(d.mux)) throw Error("Invalid mux");
  return (
    (d.treasury === "direct"
      ? "direct/"
      : d.treasury === "smart"
        ? "smart/"
        : "") +
    (source === "arc" ? "" : source + "-") +
    d.mux +
    ".json"
  );
}
