import type { AgencyRecord, Pass } from "./types.ts";

/** An agency's history, added up from its jobs on the ledger. */
export function agencyRecord(agency: string, all: Pass[], now: number): AgencyRecord {
  const jobs = all.filter((pass) => pass.agency === agency);
  const sum = (count: (pass: Pass) => number) => jobs.reduce((total, pass) => total + count(pass), 0);
  const isProtected = (pass: Pass) => pass.nextPayday > 0 && pass.monthsCovered > 0;
  return {
    agency,
    jobs: jobs.length,
    workersProtected: new Set(jobs.filter(isProtected).map((pass) => pass.worker)).size,
    paidOnTime: sum((pass) => pass.paidOnTime),
    paidLate: sum((pass) => pass.paidLate),
    claimed: sum((pass) => pass.claimed),
    unpaid: sum((pass) => unpaidMonths(pass, now)),
  };
}

/** Months past their deadline that nobody has paid or claimed. */
function unpaidMonths(pass: Pass, now: number): number {
  const left = pass.totalMonths - pass.monthsSettled;
  if (pass.status === "ended_early") {
    // Both sides can only agree to end while nothing is due. If the worker
    // didn't agree, the agency closed after notice and left these months.
    return pass.workerAgreed ? 0 : left;
  }
  if (pass.claimAfter === 0 || now <= pass.claimAfter) return 0;
  return Math.min(left, Math.floor((now - pass.claimAfter - 1) / pass.periodSeconds) + 1);
}
