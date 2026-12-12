import { formatToken } from "@dfund/shared";

export type GoalProgress = {
  /** ⌊raised × 100 / goal⌋, whole numbers only (05-app.md §5.6). */
  percent: number;
  /** Width of the filled part, 0–100. */
  filled: number;
  /** `aria-valuenow`: raised, capped at the goal. */
  valueNow: bigint;
  text: string;
};

const DAY = 86_400;
const money = (value: bigint) =>
  formatToken(value).replace(/\d+/, (whole) => BigInt(whole).toLocaleString("en-US"));

function timeLeft(seconds: number) {
  if (seconds >= DAY) {
    const days = Math.floor(seconds / DAY);
    return `${days} ${days === 1 ? "day" : "days"} left`;
  }
  const hours = Math.max(1, Math.floor(seconds / 3600));
  return `${hours} ${hours === 1 ? "hour" : "hours"} left`;
}

/** M1 (R-70): progress = contributions + donations read from the fund; never refunds anyone. */
export function goalProgress(
  raised: bigint,
  goal: bigint,
  deadline: Date,
  nowSeconds: number,
): GoalProgress {
  if (goal <= 0n) throw new Error("The goal must be greater than zero");
  const percent = Number((raised * 100n) / goal);
  const amounts = `${money(raised)} / ${money(goal)}`;
  const left = Math.floor(deadline.getTime() / 1000) - nowSeconds;
  const day = deadline.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const text =
    raised >= goal
      ? `${amounts} · Goal reached · ${percent}%`
      : left <= 0
        ? `${amounts} · ${percent}% · Ended on ${day}. Missing the goal does not refund anyone automatically.`
        : `${amounts} · ${percent}% · ${timeLeft(left)}`;
  return {
    percent,
    filled: Math.min(percent, 100),
    valueNow: raised < goal ? raised : goal,
    text,
  };
}
