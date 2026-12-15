import { receiptName } from "../server/routes.js";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
fs.mkdirSync("artifacts", { recursive: true });
const root = fs.mkdtempSync("artifacts/build-");
const run = (command, args, cwd = ".") =>
  execFileSync(command, args, { cwd, stdio: "inherit" });
run("node_modules/.bin/tsc", [
  "--ignoreConfig",
  "--strict",
  "--declaration",
  "--outDir",
  root,
  "--target",
  "ES2022",
  "--module",
  "ESNext",
  "--moduleResolution",
  "bundler",
  "--jsx",
  "react-jsx",
  "--skipLibCheck",
  "sdk/index.ts",
  "sdk/OrbitDeposit.tsx",
]);
for (const [name, entry] of [
  ["sdk", "index"],
  ["react", "OrbitDeposit"],
  ["console", null],
]) {
  const dir = root + "/" + name;
  fs.mkdirSync(dir);
  const manifest = {
    name: "@orbitkit/" + name,
    version: "0.3.1",
    type: "module",
    license: "ISC",
    repository: "github:CarolTea/OrbitKit_MVP",
  };
  const copy = (from, to = from) =>
    fs.cpSync(from, dir + "/" + to, { recursive: true });
  copy("README.md");
  if (entry) {
    for (const ext of [".js", ".d.ts"])
      copy(root + "/" + entry + ext, "index" + ext);
    Object.assign(manifest, { main: "./index.js", types: "./index.d.ts" });
    if (name === "react") manifest.peerDependencies = { react: ">=18" };
  } else {
    copy("scripts/cli.js", "cli.js");
    fs.chmodSync(dir + "/cli.js", 0o755);
    for (const file of [
      "dist/index.html",
      "dist/assets",
      "server/app.js",
      "server/routes.js",
      "sdk/routes.js",
      "server/bridge.js",
      "server/setup.js",
      "server/store.js",
      "server/chain.js",
      "evidence/deposits.json",
      ...JSON.parse(fs.readFileSync("evidence/deposits.json")).map(
        (d) => "evidence/" + receiptName(d),
      ),
    ])
      copy(file);
    Object.assign(manifest, {
      bin: { orbitkit: "cli.js" },
      engines: { node: ">=24.5.0" },
      dependencies: { "@stellar/stellar-sdk": "17.5.0", bs58: "6.0.0" },
    });
  }
  fs.writeFileSync(dir + "/package.json", JSON.stringify(manifest, null, 2));
  run("npm", ["pack", "--silent"], dir);
  fs.renameSync(
    dir + "/orbitkit-" + name + "-0.3.1.tgz",
    "artifacts/" + name + ".tgz",
  );
}
