/** Order matches `PassStatus` in the contract. */
export const STATUSES = [
  "protected",
  "payday_due",
  "claimable",
  "low_cover",
  "unprotected",
  "completed",
  "ended_early",
] as const;
export type Status = (typeof STATUSES)[number];

/** A Wage Pass as sent to the browser. Amounts are strings in token units. */
export interface Pass {
  id: number;
  agency: string;
  worker: string;
  role: string;
  wage: string;
  locked: string;
  status: Status;
  periodSeconds: number;
  graceSeconds: number;
  totalMonths: number;
  coverMonths: number;
  monthsCovered: number;
  monthsSettled: number;
  paidOnTime: number;
  paidLate: number;
  claimed: number;
  /** Unix seconds; 0 when nothing is left to pay. */
  nextPayday: number;
  claimAfter: number;
  agencyAgreed: boolean;
  workerAgreed: boolean;
  /** Once notice is given: when the agency may close alone. 0 if no notice. */
  releaseAt: number;
}

export interface AgencyRecord {
  agency: string;
  jobs: number;
  workersProtected: number;
  paidOnTime: number;
  paidLate: number;
  claimed: number;
  unpaid: number;
}

export interface Rate {
  nairaPerDollar: number;
  /** Unix seconds. */
  updated: number;
}

/** Most workers one payment can cover. Matches `MAX_BATCH` in the contract. */
export const MAX_BATCH = 10;

export type Action =
  | {
      type: "create";
      caller: string;
      worker: string;
      role: string;
      wage: bigint;
      periodSeconds: number;
      graceSeconds: number;
      totalMonths: number;
      coverMonths: number;
    }
  | { type: "pay" | "claim" | "close" | "give_notice"; caller: string; id: number }
  | { type: "pay_many"; caller: string; ids: number[] }
  | { type: "top_up"; caller: string; id: number; months: number }
  | { type: "enable_token"; caller: string };

export interface Wallet {
  funded: boolean;
  canReceive: boolean;
}

export interface Config {
  mode: "demo" | "testnet";
  symbol: string;
  contractId: string | null;
  networkPassphrase: string | null;
  /** True when the app pays network fees for workers. */
  freeForWorkers: boolean;
  /** Ready-made accounts, in demo mode only. */
  demoAccounts: { agency: string; worker: string } | null;
}

/** What the API needs from a ledger. Demo and testnet both provide it. */
export interface Ledger {
  config(): Config;
  passes(): Promise<Pass[]>;
  pass(id: number): Promise<Pass>;
  wallet(address: string): Promise<Wallet>;
  /** Returns a transaction to sign, or null if it has already been applied. */
  prepare(action: Action): Promise<string | null>;
  /** Sends a signed transaction and returns its hash. */
  submit(signedXdr: string): Promise<string>;
}
