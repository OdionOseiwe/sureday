import { beforeEach, describe, expect, it } from "vitest";
import { DemoLedger } from "../src/demo-ledger.ts";
import { agencyRecord } from "../src/record.ts";
import type { Action } from "../src/types.ts";

// Mirrors the contract tests, so the demo can't drift from the real rules.
let now: number;
let ledger: DemoLedger;

beforeEach(async () => {
  now = 1_000_000;
  ledger = new DemoLedger(() => now);
  await ledger.prepare(job());
});

const job = (changes = {}): Action => ({
  type: "create",
  caller: ledger.agency,
  worker: ledger.worker,
  role: "Security guard",
  wage: 500_000_000n,
  periodSeconds: 60,
  graceSeconds: 20,
  totalMonths: 6,
  coverMonths: 2,
  ...changes,
});
const act = (type: "pay" | "claim" | "close", who: "agency" | "worker") =>
  ledger.prepare({ type, caller: ledger[who], id: 1 });
const payday = (n: number) => 1_000_000 + 60 * n;

describe("demo ledger", () => {
  it("locks the cover when a job is created", async () => {
    expect(await ledger.pass(1)).toMatchObject({ status: "protected", locked: "100", wage: "50", monthsCovered: 2 });
  });

  it("pays without touching the cover", async () => {
    now = payday(1);
    expect((await ledger.pass(1)).status).toBe("payday_due");
    await act("pay", "agency");
    expect(await ledger.pass(1)).toMatchObject({ status: "protected", locked: "100", paidOnTime: 1 });
  });

  it("lets the worker claim only after the grace period", async () => {
    now = payday(1) + 20;
    await expect(act("claim", "worker")).rejects.toThrow("too early");
    now++;
    expect((await ledger.pass(1)).status).toBe("claimable");
    await expect(act("claim", "agency")).rejects.toThrow("Only the agency or the worker");
    await act("claim", "worker");
    expect(await ledger.pass(1)).toMatchObject({ status: "low_cover", locked: "50", claimed: 1 });
  });

  it("runs out of cover", async () => {
    now = payday(3) + 21;
    await act("claim", "worker");
    await act("claim", "worker");
    await expect(act("claim", "worker")).rejects.toThrow("no locked money");
    expect((await ledger.pass(1)).status).toBe("unprotected");
  });

  it("limits top-ups to the months left", async () => {
    const topUp = (months: number) => ledger.prepare({ type: "top_up", caller: ledger.agency, id: 1, months });
    await expect(topUp(5)).rejects.toThrow("You can lock between");
    await topUp(4);
    expect((await ledger.pass(1)).monthsCovered).toBe(6);
  });

  it("needs both sides to end early, and no wage due", async () => {
    await act("close", "agency");
    expect(await ledger.pass(1)).toMatchObject({ status: "protected", agencyAgreed: true });
    now = payday(1);
    await expect(act("close", "worker")).rejects.toThrow("A wage is due");
    await act("pay", "agency");
    expect((await ledger.pass(1)).agencyAgreed).toBe(false);
    await act("close", "agency");
    await act("close", "worker");
    expect(await ledger.pass(1)).toMatchObject({ status: "ended_early", locked: "0" });
  });

  it("refunds the agency alone once every month is settled", async () => {
    for (let month = 0; month < 6; month++) await act("pay", "agency");
    await act("close", "agency");
    expect(await ledger.pass(1)).toMatchObject({ status: "completed", locked: "0", nextPayday: 0 });
  });

  it("pays several due wages together, or none of them", async () => {
    await ledger.prepare(job());
    const payMany = (ids: number[]) => ledger.prepare({ type: "pay_many", caller: ledger.agency, ids });
    await expect(payMany([1, 2])).rejects.toThrow("isn't due");
    now = payday(1) + 21;
    await act("claim", "worker");
    await expect(payMany([1, 2])).rejects.toThrow("isn't due");
    expect((await ledger.pass(2)).monthsSettled).toBe(0);
    await payMany([2]);
    expect((await ledger.pass(2)).paidLate).toBe(1);
    await expect(payMany([2, 2])).rejects.toThrow("different workers");
  });

  it("ends a job with notice when the worker has gone", async () => {
    const notice = () => ledger.prepare({ type: "give_notice", caller: ledger.agency, id: 1 });
    await notice();
    await expect(notice()).rejects.toThrow("already given notice");
    expect(await ledger.pass(1)).toMatchObject({ totalMonths: 2, releaseAt: payday(2) + 20 + 60 });
    now = payday(2) + 20 + 60;
    await expect(act("close", "agency")).rejects.toThrow("A wage is due");
    now++;
    await expect(act("close", "worker")).rejects.toThrow("A wage is due");
    await act("close", "agency");
    expect(await ledger.pass(1)).toMatchObject({ status: "ended_early", locked: "0" });
    expect(agencyRecord(ledger.agency, await ledger.passes(), now).unpaid).toBe(2);
  });

  it("adds up an agency's record", async () => {
    await ledger.prepare(job());
    now = payday(1);
    await ledger.prepare({ type: "pay", caller: ledger.agency, id: 1 });
    now = payday(3) + 21;
    await ledger.prepare({ type: "claim", caller: ledger.worker, id: 2 });
    expect(agencyRecord(ledger.agency, await ledger.passes(), now)).toMatchObject({
      jobs: 2, workersProtected: 1, paidOnTime: 1, paidLate: 0, claimed: 1, unpaid: 4,
    });
    expect(agencyRecord(ledger.worker, await ledger.passes(), now).jobs).toBe(0);
  });
});
