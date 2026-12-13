// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev Time boundaries T-66…T-69 (docs/plan-1112/03-contract.md §4.3, §11.4).
contract SharedFundTimeTest is SharedFundBase {
    SharedFund internal fund;

    function setUp() public override {
        super.setUp();
        fund = _make(_list(A, B, C), 2, _policy(0, 0, WAIT, 1));
        _contribute(fund, A, 1000);
    }

    /// T-66 (first two marks); see test_T66_votingDeadlineBoundaries for all three.
    function test_votingDeadline() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        uint64 deadline = fund.getProposal(id).deadline;
        vm.warp(deadline - 1);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Active));
        vm.warp(deadline);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Expired));
        vm.prank(B);
        vm.expectRevert(SharedFund.NotActive.selector);
        fund.vote(id, true);
    }

    /// T-67 (first two marks), T-34 (veto at `executableAt`), T-38 (`executableAt − 1`).
    function test_timelockBoundaryAndVetoWindow() public {
        uint256 id = _approved();
        uint64 at = fund.getProposal(id).executableAt;
        vm.warp(at - 1);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Timelocked));
        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(id);
        vm.warp(at);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Executable));
        vm.prank(C);
        vm.expectRevert(SharedFund.NotVetoable.selector);
        fund.veto(id);
    }

    /// T-67 (veto at `executableAt − 1`).
    function test_vetoAtLastSecondOfTimelock() public {
        uint256 id = _approved();
        vm.warp(fund.getProposal(id).executableAt - 1);
        vm.prank(C);
        fund.veto(id);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Vetoed));
    }

    /// T-68 (first two marks), INV-34.
    function test_executionDeadline() public {
        uint256 id = _approved();
        uint64 end = fund.getProposal(id).executionDeadline;
        assertEq(end, fund.getProposal(id).executableAt + 7 days);
        vm.warp(end);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Expired));
        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(id);
        vm.warp(end - 1);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Executable));
        fund.execute(id);
        assertEq(usd.balanceOf(payee), 1);
    }

    /// T-69.
    function test_cannotExecuteInSameBlockAsDecisiveVote() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _vote(fund, id, A, true);
        _vote(fund, id, B, true);
        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(id);
    }

    /// T-66: at `deadline − 1`, `deadline`, `deadline + 1` an unapproved proposal is `Active`, `Expired`, `Expired`.
    function test_T66_votingDeadlineBoundaries() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        uint64 deadline = fund.getProposal(id).deadline;
        assertEq(deadline, block.timestamp + VOTING);
        vm.warp(deadline - 1);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Active));
        vm.warp(deadline);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Expired));
        vm.warp(deadline + 1);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Expired));
    }

    /// T-67: at `executableAt − 1`, `executableAt`, `executableAt + 1` the state is `Timelocked`, `Executable`,
    /// `Executable`; a veto works only at the first mark. Three proposals approved in the same block share the marks.
    function test_T67_timelockBoundaries() public {
        uint256 first = _approved();
        uint256 second = _approved();
        uint256 third = _approved();
        uint64 at = fund.getProposal(first).executableAt;
        assertEq(at, fund.getProposal(first).approvedAt + WAIT);
        assertEq(fund.getProposal(third).executableAt, at);

        vm.warp(at - 1);
        assertEq(uint8(fund.state(second)), uint8(SharedFund.State.Timelocked));
        vm.prank(C);
        fund.veto(first);
        assertEq(uint8(fund.state(first)), uint8(SharedFund.State.Vetoed));

        vm.warp(at);
        assertEq(uint8(fund.state(second)), uint8(SharedFund.State.Executable));
        vm.prank(C);
        vm.expectRevert(SharedFund.NotVetoable.selector);
        fund.veto(second);

        vm.warp(at + 1);
        assertEq(uint8(fund.state(third)), uint8(SharedFund.State.Executable));
        vm.prank(C);
        vm.expectRevert(SharedFund.NotVetoable.selector);
        fund.veto(third);
    }

    /// T-68: at `executionDeadline − 1`, `executionDeadline`, `executionDeadline + 1` the state is `Executable`,
    /// `Expired`, `Expired`; execution works only at the first mark.
    function test_T68_executionDeadlineBoundaries() public {
        uint256 first = _approved();
        uint256 second = _approved();
        uint256 third = _approved();
        uint64 end = fund.getProposal(first).executionDeadline;
        assertEq(end, fund.getProposal(first).executableAt + 604_800);

        vm.warp(end - 1);
        assertEq(uint8(fund.state(first)), uint8(SharedFund.State.Executable));
        fund.execute(first);
        assertEq(usd.balanceOf(payee), 1);

        vm.warp(end);
        assertEq(uint8(fund.state(second)), uint8(SharedFund.State.Expired));
        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(second);

        vm.warp(end + 1);
        assertEq(uint8(fund.state(third)), uint8(SharedFund.State.Expired));
        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(third);
        assertEq(usd.balanceOf(payee), 1);
    }

    function _approved() internal returns (uint256 id) {
        id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _vote(fund, id, A, true);
        _vote(fund, id, B, true);
    }
}
