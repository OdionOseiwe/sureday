import { useState } from "react";
import { Link } from "react-router";
import { WagePass } from "../components/WagePass";
import type { Pass } from "../lib/api";

const now = Math.floor(Date.now() / 1000);
const START: Pass = {
  id: 1, agency: "", worker: "", role: "Security guard", wage: "50", locked: "100", status: "protected",
  periodSeconds: 2_592_000, graceSeconds: 259_200, totalMonths: 6, coverMonths: 2, monthsCovered: 2, monthsSettled: 3,
  paidOnTime: 3, paidLate: 0, claimed: 0, nextPayday: now + 5 * 86_400, claimAfter: now + 8 * 86_400,
  agencyAgreed: false, workerAgreed: false, releaseAt: 0,
};
/** The story told by the sample pass, one button press at a time. */
const STORY: { pass: Pass; button: string }[] = [
  { pass: START, button: "Miss a payday" },
  { pass: { ...START, status: "claimable" }, button: "Claim 50 USDC" },
  {
    pass: { ...START, status: "low_cover", locked: "50", monthsCovered: 1, monthsSettled: 4, claimed: 1, nextPayday: now + 27 * 86_400 },
    button: "Start again",
  },
];

export function HomePage() {
  const [step, setStep] = useState(0);
  const { pass, button } = STORY[step]!;
  return (
    <>
      <section className="grid items-center gap-12 lg:grid-cols-[1fr_24rem]">
        <div>
          <h1 className="max-w-2xl text-5xl leading-[0.95] font-extrabold sm:text-7xl">Your wages are locked before you start work</h1>
          <p className="mt-6 max-w-xl text-xl">
            The agency locks one or more months of your pay. If payday is missed, you claim it yourself. Nobody has to say yes.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/worker" className="btn-main">See my passes</Link>
            <Link to="/agency" className="btn-quiet">Protect a worker</Link>
          </div>
        </div>
        <div className="space-y-4">
          <WagePass pass={pass} symbol="USDC" />
          <div className="flex max-w-sm items-center justify-between gap-3">
            <span className="text-base text-muted">Sample pass</span>
            <button className="btn-quiet" onClick={() => setStep((step + 1) % STORY.length)}>{button}</button>
          </div>
        </div>
      </section>

      <section className="mt-24 grid gap-10 md:grid-cols-2">
        <div>
          <h2 className="text-3xl">How it works</h2>
          <ol className="mt-5 list-decimal space-y-3 pl-6 marker:font-bold">
            <li>The agency creates your job and locks the wages you agreed.</li>
            <li>Your Wage Pass turns green. Check it before your first shift.</li>
            <li>On payday the agency pays you directly. The locked money stays put.</li>
            <li>If payday and the grace period pass without pay, you claim that month.</li>
          </ol>
        </div>
        <div>
          <h2 className="text-3xl">What it can't do</h2>
          <ul className="mt-5 list-disc space-y-3 pl-6">
            <li>It only covers the months that are locked. Check the number on your pass.</li>
            <li>It can't tell whether someone came to work. It only checks payday.</li>
            <li>Passes are public. Your wage and wallet address can be seen, but never your name.</li>
          </ul>
        </div>
      </section>
    </>
  );
}
