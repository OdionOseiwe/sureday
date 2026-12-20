import { LoaderCircle, Wallet } from "lucide-react";
import { useState } from "react";
import { MAX_BATCH } from "../../../server/src/types";
import type { Pass } from "../lib/api";
import { total } from "../lib/format";
import { useNow, useTask } from "../lib/hooks";
import { useSession } from "../lib/session";
import { ErrorNotice } from "./Notice";

/** Pay several due wages with one approval. Shows once two or more are due. */
export function PayMany({ passes, onDone }: { passes: Pass[]; onDone: () => Promise<void> }) {
  const { config, send } = useSession();
  const { busy, error, run } = useTask();
  const now = useNow();
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set());

  const due = passes.filter((pass) => pass.nextPayday > 0 && pass.nextPayday <= now);
  if (due.length < 2 && !busy && !error) return null;

  const chosen = due.filter((pass) => !skipped.has(pass.id)).slice(0, MAX_BATCH);
  const toggle = (id: number) => {
    const next = new Set(skipped);
    if (!next.delete(id)) next.add(id);
    setSkipped(next);
  };
  const pay = () =>
    run(async () => {
      await send({ type: "pay_many", ids: chosen.map((pass) => pass.id) });
      await onDone();
    });

  return (
    <div className="mb-10 max-w-xl space-y-4 rounded-xl border-2 border-line bg-white p-5">
      <h3 className="text-2xl">Wages due now</h3>
      <ul className="space-y-1">
        {due.map((pass) => (
          <li key={pass.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-ink"
                checked={!skipped.has(pass.id)}
                disabled={busy}
                onChange={() => toggle(pass.id)}
              />
              <span className="mr-auto">{pass.role}, pass {pass.id}</span>
              <span className="font-bold">{pass.wage} {config?.symbol}</span>
            </label>
          </li>
        ))}
      </ul>
      {due.length - skipped.size > MAX_BATCH && (
        <p className="text-base text-muted">Up to {MAX_BATCH} workers can be paid at once. Pay these, then the rest.</p>
      )}
      <button className="btn-main" disabled={busy || chosen.length === 0} onClick={pay}>
        {busy ? <LoaderCircle className="animate-spin" size={20} /> : <Wallet size={20} />}
        Pay {chosen.length} {chosen.length === 1 ? "worker" : "workers"}: {total(chosen.map((pass) => pass.wage))} {config?.symbol}
      </button>
      {busy && config?.mode === "testnet" && <p role="status" className="text-base">Approve it in Varial, then wait a few seconds.</p>}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </div>
  );
}
