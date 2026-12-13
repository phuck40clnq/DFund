# DFund V2: organization treasuries and funding requests

Updated: 13 November 2026. This document separates the product direction from the features implemented in the current branch. It is not a claim of public release or production readiness.

## Product direction

Move from a shared pot owned by a small group to a workspace where organizations and communities collect contributions, review requests and approve spending transparently.

An organization can have many members and multiple purpose-based funds. Each fund has its own approvers. Organization membership is separate from the right to vote on spending. Increasing the number of organization members does not require increasing the contract's approver limit.

Initial audiences are clubs, learning communities, project teams and community organizations. These are proposed pilot audiences, not committed customers or verified market demand.

**DFund: Shared decisions. Clear spending.**

The intended public beta uses real accounts and persistent application data, real signatures and token transactions on Base Sepolia, and simulated card payments. Tokens have no monetary value and cannot be redeemed for real money.

## References and research limits

The earlier research used public product pages and official documentation from Safe, DAOhaus, Aragon and Gardens. It did not complete sign-in, onboarding or signed transactions in those products. Some JavaScript application screens were inaccessible through public-page retrieval. These observations inform design choices; they are not usability-test results.

| Reference | Useful idea for DFund                                                | Scope choice                                                                               |
| --------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Safe      | Workspace membership and treasury signing are separate permissions   | Keep organization roles separate from fund approvers                                       |
| DAOhaus   | Decisions have explicit states, voting progress and history          | Preserve clear proposal status; do not give donation treasuries proportional exit rights   |
| Aragon    | Explain approval settings before activating governance               | Use reviewed presets and confirmation screens; avoid a general-purpose governance builder  |
| Gardens   | Community, pool and proposal hierarchy; purpose-led funding requests | Use fund cards, breadcrumbs and a two-column request/decision page; retain majority voting |

Reference links from that research:

