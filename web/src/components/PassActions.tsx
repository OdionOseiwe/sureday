import { Check, Copy, HandCoins, LoaderCircle, Plus, Wallet } from "lucide-react";
import { useState } from "react";
import type { ActionRequest, Pass } from "../lib/api";
import { useTask } from "../lib/hooks";
import { useSession } from "../lib/session";
import { ErrorNotice } from "./Notice";

/** The buttons for one pass. What shows depends on who is connected. */
export function PassActions({ pass, onDone }: { pass: Pass; onDone: () => Promise<void> }) {
  const { config, address, send } = useSession();
  const { busy, error, run } = useTask();
  const [hash, setHash] = useState<string | null>(null);
  const [confirmingEnd, setConfirmingEnd] = useState(false);

  const isAgency = address === pass.agency;
  const isWorker = address === pass.worker;
  const left = pass.totalMonths - pass.monthsSettled;
  const open = left > 0 && pass.status !== "ended_early";
  const wageDue = pass.status === "payday_due" || pass.status === "claimable" || Date.now() / 1000 >= pass.nextPayday;
  const agreed = isAgency ? pass.agencyAgreed : pass.workerAgreed;
  const otherAgreed = isAgency ? pass.workerAgreed : pass.agencyAgreed;
  const wage = `${pass.wage} ${config?.symbol}`;

  const act = (action: ActionRequest) =>
    run(async () => {
      setHash(await send(action));
      setConfirmingEnd(false);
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
        <CopyLink id={pass.id} />
      </div>

      {isAgency && open && (
        <p className="text-base text-muted">Only payments made here count. If you pay another way, the worker can still claim.</p>
      )}

      {(isAgency || isWorker) && open && !wageDue && !agreed && !confirmingEnd && (
        <button className="min-h-12 cursor-pointer text-base underline underline-offset-4" onClick={() => setConfirmingEnd(true)}>
          {otherAgreed ? `The ${isAgency ? "worker" : "agency"} wants to end this job early. Review` : "End this job early"}
        </button>
      )}
      {open && agreed && <p className="text-base">You agreed to end early. Waiting for the {isAgency ? "worker" : "agency"}.</p>}
      {confirmingEnd && open && (
        <div className="space-y-3 rounded-xl border-2 border-line bg-white p-4 text-base">
          <p>
            {isWorker
              ? "If both sides agree, the locked money goes back to the agency. Make sure you've been paid for all your work first."
              : "If both sides agree, the locked money comes back to you. Pay for any days already worked first."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-main" disabled={busy} onClick={() => act({ type: "close", id: pass.id })}>Agree to end early</button>
            <button className="btn-quiet" onClick={() => setConfirmingEnd(false)}>Keep the job</button>
          </div>
        </div>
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

function CopyLink({ id }: { id: number }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(`${location.origin}/pass/${id}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2_000);
  };
  return (
    <button className="btn-quiet" onClick={copy}>
      {copied ? <Check size={20} /> : <Copy size={20} />} {copied ? "Link copied" : "Copy pass link"}
    </button>
  );
}
