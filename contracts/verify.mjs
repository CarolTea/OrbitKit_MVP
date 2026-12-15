// Regenerate both exact testnet binaries in memory, without any keys or network.
import wabt from "wabt";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const compiler = await wabt();
for (const name of ["router", "vault"]) {
  const read = (ext) =>
    readFileSync(new URL(name + "." + ext, import.meta.url));
  const wasm = compiler
    .parseWat(name + ".wat", read("wat").toString())
    .toBinary({}).buffer;
  const output = Buffer.concat([
    Buffer.from(wasm),
    Buffer.from([0, 30, 17]),
    Buffer.from("contractenvmetav0"),
    Buffer.from("000000000000001e00000000", "hex"),
  ]);
  assert.deepEqual(output, read("wasm"));
  console.log(name, createHash("sha256").update(output).digest("hex"));
}
