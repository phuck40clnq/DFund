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
        fund = CommunityFund(factory.createFund("Trip", initialMembers, 2, 7 days));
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
        factory.createFund("Bad", members, 2, 7 days);
        members[0] = alice;
        vm.prank(alice);
        vm.expectRevert(CommunityFund.InvalidConfig.selector);
        factory.createFund("Bad", members, 1, 7 days);
        members[1] = alice;
        vm.prank(alice);
        vm.expectRevert(CommunityFund.InvalidConfig.selector);
        factory.createFund("Bad", members, 2, 7 days);
    }

    function test_OnlyMembersCanContributeProposeAndExecute() public {
        token.mint(outsider, 10e6);
        vm.startPrank(outsider);
        token.approve(address(fund), 10e6);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.contribute(10e6);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.createProposal(recipient, 1e6, "Unauthorized");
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
            fund.createProposal(bob, 1e6, "Repeated ask");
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
        fund.createProposal(address(0), 1e6, "Bad recipient");
        vm.expectRevert(CommunityFund.InvalidRecipient.selector);
        fund.createProposal(address(fund), 1e6, "Bad recipient");
        vm.expectRevert(CommunityFund.InvalidAmount.selector);
        fund.createProposal(recipient, 0, "Bad amount");
        vm.expectRevert(CommunityFund.InvalidDescription.selector);
        fund.createProposal(recipient, 1e6, "");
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

    function _propose(uint256 amount) internal returns (uint256 id) {
        vm.prank(alice);
        id = fund.createProposal(recipient, amount, "Pay for trip");
    }
}
