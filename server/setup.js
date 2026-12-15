import fs from "node:fs";
import * as S from "@stellar/stellar-sdk";
import {
  asset,
  issuer,
  request,
  balance,
  key,
  prepare,
  send,
  wait,
  sleep,
} from "./chain.js";
fs.mkdirSync(".private", { recursive: true, mode: 0o700 });
if (!fs.existsSync(".private/stellar"))
  fs.writeFileSync(".private/stellar", S.Keypair.random().secret(), {
    mode: 0o600,
    flag: "wx",
  });
const k = key(),
  base = k.publicKey();
console.log("Testnet only", base);
let a;
try {
  a = await balance(base);
} catch (e) {
  if (!e.message.endsWith("404")) throw e;
  await request("https://friendbot.stellar.org/?addr=" + base, {
    signal: AbortSignal.timeout(50000),
  });
  await sleep(3500);
  a = await balance(base);
}
if (
  !a.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === issuer)
) {
  const h = await send(
    await prepare(k, S.Operation.changeTrust({ asset }), false),
  );
  console.log("Trustline", h);
  await wait(h);
}
console.log("Ready");
