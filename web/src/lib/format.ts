import type { Pass, Status } from "./api";

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const months = (count: number) => plural(count, "month");

export const shortAddress = (address: string) => `${address.slice(0, 5)}…${address.slice(-4)}`;

/** 95 -> "1 min 35 s". Shows the two largest units. */
export function duration(seconds: number): string {
  const units: [number, string][] = [[86_400, "d"], [3_600, "h"], [60, "min"], [1, "s"]];
  const parts: string[] = [];
  for (const [size, name] of units) {
    const amount = Math.floor(seconds / size);
    seconds -= amount * size;
    if (amount > 0) parts.push(`${amount} ${name}`);
    if (parts.length === 2) break;
  }
  return parts.join(" ") || "0 s";
}

/** "50.5" -> 505000000n, or null if it isn't a token amount (7 decimals). */
function toUnits(amount: string): bigint | null {
  const match = /^(\d{1,12})(?:\.(\d{1,7}))?$/.exec(amount.trim());
  return match && BigInt(match[1]! + (match[2] ?? "").padEnd(7, "0"));
}

function fromUnits(units: bigint): string {
  const digits = units.toString().padStart(8, "0");
  const fraction = digits.slice(-7).replace(/0+$/, "");
  return digits.slice(0, -7) + (fraction && `.${fraction}`);
}

/** A wage over some months, or null if the wage isn't valid yet. */
export function multiply(wage: string, count: number): string | null {
  const units = toUnits(wage);
  return units && count > 0 ? fromUnits(units * BigInt(count)) : null;
}

export const total = (amounts: string[]) => fromUnits(amounts.reduce((sum, amount) => sum + (toUnits(amount) ?? 0n), 0n));

export function headline(pass: Pick<Pass, "status" | "monthsCovered">): string {
  const texts: Record<Status, string> = {
    protected: `${months(pass.monthsCovered)} protected`,
    payday_due: "Payday is here",
    claimable: "Payday missed",
    low_cover: `Only ${months(pass.monthsCovered)} protected`,
    unprotected: "Not protected",
    completed: "Job completed",
    ended_early: "Job ended early",
  };
  return texts[pass.status];
}
