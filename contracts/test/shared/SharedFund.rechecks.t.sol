// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {StdStorage, stdStorage} from "forge-std/Test.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev The execute-time rechecks of docs/plan-1112/03-contract.md §7.6. They never fail while INV-19 holds (N, M and
///      the policy change only with the epoch, and an epoch change supersedes the proposal first), so no normal path
///      reaches them; they are the second line of defence. Like T-11's `ZeroShares()`, each test writes storage
///      directly (`stdstore` or `vm.store`, never a fund call) into a state no fund call can produce, then checks the
///      recheck reverts with the §7.6 error and changes nothing. The forced states break other invariants too:
///      flipping `isMember` alone breaks INV-17 (the mapping no longer matches `members()`), and writing the list
///      length breaks it as well. That does not matter here: the test only needs the recheck's condition to be true.
///
///      Each recheck is `if (a || b || …) revert`, and there is one test per condition, so removing any one of them
///      fails a test (forge counts the whole `if` as one branch, so branch coverage alone would not show a gap).
contract SharedFundRechecksTest is SharedFundBase {
    using stdStorage for StdStorage;

    /// @dev `_proposals` is at slot 14 (`forge inspect SharedFund storageLayout`); a `Proposal` takes 7 slots and
    ///      `amount` is its third (index 2). `_forceAmount` reads the value back through `getProposal` to prove it.
    uint256 internal constant PROPOSALS_SLOT = 14;
    uint256 internal constant PROPOSAL_SLOTS = 7;
    uint256 internal constant AMOUNT_OFFSET = 2;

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

    // ------------------------------------------------------------ the other condition of each recheck

    /// `AddMember`, `N < 20`: the fund filled up without an epoch change.
    function test_recheck_addMemberFundFull() public {
        uint256 id = _ready(fund, SharedFund.Kind.AddMember, D, 0, _list(A, B));
        _forceMemberCount(20);
        _expectExecuteReverts(id, SharedFund.InvalidMemberChange.selector);
    }

    /// `RemoveMember`, `N ≥ 2`: only one member is left without an epoch change.
    function test_recheck_removeMemberLastOne() public {
        uint256 id = _ready(fund, SharedFund.Kind.RemoveMember, C, 0, _list(A, B));
        _forceMemberCount(1);
        _expectExecuteReverts(id, SharedFund.InvalidMemberChange.selector);
    }

    /// `ReplaceMember`, `N ≥ 3`: the fund shrank to two members without an epoch change.
    function test_recheck_replaceWithTwoMembers() public {
        uint256 id = _ready(fund, SharedFund.Kind.ReplaceMember, C, uint160(D), _list(A, B));
        _forceMemberCount(2);
        _expectExecuteReverts(id, SharedFund.InvalidMemberChange.selector);
    }

    /// `ReplaceMember`, `isMember[recipient]`: the wallet being replaced is no longer a member.
    function test_recheck_replaceOldWalletGone() public {
        uint256 id = _ready(fund, SharedFund.Kind.ReplaceMember, C, uint160(D), _list(A, B));
        stdstore.target(address(fund)).sig("isMember(address)").with_key(C).checked_write(false);
        _expectExecuteReverts(id, SharedFund.InvalidMemberChange.selector);
    }

    /// `SetThreshold`, `validThreshold(amount, N)`: N fell to 2, so a threshold of 3 is above N.
    function test_recheck_setThresholdInvalidForN() public {
        uint256 id = _ready(fund, SharedFund.Kind.SetThreshold, address(0), 3, _list(A, B));
        _forceMemberCount(2);
        _expectExecuteReverts(id, SharedFund.InvalidThreshold.selector);
    }

    /// `SetPolicy`, `validPolicy`: unreachable even if INV-19 broke, because the value was validated when the proposal
    /// was created and a proposal never changes. Only rewriting the stored amount reaches it: `largeSpendBps = 10,001`.
    function test_recheck_setPolicyInvalidStored() public {
        uint256 id = _ready(
            fund, SharedFund.Kind.SetPolicy, address(0), fund.packPolicy(_policy(0, 0, WAIT * 2, 0)), _list(A, B)
        );
        _forceAmount(id, uint256(10_001) | (uint256(1) << 32) | (uint256(WAIT) << 64));
        _expectExecuteReverts(id, SharedFund.InvalidPolicy.selector);
    }

    // ------------------------------------------------------------ helpers

    /// @dev Writes the length of the member list; `members()` and `isMember` no longer agree afterwards.
    function _forceMemberCount(uint256 count) internal {
        stdstore.target(address(fund)).sig("memberCount()").checked_write(count);
        assertEq(fund.memberCount(), count);
    }

    /// @dev Rewrites `getProposal(id).amount` in storage and reads it back.
    function _forceAmount(uint256 id, uint256 value) internal {
        uint256 base = uint256(keccak256(abi.encode(PROPOSALS_SLOT)));
        vm.store(address(fund), bytes32(base + id * PROPOSAL_SLOTS + AMOUNT_OFFSET), bytes32(value));
        assertEq(fund.getProposal(id).amount, value, "forced the wrong slot");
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
