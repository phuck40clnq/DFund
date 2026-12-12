# DFund checks

Current scope: password accounts and V2 organization treasuries, shared from this
computer using `share.cmd`. All money in this workflow is local test tokens.

## Offline checks

```powershell
node scripts/check.mjs --share
```

On Windows, `check.cmd` runs the same command. `pnpm check` uses the same direct
runner with the normal frontend environment; append `--share` for sharing mode.
The direct command remains usable when the pnpm launcher cannot open its cache.
Dependencies must already be installed; Node 24 and Foundry are required.

The runner stops at the first failed phase. It builds shared exports first,
checks TypeScript, ESLint, Prettier and Solidity formatting, runs backend/shared/
web unit tests and Foundry tests, then builds the backend and frontend. Its web
output goes to `.demo/check-web`, so verification never replaces the bundle
currently served by `share.cmd`. This is not a live service or browser check.

Backend integration tests use an isolated temporary PGlite database and fixture
chain reads. They cover authorization, draft activation/recovery, organization
membership, request revision/linking, outcomes and idempotent test payments.
Concurrency regressions verify that twelve simultaneous payment attempts reserve
only ten hourly slots, retries work at the limit, and conflicting details sharing
one payment key receive HTTP 409. These tests do not submit real transactions.

Foundry separately tests the real contracts, including voting, permissions,
donations, payout execution, policy tiers, queues, vetoes, cancellation, wallet
replacement and invariant/fuzz scenarios. V1 regression coverage remains distinct
from the V2 donation model; leaving V2 cannot refund donations.

## Browser checks on the shared link

Start `share.cmd`, wait for readiness and keep it running. In a second terminal:

```powershell
node scripts/ui-test.mjs --share
```

The runner reads the saved HTTPS origin from `.demo/share.json`. Chrome or Edge
must be installed; set `CHROME_PATH` if it is elsewhere. Alternatively set
`UI_BASE` explicitly. For a normal running `pnpm demo`, `pnpm test:ui` defaults
to `http://127.0.0.1:5173`. Do not use localhost HTTP for shared-mode secure cookies.

| Suite                            | Coverage                                                                                                                                                                                                                          |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.test.mjs`                  | Inline credential feedback, registration/login/logout, saved draft, invitations, activation, session restoration, lazy unlock cancellation/retry, named/manual recipients and navigation through Verify.                          |
| `v2.test.mjs`                    | Three separate password accounts, organization invitation, saved draft, approver invitation, activation and unlock, test top-up, contribution, request revision, two approvals, one payout, outcome report and independent audit. |
| Layout assertions in both suites | Horizontal overflow, readable labels and non-overlapping fund/account content. The V2 suite also opens Wallet, checks panel bounds and checks confirmation stacking at 1366, 1024, 768, 390 and 320 px.                           |

Runs add five accounts across both suites and their own organization/funds; they
do not reset, stop or delete existing user/chain data. Full workflow screenshots
and failure captures are saved in `.demo/screens-v2/<run>/`. The old
`e2e/ui.test.mjs` entry point forwards to the current V2 scenario.

CI runs the offline checks, local-chain smoke flow and both browser suites.
Browser failures fail the UI job; its screenshots and demo log are uploaded as
artifacts. Editing CI configuration does not prove a successful GitHub run.

## API + real local-chain smoke check

`pnpm test:local` starts its own stack. Run it only when demo ports are available;
do not start a second stack over an existing shared session. The smoke scenario
uses explicit test-process wallet fixtures; those auth routes are disabled in
normal shared production-cookie mode.

## Recording results

Record offline, browser, live chain and remote-phone results separately in
`DEPLOYMENT_STATUS.md`. A passing fixture test or successful build is not proof
that the sharing link, screenshots or browser-to-chain flow work. If the sandbox
blocks browser startup or local sockets, record that gap and run the browser
command from a normal Windows terminal. Never reset user data to make a test pass.
