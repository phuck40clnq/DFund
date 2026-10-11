import { demoNames } from "./chain";

export const ROLE_KEY = "dfund-demo-role";

export function storedRole() {
  try {
    const raw = Number(localStorage.getItem(ROLE_KEY));
    return Number.isInteger(raw) && raw >= 0 && raw < demoNames.length ? raw : 0;
  } catch {
    return 0;
  }
}

export function saveRole(role: number) {
  try {
    localStorage.setItem(ROLE_KEY, String(role));
  } catch {
    /* role just won't be remembered */
  }
}

/** Demo only: becomes another member and opens `path`, e.g. an invite link. */
export function switchDemoRole(role: number, path: string) {
  saveRole(role);
  location.assign(path);
}
