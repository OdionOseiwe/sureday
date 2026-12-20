import { HandCoins, LoaderCircle, Plus, Wallet } from "lucide-react";
import { useState } from "react";
import type { ActionRequest, Pass } from "../lib/api";
import { useTask } from "../lib/hooks";
import { useSession } from "../lib/session";
import { CopyLink } from "./CopyLink";
import { EndJob } from "./EndJob";
import { ErrorNotice } from "./Notice";

/** The buttons for one pass. What shows depends on who is connected. */
export function PassActions({ pass, onDone }: { pass: Pass; onDone: () => Promise<void> }) {
  const { config, address, send } = useSession();
  const { busy, error, run } = useTask();
  const [hash, setHash] = useState<string | null>(null);

  const isAgency = address === pass.agency;
  const isWorker = address === pass.worker;
  const left = pass.totalMonths - pass.monthsSettled;
  const open = left > 0 && pass.status !== "ended_early";
  const wage = `${pass.wage} ${config?.symbol}`;

  const act = (action: ActionRequest) =>
    run(async () => {
      setHash(await send(action));
      await onDone();
    });

  return (
    <div className="w-full max-w-sm space-y-3">
      <div className="flex flex-wrap gap-2">
        {isWorker && pass.status === "claimable" && (
          <button className="btn-main w-full" disabled={busy} onClick={() => act({ type: "claim", id: pass.id })}>
            <HandCoins size={20} /> Claim {wage}
          </button>
        )}
        {isAgency && open && (
          <button className="btn-main" disabled={busy} onClick={() => act({ type: "pay", id: pass.id })}>
            <Wallet size={20} /> Pay {wage}
          </button>
        )}
        {isAgency && open && pass.monthsCovered < left && (
          <button className="btn-quiet" disabled={busy} onClick={() => act({ type: "top_up", id: pass.id, months: 1 })}>
            <Plus size={20} /> Lock 1 more month
          </button>
        )}
        {isAgency && pass.status === "completed" && Number(pass.locked) > 0 && (
          <button className="btn-main" disabled={busy} onClick={() => act({ type: "close", id: pass.id })}>
            Close job and take back {pass.locked} {config?.symbol}
          </button>
        )}
        <CopyLink path={`/pass/${pass.id}`} label="Copy pass link" />
      </div>

      {isAgency && open && (
        <p className="text-base text-muted">Only payments made here count. If you pay another way, the worker can still claim.</p>
      )}

      {(isAgency || isWorker) && open && (
        <EndJob pass={pass} role={isAgency ? "agency" : "worker"} symbol={config?.symbol ?? ""} busy={busy} act={act} />
      )}

      {busy && (
        <p role="status" className="flex items-center gap-2 text-base">
          <LoaderCircle className="animate-spin" size={18} />
          {config?.mode === "testnet" ? "Approve it in Varial, then wait a few seconds." : "Working on it."}
        </p>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {hash && !busy && (
        <p className="text-base">
          Done. <a className="underline underline-offset-4" href={`https://stellar.expert/explorer/testnet/tx/${hash}`} target="_blank" rel="noreferrer">See the transaction</a>
        </p>
      )}
    </div>
  );
}
