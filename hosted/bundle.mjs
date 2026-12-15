// Produce the allowlisted Supabase Edge Function directory from the repo root.
import fs from "node:fs";
import { receiptName } from "../server/routes.js";
const root = "artifacts/orbit-edge/";
const read = (file) => fs.readFileSync(file, "utf8");
for (const file of [
  "hosted/index.js",
  "server/chain.js",
  "server/routes.js",
  "server/bridge.js",
  "sdk/routes.js",
]) {
  fs.mkdirSync(root + file.split("/")[0], { recursive: true });
  fs.writeFileSync(
    root + file,
    read(file)
      .replaceAll('"@stellar/stellar-sdk"', '"npm:@stellar/stellar-sdk@17.5.0"')
      .replaceAll('"bs58"', '"npm:bs58@6.0.0"'),
  );
}
const records = JSON.parse(read("evidence/deposits.json")).map((row) => ({
  row,
  ...JSON.parse(read("evidence/" + receiptName(row))),
}));
fs.writeFileSync(root + "hosted/receipts.json", JSON.stringify(records));
