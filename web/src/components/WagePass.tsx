import { motion } from "framer-motion";
import { Check, Lock } from "lucide-react";
import type { ReactNode } from "react";
import type { Pass, Status } from "../lib/api";
import { duration, headline } from "../lib/format";
import { useNow } from "../lib/hooks";
import { Naira } from "../lib/naira";

const COLORS: Record<Status, { background: string; color: string }> = {
  protected: { background: "#0b7a4b", color: "#ffffff" },
  payday_due: { background: "#ffc21a", color: "#14204a" },
  claimable: { background: "#ffc21a", color: "#14204a" },
  low_cover: { background: "#c2301d", color: "#ffffff" },
  unprotected: { background: "#c2301d", color: "#ffffff" },
  completed: { background: "#14204a", color: "#ffffff" },
  ended_early: { background: "#56628a", color: "#ffffff" },
};

/** The worker's badge. Its whole colour says whether their wages are safe. */
export function WagePass({ pass, symbol }: { pass: Pass; symbol: string }) {
  return (
    <motion.article
      initial={false}
      animate={{ backgroundColor: COLORS[pass.status].background, color: COLORS[pass.status].color }}
      transition={{ duration: 0.5 }}
      className="w-full max-w-sm rounded-[1.75rem] p-6 pt-4"
      aria-label={`Wage Pass ${pass.id}`}
    >
      <div className="mx-auto h-3.5 w-20 rounded-full bg-page" aria-hidden />

      <div className="mt-5 flex items-baseline justify-between gap-3">
        <p className="font-bold">{pass.role}</p>
        <p className="shrink-0">Pass {pass.id}</p>
      </div>

      {/* Keyed so the new status is announced by a small stamp, not a page refresh. */}
      <motion.h3
        key={headline(pass)}
        initial={{ scale: 1.12, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 22 }}
        className="mt-6 origin-left text-5xl leading-[0.95]"
      >
        {headline(pass)}
      </motion.h3>
      <p className="mt-3 min-h-14" aria-live="polite">
        <Detail pass={pass} symbol={symbol} />
      </p>

      <PaydayStrip pass={pass} />

      <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 border-t-2 border-current/25 pt-4">
        <Fact label="Monthly wage" value={`${pass.wage} ${symbol}`} note={<Naira amount={pass.wage} />} />
        <Fact label="Locked now" value={`${pass.locked} ${symbol}`} note={<Naira amount={pass.locked} />} />
        <Fact label="Paid on time" value={pass.paidOnTime} />
        <Fact label="Late / claimed" value={`${pass.paidLate} / ${pass.claimed}`} />
      </dl>
    </motion.article>
  );
}

function Fact({ label, value, note }: { label: string; value: string | number; note?: ReactNode }) {
  return (
    <div>
      <dt className="text-base">{label}</dt>
      <dd className="font-display text-xl font-bold">{value}{note}</dd>
    </div>
  );
}

function Detail({ pass, symbol }: { pass: Pass; symbol: string }) {
  const now = useNow();
  const untilPayday = duration(Math.max(0, pass.nextPayday - now));
  switch (pass.status) {
    case "protected":
    case "low_cover":
      return <>Next payday in {untilPayday}.</>;
    case "payday_due":
      return <>The agency has {duration(Math.max(0, pass.claimAfter - now))} left to pay on time.</>;
    case "claimable":
      return <>The worker can claim {pass.wage} {symbol} from the locked money now.</>;
    case "unprotected":
      return <>No wages are locked. Ask the agency to top up before working on.</>;
    case "completed":
      return <>All {pass.totalMonths} months are settled.</>;
    case "ended_early":
      return <>Both sides agreed after {pass.monthsSettled} of {pass.totalMonths} months.</>;
  }
}

/** One box per month: ticked when settled, a lock when covered, empty when not. */
function PaydayStrip({ pass }: { pass: Pass }) {
  const boxes = Array.from({ length: pass.totalMonths }, (_, month) =>
    month < pass.monthsSettled ? "settled" : month < pass.monthsSettled + pass.monthsCovered ? "locked" : "open",
  );
  const locked = Math.min(pass.monthsCovered, pass.totalMonths - pass.monthsSettled);
  return (
    <div
      role="img"
      aria-label={`${pass.monthsSettled} of ${pass.totalMonths} months settled, ${locked} locked`}
      className="mt-5 flex flex-wrap gap-1.5"
    >
      {boxes.map((box, month) => (
        <span
          key={month}
          className={`grid size-8 place-items-center rounded-md border-2 border-current ${
            box === "locked" ? "bg-current/20" : box === "open" ? "border-dashed opacity-50" : ""
          }`}
        >
          {box === "settled" && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 18 }}>
              <Check size={18} strokeWidth={3.5} />
            </motion.span>
          )}
          {box === "locked" && <Lock size={15} strokeWidth={2.75} />}
        </span>
      ))}
    </div>
  );
}
