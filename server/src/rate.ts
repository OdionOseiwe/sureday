import type { Rate } from "./types.ts";

const SOURCE = "https://open.er-api.com/v6/latest/USD";
const HOUR = 3_600_000;

/**
 * The naira value of one US dollar, for estimates only. It never touches a
 * payment. The source updates daily, so it is kept for 12 hours. If it can't
 * be reached, the last known rate is used, or none.
 */
export function createRate(fetchRate: typeof fetch = fetch, now = Date.now) {
  let rate: Rate | null = null;
  let nextTry = 0;
  let loading: Promise<void> | null = null;

  async function load() {
    try {
      const response = await fetchRate(SOURCE, { signal: AbortSignal.timeout(5_000) });
      const data = (await response.json()) as { result?: string; time_last_update_unix?: number; rates?: { NGN?: unknown } };
      const naira = data.rates?.NGN;
      if (data.result !== "success" || typeof naira !== "number" || !(naira > 0)) throw new Error("no naira rate");
      rate = { nairaPerDollar: naira, updated: data.time_last_update_unix ?? 0 };
      nextTry = now() + 12 * HOUR;
    } catch {
      nextTry = now() + HOUR;
    }
  }

  return async (): Promise<Rate | null> => {
    if (now() >= nextTry) {
      loading ??= load().finally(() => (loading = null));
      await loading;
    }
    return rate;
  };
}
