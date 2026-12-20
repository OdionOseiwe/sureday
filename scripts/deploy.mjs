// Builds the contract, deploys it to Stellar testnet and writes .env.
// Needs Rust and the Stellar CLI (30 or newer). Works on Windows, Mac and Linux.
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";

const KEY = "sureday-deployer";
// Circle's USDC on Stellar testnet.
const SYMBOL = "USDC";
const ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const TESTNET = ["--network", "testnet"];

function stellar(args, { optional = false } = {}) {
  console.log(`> stellar ${args.join(" ")}`);
  const result = spawnSync("stellar", args, { encoding: "utf8", stdio: ["inherit", "pipe", optional ? "pipe" : "inherit"] });
  if (result.error) {
    console.error("The Stellar CLI isn't installed, or this terminal was opened before you installed it.");
    process.exit(1);
  }
  if (result.status !== 0 && !optional) process.exit(result.status ?? 1);
  return result.status === 0 ? result.stdout.trim() : null;
}

if (existsSync(".env") && !process.argv.includes("--force")) {
  console.error("You already have a .env file. To deploy a new contract and replace it: npm run deploy -- --force");
  process.exit(1);
}

stellar(["contract", "build"]);
if (!stellar(["keys", "address", KEY], { optional: true })) stellar(["keys", "generate", KEY, ...TESTNET, "--fund"]);
const token = stellar(["contract", "id", "asset", "--asset", `${SYMBOL}:${ISSUER}`, ...TESTNET]);
const contractId = stellar([
  "contract", "deploy", "--wasm", "target/wasm32v1-none/release/wage_guarantee.wasm",
  "--source-account", KEY, ...TESTNET, "--", "--token", token,
]);

writeFileSync(".env", `CONTRACT_ID=${contractId}\nTOKEN_SYMBOL=${SYMBOL}\nTOKEN_ISSUER=${ISSUER}\n`);
console.log(`\nDeployed ${contractId}`);
console.log(`See it: https://stellar.expert/explorer/testnet/contract/${contractId}`);
console.log("Next: npm run dev");
