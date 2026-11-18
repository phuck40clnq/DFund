# DFund work queue

## Latest follow-up: 2026-11-17

The user chose to keep `share.cmd` and asked to fix remaining review findings.
Concurrent test top-ups now reserve hourly quota under an account row lock in
a database transaction. Retry consistency and quota concurrency regressions pass.
The sticky header now stacks below confirmation dialogs. Current browser suites
use password accounts rather than role switching and cover the V2 workflow,
non-approver voting restrictions, fund/account/wallet layouts and modal stacking
at desktop/tablet/mobile widths. Browser CI now runs both suites and preserves
screenshots/logs on failure. Added direct `check.cmd` and `scripts/check.mjs`
commands; check builds cannot overwrite the currently served shared bundle.

PASS: the direct shared-mode check runner, all 182 backend/shared/web/Foundry
tests, types, lint, formatting, builds and browser-script syntax. Browser launch
was attempted once and denied before page execution. The live HTTPS/browser/
phone checks remain pending; there is no new visual/E2E success claim. Restart
the existing shared session to apply code, then run
`node scripts/ui-test.mjs --share` from a normal terminal. Existing demo data,
the saved sharing link and completed seed record were preserved. No public
hosting, data reset, scheduling or subagents were used.

## Current user instruction (supersedes earlier scheduling and batching rules)

Latest instruction: execute remaining T6-T9 NOW in this turn and continue useful
in-scope work where possible. The 03:45 automation was disabled successfully to
avoid duplicate execution. Do not schedule further runs unless asked again.

During that run, work sequentially through pending T6, T7, T8 and T9. Finish and
verify each task, checkpoint its result, then continue to the next in the SAME
run while feasible. Do not redo completed T1-T5 unless a real integration defect
requires a bounded fix. Preserve existing uncommitted changes and user data.
Keep the UI plain English, simple and readable. Keep infrastructure free.

Do not wait for the user: if a task needs login, credentials, payment, approval,
an unavailable service, or another human action, record the concrete blocker and
continue independent tasks. Do not bypass restrictions. Earlier browser startup
and localhost HTTP checks failed under the Windows sandbox; do not loop on these
failures. Try any environmental blocker at most twice, then record the gap.
Do not claim browser tests or public deployment succeeded without evidence.

No paid services, data resets, real-money transactions, messages to others, or
subagents. Do not store raw wallet keys in browser storage. Public deployment may
only proceed with existing authorized free infrastructure/credentials; otherwise
prepare what can be prepared and record missing prerequisites. No Google login
or password-recovery scope expansion.

If a supported tool exposes remaining five-hour usage and it is below 10%, stop
and save progress. No quota API was exposed when writing this instruction: never
invent a percentage or assume a reset. The last reported 42% is stale, not a live
measurement. Save checkpoints during work so an interrupted run can be resumed.

This is an immediate batch; the 03:45 schedule is disabled. Do NOT schedule
successors or re-enable the old self-rescheduling loop. Finish when remaining
items are done/blocked or execution cannot continue, and report the actual result.
Workspace: `D:\Repositories\DFund`.

## Tasks (ordered)

| ID  | Status                                | Scope / completion condition                                                                                                                                                                                                                                                                                                |
| --- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | DONE (browser verification pending)   | Preserve account/wallet in memory when entering/leaving Verify; add explicit return to Workspace.                                                                                                                                                                                                                           |
| T2  | DONE                                  | Remove verbose empty states and repeated Organizations wording; reduce network labels on main UI. Do not change functionality. Check whether Beta/AI/queries text is in DFund source; do not claim to edit an external app.                                                                                                 |
| T3  | DONE                                  | Hide wallet/contract addresses in routine UI, use names where available, put technical data in optional details, keep clearly labelled Copy address actions. Preserve full recipient checks at financial confirmation.                                                                                                      |
| T4  | DONE                                  | Simplify Verify to a short title; select funds by name or enter directly from a fund with its address prefilled. Manual address entry remains optional for public/unknown funds. Preserve server-independent blockchain verification itself.                                                                                |
| T5  | DONE                                  | Make creation produce a visible saved Draft/Setup fund immediately. Invite approvers and configure later; activate only when valid. No contributions/spending while inactive. Reuse existing off-chain draft instead of weakening contract approver rules. Cover backend authorization and lifecycle with meaningful tests. |
| T6  | DONE                                  | Simplify create/invite/rules screens in light of T5. Do not repeat description at step 2; remove outdated verify-wallet instructions, step banners and repeated explanations. Short labels; advanced rules collapsible.                                                                                                     |
| T7  | IMPLEMENTED; visual QA blocked        | Standardize font/heading/body/label sizes and mobile spacing; remove unreadably small essential text. Rerun visual checks if possible.                                                                                                                                                                                      |
| T8  | PARTIAL; browser/live RPC blocked     | Integrate and verify signup, login, Verify return, organizations, saved draft, invitations, activation, requests, approvals/payment/outcome. Run automated checks possible here. Record exact browser/blockchain gaps if environment prevents full E2E. Do not reset user's data.                                           |
| T9  | PREPARED; external deployment blocked | Review free public deployment readiness and finish only steps possible without human action. Do not claim public deployment or V2 testnet deployment without successful evidence. Document any missing accounts/credentials/test ETH.                                                                                       |

