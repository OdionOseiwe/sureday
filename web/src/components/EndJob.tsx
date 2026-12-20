import { useState } from "react";
import type { ActionRequest, Pass } from "../lib/api";
import { duration } from "../lib/format";
import { useNow } from "../lib/hooks";

interface Props {
  pass: Pass;
  role: "agency" | "worker";
  symbol: string;
  busy: boolean;
  act: (action: ActionRequest) => Promise<boolean>;
}

/** Ending a job before its last payday: by agreement, or with notice. */
export function EndJob({ pass, role, symbol, busy, act }: Props) {
  const now = useNow();
  const [open, setOpen] = useState(false);

  const isAgency = role === "agency";
  const other = isAgency ? "worker" : "agency";
  const agreed = isAgency ? pass.agencyAgreed : pass.workerAgreed;
  const otherAgreed = isAgency ? pass.workerAgreed : pass.agencyAgreed;
  const wageDue = now >= pass.nextPayday;
  const noticeGiven = pass.releaseAt > 0;
  const canAgree = !wageDue && !agreed;
  const canGiveNotice = isAgency && !noticeGiven;
  const choose = async (action: ActionRequest) => {
    if (await act(action)) setOpen(false);
  };

  if (noticeGiven && isAgency && now > pass.releaseAt) {
    return (
      <button className="btn-main" disabled={busy} onClick={() => act({ type: "close", id: pass.id })}>
        Close job and take back {pass.locked} {symbol}
      </button>
    );
  }

  return (
    <div className="space-y-3 text-base">
      {noticeGiven && (
        <p>
          {isAgency
            ? `You gave notice. You can close this job alone in ${duration(pass.releaseAt - now)}. Wages due before then still count.`
            : `The agency gave notice. ${
                now < pass.releaseAt
                  ? `Claim any missed wage within ${duration(pass.releaseAt - now)}. After that, the agency can take the locked money back.`
                  : "Time is up, so claim any missed wage now, before the agency takes the locked money back."
              }`}
        </p>
      )}
      {agreed && <p>You agreed to end early. Waiting for the {other}.</p>}

      {!open && (canAgree || canGiveNotice) && (
        <button className="min-h-12 cursor-pointer underline underline-offset-4" onClick={() => setOpen(true)}>
          {otherAgreed && canAgree ? `The ${other} wants to end this job now. Review` : "End this job early"}
        </button>
      )}

      {open && (canAgree || canGiveNotice) && (
        <div className="space-y-4 rounded-xl border-2 border-line bg-white p-4">
          {canAgree && (
            <div className="space-y-2">
              <p>
                {isAgency
                  ? "End now if the worker agrees too. Pay for any days already worked first."
                  : "If both sides agree, the locked money goes back to the agency. Make sure you've been paid for all your work first."}
              </p>
              <button className="btn-main" disabled={busy} onClick={() => choose({ type: "close", id: pass.id })}>Agree to end now</button>
            </div>
          )}
          {canGiveNotice && (
            <div className="space-y-2">
              <p>
                Or give at least a month's notice. You don't need the worker to agree, but they keep their right to every wage until the last
                payday, and then have one more month to claim. You can't undo this.
              </p>
              <button className="btn-quiet" disabled={busy} onClick={() => choose({ type: "give_notice", id: pass.id })}>Give notice</button>
            </div>
          )}
          <button className="min-h-12 cursor-pointer underline underline-offset-4" onClick={() => setOpen(false)}>Keep the job</button>
        </div>
      )}
    </div>
  );
}
