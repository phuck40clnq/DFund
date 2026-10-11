// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TestUSD} from "../src/TestUSD.sol";
import {FundFactory} from "../src/FundFactory.sol";
import {CommunityFund} from "../src/CommunityFund.sol";

contract CommunityFundTest is Test {
    TestUSD internal token;
    FundFactory internal factory;
    CommunityFund internal fund;
    address internal alice;
    address internal bob;
    address internal carol;
    address internal outsider;
    address internal recipient;

    function setUp() public {
        token = new TestUSD();
        factory = new FundFactory(IERC20(address(token)));
        alice = makeAddr("alice");
        bob = makeAddr("bob");
        carol = makeAddr("carol");
        outsider = makeAddr("outsider");
        recipient = makeAddr("recipient");
        address[] memory initialMembers = new address[](3);
        initialMembers[0] = alice;
        initialMembers[1] = bob;
        initialMembers[2] = carol;
        vm.prank(alice);
        fund = CommunityFund(factory.createFund("Trip", initialMembers, 2, 7 days, CommunityFund.Policy(0, 0, 0, 0)));
        token.mint(alice, 100e6);
        vm.startPrank(alice);
        token.approve(address(fund), 100e6);
        fund.contribute(100e6);
        vm.stopPrank();
    }

    function test_FactoryAndContribution() public view {
        assertEq(factory.fundCount(), 1);
        assertEq(factory.fundAt(0), address(fund));
        assertEq(fund.threshold(), 2);
        assertEq(fund.members().length, 3);
        assertEq(fund.contributions(alice), 100e6);
        assertEq(token.balanceOf(address(fund)), 100e6);
    }

    function test_ApproveAndExecuteExactlyOnce() public {
        uint256 id = _propose(40e6);
        vm.prank(alice);
        fund.vote(id, true);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Active));
        vm.prank(carol);
        fund.vote(id, true);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Approved));
        vm.prank(carol);
        fund.execute(id);
        assertEq(token.balanceOf(recipient), 40e6);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Executed));
        vm.prank(carol);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.execute(id);
    }

    function test_OnlyApproversCanExecute() public {
        uint256 id = _propose(40e6);
        vm.prank(alice);
        fund.vote(id, true);
        vm.prank(bob);
        fund.vote(id, true);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Approved));
        vm.prank(carol);
        vm.expectRevert(CommunityFund.NotApprover.selector);
        fund.execute(id);
        vm.prank(alice);
        fund.execute(id);
        assertEq(token.balanceOf(recipient), 40e6);
    }

    function test_RejectedWhenApprovalBecomesImpossible() public {
        uint256 id = _propose(40e6);
        vm.prank(alice);
        fund.vote(id, false);
        vm.prank(bob);
        fund.vote(id, false);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Rejected));
        vm.prank(carol);
        vm.expectRevert(CommunityFund.NotActive.selector);
        fund.vote(id, true);
    }

    function test_ExpiredProposalCannotReceiveVotes() public {
        uint256 id = _propose(40e6);
        vm.warp(block.timestamp + 7 days);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Expired));
        vm.prank(bob);
        vm.expectRevert(CommunityFund.NotActive.selector);
        fund.vote(id, true);
    }

    function test_ApprovedProposalCanExecuteAfterDeadline() public {
        uint256 id = _propose(40e6);
        vm.prank(alice);
        fund.vote(id, true);
        vm.prank(carol);
        fund.vote(id, true);
        vm.warp(block.timestamp + 8 days);
        vm.prank(carol);
        fund.execute(id);
        assertEq(token.balanceOf(recipient), 40e6);
    }

    function test_CannotVoteTwiceOrAsOutsider() public {
        uint256 id = _propose(40e6);
        vm.prank(outsider);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.vote(id, true);
        vm.prank(alice);
        fund.vote(id, true);
        vm.prank(alice);
        vm.expectRevert(CommunityFund.AlreadyVoted.selector);
        fund.vote(id, false);
    }

    function test_InsufficientBalanceCanBeReplenished() public {
        uint256 first = _propose(80e6);
        uint256 second = _propose(80e6);
        vm.startPrank(alice);
        fund.vote(first, true);
        fund.vote(second, true);
        vm.stopPrank();
        vm.startPrank(carol);
        fund.vote(first, true);
        fund.vote(second, true);
        vm.stopPrank();
        vm.prank(carol);
        fund.execute(first);
        vm.prank(carol);
        vm.expectRevert(CommunityFund.InsufficientFundBalance.selector);
        fund.execute(second);
        assertEq(uint8(fund.state(second)), uint8(CommunityFund.State.Approved));
        token.mint(bob, 60e6);
        vm.startPrank(bob);
        token.approve(address(fund), 60e6);
        fund.contribute(60e6);
        vm.stopPrank();
        vm.prank(carol);
        fund.execute(second);
        assertEq(token.balanceOf(recipient), 160e6);
    }

    function test_InvalidFactoryMembershipAndThreshold() public {
        address[] memory members = new address[](2);
        members[0] = bob;
        members[1] = carol;
        vm.prank(alice);
        vm.expectRevert("creator is not a member");
        factory.createFund("Bad", members, 2, 7 days, CommunityFund.Policy(0, 0, 0, 0));
        members[0] = alice;
        vm.prank(alice);
        vm.expectRevert(CommunityFund.InvalidConfig.selector);
        factory.createFund("Bad", members, 1, 7 days, CommunityFund.Policy(0, 0, 0, 0));
        members[1] = alice;
        vm.prank(alice);
        vm.expectRevert(CommunityFund.InvalidConfig.selector);
        factory.createFund("Bad", members, 2, 7 days, CommunityFund.Policy(0, 0, 0, 0));
    }

    function test_OnlyMembersCanContributeProposeAndExecute() public {
        token.mint(outsider, 10e6);
        vm.startPrank(outsider);
        token.approve(address(fund), 10e6);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.contribute(10e6);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.createProposal(CommunityFund.Kind.Spend, recipient, 1e6, "Unauthorized");
        vm.stopPrank();

        uint256 id = _propose(1e6);
        vm.prank(alice);
        fund.vote(id, true);
        vm.prank(bob);
        fund.vote(id, true);
        vm.prank(outsider);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.execute(id);
    }

    function test_ProposalSpamCannotBlockLaterSpending() public {
        vm.startPrank(bob);
        for (uint256 i; i < 600; ++i) {
            fund.createProposal(CommunityFund.Kind.Spend, bob, 1e6, "Repeated ask");
        }
        vm.stopPrank();
        uint256 id = _propose(40e6);
        assertEq(id, 600);
        vm.prank(alice);
        fund.vote(id, true);
        vm.prank(carol);
        fund.vote(id, true);
        vm.prank(carol);
        fund.execute(id);
        assertEq(token.balanceOf(recipient), 40e6);
    }

    function test_InvalidProposalInputsDoNotCreateProposal() public {
        vm.startPrank(alice);
        vm.expectRevert(CommunityFund.InvalidRecipient.selector);
        fund.createProposal(CommunityFund.Kind.Spend, address(0), 1e6, "Bad recipient");
        vm.expectRevert(CommunityFund.InvalidRecipient.selector);
        fund.createProposal(CommunityFund.Kind.Spend, address(fund), 1e6, "Bad recipient");
        vm.expectRevert(CommunityFund.InvalidAmount.selector);
        fund.createProposal(CommunityFund.Kind.Spend, recipient, 0, "Bad amount");
        vm.expectRevert(CommunityFund.InvalidDescription.selector);
        fund.createProposal(CommunityFund.Kind.Spend, recipient, 1e6, "");
        vm.stopPrank();
        assertEq(fund.proposalCount(), 0);
    }

    function test_CannotExecuteBeforeApprovalOrVoteAfterApproval() public {
        uint256 id = _propose(1e6);
        vm.prank(alice);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.execute(id);
        vm.prank(alice);
        fund.vote(id, true);
        vm.prank(bob);
        fund.vote(id, true);
        vm.prank(carol);
        vm.expectRevert(CommunityFund.NotActive.selector);
        fund.vote(id, false);
    }

    function testFuzz_ContributedAmountIsRecorded(uint96 rawAmount) public {
        uint256 amount = bound(uint256(rawAmount), 1, 1_000e6);
        token.mint(bob, amount);
        vm.startPrank(bob);
        token.approve(address(fund), amount);
        fund.contribute(amount);
        vm.stopPrank();
        assertEq(fund.contributions(bob), amount);
        assertEq(token.balanceOf(address(fund)), 100e6 + amount);
    }

    function test_AddMemberByVote() public {
        uint256 id = _governance(CommunityFund.Kind.AddMember, outsider, 0);
        _approve(id, alice, bob);
        vm.prank(alice);
        fund.execute(id);
        assertTrue(fund.isMember(outsider));
        assertEq(fund.members().length, 4);
        assertEq(fund.epoch(), 1);
        // The new member is a full member: they can propose and vote from now on.
        vm.prank(outsider);
        uint256 next = fund.createProposal(CommunityFund.Kind.Spend, recipient, 1e6, "New member asks");
        vm.prank(outsider);
        fund.vote(next, true);
        // 2 of 4 is not a majority, so the join lifts the threshold to 3 of 4.
        assertEq(fund.threshold(), 3);
    }

    function test_JoiningKeepsAStrictMajority() public {
        // Two disjoint pairs must never both be able to approve conflicting proposals.
        uint256 id = _governance(CommunityFund.Kind.AddMember, outsider, 0);
        _approve(id, alice, bob);
        vm.prank(alice);
        fund.execute(id);
        assertGt(fund.threshold(), fund.members().length / 2);
    }

    function test_InvalidGovernanceProposalsAreRejected() public {
        vm.startPrank(alice);
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.createProposal(CommunityFund.Kind.AddMember, bob, 0, "Already member");
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.createProposal(CommunityFund.Kind.AddMember, address(0), 0, "Zero");
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.createProposal(CommunityFund.Kind.RemoveMember, outsider, 0, "Not a member");
        vm.expectRevert(CommunityFund.InvalidThreshold.selector);
        fund.createProposal(CommunityFund.Kind.SetThreshold, address(0), 1, "Not a majority");
        vm.expectRevert(CommunityFund.InvalidThreshold.selector);
        fund.createProposal(CommunityFund.Kind.SetThreshold, address(0), 4, "More than members");
        vm.expectRevert(CommunityFund.InvalidThreshold.selector);
        fund.createProposal(CommunityFund.Kind.SetThreshold, address(0), 2, "Unchanged");
        vm.stopPrank();
    }

    function test_SetThresholdByVote() public {
        uint256 id = _governance(CommunityFund.Kind.SetThreshold, address(0), 3);
        _approve(id, alice, bob);
        vm.prank(alice);
        fund.execute(id);
        assertEq(fund.threshold(), 3);
        assertEq(fund.epoch(), 1);
    }

    function test_RemovedMemberGetsTheirShareAndLosesAccess() public {
        token.mint(bob, 100e6);
        vm.startPrank(bob);
        token.approve(address(fund), 100e6);
        fund.contribute(100e6);
        vm.stopPrank();
        // Spend 100 of 200 first: bob's share is now half of what he put in.
        uint256 spend = _propose(100e6);
        _approve(spend, alice, carol);
        vm.prank(alice);
        fund.execute(spend);
        assertEq(fund.shareOf(bob), 50e6);

        uint256 id = _governance(CommunityFund.Kind.RemoveMember, bob, 0);
        _approve(id, alice, carol);
        vm.prank(alice);
        fund.execute(id);
        assertFalse(fund.isMember(bob));
        assertEq(token.balanceOf(bob), 50e6);
        assertEq(token.balanceOf(address(fund)), 50e6);
        assertEq(fund.contributions(bob), 0);
        assertEq(fund.totalContributions(), 100e6);
        assertEq(fund.members().length, 2);
        vm.prank(bob);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.vote(0, true);
        // Two members left: the threshold must stay a strict majority (2 of 2).
        assertEq(fund.threshold(), 2);
    }

    function test_LeaveReturnsShareAndKeepsMajority() public {
        vm.prank(carol);
        fund.leave();
        assertFalse(fund.isMember(carol));
        assertEq(fund.members().length, 2);
        assertEq(fund.threshold(), 2);
        // A two-person fund must not trap contributions if one wallet is lost.
        vm.prank(alice);
        fund.leave();
        assertEq(fund.members().length, 1);
        assertEq(fund.threshold(), 1);
        assertEq(token.balanceOf(alice), 100e6);
        assertEq(token.balanceOf(carol), 0);
        assertEq(token.balanceOf(address(fund)), 0);
        vm.prank(bob);
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.leave();
    }

    function test_LastMemberCanSpendRemainingBalanceWithoutMissingWallet() public {
        token.mint(bob, 100e6);
        vm.startPrank(bob);
        token.approve(address(fund), 100e6);
        fund.contribute(100e6);
        vm.stopPrank();
        vm.prank(carol);
        fund.leave();
        vm.prank(alice);
        fund.leave();
        assertEq(token.balanceOf(alice), 100e6);
        assertEq(fund.shareOf(bob), 100e6);
        vm.prank(bob);
        uint256 id = fund.createProposal(CommunityFund.Kind.Spend, recipient, 100e6, "Close balance");
        vm.prank(bob);
        fund.vote(id, true);
        vm.prank(bob);
        fund.execute(id);
        assertEq(token.balanceOf(recipient), 100e6);
        assertEq(token.balanceOf(address(fund)), 0);
    }

    function test_TwoMembersCanVoteToRemoveOneAndRefundTheirShare() public {
        token.mint(bob, 100e6);
        vm.startPrank(bob);
        token.approve(address(fund), 100e6);
        fund.contribute(100e6);
        vm.stopPrank();
        vm.prank(carol);
        fund.leave();
        uint256 id = _governance(CommunityFund.Kind.RemoveMember, bob, 0);
        _approve(id, alice, bob);
        vm.prank(alice);
        fund.execute(id);
        assertFalse(fund.isMember(bob));
        assertEq(fund.members().length, 1);
        assertEq(fund.threshold(), 1);
        assertEq(token.balanceOf(bob), 100e6);
        assertEq(token.balanceOf(address(fund)), 100e6);
    }

    function test_ContributorLeavingWithdrawsProportionalShare() public {
        vm.prank(alice);
        fund.leave();
        assertEq(token.balanceOf(alice), 100e6);
        assertEq(token.balanceOf(address(fund)), 0);
        assertEq(fund.totalContributions(), 0);
        assertEq(fund.shareOf(bob), 0);
    }

    function test_MembershipChangeSupersedesOpenProposals() public {
        uint256 spend = _propose(10e6);
        uint256 id = _governance(CommunityFund.Kind.AddMember, outsider, 0);
        vm.prank(alice);
        fund.vote(spend, true);
        _approve(id, alice, bob);
        vm.prank(alice);
        fund.execute(id);
        assertEq(uint8(fund.state(spend)), uint8(CommunityFund.State.Superseded));
        vm.prank(bob);
        vm.expectRevert(CommunityFund.NotActive.selector);
        fund.vote(spend, true);
        vm.prank(alice);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.execute(spend);
    }

    function test_LeavingSupersedesApprovedSpend() public {
        uint256 spend = _propose(10e6);
        _approve(spend, alice, bob);
        vm.prank(carol);
        fund.leave();
        vm.prank(alice);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.execute(spend);
    }

    function test_ThresholdFollowsShrinkingMembership() public {
        uint256 id = _governance(CommunityFund.Kind.SetThreshold, address(0), 3);
        _approve(id, alice, bob);
        vm.prank(alice);
        fund.execute(id);
        // Vote threshold 3 of 3; after one leaves it is clamped to 2 of 2.
        vm.prank(carol);
        fund.leave();
        assertEq(fund.threshold(), 2);
    }

    function testFuzz_RefundNeverExceedsBalance(uint96 aliceAmount, uint96 bobAmount, uint96 spent) public {
        uint256 a = bound(uint256(aliceAmount), 1, 1_000e6);
        uint256 b = bound(uint256(bobAmount), 1, 1_000e6);
        token.mint(alice, a);
        token.mint(bob, b);
        vm.startPrank(alice);
        token.approve(address(fund), a);
        fund.contribute(a);
        vm.stopPrank();
        vm.startPrank(bob);
        token.approve(address(fund), b);
        fund.contribute(b);
        vm.stopPrank();
        uint256 balance = token.balanceOf(address(fund));
        uint256 gone = bound(uint256(spent), 0, balance);
        if (gone != 0) {
            vm.prank(address(fund));
            token.transfer(recipient, gone);
        }
        uint256 sum = fund.shareOf(alice) + fund.shareOf(bob) + fund.shareOf(carol);
        assertLe(sum, token.balanceOf(address(fund)));
    }

    function _governance(CommunityFund.Kind kind, address target, uint256 value) internal returns (uint256 id) {
        vm.prank(alice);
        id = fund.createProposal(kind, target, value, "Change the rules");
    }

    function _approve(uint256 id, address first, address second) internal {
        vm.prank(first);
        fund.vote(id, true);
        vm.prank(second);
        fund.vote(id, true);
    }

    function _propose(uint256 amount) internal returns (uint256 id) {
        vm.prank(alice);
        id = fund.createProposal(CommunityFund.Kind.Spend, recipient, amount, "Pay for trip");
    }
}
