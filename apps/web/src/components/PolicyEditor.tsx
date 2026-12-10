import {
  describePolicy,
  formatDuration,
  policyPresetLabels,
  samePolicy,
  type FundPolicy,
} from "@dfund/shared";
import { policyPresetIds, policyRules } from "../policyRules";
import { Notice } from "../ui";

const waitOptions = [0, 60, 3600, 6 * 3600, 86400, 3 * 86400, 7 * 86400, 14 * 86400];

/**
 * Edits how a fund approves payouts: tiers by size, a waiting period and a veto. It only edits a value;
 * the caller decides whether that becomes a draft setting or a proposal. `shared` applies the SharedFund
 * presets and check; without it the editor keeps the old fund's rules.
 */
export function PolicyEditor({
  value,
  onChange,
  members,
  threshold,
  disabled,
  shared = false,
}: {
  value: FundPolicy;
  onChange: (policy: FundPolicy) => void;
  members: number;
  threshold: number;
  disabled?: boolean;
  shared?: boolean;
}) {
  const rules = policyRules(shared);
  const problem = rules.problem(value);
  const set = (patch: Partial<FundPolicy>) => {
    const next = { ...value, ...patch };
    // Keep the pairs consistent so every click leads somewhere valid.
    if (patch.largeSpendBps === 0) next.largeThreshold = 0;
    if (patch.largeSpendBps && !next.largeThreshold)
      next.largeThreshold = Math.max(threshold, Math.min(members, Math.ceil((members * 2) / 3)));
    if (patch.timelock === 0) next.vetoThreshold = 0;
    onChange(next);
  };
  const activePreset = policyPresetIds.find((id) => samePolicy(rules.preset(id, members), value));
  const waits = waitOptions.includes(value.timelock)
    ? waitOptions
    : [...waitOptions, value.timelock].sort((a, b) => a - b);
  return (
    <div className="policy-editor">
      <div className="filter-row" role="group" aria-label="Approval policy">
        {policyPresetIds.map((id) => (
          <button
            key={id}
            type="button"
            className={`chip ${activePreset === id ? "selected" : ""}`}
            aria-pressed={activePreset === id}
            disabled={disabled}
            title={policyPresetLabels[id].hint}
            onClick={() => onChange(rules.preset(id, members))}
          >
            {policyPresetLabels[id].title}
          </button>
        ))}
      </div>
      <label>
        Large-payment threshold
        <select
          disabled={disabled}
          value={value.largeSpendBps}
          onChange={(event) => set({ largeSpendBps: Number(event.target.value) })}
        >
          <option value={0}>Same approvals for all payments</option>
          {[500, 1000, 2000, 3000, 5000, 7500].map((bps) => (
            <option key={bps} value={bps}>
              Over {bps / 100}% of the balance
            </option>
          ))}
          {value.largeSpendBps !== 0 &&
            ![500, 1000, 2000, 3000, 5000, 7500].includes(value.largeSpendBps) && (
              <option value={value.largeSpendBps}>
                Over {value.largeSpendBps / 100}% of the balance
              </option>
            )}
        </select>
      </label>
      {value.largeSpendBps !== 0 && (
        <label>
          Approvals for large payments and rule changes
          <select
            disabled={disabled}
            value={value.largeThreshold}
            onChange={(event) => set({ largeThreshold: Number(event.target.value) })}
          >
            {Array.from(
              { length: Math.max(0, members - threshold + 1) },
              (_, offset) => threshold + offset,
            ).map((count) => (
              <option key={count} value={count}>
                {count} / {members} votes{count === members ? " (everyone)" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Waiting period
        <select
          disabled={disabled}
          value={value.timelock}
          onChange={(event) => set({ timelock: Number(event.target.value) })}
        >
          {waits.map((seconds) => (
            <option key={seconds} value={seconds}>
              {seconds === 0 ? "None" : seconds === 60 ? "1 minute" : formatDuration(seconds)}
            </option>
          ))}
        </select>
      </label>
      {value.timelock !== 0 && (
        <label>
          Vetoes required
          <select
            disabled={disabled}
            value={value.vetoThreshold}
            onChange={(event) => set({ vetoThreshold: Number(event.target.value) })}
          >
            <option value={0}>Disabled</option>
            {Array.from({ length: members }, (_, index) => index + 1).map((count) => (
              <option key={count} value={count}>
                {count} / {members} approvers
              </option>
            ))}
          </select>
        </label>
      )}
      {problem ? (
        <Notice message={problem} kind="error" />
      ) : (
        <details className="rule-summary">
          <summary>Rule summary</summary>
          <ul className="policy-lines">
            {describePolicy(value, members, threshold).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
