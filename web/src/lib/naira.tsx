import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { api, type Rate } from "./api";

const RateContext = createContext<Rate | null>(null);

export function RateProvider({ children }: { children: ReactNode }) {
  const [rate, setRate] = useState<Rate | null>(null);
  useEffect(() => {
    api.rate().then((loaded) => setRate(loaded.rate), () => undefined); // Estimates are optional.
  }, []);
  return <RateContext value={rate}>{children}</RateContext>;
}

export const useRate = () => use(RateContext);

/** A rough naira value for a dollar amount. Shows nothing without a rate. */
export function Naira({ amount }: { amount: string | null }) {
  const rate = useRate();
  const dollars = Number(amount);
  if (!rate || !amount || !(dollars > 0)) return null;
  const naira = dollars * rate.nairaPerDollar;
  const rounded = naira >= 1_000 ? Math.round(naira / 100) * 100 : Math.round(naira);
  return <span className="block font-sans text-base font-normal">about ₦{rounded.toLocaleString("en-NG")}</span>;
}

/** Where the estimates come from. The source asks for this credit. */
export function RateCredit() {
  const rate = useRate();
  if (!rate) return null;
  const date = new Date(rate.updated * 1_000).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" });
  return (
    <footer className="mx-auto max-w-6xl px-5 pb-10 text-base text-muted">
      Naira amounts are estimates at ₦{Math.round(rate.nairaPerDollar).toLocaleString("en-NG")} to $1 on {date}. Wages are set and paid in USDC.{" "}
      <a className="underline underline-offset-4" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">
        Rates By Exchange Rate API
      </a>
    </footer>
  );
}
