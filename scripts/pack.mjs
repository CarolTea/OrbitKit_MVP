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
const descriptions = {
  sdk: "Server-side TypeScript SDK for USDC deposit links to Stellar Testnet from Arc, Ethereum and Solana.",
  react: "React checkout for OrbitKit USDC deposit links to Stellar Testnet.",
  console:
    "Local OrbitKit dashboard, API and CCTP worker for Sandbox and Stellar Testnet.",
};
const repository = "https://github.com/CarolTea/OrbitKit_MVP";
const version = "0.7.1";
for (const [name, entry] of [
  ["sdk", "index"],
  ["react", "OrbitDeposit"],
  ["console", null],
]) {
  const dir = root + "/" + name;
  fs.mkdirSync(dir);
  const manifest = {
    name: "@orbitkitweb3/" + name,
    version,
    description: descriptions[name],
    keywords: [
      "stellar",
      "usdc",
      "cctp",
      "testnet",
      "ethereum",
      "solana",
      "arc",
    ],
    publishConfig: {
      access: "public",
      registry: "https://registry.npmjs.org/",
    },
    homepage: repository + "#readme",
    bugs: { url: repository + "/issues" },
    type: "module",
    license: "ISC",
    repository: { type: "git", url: "git+" + repository + ".git" },
  };
  const copy = (from, to = from) =>
    fs.cpSync(from, dir + "/" + to, { recursive: true });
  const command =
    name === "console"
      ? "npx --yes https://raw.githubusercontent.com/CarolTea/OrbitKit_MVP/v0.7.1/packages/console.tgz"
      : "npm install https://raw.githubusercontent.com/CarolTea/OrbitKit_MVP/v0.7.1/packages/" +
        name +
        ".tgz";
  const docs = fs
    .readFileSync("README.md", "utf8")
    .replace(
      "See the funding notes below.",
      "See the [Testnet funding guide](" +
        repository +
        "#run-a-fresh-cross-chain-deposit).",
    );
  const guide = docs.slice(
    docs.indexOf("## Start without cloning"),
    docs.indexOf("## Run from source"),
  );
  const integration = docs.slice(
    docs.indexOf("## Integrate"),
    docs.indexOf("## Settlement and scope"),
  );
  fs.writeFileSync(
    dir + "/README.md",
    [
      "# " + manifest.name,
      manifest.description,
      "Testnet MVP · Standard, Direct and Smart Treasury",
      "```sh\n" + command + "\n```",
      "Direct sends test USDC to an individual Stellar wallet. Pass treasury: 'direct' and destinationAddress to createDeposit. Requires server 0.7.0. [Guide](https://github.com/CarolTea/OrbitKit_MVP#direct).",
      "Smart Treasury supports Arc Testnet, Ethereum Sepolia and Solana Devnet. In the SDK pass treasury: \x27smart\x27 to createDeposit. In the console choose Smart Treasury under Destination. Requires server 0.5.0. [Guide](https://github.com/CarolTea/OrbitKit_MVP#smart-treasury).",
      "Use Node.js 24.5+ and ESM. The SDK and React checkout require a running OrbitKit server. The local console defaults to Sandbox. Use test assets only.",
      "Hosted API: [Configure and verify signed webhooks](https://github.com/CarolTea/OrbitKit_MVP#hosted-webhooks).",
      docs
        .slice(
          docs.indexOf("## Direct\n"),
          docs.indexOf("### Direct testnet receipts"),
        )
        .replace("[SDK](#integrate)", "SDK"),
      guide,
      integration,
      "[Source, public test receipts and limitations](" +
        repository +
        "#readme)",
    ].join("\n\n"),
  );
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
      "evidence/smart",
      "evidence/direct",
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
    dir + "/orbitkitweb3-" + name + "-" + version + ".tgz",
    "artifacts/" + name + ".tgz",
  );
}