Password recovery remains outside scope. Reload now restores the cookie session;
the first signature asks for the password to unlock the wallet in memory.
Google sign-in must not be reintroduced.

## Latest checkpoint

- T1 changed `main.tsx` so App (the in-memory session owner) stays mounted across
  audit routes. App renders the public AuditGate internally, preserving the
  account without persisting its private key to browser storage.
- Audit header now contains `Back to workspace`.
- Extended `apps/web/e2e/auth.test.mjs` to check both browser Back and the explicit
  return link, and confirm that the password form is absent after returning.
- PASS: frontend TypeScript, scoped ESLint, Vite build, git diff whitespace check.
- Browser regression suite has NOT been executed for T1. Earlier browser startup
  failed under the Windows sandbox and localhost HTTP checks returned EACCES.
  Treat T1's runtime/visual verification as pending in T8.
- T2: removed Inbox's decorative heading and repetitive empty/error explanations;
  loading, empty and failure states remain distinct. Shortened organization title,
  create controls and member-card link labels; removed empty-page instructions.
  Removed the global network footer and the fund-header network banner while
  leaving network/transaction information in the technical verification screens.
- Searched apps/web/src: Beta, AI can make mistakes, and used queries were not
  found. No changes to an external application are claimed.
- T2 validation PASS: frontend TypeScript, scoped ESLint, Vite build, and git diff whitespace check. No new browser runtime check was run for these copy-only edits.
- T3: added reusable collapsed address details with full value, Copy address and
  explorer access. Header shows the username with an optional Wallet menu; fund
  cards no longer show contract IDs. Fund header, organization/approver lists,
  invitations and ballot lists put wallet addresses behind optional details.
- Known names are preferred; unnamed approvers use numbered labels. Proposal
  summaries no longer repeat a replacement wallet ID; confirmations explicitly
  include full approver/new-wallet addresses. Payment recipient/amount checks
  remain fully visible at signing. Manual address inputs and independent audit
  data remain available.
- Attachment hashes and transaction references are under File details with Copy
  hash. Default transaction links use descriptive text rather than raw hashes.
- T3 validation PASS: TypeScript, scoped ESLint, formatting, Vite build and whitespace checks. Browser runtime verification is still
  outstanding under T8; no browser QA success is claimed.
- T4: Verify now has one short heading, an authenticated fund-name selector,
  optional Other fund address entry, explicit Copy address in optional details,
  and the existing prefilled direct route from each fund. Unauthenticated users,
  empty fund lists and failed API requests can still use manual verification.
- Optional server fund names are discovery labels only; auditFund still reads
  blockchain state/events directly and does not depend on the listing request.
  Results are keyed to the requested address; same-address Verify retries work.
- Expanded the browser suite for selecting a named fund, validating manual input,
  URL/prefilled selection, return navigation, and unauthenticated verification.
  Those browser cases have NOT been executed in this environment.
- T4 validation PASS: TypeScript, scoped ESLint, formatting, Vite build and whitespace checks; all 30 shared verifier tests passed. Manual entry is accessible even while the optional fund list is loading.
- T5: Create fund now saves an off-chain draft and returns to the named Funds list
  in Workspace or its organization. Draft and Active cards share one list/search;
  only active cards fetch balances or participate in Inbox/Verify discovery.
- Draft setup can be revisited; Activate fund is a separate signed transaction.
  The UI rechecks saved readiness/settings before requesting activation and shows
  an already-active draft as a link to its fund instead of editable setup.
- API returns activation readiness, validates approvers/threshold/policy again on
  registration, and requires deployment verification before active-list inclusion.
  Organization linkage is now saved atomically with the draft. Contract rules and
  all existing data are unchanged. Duplicate activation cannot overwrite an address.
- T5 tests: all 25 backend tests passed, including 7 new draft lifecycle/access
  tests. The deployment-verification dependency is mocked in those lifecycle
  tests; this is NOT a claim of a real blockchain E2E run.
