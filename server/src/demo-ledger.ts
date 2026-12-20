import { hash, Keypair } from "@stellar/stellar-sdk";
import { formatAmount } from "./amount.ts";
import { contractError, UserError } from "./errors.ts";
import { MAX_BATCH } from "./types.ts";
import type { Action, Config, Ledger, Pass, Status, Wallet } from "./types.ts";

/**
 * An in-memory stand-in that follows the contract's rules, so the app can be
 * tried without a wallet or a deployment. Nothing here touches a blockchain,
 * and everything resets when the server restarts. The contract is the source
 * of truth: change the rules there first, then here.
 */

interface Job {
  id: number;
  agency: string;
  worker: string;
  role: string;
  wage: bigint;
  firstPayday: number;
  period: number;
  grace: number;
  totalMonths: number;
  coverMonths: number;
  locked: bigint;
  paidOnTime: number;
  paidLate: number;
  claimed: number;
  agencyAgreed: boolean;
  workerAgreed: boolean;
  releaseAt: number;
  closed: boolean;
}

const account = (name: string) => Keypair.fromRawEd25519Seed(hash(Buffer.from(`sureday demo ${name}`))).publicKey();

export class DemoLedger implements Ledger {
  private jobs: Job[] = [];
  readonly agency = account("agency");
  readonly worker = account("worker");

  constructor(private readonly now = () => Math.floor(Date.now() / 1000)) {}

  config(): Config {
    return {
      mode: "demo",
      symbol: "USDC",
      contractId: null,
      networkPassphrase: null,
      freeForWorkers: true,
      demoAccounts: { agency: this.agency, worker: this.worker },
    };
  }

  async passes() {
    return this.jobs.map((job) => this.toPass(job));
  }

  async pass(id: number) {
    return this.toPass(this.find(id));
  }

  async wallet(): Promise<Wallet> {
    return { funded: true, canReceive: true };
  }

  async submit(): Promise<string> {
    throw new UserError("Demo mode has no network to send transactions to.");
  }

  async prepare(action: Action): Promise<null> {
    if (action.type === "create") this.create(action);
    else if (action.type === "pay_many") this.payMany(action);
    else if (action.type !== "enable_token") this.update(action);
    return null;
  }

  private create(a: Extract<Action, { type: "create" }>) {
    if (a.caller === a.worker) throw contractError(3);
    if (a.wage <= 0n) throw contractError(4);
    if (a.role.length === 0 || a.role.length > 40) throw contractError(5);
    if (a.periodSeconds < 60 || a.graceSeconds >= a.periodSeconds || a.totalMonths < 1 || a.totalMonths > 60) {
      throw contractError(6);
    }
    if (a.coverMonths < 1 || a.coverMonths > a.totalMonths) throw contractError(7);
    this.jobs.push({
      id: this.jobs.length + 1,
      agency: a.caller,
      worker: a.worker,
      role: a.role,
      wage: a.wage,
      firstPayday: this.now() + a.periodSeconds,
      period: a.periodSeconds,
      grace: a.graceSeconds,
      totalMonths: a.totalMonths,
      coverMonths: a.coverMonths,
      locked: a.wage * BigInt(a.coverMonths),
      paidOnTime: 0,
      paidLate: 0,
      claimed: 0,
      agencyAgreed: false,
      workerAgreed: false,
      releaseAt: 0,
      closed: false,
    });
  }

  /** All or nothing: every job is checked before any is paid. */
  private payMany({ caller, ids }: Extract<Action, { type: "pay_many" }>) {
    if (ids.length < 1 || ids.length > MAX_BATCH || new Set(ids).size !== ids.length) throw contractError(13);
    for (const job of ids.map((id) => this.find(id))) {
      if (job.closed) throw contractError(2);
      if (job.agency !== caller) throw contractError(11);
      if (settled(job) === job.totalMonths) throw contractError(8);
      if (this.now() < nextPayday(job)) throw contractError(14);
    }
    for (const id of ids) this.update({ type: "pay", caller, id });
  }

