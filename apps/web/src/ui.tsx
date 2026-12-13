import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { explorer, localDemo, type TxStage } from "./chain";
import { copyText } from "./clipboard";
import { currentConfirm, settleConfirm, subscribeConfirm, type ConfirmRequest } from "./confirm";

/** Mounted once; renders whatever `askConfirm` asked for. */
export function ConfirmHost() {
  const request = useSyncExternalStore(subscribeConfirm, currentConfirm);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [acknowledged, setAcknowledged] = useState<ConfirmRequest | null>(null);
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
  // Rendered on <body> so the route fade on <main> cannot put it under the sidebar.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={() => settleConfirm(false)}>
      <div
        className="modal card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <span className="eyebrow">REVIEW BEFORE SIGNING</span>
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
        {request.acknowledge && (
          <label className="acknowledge">
            <input
              type="checkbox"
              checked={acknowledged === request}
              onChange={(event) => setAcknowledged(event.target.checked ? request : null)}
            />
            <span>{request.acknowledge}</span>
          </label>
        )}
        <div className="modal-actions">
          <button className="secondary" onClick={() => settleConfirm(false)}>
            Cancel
          </button>
          <button
            ref={confirmRef}
            className={request.tone === "danger" ? "primary danger" : "primary"}
            disabled={Boolean(request.acknowledge) && acknowledged !== request}
            onClick={() => settleConfirm(true)}
          >
            {request.confirmLabel ?? "Sign transaction"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const txSteps = [
  ["checking", "Review"],
  ["signing", "Signature required"],
  ["confirming", "Sent, waiting for confirmation"],
  ["done", "Complete"],
] as const;

/** The four transaction states from the spec, with the hash as soon as there is one. */
/** Renders the first `limit` items and a button that reveals the rest; no item is dropped. */
export function ShowMore<T>({
  items,
  limit,
  noun,
  listItem = false,
  children,
}: {
  items: readonly T[];
  limit: number;
  noun: string;
  /** Wraps the button in an <li> when the items are list items. */
  listItem?: boolean;
  children: (item: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const button = items.length > limit && (
    <button
      type="button"
      className="text-button show-more"
      aria-expanded={all}
      onClick={() => setAll((value) => !value)}
    >
      {all ? "Show fewer" : `Show all ${items.length} ${noun}`}
    </button>
  );
  return (
    <>
      {(all ? items : items.slice(0, limit)).map(children)}
      {button && listItem ? <li className="show-more-item">{button}</li> : button}
    </>
  );
}

export function TxProgress({ stage, label }: { stage: TxStage | null; label?: string }) {
  if (!stage) return null;
  const failed = stage.step === "failed";
  const shown = stage.step === "funding" ? "checking" : stage.step;
  const activeIndex = failed ? -1 : txSteps.findIndex(([step]) => step === shown);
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
      {stage.step === "funding" && (
        <p className="tx-note">
          Getting test ETH for the network fee… this can take up to a minute.
        </p>
      )}
      {failed && <p className="tx-error">✕ {stage.message}</p>}
      {hash && (
        <ExplorerLink type="tx" value={hash}>
          {localDemo ? undefined : "View transaction"}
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
  label = "Copy",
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
      {state === "done" ? "✓ Copied" : state === "failed" ? "Could not copy" : label}
    </button>
  );
}

/** Technical wallet/contract identifiers stay available without dominating a page. */
export function AddressDetails({
  value,
  label = "Wallet details",
}: {
  value: string;
  label?: string;
}) {
  return (
    <details className="address-details">
      <summary>{label}</summary>
      <div className="address-details-content">
        <code>{value}</code>
        <CopyButton value={value} label="Copy address" />
        {explorer && (
          <ExplorerLink type="address" value={value}>
            View on explorer
          </ExplorerLink>
        )}
      </div>
    </details>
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
        <CopyButton value={value} label={type === "tx" ? "Copy hash" : "Copy address"} />
      </span>
    );
  return (
    <a href={`${explorer}/${type}/${value}`} target="_blank" rel="noreferrer">
      {children ?? (type === "tx" ? "View transaction" : "View address")} ↗
    </a>
  );
}
