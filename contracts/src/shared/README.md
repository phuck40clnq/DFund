# SharedFund (S1, plan-1112)

New contracts for the 15/12 demo, built to `docs/plan-1112/03-contract.md`. The old `CommunityFund`,
`CommunityTreasury`, `TreasuryFactory`, `FundFactory`, the token contracts, their tests and `foundry.toml` are
unchanged and stay as the fallback.

| File | What it is |
|---|---|
| `SharedFund.sol` | The fund: member capital and common pool, ownership units, proposals with a mandatory wait, veto, dissolve and claim |
| `SharedFundFactory.sol` | Deploys funds for one token. `createFund` and `FundCreated` have the same signatures as `TreasuryFactory` |
| `../../test/shared/*` | Tests for the two contracts |

ABI: after `pnpm test:contracts` or `node scripts/forge.mjs build`, in `contracts/out/SharedFund.sol/SharedFund.json`
and `contracts/out/SharedFundFactory.sol/SharedFundFactory.json`. S2/S3 should copy it into `packages/shared` the same
way the old ABI is copied.

## What was checked

- `node scripts/forge.mjs test`: **107 passed, 0 failed** (73 old + 34 new), about 3–5 s on a laptop.
- `pnpm lint:contracts` (forge fmt --check): passes.
- New tests cover:
  - worked examples V1–V6 and T-75/76/77, each run with 0 and with 6 decimals;
  - time boundaries T-66…T-69;
  - every constructor and proposal error;
  - the full lifecycle: anyone executes, the recipient executes, rejection, cancel, veto, retry after
    `InsufficientBalance`;
  - members: leave supersedes, remove pays out, threshold follows the member count, a late member cannot vote on an
    old proposal;
  - `required` fixed at creation, large spends, replace and the replaced member's own veto, set threshold and policy;
  - request proposals and evidence, dissolve then claim.
- Invariant test (24 runs × depth 24) for INV-20/21/40/41/42 and a fuzz test (64 runs) that a leaving member is never
  overpaid. Runs were kept low on purpose, for speed.

## Sizes (T-74)

| Contract | Runtime (B) | Init code (B) |
|---|---|---|
| CommunityFund (old, for reference) | 14,631 | 17,183 |
| SharedFund | 16,603 | 18,746 |
| SharedFundFactory | 20,196 | 20,366 |

The factory is 4,380 B under the 24,576 B limit, so nothing from the cut list in §T-74 was dropped.

## Gas (from `--gas-report` on the unit tests, median)

| Call | Median gas |
|---|---|
| `createFund` (3–5 members) | ~3.69 M |
| `contribute` | ~129 k |
| `donate` | ~46 k |
| `createProposal` | ~183 k |
| `vote` | ~66 k |
| `veto` | ~66 k |
| `execute` | ~87 k |
| `leave` | ~107 k |
| `claim` | ~68 k |

## Not done

- **Slither and Aderyn: not run.** The tools are not installed here and were skipped by agreement.
- Coverage (`forge coverage`): not run.
- Long invariant or fuzz campaigns: not run. Runs are deliberately small for the demo timeline.

## Notes for review

- `claim` also adds to `totalExitPaid`, so the INV-20 balance identity holds after dissolution. This matches 03 §7.4,
  which adds to `totalExitPaid` in both `leave` and `claim`.
- On `Dissolve`, `getProposal(id).amount` is overwritten with the common pool actually paid. This matches the
  `ProposalExecuted(id, sender, recipient, cp)` event.
- `execute` checks membership and threshold again before applying member and rule changes, so a change that is no
  longer valid reverts instead of applying. In practice the epoch check makes these unreachable.
