import { useState, type FormEvent } from "react";
import { type Address } from "viem";
import { api, json, type FundGoal } from "../api";
import { amount } from "../chain";
import { goalProgress } from "../goalProgress";
import { Notice } from "../ui";

/**
 * M1 (05-app.md §5.6, R-70, R-79): progress toward the contribution goal. `raised` is read from the
 * fund contract; only the amount and deadline come from the API. Members set or remove the goal.
 */
export function GoalBar({
  address,
  goal,
  raised,
  nowSeconds,
  canEdit,
  onChange,
}: {
  address: Address;
  goal: FundGoal | null;
  raised: bigint;
  nowSeconds: number;
  canEdit: boolean;
  onChange: (goal: FundGoal | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!goal && !canEdit) return null;
  const view = goal
    ? goalProgress(raised, BigInt(goal.amount), new Date(goal.deadline), nowSeconds)
    : null;

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const value = amount(target);
      // The deadline is the end of the chosen day, in the viewer's time zone.
      const end = new Date(`${deadline}T23:59:00`);
      if (!deadline || Number.isNaN(end.getTime())) throw new Error("Choose a deadline");
      const result = await api<{ goal: FundGoal | null }>(`/funds/${address}/goal`, {
        method: "PUT",
        body: json({ amount: value.toString(), deadline: end.toISOString() }),
      });
      onChange(result.goal);
      setEditing(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the goal");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await api(`/funds/${address}/goal`, { method: "DELETE" });
      onChange(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove the goal");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card form-card goal-card" aria-labelledby="goal-heading">
      <div className="section-title">
        <h2 id="goal-heading">Contribution goal</h2>
        {canEdit && !editing && (
          <div className="goal-actions">
            <button className="secondary" type="button" onClick={() => setEditing(true)}>
              {goal ? "Change goal" : "Set goal"}
            </button>
            {goal && (
              <button className="text-button" type="button" disabled={busy} onClick={remove}>
                Remove goal
              </button>
            )}
          </div>
        )}
      </div>
      {view && goal && (
        <div className="goal-meter">
          <div
            className="goal-meter-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={Number(goal.amount)}
            aria-valuenow={Number(view.valueNow)}
            aria-valuetext={view.text}
          >
            <span style={{ width: `${view.filled}%` }} />
          </div>
          <small>{view.text}</small>
        </div>
      )}
      {!goal && !editing && (
        <p className="muted">No goal yet. A goal only shows progress; it never moves money.</p>
      )}
      {editing && (
        <form className="goal-form" onSubmit={save}>
          <label>
            Goal amount ($)
            <input
              inputMode="decimal"
              required
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
          </label>
          <label>
            Deadline
            <input
              type="date"
              required
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
            />
          </label>
          <p className="field-help">
            Progress counts contributions and donations read from the fund. Missing the goal does
            not refund anyone automatically.
          </p>
          <div className="goal-actions">
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save goal"}
            </button>
            <button className="text-button" type="button" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && <Notice message={error} kind="error" />}
    </section>
  );
}
