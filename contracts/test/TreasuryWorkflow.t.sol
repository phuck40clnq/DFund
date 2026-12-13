// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {CommunityFund} from "../src/CommunityFund.sol";
import {CommunityTreasury} from "../src/CommunityTreasury.sol";
import {TreasuryFactory} from "../src/TreasuryFactory.sol";
import {TreasuryTestUSD} from "../src/TreasuryTestUSD.sol";

contract TreasuryWorkflowTest is Test {
    function test_FactoryTreasuryAndRestrictedTokenWorkTogether() public {
        address alex = address(1);
        address blake = address(2);
        address donor = address(3);
        TreasuryTestUSD token = new TreasuryTestUSD(address(this));
        TreasuryFactory factory = new TreasuryFactory(token);
        address[] memory council = new address[](2);
        council[0] = alex;
        council[1] = blake;
        vm.prank(alex);
        CommunityTreasury fund = CommunityTreasury(
            factory.createFund("Workshop fund", council, 2, 7 days, CommunityFund.Policy(0, 0, 0, 0))
        );
        assertEq(factory.fundAt(0), address(fund));
        assertEq(fund.treasuryVersion(), 2);
        token.credit(keccak256("demo payment"), donor, 100e6);
        vm.startPrank(donor);
        token.approve(address(fund), 100e6);
        fund.contribute(100e6);
        vm.stopPrank();
        assertFalse(fund.isMember(donor));
        vm.prank(alex);
        uint256 id = fund.createRequestProposal(donor, 25e6, "Materials", keccak256("reviewed request"));
        vm.prank(alex);
        fund.vote(id, true);
        vm.prank(blake);
        fund.vote(id, true);
        // Issuing test tokens does not grant a spending vote or execution right.
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.execute(id);
        vm.prank(alex);
        fund.execute(id);
        assertEq(token.balanceOf(donor), 25e6);
        assertEq(token.balanceOf(address(fund)), 75e6);
        assertEq(fund.contributions(donor), 100e6);
        assertEq(fund.shareOf(donor), 0);
    }
}
