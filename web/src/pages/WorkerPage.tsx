import { useCallback } from "react";
import { ErrorNotice } from "../components/Notice";
import { PassList } from "../components/PassList";
import { WalletGate } from "../components/WalletGate";
import { api } from "../lib/api";
import { useLive } from "../lib/hooks";
import { useSession } from "../lib/session";

export function WorkerPage() {
  return (
    <>
      <h1 className="text-5xl">Your Wage Passes</h1>
      <p className="mt-3 max-w-xl">Green means your wages are locked. Yellow means payday has come. Red means ask for more cover.</p>
      <WalletGate role="worker">{(address) => <WorkerPasses address={address} />}</WalletGate>
    </>
  );
}

function WorkerPasses({ address }: { address: string }) {
  const { config } = useSession();
  const { data, error, refresh } = useLive(useCallback(() => api.passes(address), [address]));
  const passes = data?.filter((pass) => pass.worker === address);
  return (
    <section className="mt-10">
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {passes?.length === 0 && (
        <p className="max-w-xl text-muted">
          {config?.mode === "demo"
            ? "No passes yet. Go to For agencies, create a job, then come back here."
            : "No passes yet. Give your agency this wallet address so they can create your job."}
          {config?.mode === "testnet" && <span className="mt-2 block font-bold break-all text-ink">{address}</span>}
        </p>
      )}
      {passes && <PassList passes={passes} onDone={refresh} />}
    </section>
  );
}
