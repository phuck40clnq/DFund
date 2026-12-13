export function usernameIssue(value: string): string {
  const username = value.trim();
  if (!username) return "Enter your username.";
  if (username.length < 3) return "Username must contain at least 3 characters.";
  if (username.length > 30) return "Username must contain no more than 30 characters.";
  if (!/^[a-zA-Z0-9_]+$/.test(username)) return "Use English letters, numbers or underscores only.";
  return "";
}

export function passwordIssue(value: string, registration: boolean): string {
  if (!value) return "Enter your password.";
  if (value.length < 8) return "Password must contain at least 8 characters.";
  if (value.length > 128) return "Password must contain no more than 128 characters.";
  if (registration && !/^[\u0020-\u007e]+$/u.test(value))
    return "Use English letters, numbers, spaces or symbols only. Accented letters are not allowed.";
  return "";
}

export function confirmationIssue(password: string, confirmation: string): string {
  if (!confirmation) return "Confirm your password.";
  return password === confirmation ? "" : "Passwords do not match.";
}

export const usernameTakenMessage = "This username is already taken. Choose another username.";

/** A 409 for the username itself; a MetaMask sign-up also gets 409 when the wallet already has an account. */
export function isUsernameTaken(cause: unknown): boolean {
  return (
    cause instanceof Error &&
    "status" in cause &&
    cause.status === 409 &&
    /username/i.test(cause.message)
  );
}
