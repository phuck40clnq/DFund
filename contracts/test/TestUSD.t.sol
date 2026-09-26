// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {TestUSD} from "../src/TestUSD.sol";

contract TestUSDTest is Test {
    TestUSD internal token;
    address internal alice;

    function setUp() public {
        token = new TestUSD();
        alice = makeAddr("alice");
    }

    function test_Metadata() public view {
        assertEq(token.name(), "Test USD");
        assertEq(token.symbol(), "tUSD");
        assertEq(token.decimals(), 6);
    }

    function test_AnyoneCanMintUpToTheCap() public {
        uint256 cap = token.MAX_MINT_PER_CALL();

        vm.prank(alice);
        token.mint(alice, cap);

        assertEq(token.balanceOf(alice), cap);
        assertEq(token.totalSupply(), cap);
    }

    function test_RevertWhen_MintExceedsTheCap() public {
        uint256 cap = token.MAX_MINT_PER_CALL();

        vm.expectRevert(abi.encodeWithSelector(TestUSD.MintAmountExceedsCap.selector, cap + 1, cap));
        token.mint(alice, cap + 1);
    }
}
