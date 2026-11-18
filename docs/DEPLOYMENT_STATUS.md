# DFund deployment checkpoint

## Recovered interrupted Anvil snapshot and hardened persistence: 2026-11-18

`share.cmd` failed because `anvil-state.json` ended midway through a transaction
trace. Preserved the original at `.demo/anvil-recovery-20261118/original.truncated.json`.
The accounts and block bodies were complete. Replayed all 1,920 signed
transactions in an isolated node, checked their hashes, gas usage and available
receipts, and matched application contract bytecode/storage to the saved state.
The recovered file preserves the original 123 chain accounts, native balances,
nonces, storage and all original block headers at block 1,921; rebuilt receipt
metadata uses those original block hashes. The EIP-2935 system contract is also
preserved verbatim because isolated replay naturally generates different hashes.

Read-back verified all 1,920 receipts and 3,083 logs. Six seeded fund balances
remain 213101.12, 91572.5, 26075.54, 7265.82, 551.59 and 88.24 tUSD; four other
existing funds also remain readable. The existing account login succeeds and
its fund list retains member counts 93, 81, 57, 33, 13 and 7. No database,
credentials or contracts were reset/replaced.

Anvil now loads the saved file without writing directly over it. The launcher
validates RPC snapshots, flushes staging files, keeps a previous valid backup,
then replaces the primary via same-directory rename. Snapshots serialize rather
than overlap; unchanged snapshots keep the last distinct backup and avoid disk
rewrites. Shutdown stops the backend before a final checkpoint. Startup
validates before building and refuses to create an empty chain over an existing
deployment. A valid backup can recover an interrupted primary while retaining
the corrupted file for inspection. Windows Anvil runs in its own hidden process
group so the parent can checkpoint before stopping it.

PASS: 9 persistence regressions, formatting/lint/syntax checks, shared startup,
API health/config/HTML, existing-account login and fund listing, and a second
startup after stopping/reloading. Primary and backup both remain valid after
stopping. The production bundle size message is
a Vite warning, unrelated to the snapshot parse failure.

## Full-page sage background and coordinated cards: 2026-11-18

