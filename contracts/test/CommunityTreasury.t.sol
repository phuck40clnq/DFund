// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Test} from "forge-std/Test.sol";
import {CommunityFund} from "../src/CommunityFund.sol";
import {CommunityTreasury} from "../src/CommunityTreasury.sol";
import {TestUSD} from "../src/TestUSD.sol";

contract CommunityTreasuryTest is Test {
    TestUSD token;
    CommunityTreasury fund;
    address a = address(1);
    address b = address(2);
    address donor = address(3);

    function setUp() public {
        token = new TestUSD();
        address[] memory council = new address[](2);
        council[0] = a;
        council[1] = b;
        fund = new CommunityTreasury("Community", token, council, 2, 1 days, CommunityFund.Policy(0, 0, 0, 0));
        token.mint(donor, 100e6);
        vm.startPrank(donor);
        token.approve(address(fund), 100e6);
        fund.contribute(100e6);
        vm.stopPrank();
    }

    function test_DonationsDoNotGrantVotingOrWithdrawalRights() public {
        assertEq(fund.totalContributions(), 100e6);
        assertEq(fund.contributions(donor), 100e6);
        assertFalse(fund.isMember(donor));
        assertEq(fund.shareOf(donor), 0);
        vm.prank(donor);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.createProposal(CommunityFund.Kind.Spend, donor, 1, "Unauthorized");
        vm.expectRevert(CommunityTreasury.NoWithdrawalRights.selector);
        fund.leave();
    }

    function test_RemovingApproverNeverRefundsDonations() public {
        token.mint(b, 20e6);
        vm.startPrank(b);
        token.approve(address(fund), 20e6);
        fund.contribute(20e6);
        vm.stopPrank();
        vm.prank(a);
        uint256 id = fund.createProposal(CommunityFund.Kind.RemoveMember, b, 0, "Remove approver");
        vm.prank(a);
        fund.vote(id, true);
        vm.prank(b);
        fund.vote(id, true);
        vm.prank(a);
        fund.execute(id);
        assertEq(token.balanceOf(address(fund)), 120e6);
        assertEq(token.balanceOf(b), 0);
        assertEq(fund.contributions(b), 20e6);
        assertEq(fund.totalContributions(), 120e6);
    }

    function test_RequestHashIsBoundToPaymentAndCannotBeOverwritten() public {
        vm.prank(a);
        uint256 id = fund.createRequestProposal(donor, 10e6, "Workshop", keccak256("version 1"));
        assertEq(fund.requestHash(id), keccak256("version 1"));
        vm.prank(a);
        fund.vote(id, true);
        vm.prank(b);
        fund.vote(id, true);
        vm.prank(a);
        fund.execute(id);
        assertEq(token.balanceOf(donor), 10e6);
        vm.prank(a);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.execute(id);
    }

    function test_OnlyApproversCanSponsorRequests() public {
        vm.prank(donor);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.createRequestProposal(donor, 1, "Request", keccak256("details"));
    }
}
