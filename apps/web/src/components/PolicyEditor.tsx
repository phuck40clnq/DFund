import {
  describePolicy,
  formatDuration,
  policyError,
  policyPreset,
  policyPresetLabels,
  samePolicy,
  type FundPolicy,
  type PolicyPresetId,
} from "@dfund/shared";
import { Notice } from "../ui";

const presetIds: PolicyPresetId[] = ["simple", "balanced", "strict"];
const waitOptions = [0, 60, 3600, 6 * 3600, 86400, 3 * 86400, 7 * 86400, 14 * 86400];

/**
 * Edits how a fund approves payouts: tiers by size, a waiting period and a veto. It only edits a value;
 * the caller decides whether that becomes a draft setting or a proposal.
 */
export function PolicyEditor({
  value,
  onChange,
  members,
  threshold,
  disabled,
}: {
  value: FundPolicy;
  onChange: (policy: FundPolicy) => void;
  members: number;
  threshold: number;
  disabled?: boolean;
}) {
  const problem = policyError(value);
  const set = (patch: Partial<FundPolicy>) => {
    const next = { ...value, ...patch };
    // Keep the pairs consistent so every click leads somewhere valid.
    if (patch.largeSpendBps === 0) next.largeThreshold = 0;
    if (patch.largeSpendBps && !next.largeThreshold)
      next.largeThreshold = Math.max(threshold, Math.min(members, Math.ceil((members * 2) / 3)));
    if (patch.timelock === 0) next.vetoThreshold = 0;
    onChange(next);
  };
  const activePreset = presetIds.find((id) => samePolicy(policyPreset(id, members), value));
  const waits = waitOptions.includes(value.timelock)
    ? waitOptions
    : [...waitOptions, value.timelock].sort((a, b) => a - b);
  return (
    <div className="policy-editor">
      <div className="filter-row" role="group" aria-label="Mẫu chính sách">
        {presetIds.map((id) => (
          <button
            key={id}
            type="button"
            className={`chip ${activePreset === id ? "selected" : ""}`}
            aria-pressed={activePreset === id}
            disabled={disabled}
            title={policyPresetLabels[id].hint}
            onClick={() => onChange(policyPreset(id, members))}
          >
            {policyPresetLabels[id].title}
          </button>
        ))}
      </div>
      <small className="field-help">
        {activePreset
          ? policyPresetLabels[activePreset].hint
          : "Đang dùng cấu hình tùy chỉnh. Chọn một mẫu ở trên để đặt lại."}
      </small>
      <label>
        Khoản chi lớn là khoản vượt bao nhiêu % số dư quỹ
        <select
          disabled={disabled}
          value={value.largeSpendBps}
          onChange={(event) => set({ largeSpendBps: Number(event.target.value) })}
        >
          <option value={0}>Không phân tầng (mọi khoản như nhau)</option>
          {[500, 1000, 2000, 3000, 5000, 7500].map((bps) => (
            <option key={bps} value={bps}>
              Trên {bps / 100}% số dư
            </option>
          ))}
          {value.largeSpendBps !== 0 &&
            ![500, 1000, 2000, 3000, 5000, 7500].includes(value.largeSpendBps) && (
              <option value={value.largeSpendBps}>Trên {value.largeSpendBps / 100}% số dư</option>
            )}
        </select>
      </label>
      {value.largeSpendBps !== 0 && (
        <label>
          Phiếu cần cho khoản chi lớn và mọi thay đổi luật quỹ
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
                {count} / {members} phiếu{count === members ? " (tất cả)" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Thời gian chờ sau khi đủ phiếu
        <select
          disabled={disabled}
          value={value.timelock}
          onChange={(event) => set({ timelock: Number(event.target.value) })}
        >
          {waits.map((seconds) => (
            <option key={seconds} value={seconds}>
              {seconds === 0
                ? "Không chờ, chi ngay khi đủ phiếu"
                : seconds === 60
                  ? "1 phút (chỉ để thử nghiệm)"
                  : formatDuration(seconds)}
            </option>
          ))}
        </select>
      </label>
      {value.timelock !== 0 && (
        <label>
          Số phiếu phủ quyết đủ để chặn một đề xuất đang chờ
          <select
            disabled={disabled}
            value={value.vetoThreshold}
            onChange={(event) => set({ vetoThreshold: Number(event.target.value) })}
          >
            <option value={0}>Không có quyền phủ quyết</option>
            {Array.from({ length: members }, (_, index) => index + 1).map((count) => (
              <option key={count} value={count}>
                {count} / {members} thành viên
              </option>
            ))}
          </select>
        </label>
      )}
      {problem ? (
        <Notice message={problem} kind="error" />
      ) : (
        <ul className="policy-lines">
          {describePolicy(value, members, threshold).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
