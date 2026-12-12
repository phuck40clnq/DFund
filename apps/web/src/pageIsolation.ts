// ADR-013 #8: Google's script never shares a page with the wallet password or key. One module copy = one page.
let keyUsed = false;
let googleLoaded = false;

/** Call before the wallet password is used or the key is opened in this page. */
export function noteKeyUse() {
  if (googleLoaded)
    throw new Error(
      "Reload the page before you use your wallet password. Google sign-in ran here.",
    );
  keyUsed = true;
}

/** Call before Google's script is loaded in this page. */
export function noteGoogleLoad() {
  if (keyUsed)
    throw new Error(
      "Your wallet was unlocked in this page. Reload the page to continue with Google.",
    );
  googleLoaded = true;
}
