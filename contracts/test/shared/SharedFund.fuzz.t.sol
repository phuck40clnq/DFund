// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev Fuzz tests T-11 and T-71 of docs/plan-1112/03-contract.md §11, and INV-47. Amounts span 1 … 10^12 × 10^6
///      base units (03 §11.5, T-71), the same range for T-11.
contract SharedFundFuzzTest is SharedFundBase {
    uint256 internal constant MAX_AMOUNT = 1e18;

    SharedFund internal fund;

    function setUp() public override {
        super.setUp();
        fund = _make(_five(), 3, _simple());
    }

    // ------------------------------------------------------------ helpers

    /// @dev Contributes and checks that at least one unit is minted, exactly as previewed (T-11).
    function _contributeChecked(SharedFund target, address who, uint256 amount) internal returns (uint256 shares) {
        uint256 preview = target.previewContribute(amount);
        _wallet(target, who, amount);
        vm.prank(who);
        shares = target.contribute(amount);
        assertGe(shares, 1, "T-11: no unit minted");
        assertEq(shares, preview, "T-11: preview");
        assertLe(target.memberCapital(), usd.balanceOf(address(target)), "INV-41");
    }

    /// @dev A spend voted by the first `required` current members, executed after the wait.
    function _spendVoted(SharedFund target, uint256 amount) internal {
        address[] memory current = target.members();
        vm.prank(current[0]);
        uint256 id = target.createProposal(SharedFund.Kind.Spend, payee, amount, "spend");
        uint256 needed = target.requiredApprovals(id);
        for (uint256 i; i < needed; ++i) {
            _vote(target, id, current[i], true);
        }
        vm.warp(target.getProposal(id).executableAt);
        target.execute(id);
    }

    struct Snapshot {
        uint256 capital;
        uint256 supply;
        uint256 pool;
        uint256[5] exits;
    }

    function _snapshot(SharedFund target) internal view returns (Snapshot memory s) {
        s.capital = target.memberCapital();
        s.supply = target.totalShares();
        s.pool = target.commonPool();
        address[] memory founders = _five();
        for (uint256 i; i < 5; ++i) {
            s.exits[i] = target.previewExit(founders[i]);
        }
    }

    /// @dev Value per unit (`MC / S`) and every other member's exit value did not fall.
    function _assertOthersKeepValue(SharedFund target, Snapshot memory before, address actor, string memory label)
        internal
        view
    {
        uint256 capital = target.memberCapital();
        uint256 supply = target.totalShares();
        if (supply != 0 && before.supply != 0) {
            assertGe(capital * before.supply, before.capital * supply, string.concat(label, ": value per unit"));
        }
        address[] memory founders = _five();
        for (uint256 i; i < 5; ++i) {
            if (founders[i] == actor || !target.isMember(founders[i])) continue;
            assertGe(target.previewExit(founders[i]), before.exits[i], string.concat(label, ": member value"));
        }
    }

    /// @dev INV-37 for one exit: `payout ≤ k·MC/S` before the exit, others keep their value; INV-45: the common pool
    ///      does not shrink; INV-41.
    function _assertFairExit(SharedFund target, Snapshot memory before, address leaver, uint256 units, uint256 paid)
        internal
        view
    {
        assertLe(paid * before.supply, units * before.capital, "INV-37: overpaid");
        assertGe(target.commonPool(), before.pool, "INV-45");
        assertLe(target.memberCapital(), usd.balanceOf(address(target)), "INV-41");
        _assertOthersKeepValue(target, before, leaver, "INV-37");
    }

    // ------------------------------------------------------------ T-11

    /// T-11: after a random history of contributions, spends and exits, every contribution `x ≥ 1` mints at least
    /// one unit (never `ZeroShares()`), including a final contribution of 1 base unit.
    /// forge-config: default.fuzz.runs = 256
    function testFuzz_T11_contributeAlwaysMintsUnits(uint256[6] memory amounts, uint256 plan, uint256 last) public {
        address[] memory founders = _five();
        _contributeChecked(fund, A, bound(amounts[0], 1, MAX_AMOUNT));
        for (uint256 i = 1; i < 6; ++i) {
            uint256 step = (plan >> (i * 4)) % 4;
            uint256 amount = bound(amounts[i], 1, MAX_AMOUNT);
            if (step < 2) {
                address[] memory current = fund.members();
                _contributeChecked(fund, current[(plan >> (i * 8 + 40)) % current.length], amount);
            } else if (step == 2) {
                uint256 balance = usd.balanceOf(address(fund));
                if (balance != 0) _spendVoted(fund, bound(amount, 1, balance));
            } else {
                address leaver = founders[1 + i % 4];
                if (fund.isMember(leaver) && fund.memberCount() > 3) {
                    vm.prank(leaver);
                    fund.leave();
                }
            }
        }
        _contributeChecked(fund, A, bound(last, 1, MAX_AMOUNT));
        _contributeChecked(fund, A, 1);
    }

    // ------------------------------------------------------------ T-71

    /// T-71: contributions, a donation, a spend, a later contribution, a leave and a removal, with fuzzed amounts.
    /// INV-38 after the later contribution (when it does not reset), INV-37 and INV-45 on both exits, INV-41 at every
    /// step, INV-39 on the spend.
    /// forge-config: default.fuzz.runs = 256
    function testFuzz_T71_contributeSpendLeaveRemove(
        uint256[4] memory contributions,
        uint256 donated,
        uint256 spent,
        uint256 later
    ) public {
        address[] memory founders = _five();
        for (uint256 i; i < 4; ++i) {
            _contributeChecked(fund, founders[i], bound(contributions[i], 1, MAX_AMOUNT));
        }
        donated = bound(donated, 0, MAX_AMOUNT);
        if (donated != 0) _donate(fund, outsider, donated);

        uint256 balance = usd.balanceOf(address(fund));
        spent = bound(spent, 1, balance);
        Snapshot memory beforeSpend = _snapshot(fund);
        _spendVoted(fund, spent);
        uint256 drop = spent > beforeSpend.pool ? spent - beforeSpend.pool : 0;
        assertEq(fund.memberCapital(), beforeSpend.capital - drop, "INV-39");
        assertLe(fund.memberCapital(), usd.balanceOf(address(fund)), "INV-41");

        Snapshot memory beforeLater = _snapshot(fund);
        bool resets = beforeLater.capital == 0 || beforeLater.supply > beforeLater.capital * 1e12;
        _contributeChecked(fund, E, bound(later, 1, MAX_AMOUNT));
        if (!resets) _assertOthersKeepValue(fund, beforeLater, E, "INV-38");

        Snapshot memory beforeLeave = _snapshot(fund);
        uint256 units = fund.sharesOf(B);
        vm.prank(B);
        uint256 paid = fund.leave();
        assertEq(paid, beforeLeave.exits[1], "leave pays previewExit");
        _assertFairExit(fund, beforeLeave, B, units, paid);

        Snapshot memory beforeRemove = _snapshot(fund);
        units = fund.sharesOf(C);
        uint256 wallet = usd.balanceOf(C);
        _pass(fund, SharedFund.Kind.RemoveMember, C, 0, _list(A, D, E));
        paid = usd.balanceOf(C) - wallet;
        assertEq(paid, beforeRemove.exits[2], "removal pays previewExit");
        _assertFairExit(fund, beforeRemove, C, units, paid);
    }

    /// INV-37, INV-41 under fuzzed amounts (T-71): a leaving member never gets more than their exact share.
    /// (Moved unchanged from SharedFund.invariant.t.sol.)
    /// forge-config: default.fuzz.runs = 64
    function testFuzz_exitNeverOverpays(uint96 a, uint96 b, uint96 spent, uint96 donated) public {
        uint256 first = bound(a, 1, 1e18);
        uint256 second = bound(b, 1, 1e18);
        _contribute(fund, A, first);
        _contribute(fund, B, second);
        _donate(fund, outsider, bound(donated, 0, 1e18) + 1);
        uint256 balance = usd.balanceOf(address(fund));
        _pass(fund, SharedFund.Kind.Spend, payee, bound(spent, 1, balance), _list(A, B, C));
        uint256 capital = fund.memberCapital();
        uint256 units = fund.sharesOf(B);
        uint256 supply = fund.totalShares();
        vm.prank(B);
        uint256 paid = fund.leave();
        assertLe(paid, units * capital / supply);
        assertLe(fund.memberCapital(), usd.balanceOf(address(fund)));
        // A now holds every unit, so A takes exactly what is left of member capital.
        uint256 rest = fund.memberCapital();
        assertEq(rest, capital - paid);
        vm.prank(A);
        assertEq(fund.leave(), rest);
    }

    // ------------------------------------------------------------ INV-47

    /// INV-47: `required` equals the §7.5 formula for the N, M, policy and balance at creation, for a spend, a rule
    /// change and a replacement. Also INV-13 for proposals: a majority, at most N.
    /// forge-config: default.fuzz.runs = 256
    function testFuzz_INV47_requiredMatchesFormula(
        uint256 n,
        uint256 m,
        uint256 bps,
        uint256 large,
        uint256 balance,
        uint256 value
    ) public {
        Rules memory r;
        r.n = bound(n, 3, 20);
        r.m = bound(m, r.n / 2 + 1, r.n);
        r.bps = bound(bps, 0, 10_000);
        r.large = r.bps == 0 ? 0 : bound(large, 1, 20);
        r.balance = bound(balance, 0, MAX_AMOUNT);
        uint256 capped = r.large < r.n ? r.large : r.n;
        r.largeRequired = r.m > capped ? r.m : capped;
        SharedFund target = _fundWith(r);

        value = bound(value, 1, 2 * MAX_AMOUNT);
        uint256 spend = _propose(target, A, SharedFund.Kind.Spend, payee, value);
        uint256 expected = r.bps != 0 && value * 10_000 > r.balance * r.bps ? r.largeRequired : r.m;
        assertEq(target.requiredApprovals(spend), expected, "INV-47: spend");

        uint256 next = r.m == r.n ? r.n / 2 + 1 : r.m + 1;
        uint256 rule = _propose(target, A, SharedFund.Kind.SetThreshold, address(0), next);
        assertEq(target.requiredApprovals(rule), r.bps == 0 ? r.m : r.largeRequired, "INV-47: rule change");

        uint256 replace = _propose(target, A, SharedFund.Kind.ReplaceMember, target.members()[1], uint160(outsider));
        assertEq(target.requiredApprovals(replace), r.n - 1, "INV-47: replacement");

        for (uint256 id; id < 3; ++id) {
            assertGe(target.requiredApprovals(id), r.n / 2 + 1, "INV-13: majority");
            assertLe(target.requiredApprovals(id), r.n, "INV-13: at most N");
        }
    }

    struct Rules {
        uint256 n;
        uint256 m;
        uint256 bps;
        uint256 large;
        uint256 balance;
        uint256 largeRequired;
    }

    function _fundWith(Rules memory r) internal returns (SharedFund target) {
        address[] memory list = new address[](r.n);
        list[0] = A;
        for (uint256 i = 1; i < r.n; ++i) {
            list[i] = address(uint160(0x3000 + i));
        }
        target = _make(list, r.m, _policy(uint32(r.bps), uint32(r.large), WAIT, 0));
        if (r.balance != 0) _contribute(target, A, r.balance);
    }
}
