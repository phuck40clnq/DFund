// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev Cases of docs/plan-1112/03-contract.md §11.1–§11.2 (and unit rows of §10) whose expected event or number
///      SharedFund.t.sol does not check in full. One test per case id.
contract SharedFundFlowsTest is SharedFundBase {
    SharedFund internal fund;

    function setUp() public override {
        super.setUp();
        fund = _make(_list(A, B, C), 2, _simple());
    }

    /// T-39 / INV-05: a spend larger than the balance reverts and changes nothing; after a top-up the same proposal
    /// executes.
    function test_T39_insufficientBalanceChangesNothingThenRetries() public {
        _contribute(fund, A, 400);
        uint256 id = _ready(fund, SharedFund.Kind.Spend, payee, 500, _list(A, B));
        vm.prank(outsider);
        vm.expectRevert(SharedFund.InsufficientBalance.selector);
        fund.execute(id);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Executable));
        assertFalse(fund.getProposal(id).executed);
        assertEq(usd.balanceOf(address(fund)), 400);
        assertEq(fund.memberCapital(), 400);
        assertEq(fund.totalPaidOut(), 0);
        assertEq(usd.balanceOf(payee), 0);

        _donate(fund, outsider, 100);
        vm.prank(outsider);
        fund.execute(id);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Executed));
        assertEq(usd.balanceOf(payee), 500);
        assertEq(fund.totalPaidOut(), 500);
        // Common pool (100) first, then 400 of member capital (O15).
        assertEq(fund.memberCapital(), 0);
    }

    /// T-47: someone outside the fund executes after the wait; the event names them as executor.
    function test_T47_outsiderExecutesAndIsTheExecutor() public {
        _contribute(fund, A, 100);
        uint256 id = _ready(fund, SharedFund.Kind.Spend, payee, 100, _list(A, B));
        assertFalse(fund.isMember(outsider));
        vm.expectEmit(true, true, true, true, address(fund));
        emit SharedFund.ProposalExecuted(id, outsider, payee, 100);
        vm.prank(outsider);
        fund.execute(id);
        assertEq(usd.balanceOf(payee), 100);
        assertEq(fund.totalPaidOut(), 100);
    }

    /// T-50 / INV-46: the member being replaced vetoes alone while `Timelocked` (veto is off in this fund); the
    /// replacement never executes, even after the wait.
    function test_T50_vetoedReplacementNeverExecutes() public {
        (,,, uint32 vetoThreshold) = fund.policy();
        assertEq(vetoThreshold, 0);
        uint256 id = _propose(fund, A, SharedFund.Kind.ReplaceMember, C, uint160(D));
        _vote(fund, id, A, true);
        _vote(fund, id, B, true);
        vm.expectEmit(true, true, false, true, address(fund));
        emit SharedFund.VetoCast(id, C, 0);
        vm.expectEmit(true, false, false, false, address(fund));
        emit SharedFund.ProposalVetoed(id);
        vm.prank(C);
        fund.veto(id);
        assertTrue(fund.vetoed(id, C));
        assertTrue(fund.getProposal(id).isVetoed);
        // §7.6 step 3a: the owner's veto does not count as a normal veto.
        assertEq(fund.getProposal(id).vetoes, 0);
        vm.warp(fund.getProposal(id).executableAt);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Vetoed));
        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(id);
        assertTrue(fund.isMember(C));
        assertFalse(fund.isMember(D));
    }

    /// T-51 (events): replacing a wallet emits `MemberReplaced` and advances the epoch; `required = N − 1`.
    function test_T51_replaceEmitsAndAdvancesEpoch() public {
        uint256 id = _ready(fund, SharedFund.Kind.ReplaceMember, C, uint160(D), _list(A, B));
        assertEq(fund.requiredApprovals(id), 2);
        assertEq(fund.getProposal(id).executableAt, fund.getProposal(id).approvedAt + 3 days);
        vm.expectEmit(true, true, true, true, address(fund));
        emit SharedFund.ProposalExecuted(id, outsider, C, uint160(D));
        vm.expectEmit(true, true, false, false, address(fund));
        emit SharedFund.MemberReplaced(C, D);
        vm.expectEmit(false, false, false, true, address(fund));
        emit SharedFund.EpochAdvanced(1);
        vm.prank(outsider);
        fund.execute(id);
        assertEq(fund.memberCount(), 3);
    }

    /// T-51 (wallet with history): D contributed 40 and left; replacing C by D moves C's units and adds C's history
    /// to D's (SharedFund.sol:641 adds), so Σ contributedBy still equals totalContributed (INV-21).
    function test_T51_replaceIntoFormerMemberKeepsHistory() public {
        address[] memory four = new address[](4);
        (four[0], four[1], four[2], four[3]) = (A, B, C, D);
        SharedFund club = _make(four, 3, _simple());
        _contribute(club, D, 40);
        vm.prank(D);
        assertEq(club.leave(), 40);
        assertEq(club.contributedBy(D), 40);
        _contribute(club, C, 100);
        uint256 id = _ready(club, SharedFund.Kind.ReplaceMember, C, uint160(D), _list(A, B));
        club.execute(id);
        assertTrue(club.isMember(D));
        assertFalse(club.isMember(C));
        assertEq(club.sharesOf(D), 100e6);
        assertEq(club.sharesOf(C), 0);
        assertEq(club.contributedBy(D), 140);
        assertEq(club.contributedBy(C), 0);
        assertEq(club.totalContributed(), 140);
        assertEq(club.previewExit(D), 100);
    }

    /// T-54: `N = 3, M = 2` plus one member gives `M = 3`; `N = 5, M = 5` minus one gives `M = 4`; both emit
    /// `ThresholdChanged`.
    function test_T54_thresholdChangedFollowsMemberCount() public {
        uint256 id = _ready(fund, SharedFund.Kind.AddMember, D, 0, _list(A, B));
        vm.expectEmit(true, false, false, false, address(fund));
        emit SharedFund.MemberAdded(D);
        vm.expectEmit(false, false, false, true, address(fund));
        emit SharedFund.ThresholdChanged(3);
        vm.expectEmit(false, false, false, true, address(fund));
        emit SharedFund.EpochAdvanced(1);
        fund.execute(id);
        assertEq(fund.threshold(), 3);
        assertEq(fund.memberCount(), 4);

        SharedFund five = _make(_five(), 5, _simple());
        vm.expectEmit(false, false, false, true, address(five));
        emit SharedFund.ThresholdChanged(4);
        vm.prank(E);
        five.leave();
        assertEq(five.threshold(), 4);
    }

    /// T-49 / §7.6 step 8: `vetoRequired(N) = min(vetoThreshold, N)`. With N = 2 and vetoThreshold = 20, the second
    /// veto vetoes; the first does not.
    function test_T49_vetoRequiredIsCappedByMemberCount() public {
        SharedFund pair = _make(_list(A, B), 2, _policy(0, 0, WAIT, 20));
        _contribute(pair, A, 10);
        uint256 id = _propose(pair, A, SharedFund.Kind.Spend, payee, 1);
        _vote(pair, id, A, true);
        _vote(pair, id, B, true);
        vm.prank(A);
        pair.veto(id);
        assertEq(pair.getProposal(id).vetoes, 1);
        assertFalse(pair.getProposal(id).isVetoed);
        assertEq(uint8(pair.state(id)), uint8(SharedFund.State.Timelocked));
        vm.expectEmit(true, true, false, true, address(pair));
        emit SharedFund.VetoCast(id, B, 2);
        vm.expectEmit(true, false, false, false, address(pair));
        emit SharedFund.ProposalVetoed(id);
        vm.prank(B);
        pair.veto(id);
        assertEq(uint8(pair.state(id)), uint8(SharedFund.State.Vetoed));
    }

    /// T-49 / §7.6 step 8: the cap uses the current N. Five members with vetoThreshold = 4; two leave, so a new
    /// proposal needs min(4, 3) = 3 vetoes.
    function test_T49_vetoRequiredFollowsCurrentMemberCount() public {
        SharedFund five = _make(_five(), 3, _policy(0, 0, WAIT, 4));
        vm.prank(D);
        five.leave();
        vm.prank(E);
        five.leave();
        assertEq(five.memberCount(), 3);
        _contribute(five, A, 10);
        uint256 id = _propose(five, A, SharedFund.Kind.Spend, payee, 1);
        _vote(five, id, A, true);
        _vote(five, id, B, true);
        _vote(five, id, C, true);
        vm.prank(A);
        five.veto(id);
        vm.prank(B);
        five.veto(id);
        assertFalse(five.getProposal(id).isVetoed);
        vm.prank(C);
        five.veto(id);
        assertTrue(five.getProposal(id).isVetoed);
        assertEq(uint8(five.state(id)), uint8(SharedFund.State.Vetoed));
    }

    /// INV-08: the access matrix. Members only: contribute, propose, vote, veto, leave, claim, attach evidence;
    /// proposer only: cancel; anyone: donate and execute.
    function test_INV08_accessMatrix() public {
        SharedFund guarded = _make(_five(), 3, _policy(0, 0, WAIT, 2));
        _contribute(guarded, A, 100);
        uint256 id = _propose(guarded, A, SharedFund.Kind.Spend, payee, 10);
        _wallet(guarded, outsider, 10);
        vm.startPrank(outsider);
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.contribute(10);
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.createProposal(SharedFund.Kind.Spend, payee, 1, "x");
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.createRequestProposal(payee, 1, "x", keccak256("request"));
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.vote(id, true);
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.veto(id);
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.leave();
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.attachEvidence(id, keccak256("receipt"), "Receipt");
        vm.expectRevert(SharedFund.NotProposer.selector);
        guarded.cancel(id);
        guarded.donate(10);
        vm.stopPrank();
        vm.prank(B);
        vm.expectRevert(SharedFund.NotProposer.selector);
        guarded.cancel(id);
        _vote(guarded, id, A, true);
        _vote(guarded, id, B, true);
        _vote(guarded, id, C, true);
        vm.warp(guarded.getProposal(id).executableAt);
        vm.prank(outsider);
        guarded.execute(id);
        assertEq(usd.balanceOf(payee), 10);
    }
}
