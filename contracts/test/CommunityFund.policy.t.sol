// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TestUSD} from "../src/TestUSD.sol";
import {FundFactory} from "../src/FundFactory.sol";
import {CommunityFund} from "../src/CommunityFund.sol";

/// @dev Five members, 3-of-5 normally. A payout above 30% of the balance (and every rule change) needs 4-of-5.
///      Approved proposals wait one day in a queue, during which two members can veto.
contract CommunityFundPolicyTest is Test {
    TestUSD internal token;
    FundFactory internal factory;
    CommunityFund internal fund;
    address[] internal who;
    address internal recipient;
    address internal outsider;

    function setUp() public {
        token = new TestUSD();
        factory = new FundFactory(IERC20(address(token)));
        recipient = makeAddr("recipient");
        outsider = makeAddr("outsider");
        for (uint256 i; i < 5; ++i) {
            who.push(makeAddr(string.concat("member", vm.toString(i))));
        }
        vm.prank(who[0]);
        fund = CommunityFund(factory.createFund("Policy", who, 3, 7 days, CommunityFund.Policy(3000, 4, 1 days, 2)));
        _contribute(who[0], 100e6);
    }

    function test_PolicyIsStoredAndPackedForProposals() public view {
        (uint32 bps, uint32 strict, uint32 delay, uint32 vetoes) = fund.policy();
        assertEq(bps, 3000);
        assertEq(strict, 4);
        assertEq(delay, 1 days);
        assertEq(vetoes, 2);
        uint256 packed = fund.packPolicy(CommunityFund.Policy(3000, 4, 1 days, 2));
        assertEq(uint32(packed), 3000);
        assertEq(uint32(packed >> 32), 4);
        assertEq(uint32(packed >> 64), 1 days);
        assertEq(uint32(packed >> 96), 2);
    }

    function test_SmallSpendNeedsThresholdThenQueueThenWait() public {
        uint256 id = _spend(who[1], 30e6);
        assertEq(fund.requiredApprovals(id), 3);
        _approve(id, 3);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Approved));

        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.MustQueueFirst.selector);
        fund.execute(id);

        vm.prank(who[0]);
        fund.queue(id);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Queued));
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.TimelockActive.selector);
        fund.execute(id);

        vm.warp(block.timestamp + 1 days);
        vm.prank(who[0]);
        fund.execute(id);
        assertEq(token.balanceOf(recipient), 30e6);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Executed));
    }

    function test_LargeSpendNeedsTheStricterThreshold() public {
        uint256 id = _spend(who[1], 31e6);
        assertEq(fund.requiredApprovals(id), 4);
        _approve(id, 3);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Active));
        vm.prank(who[3]);
        fund.vote(id, true);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Approved));
    }

    function test_LargeSpendIsRejectedWhenTheStricterThresholdIsOutOfReach() public {
        uint256 id = _spend(who[1], 50e6);
        vm.prank(who[0]);
        fund.vote(id, false);
        vm.prank(who[1]);
        fund.vote(id, false);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Rejected));
    }

    function test_SpendBecomesLargeWhenTheBalanceShrinks() public {
        uint256 first = _spend(who[1], 60e6);
        uint256 second = _spend(who[1], 25e6);
        assertEq(fund.requiredApprovals(second), 3);
        _approve(first, 4);
        vm.prank(who[0]);
        fund.queue(first);
        vm.warp(block.timestamp + 1 days);
        vm.prank(who[0]);
        fund.execute(first);
        // 40 left: 25 is now 62% of the balance, so the stricter tier applies.
        assertEq(fund.requiredApprovals(second), 4);
    }

    function test_RuleChangesAlwaysNeedTheStricterThreshold() public {
        vm.prank(who[0]);
        uint256 id = fund.createProposal(CommunityFund.Kind.AddMember, outsider, 0, "Invite");
        assertEq(fund.requiredApprovals(id), 4);
    }

    function test_VetoBlocksAQueuedProposal() public {
        uint256 id = _queuedSpend(10e6);
        vm.prank(who[4]);
        fund.veto(id);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Queued));
        vm.prank(who[4]);
        vm.expectRevert(CommunityFund.AlreadyVoted.selector);
        fund.veto(id);
        // An approver may change their mind during the wait.
        vm.prank(who[0]);
        fund.veto(id);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Vetoed));
        vm.warp(block.timestamp + 2 days);
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.execute(id);
        assertEq(token.balanceOf(recipient), 0);
    }

    function test_VetoOnlyDuringTheWaitingWindow() public {
        uint256 id = _queuedSpend(10e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(who[4]);
        vm.expectRevert(CommunityFund.VetoWindowClosed.selector);
        fund.veto(id);

        uint256 open = _spend(who[1], 10e6);
        vm.prank(who[4]);
        vm.expectRevert(CommunityFund.NotQueued.selector);
        fund.veto(open);
        vm.prank(outsider);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.veto(id);
    }

    function test_QueueNeedsApprovalAndAnApprover() public {
        uint256 id = _spend(who[1], 10e6);
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.queue(id);
        _approve(id, 3);
        vm.prank(who[4]);
        vm.expectRevert(CommunityFund.NotApprover.selector);
        fund.queue(id);
        vm.prank(who[0]);
        fund.queue(id);
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.queue(id);
    }

    function test_ProposerCanCancelUntilExecuted() public {
        uint256 id = _spend(who[1], 10e6);
        vm.prank(who[2]);
        vm.expectRevert(CommunityFund.NotProposer.selector);
        fund.cancel(id);
        vm.prank(who[1]);
        fund.cancel(id);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Cancelled));
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.NotActive.selector);
        fund.vote(id, true);
        vm.prank(who[1]);
        vm.expectRevert(CommunityFund.NotActive.selector);
        fund.cancel(id);
    }

    function test_ProposerCanCancelAQueuedProposal() public {
        uint256 id = _queuedSpend(10e6);
        vm.prank(who[1]);
        fund.cancel(id);
        vm.warp(block.timestamp + 2 days);
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.execute(id);
    }

    function test_CannotCancelAnExecutedProposal() public {
        uint256 id = _queuedSpend(10e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(who[0]);
        fund.execute(id);
        vm.prank(who[1]);
        vm.expectRevert(CommunityFund.NotActive.selector);
        fund.cancel(id);
    }

    function test_LeavingDuringTheWaitCancelsTheProposalAndPaysOut() public {
        uint256 id = _queuedSpend(10e6);
        vm.prank(who[0]);
        fund.leave();
        assertEq(token.balanceOf(who[0]), 100e6);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Superseded));
    }

    function test_PolicyChangeByVoteSupersedesOpenProposals() public {
        uint256 open = _spend(who[1], 10e6);
        uint256 packed = fund.packPolicy(CommunityFund.Policy(5000, 5, 2 days, 3));
        vm.prank(who[0]);
        uint256 id = fund.createProposal(CommunityFund.Kind.SetPolicy, address(0), packed, "Stricter rules");
        _approve(id, 4);
        vm.prank(who[0]);
        fund.queue(id);
        vm.warp(block.timestamp + 1 days);
        vm.prank(who[0]);
        fund.execute(id);
        (uint32 bps, uint32 strict, uint32 delay, uint32 vetoes) = fund.policy();
        assertEq(bps, 5000);
        assertEq(strict, 5);
        assertEq(delay, 2 days);
        assertEq(vetoes, 3);
        assertEq(fund.epoch(), 1);
        assertEq(uint8(fund.state(open)), uint8(CommunityFund.State.Superseded));
    }

    function test_InvalidPoliciesAreRejected() public {
        vm.startPrank(who[0]);
        _expectInvalidPolicy(CommunityFund.Policy(10_001, 4, 1 days, 2));
        _expectInvalidPolicy(CommunityFund.Policy(3000, 0, 1 days, 2));
        _expectInvalidPolicy(CommunityFund.Policy(0, 4, 1 days, 2));
        _expectInvalidPolicy(CommunityFund.Policy(3000, 21, 1 days, 2));
        _expectInvalidPolicy(CommunityFund.Policy(3000, 4, 30 seconds, 2));
        _expectInvalidPolicy(CommunityFund.Policy(3000, 4, 15 days, 2));
        _expectInvalidPolicy(CommunityFund.Policy(3000, 4, 0, 2));
        _expectInvalidPolicy(CommunityFund.Policy(3000, 4, 1 days, 21));
        // Unchanged policy is a no-op and is refused.
        _expectInvalidPolicy(CommunityFund.Policy(3000, 4, 1 days, 2));
        vm.expectRevert(CommunityFund.InvalidPolicy.selector);
        fund.createProposal(CommunityFund.Kind.SetPolicy, address(0), uint256(1) << 128, "Extra bits");
        vm.stopPrank();
    }

    function test_FactoryRejectsInvalidPolicy() public {
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.InvalidPolicy.selector);
        factory.createFund("Bad", who, 3, 7 days, CommunityFund.Policy(3000, 4, 0, 1));
    }

    function test_TimelockWithoutVetoOrTiersStillWorks() public {
        vm.prank(who[0]);
        CommunityFund plain =
            CommunityFund(factory.createFund("Plain", who, 3, 7 days, CommunityFund.Policy(0, 0, 1 hours, 0)));
        _contributeTo(plain, who[0], 10e6);
        vm.prank(who[1]);
        uint256 id = plain.createProposal(CommunityFund.Kind.Spend, recipient, 10e6, "All of it");
        for (uint256 i; i < 3; ++i) {
            vm.prank(who[i]);
            plain.vote(id, true);
        }
        vm.prank(who[0]);
        plain.queue(id);
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.VetoDisabled.selector);
        plain.veto(id);
        vm.warp(block.timestamp + 1 hours);
        vm.prank(who[0]);
        plain.execute(id);
        assertEq(token.balanceOf(recipient), 10e6);
    }

    function test_QueueIsUnavailableWithoutATimelock() public {
        vm.prank(who[0]);
        CommunityFund plain =
            CommunityFund(factory.createFund("Plain", who, 3, 7 days, CommunityFund.Policy(0, 0, 0, 0)));
        vm.prank(who[1]);
        uint256 id = plain.createProposal(CommunityFund.Kind.Spend, recipient, 1e6, "Pay");
        for (uint256 i; i < 3; ++i) {
            vm.prank(who[i]);
            plain.vote(id, true);
        }
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.TimelockDisabled.selector);
        plain.queue(id);
    }

    function testFuzz_NothingExecutesBeforeTheTimelockEnds(uint32 elapsed) public {
        uint256 id = _queuedSpend(10e6);
        uint256 wait = bound(uint256(elapsed), 0, 1 days - 1);
        vm.warp(block.timestamp + wait);
        vm.prank(who[0]);
        vm.expectRevert(CommunityFund.TimelockActive.selector);
        fund.execute(id);
        assertEq(token.balanceOf(recipient), 0);
    }

    function testFuzz_RequiredApprovalsStayBetweenThresholdAndMembers(uint96 amount, uint96 balanceTop) public {
        uint256 value = bound(uint256(amount), 1, 1_000e6);
        _contribute(who[1], bound(uint256(balanceTop), 0, 1_000e6));
        uint256 id = _spend(who[1], value);
        uint256 required = fund.requiredApprovals(id);
        assertGe(required, fund.threshold());
        assertLe(required, fund.members().length);
    }

    function _expectInvalidPolicy(CommunityFund.Policy memory candidate) internal {
        uint256 packed = fund.packPolicy(candidate);
        vm.expectRevert(CommunityFund.InvalidPolicy.selector);
        fund.createProposal(CommunityFund.Kind.SetPolicy, address(0), packed, "Bad policy");
    }

    function _contribute(address member, uint256 amount) internal {
        _contributeTo(fund, member, amount);
    }

    function _contributeTo(CommunityFund target, address member, uint256 amount) internal {
        if (amount == 0) return;
        token.mint(member, amount);
        vm.startPrank(member);
        token.approve(address(target), amount);
        target.contribute(amount);
        vm.stopPrank();
    }

    function _spend(address proposer, uint256 amount) internal returns (uint256 id) {
        vm.prank(proposer);
        id = fund.createProposal(CommunityFund.Kind.Spend, recipient, amount, "Pay for trip");
    }

    function _approve(uint256 id, uint256 count) internal {
        for (uint256 i; i < count; ++i) {
            vm.prank(who[i]);
            fund.vote(id, true);
        }
    }

    function _queuedSpend(uint256 amount) internal returns (uint256 id) {
        id = _spend(who[1], amount);
        _approve(id, 3);
        vm.prank(who[0]);
        fund.queue(id);
    }
}
