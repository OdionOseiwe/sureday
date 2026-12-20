import { useCallback } from "react";
import { Link } from "react-router";
import { NewJobForm } from "../components/NewJobForm";
import { ErrorNotice } from "../components/Notice";
import { PayMany } from "../components/PayMany";
import { PassList } from "../components/PassList";
import { WalletGate } from "../components/WalletGate";
import { api } from "../lib/api";
import { useLive } from "../lib/hooks";

export function AgencyPage() {
  return (
    <>
      <h1 className="text-5xl">Show workers their wages are safe</h1>
      <p className="mt-3 max-w-xl">Lock some wages before the job starts. Pay as normal, and take the locked money back when the job is done.</p>
      <WalletGate role="agency">{(address) => <AgencyJobs address={address} />}</WalletGate>
    </>
  );
}

function AgencyJobs({ address }: { address: string }) {
  const { data, error, refresh } = useLive(useCallback(() => api.passes(address), [address]));
  const jobs = data?.filter((pass) => pass.agency === address);
  return (
    <div className="mt-10 grid gap-12 lg:grid-cols-[24rem_1fr]">
      <section>
        <h2 className="mb-4 text-2xl">New job</h2>
        <NewJobForm onCreated={refresh} />
      </section>
      <section>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-2xl">Your jobs</h2>
          <Link to={`/agency/${address}`} className="underline underline-offset-4">See your public record</Link>
        </div>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {jobs?.length === 0 && <p className="text-muted">Fill in the form to create your first job. The worker's pass will appear here.</p>}
        {jobs && <PayMany passes={jobs} onDone={refresh} />}
        {jobs && <PassList passes={jobs} onDone={refresh} />}
      </section>
    </div>
  );
}
