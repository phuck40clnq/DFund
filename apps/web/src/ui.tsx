import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { explorer, localDemo, shortAddress, type TxStage } from "./chain";
import { copyText } from "./clipboard";
import { currentConfirm, settleConfirm, subscribeConfirm } from "./confirm";

/** Mounted once; renders whatever `askConfirm` asked for. */
export function ConfirmHost() {
  const request = useSyncExternalStore(subscribeConfirm, currentConfirm);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!request) return;
    confirmRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") settleConfirm(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [request]);
  if (!request) return null;
  return (
    <div className="modal-backdrop" onMouseDown={() => settleConfirm(false)}>
      <div
        className="modal card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <span className="eyebrow">XÁC NHẬN TRƯỚC KHI KÝ</span>
        <h2 id="confirm-title">{request.title}</h2>
        {request.rows && (
          <div className="review-grid">
            {request.rows.map(([label, value], index) => (
              <span key={`${index}-${label}`} className="contents">
                <span>{label}</span>
                <strong>{value}</strong>
              </span>
            ))}
          </div>
        )}
        {request.message && <Notice message={request.message} />}
        <div className="modal-actions">
          <button className="secondary" onClick={() => settleConfirm(false)}>
            Hủy
          </button>
          <button
            ref={confirmRef}
            className={request.tone === "danger" ? "primary danger" : "primary"}
            onClick={() => settleConfirm(true)}
          >
            {request.confirmLabel ?? "Ký giao dịch"}
          </button>
        </div>
      </div>
    </div>
  );
}

const txSteps = [
  ["checking", "Kiểm tra"],
  ["signing", localDemo ? "Ký bằng ví demo" : "Cần ký"],
  ["confirming", "Đã gửi, chờ xác nhận"],
  ["done", "Hoàn tất"],
] as const;

/** The four transaction states from the spec, with the hash as soon as there is one. */
export function TxProgress({ stage, label }: { stage: TxStage | null; label?: string }) {
  if (!stage) return null;
  const failed = stage.step === "failed";
  const activeIndex = failed ? -1 : txSteps.findIndex(([step]) => step === stage.step);
  const hash = "hash" in stage ? stage.hash : undefined;
  return (
    <div className={`tx-progress ${failed ? "failed" : ""}`} role="status" aria-live="polite">
      {label && <strong className="tx-label">{label}</strong>}
      <ol>
        {txSteps.map(([step, text], index) => (
          <li
            key={step}
            className={
              index < activeIndex || stage.step === "done"
                ? "done"
                : index === activeIndex
                  ? "active"
                  : ""
            }
          >
            <span className="tx-dot">
              {index < activeIndex || stage.step === "done" ? "✓" : index + 1}
            </span>
            {text}
          </li>
        ))}
      </ol>
      {failed && <p className="tx-error">✕ {stage.message}</p>}
      {hash && (
        <ExplorerLink type="tx" value={hash}>
          {localDemo ? undefined : "Xem giao dịch trên explorer"}
        </ExplorerLink>
      )}
    </div>
  );
}

export function Notice({
  message,
  kind = "info",
}: {
  message: string;
  kind?: "info" | "error" | "success";
}) {
  return (
    <div className={`notice ${kind}`} role={kind === "error" ? "alert" : "status"}>
      {message}
    </div>
  );
}

export function CopyButton({
  value,
  label = "Sao chép",
  className = "text-button",
}: {
  value: string;
  label?: ReactNode;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      type="button"
      className={className}
      title={value}
      onClick={() =>
        copyText(value).then((ok) => {
          setState(ok ? "done" : "failed");
          setTimeout(() => setState("idle"), 1600);
        })
      }
    >
      {state === "done" ? "✓ Đã sao chép" : state === "failed" ? "Không sao chép được" : label}
    </button>
  );
}

export function ExplorerLink({
  type,
  value,
  children,
}: {
  type: "address" | "tx";
  value: string;
  children?: ReactNode;
}) {
  if (!explorer)
    return (
      <span className="copy-inline">
        {children && <span className="copy-label">{children}</span>}
        <CopyButton
          value={value}
          label={children ? "Sao chép" : `${shortAddress(value)} · Sao chép`}
        />
      </span>
    );
  return (
    <a href={`${explorer}/${type}/${value}`} target="_blank" rel="noreferrer">
      {children ?? shortAddress(value)} ↗
    </a>
  );
}
