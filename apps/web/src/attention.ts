export type AttentionTask = {
  to: string;
  fundName: string;
  title: string;
  action: string;
  tone: "amber" | "green" | "red";
};

const rank = (task: AttentionTask) =>
  task.tone === "red" ? 0 : task.action.includes("Your vote is needed") ? 1 : 2;

/** 05-app.md §5.7: the task the bar names first (a veto warning, then a missing vote); null hides it. */
export function attentionLead<T extends AttentionTask>(tasks: readonly T[]) {
  if (!tasks.length) return null;
  const first = tasks.reduce((best, task) => (rank(task) < rank(best) ? task : best));
  return { first, more: tasks.length - 1 };
}
