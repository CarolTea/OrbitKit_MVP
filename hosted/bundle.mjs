// Produce the allowlisted Supabase Edge Function directory from the repo root.
import fs from "node:fs";
import { receiptName } from "../server/routes.js";
const root = "artifacts/orbit-edge/";
const read = (file) => fs.readFileSync(file, "utf8");
for (const file of [
  "hosted/index.js",
  "hosted/webhooks.js",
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
for (const folder of ["smart", "direct"])
  for (const file of fs
    .readdirSync("evidence/" + folder)
    .filter((name) => name.endsWith(".json"))
    .sort()) {
    const {
      record: row,
      message,
      events,
    } = JSON.parse(read("evidence/" + folder + "/" + file));
    records.push({ row, message, events });
  }
fs.writeFileSync(root + "hosted/receipts.json", JSON.stringify(records));
