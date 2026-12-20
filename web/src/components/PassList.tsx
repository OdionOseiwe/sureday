import { motion } from "framer-motion";
import type { Pass } from "../lib/api";
import { useSession } from "../lib/session";
import { PassActions } from "./PassActions";
import { WagePass } from "./WagePass";

export function PassList({ passes, onDone }: { passes: Pass[]; onDone: () => Promise<void> }) {
  const { config } = useSession();
  return (
    <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]">
      {passes.toReversed().map((pass) => (
        <motion.li key={pass.id} layout className="space-y-4">
          <WagePass pass={pass} symbol={config?.symbol ?? ""} />
          <PassActions pass={pass} onDone={onDone} />
        </motion.li>
      ))}
    </ul>
  );
}
