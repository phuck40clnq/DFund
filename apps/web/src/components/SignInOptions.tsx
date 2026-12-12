import type { Hex } from "viem";
import type { User } from "../api";
import { WalletSignIn } from "./WalletSignIn";
import { GoogleSignIn } from "./GoogleSignIn";

/** Other ways in, under the password form: MetaMask (A3, A6) and Google (A7, only when configured). */
export function SignInOptions({
  mode,
  disabled,
  onSignedIn,
}: {
  mode: "login" | "register";
  disabled: boolean;
  onSignedIn: (user: User, key?: Hex) => void;
}) {
  return (
    <>
      <WalletSignIn mode={mode} disabled={disabled} onSignedIn={(user) => onSignedIn(user)} />
      <GoogleSignIn disabled={disabled} onSignedIn={onSignedIn} />
    </>
  );
}
