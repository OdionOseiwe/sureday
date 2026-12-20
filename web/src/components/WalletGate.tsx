import { LoaderCircle, Wallet } from "lucide-react";
import { useCallback, type ReactNode } from "react";
import { api } from "../lib/api";
import { useLive, useTask } from "../lib/hooks";
import { useSession } from "../lib/session";
import { ErrorNotice } from "./Notice";

/** Shows its children once the right kind of account is connected. */
export function WalletGate({ role, children }: { role: "agency" | "worker"; children: (address: string) => ReactNode }) {
  const { config, address, connect, useDemoAccount } = useSession();
  const { busy, error, run } = useTask();
  if (!config) return null;

  const demoAccount = config.demoAccounts?.[role];
  if (address && (!demoAccount || address === demoAccount)) {
    return (
      <>
        {config.mode === "testnet" && <TokenSetup address={address} symbol={config.symbol} free={config.freeForWorkers} role={role} />}
        {children(address)}
      </>
    );
  }

  return (
    <div className="mt-6 max-w-lg space-y-4">
      {demoAccount ? (
        <button className="btn-main" onClick={() => useDemoAccount(role)}>
          Continue as the sample {role}
        </button>
      ) : (
        <button className="btn-main" disabled={busy} onClick={() => run(connect)}>
          {busy ? <LoaderCircle className="animate-spin" size={20} /> : <Wallet size={20} />} Connect Varial
        </button>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </div>
  );
}

/** A Stellar wallet must switch a token on before it can hold it. */
function TokenSetup({ address, symbol, free, role }: { address: string; symbol: string; free: boolean; role: "agency" | "worker" }) {
  const { send } = useSession();
  const { busy, error, run } = useTask();
  const { data: wallet, refresh } = useLive(useCallback(() => api.wallet(address), [address]), 15_000);
  if (!wallet) return null;
  // Agencies pay their own network fees, so they always need some XLM.
  const needsXlm = !wallet.funded && (role === "agency" || !free);
  if (wallet.canReceive && !needsXlm) return null;
  return (
    <div className="mt-6 max-w-lg space-y-3 rounded-xl border-2 border-due bg-white p-4">
      {!needsXlm ? (
        <>
          <p>Your wallet can't hold {symbol} yet. Switch it on once and you're ready to be paid.{free && " It's free, and you don't need any XLM."}</p>
          <button
            className="btn-main"
            disabled={busy}
            onClick={() => run(async () => { await send({ type: "enable_token" }); await refresh(); })}
          >
            Enable {symbol}
          </button>
        </>
      ) : (
        <p>
          This wallet is empty.{" "}
          <a className="underline underline-offset-4" href="https://lab.stellar.org/account/fund" target="_blank" rel="noreferrer">
            Get free test XLM
          </a>{" "}
          to cover network fees. This page updates by itself.
        </p>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </div>
  );
}
