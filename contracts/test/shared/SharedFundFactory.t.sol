// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundFactory} from "../../src/shared/SharedFundFactory.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev Factory and constructor cases of docs/plan-1112/03-contract.md §11 (T-01, T-02, T-03…T-07 boundaries, T-08,
///      T-42, T-74) and the constants of §2.2.
contract SharedFundFactoryTest is SharedFundBase {
    uint256 internal constant EIP170_LIMIT = 24_576;

    function _text(uint256 length) internal pure returns (string memory) {
        bytes memory raw = new bytes(length);
        for (uint256 i; i < length; ++i) {
            raw[i] = "a";
        }
        return string(raw);
    }

    function _members(uint256 count) internal view returns (address[] memory list) {
        list = new address[](count);
        list[0] = A;
        for (uint256 i = 1; i < count; ++i) {
            list[i] = address(uint160(0x2000 + i));
        }
    }

    /// T-01 (fund side): the fund constructor also rejects token = 0, after the name check (§7.2 step 2).
    function test_T01_fundConstructorRejectsZeroToken() public {
        vm.expectRevert(SharedFund.InvalidConfig.selector);
        new SharedFund("Fund", IERC20(address(0)), _list(A, B), 2, VOTING, _simple());
        vm.expectRevert(SharedFund.InvalidName.selector);
        new SharedFund("", IERC20(address(0)), _list(A, B), 2, VOTING, _simple());
    }

    /// T-02: the creator must be in the list. §7.1 runs this check before the constructor's, so an outsider gets
    /// `CreatorNotMember()` even for a list the constructor would reject (empty, or 21 members).
    function test_T02_creatorMustBeMember() public {
        vm.startPrank(outsider);
        vm.expectRevert(SharedFundFactory.CreatorNotMember.selector);
        factory.createFund("Fund", _list(A, B), 2, VOTING, _simple());
        vm.expectRevert(SharedFundFactory.CreatorNotMember.selector);
        factory.createFund("Fund", new address[](0), 1, VOTING, _simple());
        vm.expectRevert(SharedFundFactory.CreatorNotMember.selector);
        factory.createFund("Fund", _members(21), 11, VOTING, _simple());
        vm.stopPrank();
        assertEq(factory.fundCount(), 0);
    }

    /// T-03…T-07 (inside edges): the largest and smallest valid values are accepted.
    function test_T03_T07_acceptsBoundaryValues() public {
        vm.startPrank(A);
        factory.createFund(_text(80), _list(A, B), 2, VOTING, _simple());
        factory.createFund("F", _members(20), 11, VOTING, _simple());
        factory.createFund("F", _members(20), 20, VOTING, _simple());
        factory.createFund("F", _members(4), 3, VOTING, _simple());
        factory.createFund("F", _members(4), 4, VOTING, _simple());
        factory.createFund("F", _list(A, B), 2, 3600, _simple());
        factory.createFund("F", _list(A, B), 2, 2_592_000, _simple());
        factory.createFund("F", _list(A, B), 2, VOTING, _policy(0, 0, 60, 0));
        factory.createFund("F", _list(A, B), 2, VOTING, _policy(0, 0, 1_209_600, 0));
        factory.createFund("F", _list(A, B), 2, VOTING, _policy(10_000, 20, WAIT, 20));
        factory.createFund("F", _list(A, B), 2, VOTING, _policy(1, 1, WAIT, 1));
        vm.stopPrank();
        assertEq(factory.fundCount(), 11);
    }

    /// T-08: `fundAt(fundCount())` reverts, on an empty factory and after one fund.
    function test_T08_fundAtOutOfRange() public {
        assertEq(factory.fundCount(), 0);
        vm.expectRevert(SharedFundFactory.IndexOutOfRange.selector);
        factory.fundAt(0);
        SharedFund created = _make(_list(A, B), 2, _simple());
        assertEq(factory.fundAt(0), address(created));
        uint256 count = factory.fundCount();
        assertEq(count, 1);
        vm.expectRevert(SharedFundFactory.IndexOutOfRange.selector);
        factory.fundAt(count);
    }

    /// T-42: a valid `createFund` emits `PolicyChanged` from the new fund's constructor, then
    /// `FundCreated(fund, creator, name)` from the factory; every read returns the parameters.
    function test_T42_createFundEmitsAndReadsBack() public {
        address[] memory list = _five();
        SharedFund.Policy memory rules = _policy(3000, 4, 86_400, 2);
        address predicted = vm.computeCreateAddress(address(factory), vm.getNonce(address(factory)));

        vm.expectEmit(false, false, false, true, predicted);
        emit SharedFund.PolicyChanged(3000, 4, 86_400, 2);
        vm.expectEmit(true, true, false, true, address(factory));
        emit SharedFundFactory.FundCreated(predicted, B, "Quy lop");
        vm.prank(B);
        address created = factory.createFund("Quy lop", list, 3, 2 days, rules);
        assertEq(created, predicted);

        SharedFund fund = SharedFund(created);
        assertEq(fund.sharedFundVersion(), 1);
        assertEq(fund.name(), "Quy lop");
        assertEq(address(fund.token()), address(usd));
        assertEq(fund.threshold(), 3);
        assertEq(fund.votingDuration(), 2 days);
        (uint32 bps, uint32 large, uint32 wait, uint32 veto) = fund.policy();
        assertEq(abi.encode(bps, large, wait, veto), abi.encode(uint32(3000), uint32(4), uint32(86_400), uint32(2)));
        assertEq(fund.epoch(), 0);
        assertFalse(fund.closed());
        assertEq(fund.memberCount(), 5);
        address[] memory stored = fund.members();
        for (uint256 i; i < 5; ++i) {
            assertEq(stored[i], list[i]);
            assertTrue(fund.isMember(list[i]));
        }
        assertFalse(fund.isMember(outsider));
        assertEq(fund.totalShares(), 0);
        assertEq(fund.memberCapital(), 0);
        assertEq(fund.commonPool(), 0);
        assertEq(fund.totalContributed() + fund.totalDonated() + fund.totalPaidOut() + fund.totalExitPaid(), 0);
        assertEq(fund.proposalCount(), 0);
        assertEq(address(factory.token()), address(usd));
        assertEq(factory.VERSION(), 1);
        assertEq(factory.fundCount(), 1);
        assertEq(factory.fundAt(0), created);
    }

    /// §2.2: every constant has the value of the table.
    function test_constantsMatchSection2_2() public {
        SharedFund fund = _make(_list(A, B), 2, _simple());
        assertEq(fund.MAX_MEMBERS(), 20);
        assertEq(fund.MIN_MEMBERS(), 2);
        assertEq(fund.MIN_VOTING_DURATION(), 3600);
        assertEq(fund.MAX_VOTING_DURATION(), 2_592_000);
        assertEq(fund.MIN_TIMELOCK(), 60);
        assertEq(fund.MAX_TIMELOCK(), 1_209_600);
        assertEq(fund.EXECUTION_WINDOW(), 604_800);
        assertEq(fund.RECOVERY_DELAY(), 259_200);
        assertEq(fund.BPS(), 10_000);
        assertEq(fund.MAX_NAME_BYTES(), 80);
        assertEq(fund.MAX_DESCRIPTION_BYTES(), 280);
        assertEq(fund.MAX_LABEL_BYTES(), 80);
        assertEq(fund.INITIAL_SHARES_PER_UNIT(), 1_000_000);
        assertEq(fund.MAX_SHARES_PER_UNIT(), 1_000_000_000_000);
    }

    /// T-74: runtime code of the factory (which embeds the fund's init code) and of a fund stay within EIP-170.
    function test_T74_runtimeSizeWithinEip170() public {
        SharedFund fund = _make(_list(A, B), 2, _simple());
        assertLe(address(factory).code.length, EIP170_LIMIT, "factory runtime");
        assertLe(address(fund).code.length, EIP170_LIMIT, "fund runtime");
    }
}
