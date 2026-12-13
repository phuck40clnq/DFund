/** What the user is about to sign, shown before any on-chain action (see PRODUCT_SPEC). */
export type ConfirmRequest = {
  title: string;
  rows?: [label: string, value: string][];
  message?: string;
  confirmLabel?: string;
  tone?: "primary" | "danger";
  /** A sentence the user must tick before the confirm button works (05-app.md §5.5). */
  acknowledge?: string;
};
type Pending = ConfirmRequest & { resolve: (ok: boolean) => void };

let current: Pending | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Opens the app's confirmation dialog; resolves true only when the user confirms. */
export function askConfirm(request: ConfirmRequest): Promise<boolean> {
  return new Promise((resolve) => {
    current?.resolve(false);
    current = { ...request, resolve };
    notify();
  });
}

export function subscribeConfirm(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const currentConfirm = () => current;

export function settleConfirm(ok: boolean) {
  const pending = current;
  current = null;
  notify();
  pending?.resolve(ok);
}
