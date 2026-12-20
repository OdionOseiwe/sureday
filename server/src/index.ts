import { existsSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { createApp } from "./app.ts";
import { DemoLedger } from "./demo-ledger.ts";
import { TestnetLedger } from "./testnet-ledger.ts";

// Written by `npm run deploy`. Demo mode doesn't need it.
const envFile = new URL("../../.env", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

const port = Number(process.env.PORT ?? 4000);

async function openLedger() {
  if (process.argv.includes("--demo")) return new DemoLedger();
  const { CONTRACT_ID, TOKEN_ISSUER } = process.env;
  if (!CONTRACT_ID || !TOKEN_ISSUER) {
    console.error("CONTRACT_ID and TOKEN_ISSUER are missing. Run npm run deploy first, or try npm run demo.");
    process.exit(1);
  }
  return TestnetLedger.connect({
    contractId: CONTRACT_ID,
    symbol: process.env.TOKEN_SYMBOL ?? "USDC",
    issuer: TOKEN_ISSUER,
    sponsor: process.env.SPONSOR_SECRET ? Keypair.fromSecret(process.env.SPONSOR_SECRET) : undefined,
    rpcUrl: process.env.RPC_URL ?? "https://soroban-testnet.stellar.org",
  });
}

const ledger = await openLedger();
createApp(ledger).listen(port, () => {
  console.log(`API on http://localhost:${port} (${ledger.config().mode})`);
});