- Added browser coverage for save-and-return, visible Draft card, reopening setup
  and disabled activation with only one approver. It is NOT executed here.
- T5 validation PASS: backend/frontend TypeScript, scoped ESLint, formatting, whitespace checks and both builds. Browser and real-chain E2E verification remains pending under T8.

## Batch checkpoint: 2026-11-14

- T6 complete: short creation labels; draft description no longer repeated;
  obsolete wallet verification instructions and duplicate headings removed;
  invitation actions shortened; approval settings and detailed summaries are
  optional disclosures. Save controls appear only for actual changes. Existing
  transaction confirmations retain full wallet addresses and financial details.
- T7 implemented: body/forms use 16px; smaller labels/badges use at least 14px;
  oversized headings reduced, controls and narrow layouts adjusted. The mobile
  account/Wallet remains available; navigation uses two columns to avoid shrinking
  labels. Added 1280/390/320 browser checks for overflow and text below 14px.
- T8 verified: 70 backend/shared tests passed, including a new real-route/password/
  cookie/database integration scenario from registration through outcome/logout.
  Chain reads/deployment in API integration remain fixtures. Foundry independently
  passed 73 tests, including the invariant group with 10 invariant properties.
- Browser test launch was attempted and failed before page execution with the
  sandbox's Windows process/profile error. Local RPC socket probe returned EACCES.
  No visual QA or browser-to-live-EVM E2E success is claimed. No repeated bypass or
  data reset attempted. CI now starts/waits for a demo before running its UI suite;
  the CI change has not been run on GitHub in this session.
- T9 prepared: removed obsolete VITE_PRIVY_APP_ID public-build gate; production
  frontend build with SERVE_WEB=1 passes. Added pnpm deploy:check (read-only,
  secrets-redacted) and docs/DEPLOYMENT_STATUS.md with actual missing prerequisites.
- Offline preflight result NOT READY: remote PostgreSQL, factory address,
  sponsor/issuer configuration and Base Sepolia deployment record are missing.
  Hosting credentials are unavailable; deployer key exists but its gas balance
  is unverified. No public contract transaction or public deployment was made.
- All independently executable changes are finished. Remaining gates are actual
  browser/live-network verification and external deployment prerequisites; do not
  label these complete or create unrelated follow-up work.
- Automation Automation_7ff1a9e6d06081918ef4f6987ef624d6 is disabled. Do not re-enable
  or schedule successors without a new user request. Usage is not observable here.

## Follow-up improvements: 2026-11-14

- T10 implemented: activation preparation freezes draft membership and rules before
  confirmation/signing. Mutations and deployment registration lock the parent draft
  row in a database transaction. Only one concurrent preparation succeeds; the
  activation token is stored hashed on the server and omitted from public draft
  responses. A browser keeps only the attempt token and transaction hash for recovery.
- Cancellation before signing releases the attempt. Uncertain signing/network
  outcomes retain it; Finish activation verifies the recorded receipt and deployment.
  A confirmed reverted receipt clears the failed attempt. The owner can explicitly
  cancel an attempt with no saved transaction hash after checking nothing was sent.
  Attempts have no automatic expiry, to avoid unlocking an in-flight transaction.
  If browser recovery data is erased, manual investigation is still required.
- T11 implemented: `/me` restores the account on reload. The wallet stays locked
  until signing needs it. `/auth/unlock` checks the current session and password,
  returns only that wallet with no-store, and does not rotate the session cookie.
  Cancellation, incorrect passwords and retries are supported. Concurrent signing
  shares one password prompt; changing the account invalidates pending/cached access.
- T12 implemented: funding-request recipients can be selected by username/member.
  The authenticated directory includes the requesting user, the fund's registered
  approvers and its organization members; unrelated accounts are excluded.
  Other wallet keeps manual entry available, including when member loading fails.
- Added API tests for activation serialization/freeze/recovery and scoped unlock,
  recipient access checks in the real-route integration scenario, and five wallet
  tests for lazy unlock, cancellation/retry, mismatched keys and session invalidation.
- Expanded browser coverage for reload restoration, password unlock cancellation,
  wrong-password retry, activation and named/manual request recipients. These browser
  cases have not been executed here because browser/local-network access is blocked.
- Follow-up validation PASS: 73 backend/shared tests and 5 wallet tests; backend
  and frontend TypeScript, both ESLint checks, backend build and production frontend
  build with SERVE_WEB=1. No contract changes were made in this follow-up; the prior
  73 Foundry results remain the latest contract run. Browser/live-chain E2E remains
  unverified here; no public deployment was performed.