Extended the leaf banner's sage background (#eef1e6) across the full viewport,
including the header and browser theme color. Removed the banner's separate
border and surface while preserving its leaf decoration. All cards now share
one ivory surface (#fffef9), with coordinated botanical icons and green borders,
following the user's request for uniform card colors. No text or layout size was added. Secondary text has at least
4.72:1 contrast against the page and card backgrounds. Formatting, whitespace
checks and the shared-mode build pass; no new browser visual check is claimed.

## Leaf background and quieter navigation: 2026-11-18

Restored the original CSS leaf illustration inside a compact green workspace
banner, including a smaller mobile treatment. Medium cards and existing data
remain intact. Organizations is now a tab inside each active fund instead of
a top-level navigation item; the linked organization appears first when it is
accessible to the signed-in account. Organization management remains reachable
from draft setup and creation so an empty workspace can still create one.

Reduced repeated labels: Collection, Create, Open, Balance and Details replace
repeated uses of Fund/Funds; draft notices are shorter. Proper names, financial
confirmation text and backend/API names are preserved. Browser workflow scripts
now cover the moved navigation and linked organization inside the new tab.

PASS: frontend TypeScript, ESLint, formatting, browser-script syntax and the
shared-mode production build. Browser execution remains unavailable, so these
are build/static checks rather than a claim of new visual verification. The
rebuilt bundle is ready for the existing `share.cmd` session; reload with Ctrl+F5.

## Restored the selected pre-deletion interface: 2026-11-18

The user clarified the restoration point: immediately before the request to
remove redundant navigation, rather than the beginning of the conversation.
Recovered the saved interface revision and reversed only the navigation
reduction. The header again shows Workspace, My tasks, Verify and Organizations.
Workspace has its original heading and Funds section count at this checkpoint.

The medium three-column fund cards, member counts, 20 px balances, filtered
synthetic description, unified flower icon/DFund name, and account-name menu
containing Wallet and Sign out are restored. My tasks retains its dedicated
page and legacy redirect; Organizations and Verify retain their distinct layouts.
The favicon cache version is refreshed for the restored flower asset.
Existing backend fixes, database, chain and credentials are preserved.

PASS: frontend TypeScript, ESLint, all 9 web unit tests, browser-script syntax
and whitespace checks. Browser execution remains unavailable; no new visual
verification is claimed. The shared-mode bundle is rebuilt for the existing
`share.cmd` session; Ctrl+F5 reloads the restored interface.

## UI restored to the conversation's starting design: 2026-11-18

The user asked to undo this conversation's interface redesigns. Restored the
original cream/green theme and complete original stylesheet, workspace leaf
illustration, original fund-card layout/copy, four navigation entries and
separate account/Wallet/Sign out controls. Organizations and Verify return to
their original layouts; the lowercase wordmark and original leaf favicon are
restored. The favicon URL is versioned only to refresh cached images.

Removed the newer decorative/card/member-count components and dedicated tasks
page. My tasks again uses `/?view=tasks`; `/tasks` remains a compatible redirect.
Data and functional fixes stay in place, including serialized test-funding
quotas, shared-mode HTML/API navigation, wallet/session safeguards and the
confirmation backdrop stacking fix. No database, chain or credential reset.

PASS: frontend TypeScript, ESLint, formatting, all 9 web unit tests, browser-
script syntax and the rebuilt shared-mode bundle. Browser execution remains
unavailable; no new screenshot/visual test success is claimed. Ctrl+F5 reloads
the restored frontend through the existing `share.cmd` session.

## Reduced top-level navigation: 2026-11-18

The user explicitly asked to remove redundant navigation. The main navigation
now contains only Funds and My tasks. Workspace is renamed Funds; its repeated
section heading is removed and the existing fund count sits beside the title.
Organizations is accessible from the account menu, and Verify is accessed from
the selected fund's Verify tab. Existing organization/audit URLs and data remain
available. Breadcrumbs and return links use the same Funds label.

The two main links stay on one header row at tablet sizes and wrap together
below the account row on mobile. Browser regressions were updated for the two
main links, account-menu organization access, public audit URLs and in-fund
verification. Frontend types/lint and shared-mode build pass; browser execution
remains blocked in this environment as recorded below. Reload with Ctrl+F5.

## Focused navigation and account menu: 2026-11-17

- Reduced card balances to 20 px, kept amount/unit together, and removed the
  card approval-count badge. The synthetic classroom description is suppressed
  in fund presentation; actual descriptions and stored records are preserved.
- Wallet and Sign out now live inside the account-name disclosure, with Escape,
  outside-click and route-change dismissal. Added responsive dropdown bounds.
- Workspace now lists funds only. My tasks has a dedicated `/tasks` page and
  retains `/?view=tasks` as a redirect. Organizations uses compact organization
  rows instead of repeating fund cards; Verify uses a narrower audit workspace.
- Fixed shared-mode direct navigation/reload for `/organizations`, its detail
  pages and `/requests/:id`: browser HTML requests receive the React entry page,
  while JSON fetches retain API authorization and responses. Three Fastify
  regression tests cover navigation, JSON/auth behavior and unrelated requests.
- PASS: shared-mode check runner (60 backend, 44 shared, 9 web unit and 73 Foundry
  tests; 186 total), types, lint, formatting and builds. Browser regressions were
  updated for distinct routes, account-menu/logout and responsive wallet access;
  live tunnel/browser checks remain unavailable in this environment.
- Restart `share.cmd` before checking direct links, then Ctrl+F5. This update
  changes backend navigation as well as the rebuilt frontend; no reset is needed.

## Medium cards and unified DFund branding: 2026-11-17

The user preferred medium cards over the dense four-column version. Workspace
funds now use three desktop columns, 20 px padding and 44 px icons, with two/
one-column smaller layouts. The tab, workspace, Verify and authentication views
use the same flower SVG asset through `BrandMark`; the favicon URL is versioned
to refresh browser caches. All visible brand labels and the tab title are
`DFund`. No account or fund data changed. Frontend types/lint and the shared-mode
build pass; live visual review is still unavailable in this environment.

## Compact fund cards: 2026-11-17

Follow-up to the user's whitespace feedback: combined each fund's icon and name
into one header row, reduced icons from 64 to 36 px and card padding from 24 to
14 px, and tightened card/section/header spacing. Workspace funds now use four,
three, two or one columns according to viewport width. Balance labels and values
share a row; existing text and member counts are retained. Organization cards
are also smaller. Frontend types, scoped lint, formatting and the rebuilt
shared-mode frontend pass; runtime visual verification remains unavailable.

## Gardens reference styling: 2026-11-17

The user supplied `https://app.gardens.fund/gardens` as visual direction while
keeping the previous minimal-copy/member-count constraint. Updated the cream/
green palette, pill navigation, open page heading, search styling, fund and
organization cards, and fund-detail heading. Added original small botanical
SVG marks with stable colors per fund; these are decoration, not activity data.
Fund balance, status, member counts and existing actions remain unchanged.
No new UI labels, paragraphs, backend behavior or database changes were added.

The live Gardens application did not expose a renderable page through the
available tools; repository/docs searches were consulted, but this is an
original interpretation rather than a screenshot-verified reproduction. Live
browser visual checks remain blocked as recorded below. Frontend TypeScript,
ESLint, formatting and the shared-mode production build all pass. The served
bundle is rebuilt for the existing `share.cmd` workflow; use Ctrl+F5 to reload it.

## Workspace design update: 2026-11-17

- Replaced the oversized workspace illustration area with a compact existing
  title/action header. Reworked fund tiles into clear title, balance and footer
  groups with three/two/one-column responsive layouts; no explanatory copy added.
- Added only fund membership counts to cards, fund details and organization fund
  lists. Counts use unique accepted approvers plus organization members for
  active funds; drafts count accepted approvers only. Pending invitations and
  duplicate roles are excluded. No schema or user-data migration is needed.
- PASS: the shared-mode check runner, types, lint, formatting, 57 backend tests,
  44 shared tests, 9 web unit tests, 73 Foundry tests (183 total) and both builds.
  Browser layout helpers were updated, but live visual verification remains
  blocked by the previously recorded Windows browser/network restrictions.
- Restart `share.cmd` to load the updated membership API and frontend together.
  The existing saved sharing link, credentials, funds and chain data are retained.

## Current sharing-mode update: 2026-11-17

The selected run mode remains `share.cmd` with the saved VS Code HTTPS link,
local PGlite and Anvil. External hosting and Base Sepolia are not requirements
for this demo. The older public-hosting prerequisites below are historical.

- Fixed concurrent top-up quota reservations using a database transaction and an
  account row lock. RPC work stays outside the lock. Retrying the same payment
  reuses its slot; conflicting details are rejected. Added regression tests.
- Lowered the sticky header below the confirmation backdrop so it cannot cover
  tall confirmation dialogs on narrow viewports.
- Replaced obsolete role-switch browser workflow with three independent
  password accounts and the current V2 contribution/request/revision/vote/
  payment/outcome/audit workflow. The UI runner now runs auth and V2 suites.
  Added fund/account/wallet/modal layout assertions and per-run screenshots.
- Added `check.cmd` / `node scripts/check.mjs --share`, which invoke installed
  tools directly rather than nesting pnpm. Check builds go to `.demo/check-web`
  instead of replacing the live shared frontend. The pnpm launcher itself can
  still be blocked by the sandbox's inaccessible cache.
- Updated current TODO, testing and sharing instructions. Existing user data and
  the seed completion record were not changed. No database/chain reset occurred.

Validation: `node scripts/check.mjs --share` completed successfully: TypeScript,
both ESLint checks, formatting, 56 backend/deployment tests, 44 shared tests,
9 web unit tests, 73 Foundry tests (182 total), backend build and shared-mode
frontend build. Browser scripts also pass syntax checks. Foundry reported an
unwritable optional signature cache after its tests passed; it did not fail.

`node scripts/ui-test.mjs --share` was attempted but stopped before loading a
page: Windows denied browser startup and Puppeteer reported a profile/startup
error. Neither browser suite executed its page steps. No screenshots or live
browser-to-chain success are claimed. CI changes have not been run on GitHub.
Run this command from a normal Windows terminal with `share.cmd` running for
the remaining runtime/visual verification. Restart `share.cmd` to load the
updated backend and rebuild the served frontend; the sharing URL is reused.

Checked again on 2026-11-15 (Vietnam time). No public deployment was performed.

## Deployment attempt: 2026-11-15

- Remote preflight still reports missing public PostgreSQL, V2 factory address,
  sponsor key and Base Sepolia deployment record.
- The Base Sepolia RPC balance check failed with `ENOTFOUND`; the deployer's
  balance is unknown. No contract transaction was submitted.
- Existing deployer public address:
  `0x866597c5f379227794dC05601cCa6E7575e92C5D`.
- Render and Neon integrations are available but not installed/connected.
  Connection suggestions were provided; no hosting or database was created.
- `gh auth status` reports that the current GitHub credential is invalid.
  The current working changes have not been pushed for a hosting build.
- Shared and backend TypeScript builds and frontend TypeScript checks pass.
  The frontend production build passes; public runtime verification is pending.
- The pnpm launcher failed with `unable to open database file`; the checks above
  were run directly through the already installed Node tools.

Next steps: connect Render and Neon, restore GitHub authorization if using the
repository deployment path, provision persistent PostgreSQL, regain RPC access,
verify test ETH and deploy V2 contracts, then configure server secrets and deploy.
Keep services on authorized free plans. Recheck issuer/sponsor matching and run
the live checks below before reporting the application as deployed.

## Ready locally

### Computer-hosted teacher demo: 2026-11-15

- Prepared activity-v2 as an additive update to the completed batch. It preserves
  the same 100 credentials, six fund addresses and all 201 old transactions;
  496 new payments bring the planned total to 697, with distinct IDs for every
  repeat contribution, exact cent arithmetic and separate supplemental credits.
  Community sizes become 7, 13, 33, 57, 81 and 93. Planned contribution totals:
  88.24, 551.59, 7265.82, 26075.54, 91572.50 and 213094.12 tUSD.
  `.demo/seed/status.json` is queued for the next local startup. A backup of the
  original manifest/completion record is preserved. The account CSV was updated
  with planned repeat counts and totals; usernames/passwords are unchanged.
  Validation: all 98 backend/shared tests, TypeScript, build and scoped lint pass.
  The supplemental on-chain transactions have not been executed in this session.
- Confirmed the user-started local seed job completed at 21:42 Vietnam time:
  `.demo/seed/status.json` reports `complete` for the matching prepared batch,
  100 accounts, 6 organizations/funds and 201 donations totaling 90,845 tUSD.
  The pending request marker is gone. This confirmation reads the importer's
  completion record; no separate live API/chain probe was performed here.
  Sign in as `demo26_001` to see all six organizations and funds; other accounts
  see only their own memberships. No duplicate seed batch was queued.
- Prepared an opt-in local seed batch: 100 synthetic password accounts, 6
  organizations/treasuries (5-90 community members, 2-20 approvers), 201 planned
  contributions totaling 90,845 tUSD, with 10 accounts outside all organizations.
  All 100 generated passwords were verified against their encrypted wallets.
  Credentials are in `.demo/seed/DFund_demo_accounts.csv`; no raw wallet key is
  stored in that export. Pending import is activated by `.demo/seed/request.json`
  on the next local backend startup; progress is in `.demo/seed/status.json`.
  Both live localhost probes returned EACCES here, so no account, fund or donation
  is claimed to have been imported into the running application in this session.
  The seed uses real local contract transactions, checks the local factory/issuer
  first, rejects username conflicts, and journals signed transactions before
  broadcast for retry. It never resets the database or the chain.
- Credential forms now show an inline error callout and red border at the affected
  input after blur or submission. Messages distinguish password length, allowed
  characters and confirmation mismatch. Registration conflicts (HTTP 409) appear
  at the username field; login failures remain generic. The wallet-unlock dialog
  uses the same password feedback. Correcting inputs clears the relevant errors.
  Validation: 9 frontend and 12 backend auth tests passed, plus TypeScript, scoped
  lint and the shared frontend build. Browser regression assertions were added
  but have not been executed in this environment.
- Fixed contribution deadlock for a fresh local wallet: Contribute no longer
  requires a pre-existing gas balance in local mode, because `send()` requests
  session-scoped Anvil gas before simulation/signing. The UI says gas is provided
  automatically. Public testnet mode retains the test ETH requirement.
- Fixed Dev Tunnels rewriting Origin to localhost: API and RPC now share a guard
  that accepts the rewrite only in shared local mode, from loopback, for the exact
  configured HTTPS tunnel, with same-origin browser metadata or a matching
  Referer fallback. Foreign origins and non-shared hosting remain restricted.
  Regression tests exercise the global API guard and RPC together, including
  wrong tunnel, cross-site metadata, remote peers and ordinary hosting.
- Windows quick start: `share.cmd`. Cross-platform: `node scripts/share.mjs`.
  The wrapper prompts for the VS Code HTTPS origin on first run, saves only that
  origin in the ignored `.demo/share.json`, and reuses it on subsequent runs.
  `node scripts/share.mjs --change` replaces the link without changing app data.
  Signing in to VS Code and selecting Public still require the user's UI actions.
- The frontend resolves the shared `/rpc` endpoint against the browser's origin
  for both public reads and locally signed wallet transactions.
- Added `pnpm demo:share <HTTPS origin>` / `node scripts/demo.mjs --share <HTTPS origin>`.
  It builds the local-chain frontend and serves it with the API on port 3001.
  VS Code Ports can forward that single port; the existing local PGlite and
  Anvil state are preserved. No Render/Neon account is required for this mode.
- `/rpc` is registered only in explicit shared local mode. Read methods are
  allowlisted; raw signed transactions require a session. Admin RPC methods,
  unlocked-account transactions, batches and foreign browser origins are blocked.
- Shared mode uses production Secure/HttpOnly/SameSite=Lax session cookies and
  requires an HTTPS origin. It is a local test-chain demo, not a Base Sepolia deploy.
- Validation: all 87 backend/shared/deployment tests passed, including 6 RPC
  gateway tests and an HTTPS-cookie regression. Backend TypeScript checks and
  the shared frontend build passed. The launcher runtime attempt timed out
  connecting to localhost Anvil in this environment; no successful live tunnel
  or browser-to-chain test is claimed. User-side verification is still required.
- Step-by-step instructions: `docs/SHARE_WITH_VSCODE.md`.

### Offline deployment improvements: 2026-11-15

- Deployment and preflight share environment loading. Deployment now reads the
  configured backend sponsor/RPC, preserves explicit process values and validates
  private keys without printing invalid values.
- Contract deployment refuses a non-Base-Sepolia RPC before checking gas or
  submitting a transaction. Contract log labels now identify the V2 contracts.
- Added `pnpm deploy:verify <HTTPS origin> [expected factory]`, a read-only HTTP
  check for API/database health, chain/factory configuration, sponsor enabled,
  built JavaScript availability and frontend deep-link fallback. This does not
  verify public on-chain behavior or issuer/sponsor matching.
- Regression coverage includes wrong network, empty gas, environment precedence,
  invalid keys, wrong public deployment, missing frontend asset, broken deep links
  and invalid origins. HTTP checks use fixtures; no public host has been checked.
- Corrected the README's obsolete external-login-provider requirement and
  documented current session cookie behavior and the public verification command.
- Validation: 80 backend/shared/deployment tests passed (including 7 deployment
  regressions); 73 Foundry tests passed. Backend TypeScript checks/build, scoped
  ESLint and formatting checks passed. New HTTP verification was tested with
  response fixtures, not a public deployment.

- Username/password registration and sign-in; no Google/Privy app required.
- Draft creation, invitations, activation, requests, review and outcome workflow.
- V2 contract sources, deployment script, server and frontend builds.
- `render.yaml` configures a free, same-origin Node web/API service.
- Removed a stale Privy requirement from the public Vite build configuration.
- `pnpm deploy:check` checks local deployment prerequisites without revealing secrets
  or creating services. Add `-- --rpc` when invoking the backend script to check the
  configured network, deployer gas, contract code and token issuer online.

## Blocking prerequisites

| Item             | Observed state                                                       | What is needed                                                             |
| ---------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Public database  | DATABASE_URL targets local PostgreSQL                                | An authorized persistent public PostgreSQL database and its connection URL |
| V2 contracts     | No deployments/base-sepolia.json; FACTORY_ADDRESS missing            | Verified TreasuryTestUSD/TreasuryFactory deployment on Base Sepolia        |
| Sponsor/issuer   | RELAYER_PRIVATE_KEY missing                                          | A sponsor key matching the token issuer, with test ETH                     |
| Hosting access   | No Render API credential or existing hosting configuration available | An authorized free hosting service/account                                 |
| Deployer         | A local deployer key exists                                          | Its test ETH balance has not been verified here                            |
| Live browser/E2E | Chrome startup fails; local socket connections return EACCES         | A permitted browser/network environment                                    |

The deployer key is intentionally not copied into any document, frontend bundle
or command output. No account was created, secret uploaded, payment method added,
repository pushed or public contract transaction submitted during this checkpoint.

## Free hosting plan

Use one Render Free web service for both API and frontend, and a separate Neon
Free PostgreSQL database. Keep the providers on their free plans and do not add
paid extras or a payment method for this demo.

The official Render documentation says free services sleep after inactivity and
lose local filesystem changes on restart. Free Render Postgres expires after
30 days, so it is not a durable default for this demo. Store DFund accounts,
encrypted wallets, requests and evidence in the external database, not on the
web service's local disk.

Neon's pricing page lists a free database plan with no time limit or credit card
requirement, subject to its storage and compute quotas. Check the actual account
plan when provisioning; this document does not prove any database was created.

Official references checked:

- https://render.com/docs/free
- https://neon.com/pricing

## Verification still required after actual hosting

1. Build with SERVE_WEB=1 and start with NODE_ENV=production on the HTTPS origin.
2. Confirm health, chain ID, factory/token addresses and sponsor/issuer match.
3. Register two approvers and one member in separate browsers. Reload and reopen
   invitation links; verify that workspace access stays signed in after reload and
   visiting Verify. Confirm that the first signature after reload asks for the
   password, and cancelling it sends nothing.
4. Create a draft without another approver, reopen it, invite approvers and activate.
   Open two tabs: only one activation should start; setup edits should be locked.
   Confirm that requests offer named organization/fund members and Other wallet.
5. Complete a contribution, reviewed request, vote, payout and outcome; run the
   independent verifier against the resulting contract.
6. Restart the host and confirm that accounts, wallets and activity persist.

This file records the exact boundary between locally completed preparation and
the missing external deployment. Do not present the static frontend alone as a
working deployment of the complete application.
