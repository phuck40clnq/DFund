// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Test} from "forge-std/Test.sol";
import {TreasuryTestUSD} from "../src/TreasuryTestUSD.sol";

contract TreasuryTestUSDTest is Test {
    function test_OnlyIssuerCanCreditAndEachPaymentCreditsOnce() public {
        TreasuryTestUSD token = new TreasuryTestUSD(address(this));
        bytes32 id = keccak256("payment");
        token.credit(id, address(1), 100e6);
        assertEq(token.balanceOf(address(1)), 100e6);
        vm.expectRevert(TreasuryTestUSD.InvalidTestCredit.selector);
        token.credit(id, address(1), 100e6);
        vm.prank(address(9));
        vm.expectRevert(TreasuryTestUSD.InvalidTestCredit.selector);
        token.credit(keccak256("another"), address(9), 100e6);
    }
}
