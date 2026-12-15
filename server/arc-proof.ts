import { pay } from "../sdk/arc.ts";
import { orbit } from "../sdk/index.ts";
import fs from "node:fs";
import { privateKeyToAccount } from "viem/accounts";
if (!process.argv[2]) throw Error("Provide Ana, João or Maria");
const account = privateKeyToAccount(
  fs.readFileSync(".private/arc", "utf8").trim() as `0x${string}`,
);
const api = orbit("http://127.0.0.1:4173");
const row = await api.create(process.argv[2] || "Ana", 1000000, "Testnet");
console.log(row.id, row.address);
const hash = await pay(row, null, console.log, account);
console.log(hash);
console.log(await api.track(row.id, hash));
