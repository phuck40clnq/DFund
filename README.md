# DFund

**Shared decisions. Clear spending.**

DFund helps organizations and communities manage purpose-based funds, review funding requests and approve spending together. The interface uses plain English and a light, green design inspired by Gardens.

The current version uses **test tokens only**. Organizations, invitations, requests and comments are stored in the database. Contributions, approvals and payments are real transactions on a local EVM chain or Base Sepolia. Card payments are simulated; no real card details are collected.

## What works

- **Organizations:** create an organization, invite members with single-use links that expire after seven days, and group multiple funds under it.
- **Separate permissions:** organization members can submit requests and discuss them. Each fund has its own approvers. Being an organization admin does not grant a spending vote.
- **Fund setup:** save a draft immediately, invite approvers and activate later. Drafts appear alongside active funds; contributions and payments become available only after activation.
- **Contributions:** anyone can donate test tokens to a V2 treasury. Contributions do not grant votes, ownership or a proportional withdrawal right.
- **Funding requests:** submit a plan, budget and recipient; discuss it, request changes, revise the plan, decline it or mark it ready for approval. An approver submits the reviewed details for an on-chain vote. The contract records the request version's hash alongside the payment.
- **Approval and payment:** one immutable vote per approver, majority approval, optional stricter rules for large payments, waiting periods, vetoes, cancellation and execution. A proposal can be executed only once.
- **Outcome reports:** the requester can report the result after the payment is executed. These reports are self-reported, not proof that off-chain work occurred.
- **Test payments:** simulate successful, declined and pending payments using a fixed demo card. Only success can credit tUSD. Credits are limited, issuer-controlled and protected against duplicate retries on-chain.
- **My tasks:** find requests needing review, requests needing changes, votes, queued payments and missing outcome reports across your funds.
- **Reports and verification:** browse older proposals, export the complete indexed activity as CSV, view contribution and balance charts, and independently replay contract events on the public `/audit` page.
- **English UI:** navigation, forms, confirmations, transaction messages, error messages and verification results use English. User-written content is preserved as entered.

## Run locally

Use Node.js 24 and the pnpm version declared in `package.json`. Foundry provides `forge` and `anvil`. Contract dependencies are Git submodules.

```sh
git submodule update --init --recursive
pnpm install
pnpm demo
```

Open **http://127.0.0.1:5173** after the terminal prints `DFund demo is ready`. Choose **Create an account** to register with a username and password. No external authentication setup is needed. Reloading keeps your account signed in while the session cookie is valid. Your first signature after a reload asks for your password to unlock the wallet; keys stay in memory only. Sample accounts and time controls are no longer available. Local wallets receive test gas automatically; Base Sepolia wallets need test ETH.

The demo keeps database and chain state between restarts. When contract code changes, the launcher deploys a new token and treasury factory while preserving existing funds. **Create a new fund to use V2 features.** Existing V1 contracts retain their original withdrawal and membership rules.

If a previous demo is still running, stop it in its terminal or run `pnpm demo:stop` before restarting. `pnpm demo:reset` permanently clears local demo data; it is not needed for the V2 update.

### Windows: Forge is not recognized

Install Foundry and add its folder to `PATH`, or place `forge.exe` and `anvil.exe` in `.tools/foundry/`. The check and demo scripts detect these local binaries. If available, `.tools/solc.exe` is used for contract compilation.

```powershell
pnpm lint:contracts
pnpm test:contracts
pnpm check
```

## Try the new workflow

1. An organizer creates an account, creates an organization and invites a member.
2. The organizer creates a fund and invites a second approver using their own account.
3. The organizer uses **Add test tokens**, then **Contribute**.
4. The member opens **Requests** and submits a plan, amount and recipient wallet. Members can contribute without becoming an approver.
5. An approver reviews the request, optionally asks for a revision, marks it ready and submits it for on-chain approval.
6. The approvers vote. An approving wallet starts any required waiting period and executes the payment when eligible.
7. The requester posts an outcome report. Anyone can inspect the fund's on-chain history through **Verify**.

