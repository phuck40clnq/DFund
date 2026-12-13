# DFund: local setup and public deployment

The local demo uses Anvil and PGlite. Public hosting uses Base Sepolia, PostgreSQL and built-in username/password accounts. Payments remain simulated in both environments. This guide does not claim a public deployment has been completed or tested.

## Account setup

New passwords use printable ASCII (English letters, numbers, spaces and symbols).
Existing passwords containing Unicode characters still work for sign-in and wallet
unlock. Credential inputs request English and disable autocorrection, capitalization
and spellchecking; the user still controls the operating system's keyboard language.

No Google, Privy, OAuth keys or paid authentication service is required. Open the app, choose **Create an account**, enter a username and password, confirm the password, then choose **Create account**. Usernames contain 3–30 ASCII letters, numbers or underscores and are case insensitive; passwords contain 8–128 characters and are not trimmed. A new account receives a unique randomly generated wallet.

Passwords are protected with a random salt and scrypt (N=32768, r=8, p=3). The wallet is encrypted with AES-256-GCM using a separate part of the password-derived key and the wallet address as authenticated data. On a successful sign-in, the API unlocks that wallet and sends it to the browser over the application connection; the browser keeps the signing account in memory only. Auth responses are marked no-store. Public hosting must use HTTPS. Session cookies use Secure and HttpOnly in production, with SameSite=Lax for same-origin hosting or SameSite=None for separate frontend/API hosting.

Reloading or reopening the app restores the signed-in account from its valid HTTP-only session cookie. Reading the workspace does not unlock the wallet. The first signature after a reload asks for the password through `/auth/unlock`, which unlocks only the current session's wallet and does not rotate the cookie. Keys remain in memory; no wallet key is written to browser storage. There is no password reset or recovery flow in this demo. Do not use these wallets for real assets. Existing Google/demo records are preserved but cannot be accessed through password sign-in; register a new account. Old authentication sessions are rejected.

On local Anvil, transactions request a small gas allocation for the signed-in user's own wallet. This local-only API is not registered on Base Sepolia. On Base Sepolia, users need test ETH in their new wallet; the signed-vote relay and test-token issuer remain as configured.

The historical Alex/Blake/Casey browser fixtures are not the current sign-in flow. Backend tests cover registration, duplicate usernames, encrypted wallet persistence, sign-in, session rotation, logout, invalid credentials, scoped wallet unlock and throttling. Contract smoke fixtures are registered only when both NODE_ENV=test and DEMO_LOCAL=1.

## Local development

Use Node.js 24, the pnpm version in `package.json`, and Foundry. On Windows, put `forge.exe` and `anvil.exe` on `PATH` or in `.tools/foundry/`. An optional `.tools/solc.exe` avoids a compiler download. Linux/macOS use the same paths without `.exe`.

```sh
git submodule update --init --recursive
pnpm install
pnpm check
pnpm demo
```

Open http://127.0.0.1:5173. The launcher owns the services it starts and stops them on Ctrl+C. State is preserved in the local demo directory. New contract code creates a new V2 deployment; existing funds keep their original rules. No reset is required for this update.

`pnpm demo:stop` stops demo services occupying the standard ports. `pnpm demo:reset` clears local data permanently. Run `pnpm test:ui` with `pnpm demo` already running to check the username/password UI. It creates one test account and does not reset data. Use UI_BASE for a different local address.

## Fund creation and activation

Create fund saves an inactive draft and returns to Workspace (or its organization).
The draft remains available in the Funds list without another approver or a wallet
transaction. Open Set up later to invite approvers and save the approval rules.
Activate fund deploys its contract only after setup is ready; before activation
there is no fund contract address to receive contributions or execute payments.
The server verifies the deployed contract against the saved setup before adding
it to the active fund list. Existing draft and active fund data requires no reset.

## Prepare public infrastructure

Run `pnpm deploy:check` first. See [the deployment checkpoint](DEPLOYMENT_STATUS.md)
for the actual missing prerequisites; a passing build is not a completed deployment.

Provision persistent PostgreSQL, a server that can serve the API and web app, a Base Sepolia RPC endpoint. Choose provider plans after checking their current terms and quotas; no zero-cost or availability guarantee is assumed here.

The existing `render.yaml` provides a same-origin web/API deployment. Keep the service root at the repository root. Set WEB_ORIGIN to match the actual public URL.

## Deploy V2 contracts

Create a deployer wallet with the existing helper:

```sh
pnpm --filter @dfund/backend create:deployer
```

It writes a local deployer environment file and prints its public address. Fund the deployer with Base Sepolia test ETH. Also prepare a dedicated sponsor wallet with test ETH.

