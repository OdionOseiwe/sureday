import { LoaderCircle, Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { months, multiply } from "../lib/format";
import { useTask } from "../lib/hooks";
import { Naira } from "../lib/naira";
import { useSession } from "../lib/session";
import { ErrorNotice } from "./Notice";

const DAY = 86_400;
const SCHEDULES = [
  { label: "Every minute (for demos)", period: 60, grace: 20, graceText: "20 seconds" },
  { label: "Every week", period: 7 * DAY, grace: DAY, graceText: "1 day" },
  { label: "Every 30 days", period: 30 * DAY, grace: 3 * DAY, graceText: "3 days" },
];

export function NewJobForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const { config, send } = useSession();
  const { busy, error, run } = useTask();
  const [worker, setWorker] = useState(config?.demoAccounts?.worker ?? "");
  const [role, setRole] = useState("");
  const [wage, setWage] = useState("");
  const [schedule, setSchedule] = useState(0);
  const [totalMonths, setTotalMonths] = useState(6);
  const [coverMonths, setCoverMonths] = useState(2);

  const terms = SCHEDULES[schedule]!;
  const toLock = multiply(wage, coverMonths);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await send({
        type: "create", worker: worker.trim(), role, wage, totalMonths, coverMonths,
        periodSeconds: terms.period, graceSeconds: terms.grace,
      });
      setRole("");
      setWage("");
      await onCreated();
    });
  };

  return (
    <form onSubmit={submit} className="max-w-md space-y-4">
      <label className="block">
        Role
        <input className="field" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Security guard" maxLength={40} required />
      </label>
      <label className="block">
        Worker's Stellar address
        <input className="field" value={worker} onChange={(e) => setWorker(e.target.value)} placeholder="G…" spellCheck={false} autoComplete="off" required />
      </label>
      <label className="block">
        Monthly wage in {config?.symbol}
        <input className="field" value={wage} onChange={(e) => setWage(e.target.value)} inputMode="decimal" placeholder="50" required />
        <Naira amount={multiply(wage, 1)} />
      </label>
      <label className="block">
        Payday
        <select className="field" value={schedule} onChange={(e) => setSchedule(Number(e.target.value))}>
          {SCHEDULES.map((option, index) => <option key={option.label} value={index}>{option.label}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          Months of work
          <input
            className="field" type="number" min={1} max={60} value={totalMonths || ""} required
            onChange={(e) => {
              const total = Number(e.target.value);
              setTotalMonths(total);
              setCoverMonths((cover) => Math.min(cover, Math.max(1, total)));
            }}
          />
        </label>
        <label className="block">
          Months to lock
          <input
            className="field" type="number" min={1} max={totalMonths || 1} value={coverMonths || ""} required
            onChange={(e) => setCoverMonths(Number(e.target.value))}
          />
        </label>
      </div>
      <p className="text-base text-muted">
        If a payday is missed by {terms.graceText}, the worker can claim that month from the locked money.
      </p>
      <button className="btn-main w-full" disabled={busy}>
        {busy ? <LoaderCircle className="animate-spin" size={20} /> : <Lock size={20} />}
        {toLock ? `Lock ${toLock} ${config?.symbol} for ${months(coverMonths)}` : "Lock wages"}
      </button>
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </form>
  );
}