- Safe: [workspace roles](https://help.safe.global/articles/5340176864-workspace-roles-and-permissions), [workspace setup](https://help.safe.global/articles/4290250666-how-to-create-a-workspace-and-invite-members), [activity log](https://help.safe.global/articles/1970669787-activity-log).
- DAOhaus: [application guide](https://guide.daohaus.club/admin), [proposals](https://guide.daohaus.club/admin/proposals), [membership](https://docs.daohaus.club/contracts/membership), [ragequit](https://moloch.daohaus.club/functions).
- Aragon: [governance](https://app.aragon.org/help/governance), [governance configuration](https://app.aragon.org/help/governance/configuration/governance-designer), [treasury](https://app.aragon.org/help/treasury).
- Gardens: [website](https://www.gardens.fund/), [funding proposals](https://docs.gardens.fund/proposals/funding-proposals), [conviction voting](https://docs.gardens.fund/conviction-voting/conviction-parameters).

## Current implementation

| Area                     | Implemented in this branch                                                                                                                                                        | Remaining work                                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Language and layout      | English interface, consistent funding/approval vocabulary, cream/green theme, fund cards, breadcrumbs, contextual tabs and mobile layouts                                         | Real-user usability testing and accessibility review                                                                        |
| Organizations            | Create, list, join by expiring single-use invite, view members and funds; admin creates organization funds                                                                        | Change roles, remove members, ownership transfer and organization settings                                                  |
| Accounts                 | Verified wallet sessions; local demo personas; existing configured Privy login/embedded-wallet path                                                                               | Provider-verified independent identity accounts, multiple linked wallets and account recovery                               |
| Requests                 | Plan, amount, recipient, comments, review notes, changes requested, revised details, decline and ready states                                                                     | Structured budget lines, deadlines, request attachments and full historical revision storage                                |
| Request integrity        | Canonical SHA-256 digest includes request ID, fund, author, title, details, recipient, amount and version; on-chain proposal stores that digest                                   | A public document-verification viewer and export of complete request versions                                               |
| Spending                 | On-chain votes, majority threshold, optional larger-payment threshold, queue, veto, cancel, execution and approver/policy changes                                                 | Broader gas sponsorship and additional V2-specific invariant coverage                                                       |
| Contributions            | V2 donations are open to any wallet; no ownership share or automatic withdrawal; approver removal/replacement does not refund or transfer donations                               | Campaign targets, contribution-reversal requests and recipient management                                                   |
| Simulated payments       | Success/declined/pending cases, fixed demo card, issuer-controlled capped credits, hourly API limit, idempotent payment keys and on-chain credit IDs                              | Persistent pending-payment completion and an operator payments dashboard                                                    |
| Outcomes                 | Author submits a self-reported result only after on-chain execution                                                                                                               | Evidence review, reminders and milestone reporting                                                                          |
| Tasks                    | Requests awaiting review, requested changes, votes, queue/execute actions and missing outcome reports                                                                             | Persistent notifications, email, delivery preferences and read state                                                        |
| History and reports      | Older proposals can be loaded; all proposal states count toward open totals; report reads every history page; donor chart includes non-approvers; CSV guards spreadsheet formulas | Server-side aggregation, background exports and measured performance at large scale                                         |
| Independent verification | V1 and V2 event replay; V2 donor records, no-refund rules and a consistent block snapshot                                                                                         | Public contract-source verification and independent security audit                                                          |
| Operations               | Existing same-origin hosting configuration, additive database schema and local deployment upgrade without clearing existing data                                                  | Versioned migrations, worker leases, durable object storage, monitoring, restore rehearsal and public deployment validation |

The user interface is English. Organization names, comments, plans and other user-written content are preserved as entered. Earlier internal documents may still describe V1 behavior.

## Roles and permission boundaries

| Role                       | Application access                                                      | Financial authority                                               |
| -------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Organization admin         | Create organization funds and invite members                            | None unless the wallet is also an on-chain approver               |
| Organization member        | Access organization funds, submit and discuss funding requests          | None unless separately appointed as an approver                   |
| Fund approver              | Review requests and sponsor proposals; inspect fund activity            | Vote and perform eligible contract actions under the fund's rules |
| Requester                  | Revise their own plan before it is locked and report the funded outcome | Cannot approve spending solely by submitting a request            |
| Donor                      | Donate tokens to the contract                                           | No automatic vote, ownership or withdrawal right                  |
| Token issuer / fee sponsor | Credit valueless test tokens and submit eligible signed votes           | No special right to spend treasury assets                         |

The contract currently allows up to 20 approvers per fund, with at least two at creation. That limit does not apply to organization membership. No organization or application admin can bypass the on-chain threshold. Removing application access would not itself remove an on-chain signing seat; those changes must remain distinct.

Public-beta governance uses an approver council with a strict majority. A five-person fund might use three approvals for ordinary payments, four for large payments or rule changes, and a 24-hour waiting period. This is an example configuration, not a universal policy. Veto rights belong to eligible approvers, not every organization account.

Binding community-wide voting would require a separately defined eligibility model, membership snapshots, quorum, resistance to duplicate accounts and an execution model. Google sign-in alone does not establish one person per account. Advisory polling must not be presented as an on-chain decision.

## Main user journey

1. Sign in and verify a wallet. The local demo uses Alex, Blake and Casey; the configured public app uses the login provider.
2. Create or join an organization. An admin creates a fund and invites its approvers. Review the council, approval threshold and policy before deployment.
3. Add test tokens through a simulated payment, then contribute with a signed token transaction. Success, pending and decline remain separate from a completed contribution.
4. A member submits a plan, amount and recipient. Approvers discuss it, request revised details, decline it or mark it ready.
5. An approver submits the reviewed version as an on-chain payment proposal. The hash binds the version's recipient, amount and details. Backend linking verifies the hash, recipient, amount and proposal kind.
6. Approvers vote. If required, an approving wallet queues the proposal and waits. Eligible approvers can veto during the waiting period. An approving wallet executes it when eligible and sufficiently funded.
7. The interface reports transaction success only after a successful receipt. If the proposal transaction succeeds but saving the link fails, a recovery field verifies and links the existing proposal ID.
8. After execution, the requester records the outcome. The report is a user's statement about work outside the blockchain, not a blockchain guarantee of that work.

Request workflow and contract status remain distinct. **Under review / Changes requested / Ready for approval / Declined / On-chain proposal** describe the request. **Voting / Approved / Queued / Executed / Rejected / Expired / Cancelled / Superseded / Vetoed** describe the decision.

## Interface decisions

Default language: **English**, following the updated user requirement. Prefer short action labels and familiar words: organization, fund, request, approver, contribution, payment and outcome. Show tUSD on every amount; avoid presenting it as a bank balance or a guaranteed USD conversion.

Use a compact header for Workspace, My tasks, Verify and Organizations. Keep fund-specific actions in contextual tabs. Show a request's plan, recipient and discussion alongside the next available action. On mobile, stack these sections and keep buttons readable without horizontal scrolling.

Keep advanced verification details behind a disclosure. Show the recipient and amount in the normal request view and show the full financial consequences before signing. Statuses use text as well as color. Loading, empty and error states need understandable recovery actions.

| Page            | Primary job                                                           |
| --------------- | --------------------------------------------------------------------- |
| Workspace       | Find funds and outstanding work                                       |
| Organizations   | Create or join organizations and open their funds                     |
| Fund setup      | Name the fund, invite approvers, review rules, deploy                 |
| Fund overview   | Read the balance, contribute and find recent decisions                |
| Requests        | Submit a plan and inspect its review status                           |
| Request detail  | Discuss, revise, review, submit for voting and report outcomes        |
| Proposal detail | Inspect amount, recipient, votes, deadlines and eligible actions      |
| Reports         | Inspect contribution/payment totals, balance changes and CSV activity |
| Verify          | Replay on-chain history independently of the application database     |

This direction borrows hierarchy and visual cues from Gardens. It does not copy Gardens' conviction voting or imply a feature-equivalent implementation.

## Real activity versus simulation

| Component                                                                | Behavior                                                          |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Accounts, organizations, invitations, access control, plans and comments | Actual application data                                           |
| Wallet signatures, votes, waiting periods and token transfers            | Actual local-chain or Base Sepolia transactions                   |
| Card                                                                     | Fixed demo instrument; no real card details collected             |
| Payment outcome                                                          | Simulated by the backend, with success/declined/pending scenarios |
| Test-token credit                                                        | Restricted issuer transaction; one credit per payment ID          |
| Contribution                                                             | Separate wallet transaction transferring tUSD into the fund       |
| Disbursement                                                             | Separate contract action after its required approvals             |
| Token value                                                              | No monetary value, redemption or real-money withdrawal            |
| Receipts and outcome claims                                              | User-provided content; integrity does not prove truth             |

A client success message is not authority to issue tokens. The backend checks persisted payment data and the on-chain credit marker. A retry after chain success and database failure cannot mint the same payment twice. The issuer key cannot withdraw a fund's assets.

Approved payments do not reserve treasury balance. Multiple approved proposals can exceed available funds; execution still checks the actual balance. A future budget reservation feature must exist in the contract before the product promises it.

## Architecture and migration

Keep the pnpm monorepo, React/Vite, Fastify/TypeScript, viem, Foundry and OpenZeppelin. No framework replacement is required for this product direction.

- Add organization, workflow and simulated-payment modules alongside the existing wallet authentication and chain adapter.
- Keep organizational authorization off-chain and financial authorization in immutable contracts.
- Deploy `CommunityTreasury` through `TreasuryFactory`. Keep legacy `CommunityFund` behavior for existing contracts and regression tests.
- Use `TreasuryTestUSD` for V2, with an immutable issuer and idempotent credits. Keep the open-mint V1 `TestUSD` only for legacy funds/tests.
- Preserve contribution records when replacing or removing an approver. Donation records belong to the contributing wallet, not the signing seat.
- Raise the governance epoch and supersede older open decisions when approvers or financial rules change.
- Pin verification reads and event replay to one block snapshot.
- Preserve old demo data. A changed deployment artifact creates a new factory/token for future funds; existing contracts and balances remain in place.

The existing indexer already rereads a shallow reorg window. It still needs stronger multi-instance coordination, durable retries and production replay validation. The current app stores evidence in PostgreSQL. Object storage and expiring access URLs remain planned work.

## Follow-up release scope

**Before calling this a public beta:** deploy and test with independent real accounts, implement reliable operator configuration, run the full workflow against the actual environment, verify backup/restore, measure RPC/indexing behavior, and review authorization and contract safety independently.

**Next product work:** full identity/wallet separation, organization role management, request version history and attachments, event notifications, email, scoped public transparency pages, object storage and server-side reporting.

**After pilot evidence:** contribution campaigns, structured budgets, milestone disbursements, reviewed refund requests, recipient management and larger exports.

**Separate research choices:** binding community voting, Safe as an alternative vault backend, delegation, multiple networks/tokens and real payment integrations. These materially change authority or operations and are not implied by the current UI.

## Validation and pilot criteria

- Ordinary members cannot use admin or approver actions by changing API IDs. Application admins cannot bypass contract voting.
- Wrong-domain signatures, replayed votes, early execution, superseded proposals and duplicate execution fail.
- Payment retries never issue duplicate credits. Pending/declined cases do not issue tokens. Sponsor/RPC failures remain visible and recoverable.
- Requests cannot be silently changed after review or linked to a proposal with a different amount, recipient or digest.
- Outcomes require executed payments and remain clearly self-reported.
- Reports include all loaded history pages and non-approver donors; direct transfers are distinguished from recorded contributions.
- Desktop/mobile users can finish the main workflow on separate accounts. Public deployments are tested separately from fixture-based layout review.

A proposed pilot is three to five organizations with 100–300 real accounts. These are recruitment goals, not existing users or capacity claims. Define and measure a separate load test before publishing capacity numbers. Track onboarding completion, activated funds, reviewed requests, transaction failures, index lag and returning users. Test-token volume is not evidence of real financial impact.

Open pilot questions: grants or reimbursements first, council approval or community voting, what information should be public, acceptance of embedded wallets, and who resolves missing-key or delayed-review problems.
