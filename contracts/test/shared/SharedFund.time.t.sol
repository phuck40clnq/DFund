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

    function test_vetoAtLastSecondOfTimelock() public {
        uint256 id = _approved();
        vm.warp(fund.getProposal(id).executableAt - 1);
        vm.prank(C);
        fund.veto(id);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Vetoed));
    }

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

    function test_cannotExecuteInSameBlockAsDecisiveVote() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _vote(fund, id, A, true);
        _vote(fund, id, B, true);
        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(id);
    }

    function _approved() internal returns (uint256 id) {
        id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _vote(fund, id, A, true);
        _vote(fund, id, B, true);
    }
}
