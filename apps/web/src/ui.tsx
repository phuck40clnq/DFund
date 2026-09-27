import type { ReactNode } from "react";
import { explorer, shortAddress } from "./chain";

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
      <button
        className="text-button"
        onClick={() => navigator.clipboard.writeText(value)}
        title={value}
      >
        {children ?? shortAddress(value)} · Sao chép {type === "tx" ? "hash" : "địa chỉ"}
      </button>
    );
  return (
    <a href={`${explorer}/${type}/${value}`} target="_blank" rel="noreferrer">
      {children ?? shortAddress(value)} ↗
    </a>
  );
}
