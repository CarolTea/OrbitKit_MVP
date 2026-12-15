#!/usr/bin/env node
import fs from "node:fs";
if (!["setup", "start", undefined].includes(process.argv[2])) {
  console.log("Usage: orbitkit [start|setup]");
  process.exit(1);
}
fs.mkdirSync(".orbitkit", { recursive: true, mode: 0o700 });
process.chdir(".orbitkit");
if (!fs.existsSync(".gitignore"))
  fs.writeFileSync(".gitignore", "*\n", { flag: "a" });
if (process.argv[2] === "setup") await import("./server/setup.js");
else await import("./server/app.js");
