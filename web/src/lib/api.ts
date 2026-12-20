import type { AgencyRecord, Config, Pass, Rate, Wallet } from "../../../server/src/types";

export type { AgencyRecord, Rate, Config, Pass, Status, Wallet } from "../../../server/src/types";

export interface NewJob {
  worker: string;
  role: string;
  wage: string;
  periodSeconds: number;
  graceSeconds: number;
  totalMonths: number;
  coverMonths: number;
}
/** What a person can do. Their own address is added when it is sent. */
export type ActionRequest =
  | ({ type: "create" } & NewJob)
  | { type: "pay" | "claim" | "close" | "give_notice"; id: number }
  | { type: "pay_many"; ids: number[] }
  | { type: "top_up"; id: number; months: number }
  | { type: "enable_token" };

async function request<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("The Sureday server can't be reached. Check it's running, then try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new Error(data?.error ?? "The Sureday server can't be reached. Check it's running, then try again.");
  }
  return data as T;
}

export const api = {
  config: () => request<Config>("/config"),
  passes: (address: string) => request<Pass[]>(`/passes?address=${address}`),
  pass: (id: string) => request<Pass>(`/passes/${encodeURIComponent(id)}`),
  record: (address: string) => request<AgencyRecord>(`/agencies/${encodeURIComponent(address)}`),
  rate: () => request<{ rate: Rate | null }>("/rate"),
  wallet: (address: string) => request<Wallet>(`/wallets/${address}`),
  prepare: (action: ActionRequest & { caller: string }) => request<{ xdr: string | null }>("/actions", action),
  submit: (xdr: string) => request<{ hash: string }>("/submit", { xdr }),
};
