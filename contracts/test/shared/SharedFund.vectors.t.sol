// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev Worked examples from docs/plan-1112/03-contract.md §5.2 and 02-rules.md §10, each run with 0 and with
///      6 decimals (`u` = 1 or 1e6).
contract SharedFundVectorsTest is SharedFundBase {
    /// T-60, T-61, T-62, T-63, T-64, T-65, T-75, T-76, T-77 with 0 decimals.
    function test_vectors_noDecimals() public {
        _all(1);
    }

    /// T-60, T-61, T-62, T-63, T-64, T-65, T-75, T-76, T-77 with 6 decimals.
    function test_vectors_sixDecimals() public {
        _all(1e6);
    }

    function _all(uint256 u) internal {
        _v1(u);
        _v2(u);
        _v3(u);
        _v4(u);
        _v5(u);
        _v6(u);
        _t75(u);
        _t76(u);
        _t77(u);
    }

    function _spend(SharedFund fund, uint256 amount, address[] memory voters) internal {
        _pass(fund, SharedFund.Kind.Spend, payee, amount, voters);
    }

    /// T-60 (V1): the old contract paid B 55 here; the right answer is 10.
    function _v1(uint256 u) internal {
        SharedFund fund = _make(_list(A, B, C), 2, _simple());
        _contribute(fund, A, 100 * u);
        _contribute(fund, B, 100 * u);
        _contribute(fund, C, 100 * u);
        _spend(fund, 270 * u, _list(A, B));
        _contribute(fund, A, 300 * u);
        assertEq(fund.sharesOf(A), 3100e6 * u, "V1 units of A");
        vm.prank(B);
        assertEq(fund.leave(), 10 * u, "V1 payout of B");
        assertEq(fund.memberCapital(), 320 * u);
    }

    /// T-61 (V2): donations stay when a member leaves, and are spent first.
    function _v2(uint256 u) internal {
        SharedFund fund = _make(_list(A, B, C), 2, _simple());
        _contribute(fund, A, 50 * u);
        _contribute(fund, B, 50 * u);
        _donate(fund, outsider, 900 * u);
        vm.prank(A);
        assertEq(fund.leave(), 50 * u, "V2 payout of A");
        _spend(fund, 475 * u, _list(B, C));
        assertEq(fund.memberCapital(), 50 * u, "V2 member capital");
        assertEq(fund.commonPool(), 425 * u, "V2 common pool");
    }

    /// T-62 (V3): once member capital is spent, the next contribution resets the old units.
    function _v3(uint256 u) internal {
        SharedFund fund = _make(_list(A, B, C), 2, _simple());
        _contribute(fund, A, 100 * u);
        _spend(fund, 100 * u, _list(A, B));
        assertEq(fund.memberCapital(), 0);
        _wallet(fund, B, 50 * u);
        vm.expectEmit(false, false, false, true, address(fund));
        emit SharedFund.SharesReset(100 * u * 1e6, 0);
        vm.prank(B);
        fund.contribute(50 * u);
        assertEq(fund.sharesOf(B), 50 * u * 1e6, "V3 units of B");
        vm.prank(A);
        assertEq(fund.leave(), 0, "V3 payout of A");
    }

    /// T-63 (V4): no donations, spending is split by ownership: 400/400/200 minus 900 leaves 40/40/20.
    function _v4(uint256 u) internal {
        SharedFund fund = _make(_list(A, B, C), 2, _simple());
        _contribute(fund, A, 400 * u);
        _contribute(fund, B, 400 * u);
        _contribute(fund, C, 200 * u);
        _spend(fund, 900 * u, _list(A, B));
        assertEq(fund.previewExit(A), 40 * u, "V4 A");
        assertEq(fund.previewExit(B), 40 * u, "V4 B");
        assertEq(fund.previewExit(C), 20 * u, "V4 C");
    }

    /// T-64 (V5): a club funded only by donations; a removed approver receives nothing.
    function _v5(uint256 u) internal {
        SharedFund fund = _make(_list(A, B, C), 2, _simple());
        for (uint256 i; i < 40; ++i) {
            _donate(fund, address(uint160(5000 + i)), 250 * u);
        }
        _spend(fund, 3000 * u, _list(A, B));
        assertEq(fund.commonPool(), 7000 * u, "V5 common pool");
        _pass(fund, SharedFund.Kind.RemoveMember, C, 0, _list(A, B));
        assertEq(usd.balanceOf(C), 0, "V5 removed approver");
    }

    /// T-65 (V6): dissolve with both pockets: X gets the pool, A then B claim 30 and 10.
    function _v6(uint256 u) internal {
        SharedFund fund = _make(_list(A, B), 2, _simple());
        _contribute(fund, A, 75 * u);
        _contribute(fund, B, 25 * u);
        _spend(fund, 60 * u, _list(A, B));
        _donate(fund, outsider, 60 * u);
        assertEq(fund.memberCapital(), 40 * u);
        address x = makeAddr("X");
        _pass(fund, SharedFund.Kind.Dissolve, x, 0, _list(A, B));
        assertEq(usd.balanceOf(x), 60 * u, "V6 pool recipient");
        vm.prank(A);
        assertEq(fund.claim(), 30 * u, "V6 A");
        vm.prank(B);
        assertEq(fund.claim(), 10 * u, "V6 B");
    }

    /// T-75 / QD1: 400/400/200, an outsider donates 500, spend 900, then C leaves with 120.
    function _t75(uint256 u) internal {
        SharedFund fund = _make(_list(A, B, C), 2, _simple());
        _contribute(fund, A, 400 * u);
        _contribute(fund, B, 400 * u);
        _contribute(fund, C, 200 * u);
        _donate(fund, outsider, 500 * u);
        _spend(fund, 900 * u, _list(A, B));
        assertEq(fund.memberCapital(), 600 * u, "T-75 member capital");
        assertEq(fund.commonPool(), 0, "T-75 common pool");
        assertEq(fund.previewExit(A), 240 * u);
        assertEq(fund.previewExit(B), 240 * u);
        assertEq(fund.previewExit(C), 120 * u);
        vm.prank(C);
        assertEq(fund.leave(), 120 * u, "T-75 C leaves");
        assertEq(fund.memberCapital(), 480 * u);
        assertEq(fund.commonPool(), 0, "T-75 common pool after C leaves");
    }

    /// T-76: a club board of five each gives 100; donations of 9,500 cover a 5,000 spend entirely.
    function _t76(uint256 u) internal {
        SharedFund fund = _make(_five(), 3, _simple());
        address[] memory board = _five();
        for (uint256 i; i < 5; ++i) {
            _contribute(fund, board[i], 100 * u);
        }
        _donate(fund, outsider, 9500 * u);
        _spend(fund, 5000 * u, _list(A, B, C));
        assertEq(fund.memberCapital(), 500 * u, "T-76 member capital");
        assertEq(fund.commonPool(), 4500 * u, "T-76 common pool");
        for (uint256 i; i < 5; ++i) {
            assertEq(fund.previewExit(board[i]), 100 * u, "T-76 preview exit");
        }
    }

    /// T-77: friends each give 100, D treats the group to a 300 meal; nobody loses their contribution.
    function _t77(uint256 u) internal {
        SharedFund fund = _make(_list(A, B, C), 2, _simple());
        _contribute(fund, A, 100 * u);
        _contribute(fund, B, 100 * u);
        _contribute(fund, C, 100 * u);
        _donate(fund, D, 300 * u);
        _spend(fund, 300 * u, _list(A, B));
        assertEq(fund.memberCapital(), 300 * u, "T-77 member capital");
        assertEq(fund.commonPool(), 0, "T-77 common pool");
        assertEq(fund.previewExit(A), 100 * u, "T-77 A");
        assertEq(fund.previewExit(B), 100 * u, "T-77 B");
        assertEq(fund.previewExit(C), 100 * u, "T-77 C");
    }
}