Set `RELAYER_PRIVATE_KEY` in the deployment process environment or `apps/backend/.env` **before** deploying. The deployment script reads `apps/backend/.env` and `.env.deployer`; existing process environment values take priority. It validates keys and confirms the RPC network is Base Sepolia before deploying. The script sets the new `TreasuryTestUSD` issuer to the configured sponsor. If no sponsor is supplied, the deployer becomes the issuer, and the backend sponsor must later use that same wallet for top-ups.

```sh
pnpm test:contracts
pnpm --filter @dfund/backend deploy:testnet
```

This deploys `TreasuryTestUSD` and `TreasuryFactory`, then saves their addresses in `deployments/base-sepolia.json`. The script refuses to overwrite an existing public deployment record. Manage an older deployment explicitly; existing funds cannot be upgraded in place.

## Configure the application

| Variable              | Where                                 | Purpose                                                                  |
| --------------------- | ------------------------------------- | ------------------------------------------------------------------------ |
| `DATABASE_URL`        | API                                   | Persistent PostgreSQL connection                                         |
| `FACTORY_ADDRESS`     | API                                   | Newly deployed V2 treasury factory                                       |
| `RPC_URL`             | API                                   | Base Sepolia RPC endpoint                                                |
| `RELAYER_PRIVATE_KEY` | API and contract deployment           | Test-token issuer and signed-vote sponsor; needs test ETH                |
| `SERVE_WEB=1`         | API                                   | Serve the built frontend on the API origin                               |
| `WEB_ORIGIN`          | API                                   | Public web origin, if it cannot be inferred from the hosting environment |
| `VITE_RPC_URL`        | Frontend build, optional              | Browser RPC endpoint                                                     |
| `VITE_API_URL`        | Frontend build, separate hosting only | API origin; omit for same-origin hosting                                 |

Do not set `DEMO_LOCAL` or `VITE_DEMO_LOCAL` in a public deployment. Keys and connection strings belong in server secrets, never in `VITE_` variables.

The current backend initializes its schema on startup using additive statements. It does not yet provide a production migration/versioning system. Evidence files are stored in PostgreSQL, not external object storage; size and backup planning must account for them.

The issuer is immutable. If the configured sponsor does not match it, top-ups return a configuration error rather than pretending to succeed. Existing credited payment IDs remain idempotent even if the database save needs to be retried.

## Build and start

```sh
pnpm --filter @dfund/shared build
pnpm --filter @dfund/backend build
pnpm --filter @dfund/web build
pnpm --filter @dfund/backend start:prod
```

Set `NODE_ENV=production`, `HOST=0.0.0.0` and `SERVE_WEB=1` in the hosting environment. TLS is provided by the host or reverse proxy. Keep frontend and API on one origin unless separate hosting is required.

## Verify the actual deployment

After hosting, run the read-only HTTP check:

```sh
pnpm deploy:verify https://your-app.onrender.com
# Without a local deployment record, supply the expected factory explicitly:
pnpm deploy:verify https://your-app.onrender.com 0xYOUR_FACTORY_ADDRESS
```

This uses only GET requests. It checks database/API health, Base Sepolia and the
expected factory in `/config`, whether the sponsor is enabled, the compiled
frontend entry asset and the SPA fallback for an audit deep link. It does not
register users, submit transactions or verify issuer matching on-chain. HTTPS
is required. The initial request allows 90 seconds for a sleeping host to start.
If the pnpm launcher is unavailable, run from the repository root:

```sh
node apps/backend/node_modules/tsx/dist/cli.mjs apps/backend/scripts/verify-public.ts https://your-app.onrender.com
```

Before inviting a pilot organization:

1. Check `/health` and `/config`. Confirm chain ID `84532` and the expected V2 factory.
2. Sign in from separate browsers using distinct registered accounts. Reload deep links and confirm sessions and data persist.
3. Create an organization. Invite a member who is not a fund approver, then create a fund with at least two approvers.
4. Try successful, declined and pending test payments. Retry the same successful payment and confirm it credits only once. Confirm a member can donate without gaining voting rights.
5. Submit a funding request. Request a revision, mark it ready, create its on-chain proposal, approve it and execute according to the chosen policy. Verify recipient and amount on-chain.
6. Confirm an unauthorized account cannot read private requests, review them, or submit another user's outcome. Confirm the requester can report an outcome only after execution.
7. Open `/audit/<fund address>` without signing in. Reconcile CSV activity, on-chain balance, donor records and votes. Direct token transfers may make the balance differ from recorded contribution activity; the verifier reports this distinction.
8. Rehearse restart, database backup/restore and event replay. Test failed RPC requests and an empty sponsor gas balance before calling the deployment ready.

This implementation has local contract, API workflow and UI layout coverage. A full end-to-end run against the public deployment remains required. A fixed demo card never connects to a card network, collects real card details or moves real money.
