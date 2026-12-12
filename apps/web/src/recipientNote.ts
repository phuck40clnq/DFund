// R-73 (docs/plan-1112/02-rules.md, 05-app.md SC-07/SC-08): a payment to someone who also approves payments.

/** Shown next to the recipient. A signal for voters and donors, not proof of anything (O11). */
export const RECIPIENT_IS_APPROVER = "The recipient is an approving member.";

/** Whether `recipient` is one of `members`, read from the fund contract by the caller. */
export function paysApprover(recipient: string, members: readonly string[]): boolean {
  const wanted = recipient.trim().toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(wanted)) return false;
  return members.some((member) => member.toLowerCase() === wanted);
}
