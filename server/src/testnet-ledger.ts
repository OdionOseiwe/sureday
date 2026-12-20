import {
  Address, Asset, BASE_FEE, contract, FeeBumpTransaction, Keypair, Networks, Operation, rpc, scValToNative, Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { formatAmount } from "./amount.ts";
import { fromSimulation, UserError } from "./errors.ts";
import { STATUSES } from "./types.ts";
import type { Action, Config, Ledger, Pass, Wallet } from "./types.ts";

interface RawJob {
  id: bigint;
  agency: string;
  worker: string;
  role: string;
  wage: bigint;
  period: bigint;
  grace: bigint;
  total_months: number;
  cover_months: number;
  locked: bigint;
  paid_on_time: number;
  paid_late: number;
  claimed: number;
  agency_agreed: boolean;
  worker_agreed: boolean;
  release_at: bigint;
}
export interface RawPass {
  job: RawJob;
  status: number;
  months_covered: number;
  months_settled: number;
  next_payday: bigint;
  claim_after: bigint;
}

const PAGE = 20;
const CACHE_MS = 3_000;
/** The most the app will pay for one worker transaction: 1 XLM. */
const MAX_SPONSORED_FEE = 10_000_000;

export interface Settings {
  rpcUrl: string;
  contractId: string;
  symbol: string;
  issuer: string;
  /** Pays network fees for workers. Optional; workers pay their own without it. */
  sponsor?: Keypair;
}

/** Talks to the deployed contract. It never holds keys: people sign in their own wallet. */
export class TestnetLedger implements Ledger {
  private cache: { at: number; passes: Promise<Pass[]> } | null = null;

  constructor(
    private readonly settings: Settings,
    private readonly server: rpc.Server,
    private readonly client: contract.Client,
  ) {}

  /** Reads the contract's interface from the network, so it always matches what is deployed. */
  static async connect(settings: Settings): Promise<TestnetLedger> {
    const server = new rpc.Server(settings.rpcUrl);
    const client = await contract.Client.from({
      contractId: settings.contractId,
      rpcUrl: settings.rpcUrl,
      networkPassphrase: Networks.TESTNET,
      server,
    });
    return new TestnetLedger(settings, server, client);
  }

  config(): Config {
    return {
      mode: "testnet",
      symbol: this.settings.symbol,
      contractId: this.settings.contractId,
      networkPassphrase: Networks.TESTNET,
      freeForWorkers: this.settings.sponsor !== undefined,
      demoAccounts: null,
    };
  }

  passes(): Promise<Pass[]> {
    if (!this.cache || Date.now() - this.cache.at > CACHE_MS) {
      const passes = this.readAll();
      this.cache = { at: Date.now(), passes };
      passes.catch(() => (this.cache = null));
    }
    return this.cache.passes;
  }

  async pass(id: number): Promise<Pass> {
    return toPass(await this.read<RawPass>("pass", { id: BigInt(id) }));
  }

  async wallet(address: string): Promise<Wallet> {
    try {
      await this.server.getAccount(address);
    } catch {
      return { funded: false, canReceive: false };
    }
    try {
      await this.server.getTrustline(address, this.asset());
      return { funded: true, canReceive: true };
    } catch {
      return { funded: true, canReceive: false };
    }
  }

  async prepare(action: Action): Promise<string> {
    if (action.type === "enable_token") return this.enableToken(action.caller);
    if (action.type === "create" && !(await this.wallet(action.worker)).canReceive) {
      throw new UserError(
        `The worker's wallet can't receive ${this.settings.symbol} yet. Ask them to connect here and choose "Enable ${this.settings.symbol}".`,
      );
    }
    const { method, args } = toCall(action);
    if (!(method in this.client)) {
      throw new UserError("The deployed contract is older than this app. Run npm run deploy -- --force to update it.");
    }
    const tx = await this.simulate(method, args, action.caller);
    if (!tx.built) throw new UserError("The transaction couldn't be prepared. Try again.", 502);
    return tx.built.toXDR();
  }

  async submit(signedXdr: string): Promise<string> {
    const tx = this.checkIsOurs(signedXdr);
    const sent = await this.server.sendTransaction(await this.coverFee(tx));
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      throw new UserError("The network didn't accept the transaction. Try again.", 502);
    }
    const result = await this.server.pollTransaction(sent.hash, { attempts: 30 });
    if (result.status === "NOT_FOUND") {
      throw new UserError(`The network is slow to confirm. Check transaction ${sent.hash} before trying again.`, 504);
    }
    if (result.status === "FAILED") {
      throw new UserError("The transaction failed, so no money moved. Refresh the pass and try again.");
    }
    this.cache = null;
    return sent.hash;
  }

  private asset() {
    return new Asset(this.settings.symbol, this.settings.issuer);
  }

  private async enableToken(address: string): Promise<string> {
    const { sponsor } = this.settings;
    const { funded } = await this.wallet(address);
    const trust = Operation.changeTrust({ asset: this.asset(), source: address });

    if (!sponsor) {
      if (!funded) throw new UserError("This wallet has no test XLM yet. Fund it, then try again.");
      return this.classic(await this.server.getAccount(address), [trust]).toXDR();
    }

    // The app pays the fee and the XLM reserve, and opens the account if it's
    // new. The wallet's owner still has to sign, because it's their account.
    const tx = this.classic(await this.server.getAccount(sponsor.publicKey()), [
      Operation.beginSponsoringFutureReserves({ sponsoredId: address }),
      ...(funded ? [] : [Operation.createAccount({ destination: address, startingBalance: "0" })]),
      trust,
      Operation.endSponsoringFutureReserves({ source: address }),
    ]);
    tx.sign(sponsor);
    return tx.toXDR();
  }

  private classic(source: Awaited<ReturnType<rpc.Server["getAccount"]>>, operations: Parameters<TransactionBuilder["addOperation"]>[0][]) {
    const builder = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET });
    for (const operation of operations) builder.addOperation(operation);
    return builder.setTimeout(300).build();
  }

  /**
   * Wrap a worker's claim, or agreement to end a job, so the app pays its fee.
   * The job is checked first. Otherwise anyone could spend the app's XLM on
   * calls that are bound to fail.
   */
  private async coverFee(tx: Transaction): Promise<Transaction | FeeBumpTransaction> {
    const { sponsor } = this.settings;
    const call = contractCall(tx);
    if (!sponsor || !call || Number(tx.fee) > MAX_SPONSORED_FEE) return tx;
    if (call.method !== "claim" && call.method !== "close_job") return tx;

    const pass = await this.pass(Number(scValToNative(call.args[0]!)));
    const useful = call.method === "claim" ? pass.status === "claimable" : !pass.workerAgreed;
    if (tx.source !== pass.worker || !useful) return tx;

    const bump = TransactionBuilder.buildFeeBumpTransaction(sponsor, String(Number(BASE_FEE) * 10), tx, Networks.TESTNET);
    bump.sign(sponsor);
    return bump;
  }

  private async readAll(): Promise<Pass[]> {
    const count = Number(await this.read<bigint>("job_count", {}));
    const starts = Array.from({ length: Math.ceil(count / PAGE) }, (_, page) => page * PAGE + 1);
    const pages = await Promise.all(
      starts.map((start) => this.read<RawPass[]>("passes", { start: BigInt(start), limit: PAGE })),
    );
    return pages.flat().map(toPass);
  }

  private async read<T>(method: string, args: Record<string, unknown>): Promise<T> {
    const value = (await this.simulate(method, args)).result;
    return (value instanceof Object && "unwrap" in value ? (value as { unwrap(): T }).unwrap() : value) as T;
  }

  private async simulate(method: string, args: Record<string, unknown>, publicKey?: string) {
    const tx = await contract.Client.invoke(this.client, method, args, { publicKey });
    if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) {
      throw fromSimulation(tx.simulation.error, this.settings.contractId);
    }
    return tx;
  }

  /** Only relay transactions this app could have made. */
  private checkIsOurs(xdr: string): Transaction {
    let tx;
    try {
      tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    } catch {
      throw new UserError("That isn't a valid signed transaction.");
    }
    if (!(tx instanceof Transaction)) throw new UserError("That isn't a transaction this app made.");
    const ours =
      contractCall(tx)?.contractId === this.settings.contractId ||
      (tx.operations.length === 1 && tx.operations[0]?.type === "changeTrust") ||
      this.signedBySponsor(tx);
    if (!ours) throw new UserError("This server only sends Sureday transactions.");
    return tx;
  }

  private signedBySponsor(tx: Transaction): boolean {
    const { sponsor } = this.settings;
    return sponsor !== undefined && tx.signatures.some((signed) => sponsor.verify(tx.hash(), signed.signature));
  }
}

