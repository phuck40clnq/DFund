// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {StdStorage, stdStorage} from "forge-std/Test.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev The execute-time rechecks of docs/plan-1112/03-contract.md §7.6. They never fail while INV-19 holds (N, M and
///      the policy change only with the epoch, and an epoch change supersedes the proposal first), so no normal path
///      reaches them; they are the second line of defence. Like T-11's `ZeroShares()`, each test forces the state
///      INV-19 rules out (with `stdstore`, never through the fund) and checks the recheck reverts with the §7.6 error
///      and changes nothing.
contract SharedFundRechecksTest is SharedFundBase {
    using stdStorage for StdStorage;

    SharedFund internal fund;

    function setUp() public override {
        super.setUp();
        fund = _make(_list(A, B, C), 2, _simple());
    }

    /// `AddMember`: the candidate became a member without an epoch change.
    function test_recheck_addMemberAlreadyMember() public {
        uint256 id = _ready(fund, SharedFund.Kind.AddMember, D, 0, _list(A, B));
        stdstore.target(address(fund)).sig("isMember(address)").with_key(D).checked_write(true);
        _expectExecuteReverts(id, SharedFund.InvalidMemberChange.selector);
    }

    /// `RemoveMember`: the member already left the mapping without an epoch change.
    function test_recheck_removeMemberNotMember() public {
        uint256 id = _ready(fund, SharedFund.Kind.RemoveMember, C, 0, _list(A, B));
        stdstore.target(address(fund)).sig("isMember(address)").with_key(C).checked_write(false);
        _expectExecuteReverts(id, SharedFund.InvalidMemberChange.selector);
    }

    /// `ReplaceMember`: the new wallet became a member without an epoch change.
    function test_recheck_replaceIntoMember() public {
        uint256 id = _ready(fund, SharedFund.Kind.ReplaceMember, C, uint160(D), _list(A, B));
        stdstore.target(address(fund)).sig("isMember(address)").with_key(D).checked_write(true);
        _expectExecuteReverts(id, SharedFund.InvalidMemberChange.selector);
    }

    /// `SetThreshold`: the threshold already equals the proposed value without an epoch change.
    function test_recheck_setThresholdUnchanged() public {
        uint256 id = _ready(fund, SharedFund.Kind.SetThreshold, address(0), 3, _list(A, B));
        stdstore.target(address(fund)).sig("threshold()").checked_write(uint256(3));
        _expectExecuteReverts(id, SharedFund.InvalidThreshold.selector);
    }

    /// `SetPolicy`: the policy already equals the proposed one (only the timelock differed) without an epoch change.
    function test_recheck_setPolicyUnchanged() public {
        uint256 packed = fund.packPolicy(_policy(0, 0, WAIT * 2, 0));
        uint256 id = _ready(fund, SharedFund.Kind.SetPolicy, address(0), packed, _list(A, B));
        stdstore.enable_packed_slots().target(address(fund)).sig("policy()").depth(2).checked_write(uint256(WAIT * 2));
        (,, uint32 wait,) = fund.policy();
        assertEq(wait, WAIT * 2);
        _expectExecuteReverts(id, SharedFund.InvalidPolicy.selector);
    }

    /// @dev The proposal is `Executable` (the recheck, not the state, rejects it), the call reverts with `selector`,
    ///      and the proposal stays `Executable` with the epoch unchanged.
    function _expectExecuteReverts(uint256 id, bytes4 selector) internal {
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Executable));
        uint32 epoch = fund.epoch();
        vm.prank(outsider);
        vm.expectRevert(selector);
        fund.execute(id);
        assertFalse(fund.getProposal(id).executed);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Executable));
        assertEq(fund.epoch(), epoch);
    }
}