## Checks

```sh
pnpm check          # typecheck, lint, formatting, tests and build
pnpm test:local     # API + real local-chain V2 smoke flow; requires available demo ports
pnpm test:ui        # auth + three-account V2 browser workflow against running demo; no reset
```

If pnpm cannot start on Windows, use `check.cmd` or `node scripts/check.mjs --share`.
The direct runner uses the installed tools and writes its frontend build to
`.demo/check-web`, preserving the bundle served by a running `share.cmd`.
For browser checks on the saved HTTPS sharing link, leave `share.cmd` running and
use `node scripts/ui-test.mjs --share`. This adds five test accounts across the two
suites, an organization and funds; it never resets existing data. Screenshots for
the complete workflow are saved under `.demo/screens-v2/<run>/`.

The backend workflow tests use an isolated PGlite database and stubbed chain reads.
They include concurrent top-up quota and conflicting retry checks. Solidity tests
exercise the actual contracts. The browser suite uses real password accounts and
checks contribution, request revision, two approvals, payment, outcome and audit,
plus fund/account/wallet layouts at 1366, 1024, 768, 390 and 320 pixels. It requires
a working browser and running local or shared services. Passing an offline layer
is not a claim that the live sharing link has been tested.

## Architecture

| Part                                        | Responsibility                                                                               |
| ------------------------------------------- | -------------------------------------------------------------------------------------------- |
| React / Vite frontend                       | English workspace, wallet signatures, confirmations and transaction status                   |
| Fastify / TypeScript API                    | Wallet sessions, organization access, requests, comments, invitations and simulated payments |
| PostgreSQL / local PGlite                   | Application data, request workflow, evidence files and indexed event history                 |
| `CommunityTreasury` / `TreasuryFactory`     | V2 donations, approver governance, spending and immutable request hashes                     |
| `TreasuryTestUSD`                           | Issuer-controlled test-token credits, with one credit per payment ID                         |
| `CommunityFund` / `FundFactory` / `TestUSD` | Existing V1 funds and regression coverage                                                    |
| `packages/shared`                           | ABIs, validation helpers, vocabulary and independent event verification                      |

Application admins and the token issuer cannot bypass the contract's spending rules. The token issuer can mint test tokens; it has no special permission to withdraw treasury assets. Approved payments do not reserve funds: the balance is checked at execution.

## Public deployment and remaining work

For a teacher demo hosted on your own computer, run `share.cmd` on Windows or `node scripts/share.mjs`. The first run walks you through forwarding port 3001 in VS Code and asks for its HTTPS URL; subsequent runs reuse the saved URL. See [sharing with VS Code Ports](docs/SHARE_WITH_VSCODE.md). This uses the existing local database and Anvil rather than public infrastructure.

See [the deployment guide](docs/FREE_DEPLOY.md) and [V2 scope and status](docs/DFUND_V2_PROPOSAL.md). This change does not publish a site or upgrade existing contracts.

Public hosting requires configured PostgreSQL, RPC access, a deployed V2 factory and a funded test-token sponsor. Username/password accounts are built in; no external login provider is needed. The sponsor must match `TreasuryTestUSD.issuer()`.

Registration creates a password-protected wallet; sign-in uses the account username and password. Multiple linked wallets, email notifications, complete request revision history, organization role/removal management, object storage, production migrations, load testing and backup/restore rehearsals remain follow-up work. The system is not ready to handle real money.

Older documents under `docs/` describe the V1 product and may contain Vietnamese wording or withdrawal behavior that does not apply to new V2 treasuries. Use the V2 scope/status document for the current implementation.

## Contributors

Blockchain Technology course project (`2627I_INT3231_1`).

| Name             | Student ID |
| ---------------- | ---------- |
| Nguyễn Công Phúc | 24021598   |
| Đỗ Đức Long      | 24021550   |