/** The contract call inside a transaction, if that is all it does. */
function contractCall(tx: Transaction) {
  const op = tx.operations.length === 1 ? tx.operations[0] : undefined;
  if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") return null;
  const { contractAddress, functionName, args } = op.func.invokeContract;
  return { contractId: Address.fromScAddress(contractAddress).toString(), method: String(functionName), args };
}

/** The contract method and arguments for an action. Names match the contract. */
export function toCall(action: Exclude<Action, { type: "enable_token" }>) {
  switch (action.type) {
    case "create":
      return {
        method: "create_job",
        args: {
          agency: action.caller,
          worker: action.worker,
          role: action.role,
          wage: action.wage,
          first_payday: BigInt(Math.floor(Date.now() / 1000) + action.periodSeconds),
          period: BigInt(action.periodSeconds),
          grace: BigInt(action.graceSeconds),
          total_months: action.totalMonths,
          cover_months: action.coverMonths,
        },
      };
    case "pay":
    case "claim":
    case "give_notice":
      return { method: action.type, args: { id: BigInt(action.id) } };
    case "pay_many":
      return { method: "pay_many", args: { agency: action.caller, ids: action.ids.map(BigInt) } };
    case "top_up":
      return { method: "top_up", args: { id: BigInt(action.id), months: action.months } };
    case "close":
      return { method: "close_job", args: { id: BigInt(action.id), caller: action.caller } };
  }
}

export function toPass({ job, ...pass }: RawPass): Pass {
  return {
    id: Number(job.id),
    agency: job.agency,
    worker: job.worker,
    role: job.role,
    wage: formatAmount(job.wage),
    locked: formatAmount(job.locked),
    status: STATUSES[pass.status] ?? "unprotected",
    periodSeconds: Number(job.period),
    graceSeconds: Number(job.grace),
    totalMonths: job.total_months,
    coverMonths: job.cover_months,
    monthsCovered: pass.months_covered,
    monthsSettled: pass.months_settled,
    paidOnTime: job.paid_on_time,
    paidLate: job.paid_late,
    claimed: job.claimed,
    nextPayday: Number(pass.next_payday),
    claimAfter: Number(pass.claim_after),
    agencyAgreed: job.agency_agreed,
    workerAgreed: job.worker_agreed,
    releaseAt: Number(job.release_at),
  };
}
