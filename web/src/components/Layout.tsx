import { LogOut } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router";
import { shortAddress } from "../lib/format";
import { RateCredit } from "../lib/naira";
import { useSession } from "../lib/session";
import { ErrorNotice } from "./Notice";

const tab = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-12 items-center border-b-4 px-1 font-bold ${isActive ? "border-ink" : "border-transparent hover:border-line"}`;

export function Layout() {
  const { config, configError, address, disconnect } = useSession();
  return (
    <>
      {config?.mode === "demo" && (
        <p className="bg-ink px-5 py-2 text-center text-base text-white">
          Demo mode. This is sample data on your computer; no blockchain and no real money.
        </p>
      )}
      <header className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-5 py-4">
        <Link to="/" className="mr-auto flex items-center gap-2 font-display text-2xl font-extrabold tracking-tight">
          <img src="/icon.svg" alt="" className="size-8" /> Sureday
        </Link>
        <nav className="flex gap-5" aria-label="Main">
          <NavLink to="/agency" className={tab}>For agencies</NavLink>
          <NavLink to="/worker" className={tab}>For workers</NavLink>
        </nav>
        {address && (
          <button className="flex min-h-12 cursor-pointer items-center gap-2 text-base" onClick={disconnect} title="Disconnect this wallet">
            {shortAddress(address)} <LogOut size={18} aria-label="Disconnect" />
          </button>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-5 pt-6 pb-24">
        {configError && <ErrorNotice>{configError}</ErrorNotice>}
        <Outlet />
      </main>
      <RateCredit />
    </>
  );
}
