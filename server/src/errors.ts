/** An error whose message is safe and useful to show to the person. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** Numbers match `Error` in the contract. */
const CONTRACT_ERRORS: Record<number, string> = {
  1: "That job doesn't exist.",
  2: "This job has ended.",
  3: "The agency and the worker need different wallets.",
  4: "Enter a wage above zero.",
  5: "Enter a role of up to 40 characters.",
  6: "Check the job length, the time between paydays and the grace period.",
  7: "You can lock between one month and all the months that are left.",
  8: "Every month of this job has been settled.",
  9: "It's too early to claim. The grace period hasn't ended.",
  10: "There is no locked money left to claim.",
  11: "Only the agency or the worker on this job can do that.",
  12: "A wage is due. Pay or claim it before ending the job.",
  13: "Choose between 1 and 10 different workers to pay.",
  14: "One of these wages isn't due. It may have just been paid or claimed. Check the list and try again.",
  15: "You've already given notice on this job.",
};

export function contractError(code: number): UserError {
  return new UserError(
    CONTRACT_ERRORS[code] ?? `The contract refused this (error ${code}).`,
    code === 1 ? 404 : 400,
  );
}

/**
 * Turn a failed simulation into something a person can act on.
 *
 * The token contract numbers its errors from 1 too, and its number is passed
 * up through ours. So "#10" only means "no locked money left" if no other
 * contract reported an error in the log.
 */
export function fromSimulation(message: string, contractId: string): UserError {
  const code = /Error\(Contract, #(\d+)\)/.exec(message)?.[1];
  const reporters = [...message.matchAll(/contract:(C[A-Z2-7]{55}), topics:\[error/g)].map((m) => m[1]);
  const tokenFailed = reporters.some((id) => id !== contractId);

  if (tokenFailed) {
    return new UserError(
      "The payment can't go through. Check the paying wallet has enough money and the other wallet can receive it.",
    );
  }
  if (code) return contractError(Number(code));
  return new UserError("The network refused this transaction. Check both wallets are funded, then try again.");
}
