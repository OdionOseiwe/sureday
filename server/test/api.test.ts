import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { formatAmount, parseAmount } from "../src/amount.ts";
import { createApp } from "../src/app.ts";
import { DemoLedger } from "../src/demo-ledger.ts";
import { createRate } from "../src/rate.ts";

const ledger = new DemoLedger();
const server = createApp(ledger, async () => null).listen(0);
let base: string;
beforeAll(() => void (base = `http://localhost:${(server.address() as AddressInfo).port}/api`));
afterAll(() => void server.close());

async function call(path: string, body?: unknown) {
  const init = body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {};
  const res = await fetch(base + path, init);
  return { status: res.status, body: await res.json() };
}
const job = {
  type: "create", caller: ledger.agency, worker: ledger.worker, role: "Cleaner", wage: "50.25",
  periodSeconds: 60, graceSeconds: 20, totalMonths: 3, coverMonths: 2,
};

it("creates a job and lists it for both sides only", async () => {
  expect(await call("/actions", job)).toEqual({ status: 200, body: { xdr: null } });
  expect((await call("/passes/1")).body).toMatchObject({ role: "Cleaner", wage: "50.25", locked: "100.5" });
  expect((await call(`/passes?address=${ledger.worker}`)).body).toHaveLength(1);
  const stranger = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
  expect((await call(`/passes?address=${stranger}`)).body).toHaveLength(0);
});

it("explains what is wrong with a request", async () => {
  expect((await call("/actions", { ...job, worker: "GABC" })).body.error).toContain("56 characters");
  expect((await call("/actions", { ...job, wage: "0" })).body.error).toContain("above zero");
  expect((await call("/actions", { ...job, worker: ledger.agency })).body.error).toContain("different wallets");
  expect((await call("/actions", { type: "claim", caller: ledger.worker, id: 1 })).body.error).toContain("too early");
  expect(await call("/passes/99")).toEqual({ status: 404, body: { error: "That job doesn't exist." } });
  expect((await call("/nope")).status).toBe(404);
});

it("reads and writes amounts exactly", () => {
  expect(parseAmount("50.25")).toBe(502_500_000n);
  expect(parseAmount("0.0000001")).toBe(1n);
  for (const bad of ["", "-1", "1e5", "1.00000001", "abc", "1,000"]) expect(parseAmount(bad)).toBeNull();
  expect(formatAmount(1n)).toBe("0.0000001");
  expect(formatAmount(1_000_000_000n)).toBe("100");
});

it("keeps the last naira rate when the source fails", async () => {
  let time = 0;
  let reply: () => unknown = () => ({ result: "success", time_last_update_unix: 5, rates: { NGN: 1500 } });
  let calls = 0;
  const rate = createRate((async () => { calls++; return { json: async () => reply() }; }) as unknown as typeof fetch, () => time);
  expect(await rate()).toEqual({ nairaPerDollar: 1500, updated: 5 });
  await rate();
  expect(calls).toBe(1);
  time = 13 * 3_600_000;
  reply = () => { throw new Error("offline"); };
  expect((await rate())?.nairaPerDollar).toBe(1500);
  expect(await createRate((async () => ({ json: async () => ({}) })) as unknown as typeof fetch)()).toBeNull();
});
