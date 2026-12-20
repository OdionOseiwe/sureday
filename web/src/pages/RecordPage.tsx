import { useCallback } from "react";
import { useParams } from "react-router";
import { ErrorNotice } from "../components/Notice";
import { CopyLink } from "../components/CopyLink";
import { api } from "../lib/api";
import { plural } from "../lib/format";
import { useLive } from "../lib/hooks";
import { useSession } from "../lib/session";

/** A public page. Workers check it before a job; agencies share it. */
export function RecordPage() {
  const { address = "" } = useParams();
  const { config } = useSession();
  const { data: record, error } = useLive(useCallback(() => api.record(address), [address]), 5_000);

  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!record) return null;

  const due = record.paidOnTime + record.paidLate + record.claimed + record.unpaid;
  const rows = [
    { label: "Paid on time", count: record.paidOnTime, color: "bg-safe" },
    { label: "Paid late", count: record.paidLate, color: "bg-due" },
    { label: "Missed, then claimed by the worker", count: record.claimed, color: "bg-risk" },
    { label: "Missed and still unpaid", count: record.unpaid, color: "bg-ink" },
  ];

  return (
    <div className="max-w-2xl">
      <h1 className="text-5xl">
        {due === 0 ? "No paydays yet" : `${record.paidOnTime} of ${plural(due, "wage")} paid on time`}
      </h1>
      <p className="mt-4">
        {record.jobs === 0
          ? "This agency hasn't created a job on Sureday."
          : `${plural(record.workersProtected, "worker")} protected right now, across ${plural(record.jobs, "job")} created.`}
      </p>

      {due > 0 && (
        <>
          <div className="mt-8 flex h-8 gap-1 overflow-hidden rounded-lg" aria-hidden>
            {rows.filter((row) => row.count > 0).map((row) => (
              <div key={row.label} className={row.color} style={{ flexGrow: row.count }} />
            ))}
          </div>
          <dl className="mt-5 space-y-2">
            {rows.map((row) => (
              <div key={row.label} className="flex items-center gap-3">
                <span className={`size-4 shrink-0 rounded ${row.color}`} aria-hidden />
                <dt className="mr-auto">{row.label}</dt>
                <dd className="font-display text-xl font-bold">{row.count}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      <div className="mt-8"><CopyLink path={`/agency/${record.agency}`} label="Copy record link" /></div>

      <h2 className="mt-10 text-2xl">Before you rely on this</h2>
      <p className="mt-2">
        {config?.mode === "demo"
          ? "In demo mode this comes from sample data on your own computer."
          : "These numbers are added up from the contract, so the agency can't edit them."}{" "}
        Unpaid months can include workers who stopped turning up, because the contract can't tell. The numbers don't prove who the agency is, and someone could build a record by paying their own wallets. Check that the agency gave you this
        address themselves.
      </p>
      <p className="mt-3 break-all text-muted">{record.agency}</p>
    </div>
  );
}
