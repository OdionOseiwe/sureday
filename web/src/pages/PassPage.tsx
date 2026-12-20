import { useCallback } from "react";
import { Link, useParams } from "react-router";
import { ErrorNotice } from "../components/Notice";
import { PassActions } from "../components/PassActions";
import { WagePass } from "../components/WagePass";
import { api } from "../lib/api";
import { useLive } from "../lib/hooks";
import { useSession } from "../lib/session";

/** A public page, so a worker can show their pass to anyone. */
export function PassPage() {
  const { id = "" } = useParams();
  const { config } = useSession();
  const { data: pass, error, refresh } = useLive(useCallback(() => api.pass(id), [id]));
  return (
    <div className="grid gap-10 md:grid-cols-[24rem_1fr]">
      <div className="space-y-4">
        {pass && config && (
          <>
            <WagePass pass={pass} symbol={config.symbol} />
            <PassActions pass={pass} onDone={refresh} />
          </>
        )}
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </div>
      {pass && (
        <section className="max-w-xl">
          <h1 className="text-4xl">Check this pass</h1>
          <p className="mt-3">
            {config?.mode === "testnet"
              ? "Everything on it is read live from the contract. Compare these addresses with the ones you were given."
              : "In demo mode this comes from your own computer. On testnet it is read live from the contract."}
          </p>
          <dl className="mt-6 space-y-4">
            <Row label="Agency" value={pass.agency} />
            <Link to={`/agency/${pass.agency}`} className="block underline underline-offset-4">See how this agency has paid its workers</Link>
            <Row label="Worker" value={pass.worker} />
            {config?.contractId && <Row label="Contract" value={config.contractId} />}
          </dl>
        </section>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-base text-muted">{label}</dt>
      <dd className="break-all">{value}</dd>
    </div>
  );
}