  private update(a: Exclude<Action, { type: "create" | "pay_many" | "enable_token" }>) {
    const job = this.find(a.id);
    if (job.closed) throw contractError(2);
    const left = job.totalMonths - settled(job);
    const deadline = nextPayday(job) + job.grace;
    const only = (party: string) => {
      if (a.caller !== party) throw contractError(11);
    };

    switch (a.type) {
      case "pay":
        only(job.agency);
        if (left === 0) throw contractError(8);
        if (this.now() <= deadline) job.paidOnTime++;
        else job.paidLate++;
        job.agencyAgreed = job.workerAgreed = false;
        return;
      case "claim":
        only(job.worker);
        if (left === 0) throw contractError(8);
        if (this.now() <= deadline) throw contractError(9);
        if (job.locked < job.wage) throw contractError(10);
        job.locked -= job.wage;
        job.claimed++;
        job.agencyAgreed = job.workerAgreed = false;
        return;
      case "top_up":
        only(job.agency);
        if (a.months < 1 || covered(job) + a.months > left) throw contractError(7);
        job.locked += job.wage * BigInt(a.months);
        return;
      case "give_notice": {
        only(job.agency);
        if (job.releaseAt > 0) throw contractError(15);
        if (left === 0) throw contractError(8);
        const passed = this.now() < job.firstPayday ? 0 : Math.floor((this.now() - job.firstPayday) / job.period) + 1;
        job.totalMonths = Math.min(job.totalMonths, Math.max(passed + 2, settled(job)));
        const lastPayday = job.firstPayday + job.period * (job.totalMonths - 1);
        job.releaseAt = Math.max(lastPayday + job.grace, this.now()) + job.period;
        return;
      }
      case "close": {
        if (a.caller !== job.agency && a.caller !== job.worker) throw contractError(11);
        const afterNotice = a.caller === job.agency && job.releaseAt > 0 && this.now() > job.releaseAt;
        if (!afterNotice && left > 0 && this.now() >= nextPayday(job)) throw contractError(12);
        if (a.caller === job.agency) job.agencyAgreed = true;
        else job.workerAgreed = true;
        if (afterNotice || left === 0 || (job.agencyAgreed && job.workerAgreed)) {
          job.locked = 0n;
          job.closed = true;
        }
      }
    }
  }

  private find(id: number): Job {
    const job = this.jobs[id - 1];
    if (!job) throw contractError(1);
    return job;
  }

  private toPass(job: Job): Pass {
    const open = !job.closed && settled(job) < job.totalMonths;
    return {
      id: job.id,
      agency: job.agency,
      worker: job.worker,
      role: job.role,
      wage: formatAmount(job.wage),
      locked: formatAmount(job.locked),
      status: status(job, this.now()),
      periodSeconds: job.period,
      graceSeconds: job.grace,
      totalMonths: job.totalMonths,
      coverMonths: job.coverMonths,
      monthsCovered: covered(job),
      monthsSettled: settled(job),
      paidOnTime: job.paidOnTime,
      paidLate: job.paidLate,
      claimed: job.claimed,
      nextPayday: open ? nextPayday(job) : 0,
      claimAfter: open ? nextPayday(job) + job.grace : 0,
      agencyAgreed: job.agencyAgreed,
      workerAgreed: job.workerAgreed,
      releaseAt: job.releaseAt,
    };
  }
}

const settled = (job: Job) => job.paidOnTime + job.paidLate + job.claimed;
const covered = (job: Job) => Number(job.locked / job.wage);
const nextPayday = (job: Job) => job.firstPayday + job.period * settled(job);

function status(job: Job, now: number): Status {
  const left = job.totalMonths - settled(job);
  if (left === 0) return "completed";
  if (job.closed) return "ended_early";
  if (covered(job) === 0) return "unprotected";
  if (now > nextPayday(job) + job.grace) return "claimable";
  if (now >= nextPayday(job)) return "payday_due";
  return covered(job) < Math.min(job.coverMonths, left) ? "low_cover" : "protected";
}
