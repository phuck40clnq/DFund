// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {StdStorage, stdStorage} from "forge-std/Test.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev Failure cases of docs/plan-1112/03-contract.md §11.1 that SharedFund.t.sol does not cover in full. One test per
///      case id (T-NN); each checks the exact custom error of the "Kỳ vọng" column.
contract SharedFundErrorsTest is SharedFundBase {
    using stdStorage for StdStorage;

    SharedFund internal fund;
    SharedFund internal guarded;

    function setUp() public override {
        super.setUp();
        fund = _make(_list(A, B, C), 2, _simple());
        // Five members, veto enabled (2 vetoes), so normal vetoes can be tested.
        guarded = _make(_five(), 3, _policy(0, 0, WAIT, 2));
    }

    // ------------------------------------------------------------ helpers

    function _expectPropose(
        SharedFund target_,
        address who,
        SharedFund.Kind kind,
        address target,
        uint256 value,
        bytes4 selector
    ) internal {
        vm.prank(who);
        vm.expectRevert(selector);
        target_.createProposal(kind, target, value, "x");
    }

    function _twenty() internal view returns (address[] memory list) {
        list = new address[](20);
        list[0] = A;
        for (uint256 i = 1; i < 20; ++i) {
            list[i] = address(uint160(0x1000 + i));
        }
    }

    function _timelocked(SharedFund target_, address[] memory voters) internal returns (uint256 id) {
        id = _propose(target_, voters[0], SharedFund.Kind.Spend, payee, 1);
        for (uint256 i; i < voters.length; ++i) {
            _vote(target_, id, voters[i], true);
        }
        assertEq(uint8(target_.state(id)), uint8(SharedFund.State.Timelocked));
    }

    // ------------------------------------------------------------ T-11 (defensive guard)

    /// T-11: `ZeroShares()` has no normal path (see testFuzz_T11_contributeAlwaysMintsUnits). The guard only fires if
    /// units per token unit fall below 1, which this test forces by writing storage directly.
    function test_T11_zeroSharesGuardOnlyWithForcedState() public {
        _contribute(fund, A, 1e6);
        assertEq(fund.totalShares(), 1e12);
        stdstore.target(address(fund)).sig("totalShares()").checked_write(uint256(1));
        stdstore.target(address(fund)).sig("sharesOf(address)").with_key(A).checked_write(uint256(1));
        assertEq(fund.previewContribute(1), 0);
        _wallet(fund, B, 1);
        vm.prank(B);
        vm.expectRevert(SharedFund.ZeroShares.selector);
        fund.contribute(1);
    }

    // ------------------------------------------------------------ T-21…T-23, T-28 (proposal payloads)

    /// T-21 (plus the two other unused-parameter checks of §7.5: `RemoveMember` value, `SetPolicy` target).
    function test_T21_invalidPayload() public {
        bytes4 payload = SharedFund.InvalidPayload.selector;
        _expectPropose(fund, A, SharedFund.Kind.AddMember, D, 1, payload);
        _expectPropose(fund, A, SharedFund.Kind.SetThreshold, D, 3, payload);
        _expectPropose(fund, A, SharedFund.Kind.Dissolve, payee, 1, payload);
        _expectPropose(fund, A, SharedFund.Kind.RemoveMember, C, 1, payload);
        _expectPropose(fund, A, SharedFund.Kind.SetPolicy, D, fund.packPolicy(_policy(0, 0, 600, 0)), payload);
    }

    /// T-22: `AddMember` of address 0 / tUSD (and the fund itself, `validAccount`); `ReplaceMember` to address 0 or
    /// with bits above 160 set.
    function test_T22_invalidAccount() public {
        bytes4 account = SharedFund.InvalidAccount.selector;
        _expectPropose(fund, A, SharedFund.Kind.AddMember, address(0), 0, account);
        _expectPropose(fund, A, SharedFund.Kind.AddMember, address(usd), 0, account);
        _expectPropose(fund, A, SharedFund.Kind.AddMember, address(fund), 0, account);
        _expectPropose(fund, A, SharedFund.Kind.ReplaceMember, B, 0, account);
        _expectPropose(fund, A, SharedFund.Kind.ReplaceMember, B, uint160(address(usd)), account);
        _expectPropose(fund, A, SharedFund.Kind.ReplaceMember, B, (uint256(1) << 160) | uint160(D), account);
    }

    /// T-23: add an existing member; add when N = 20; remove an outsider; replace when N = 2; replace with a wallet
    /// that is already a member (and replace a wallet that is not a member).
    function test_T23_invalidMemberChange() public {
        bytes4 change = SharedFund.InvalidMemberChange.selector;
        _expectPropose(fund, A, SharedFund.Kind.AddMember, B, 0, change);
        SharedFund full = _make(_twenty(), 11, _simple());
        assertEq(full.memberCount(), 20);
        _expectPropose(full, A, SharedFund.Kind.AddMember, outsider, 0, change);
        _expectPropose(fund, A, SharedFund.Kind.RemoveMember, outsider, 0, change);
        SharedFund pair = _make(_list(A, B), 2, _simple());
        _expectPropose(pair, A, SharedFund.Kind.ReplaceMember, B, uint160(D), change);
        _expectPropose(fund, A, SharedFund.Kind.ReplaceMember, B, uint160(C), change);
        _expectPropose(fund, A, SharedFund.Kind.ReplaceMember, outsider, uint160(D), change);
    }

    /// T-28: the common pool recipient of `Dissolve` must be a valid account (0, the fund, tUSD).
    function test_T28_dissolveRecipient() public {
        bytes4 recipient = SharedFund.InvalidRecipient.selector;
        _expectPropose(fund, A, SharedFund.Kind.Dissolve, address(0), 0, recipient);
        _expectPropose(fund, A, SharedFund.Kind.Dissolve, address(fund), 0, recipient);
        _expectPropose(fund, A, SharedFund.Kind.Dissolve, address(usd), 0, recipient);
    }

    // ------------------------------------------------------------ T-29, T-30 (unknown id, outsiders)

    /// T-29: every entry point that takes an id reverts `UnknownProposal()` for the first id that does not exist.
    function test_T29_unknownProposal() public {
        _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        uint256 missing = 1;
        bytes4 unknown = SharedFund.UnknownProposal.selector;
        vm.startPrank(A);
        vm.expectRevert(unknown);
        fund.vote(missing, true);
        vm.expectRevert(unknown);
        fund.veto(missing);
        vm.expectRevert(unknown);
        fund.cancel(missing);
        vm.expectRevert(unknown);
        fund.execute(missing);
        vm.expectRevert(unknown);
        fund.attachEvidence(missing, keccak256("receipt"), "Receipt");
        vm.stopPrank();
        vm.expectRevert(unknown);
        fund.getProposal(missing);
        vm.expectRevert(unknown);
        fund.state(missing);
        vm.expectRevert(unknown);
        fund.requiredApprovals(missing);
    }

    /// T-30: an outsider cannot vote, veto or attach evidence.
    function test_T30_outsiderCannotVoteVetoOrAttach() public {
        _contribute(guarded, A, 10);
        uint256 id = _timelocked(guarded, _list(A, B, C));
        vm.startPrank(outsider);
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.vote(id, false);
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.veto(id);
        vm.expectRevert(SharedFund.NotMember.selector);
        guarded.attachEvidence(id, keccak256("receipt"), "Receipt");
        vm.stopPrank();
    }

    // ------------------------------------------------------------ T-31, T-32 (voting)

    /// T-31: voting needs `Active`: not `Timelocked`, `Rejected`, `Superseded` (nor `Expired`).
    function test_T31_voteNeedsActive() public {
        uint256 timelocked = _timelocked(fund, _list(A, B));
        vm.prank(C);
        vm.expectRevert(SharedFund.NotActive.selector);
        fund.vote(timelocked, false);

        uint256 rejected = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _vote(fund, rejected, A, false);
        _vote(fund, rejected, B, false);
        assertEq(uint8(fund.state(rejected)), uint8(SharedFund.State.Rejected));
        vm.prank(C);
        vm.expectRevert(SharedFund.NotActive.selector);
        fund.vote(rejected, true);

        uint256 expired = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        vm.warp(block.timestamp + VOTING);
        assertEq(uint8(fund.state(expired)), uint8(SharedFund.State.Expired));
        vm.prank(B);
        vm.expectRevert(SharedFund.NotActive.selector);
        fund.vote(expired, true);

        uint256 superseded = _propose(guarded, A, SharedFund.Kind.Spend, payee, 1);
        vm.prank(E);
        guarded.leave();
        assertEq(uint8(guarded.state(superseded)), uint8(SharedFund.State.Superseded));
        vm.prank(B);
        vm.expectRevert(SharedFund.NotActive.selector);
        guarded.vote(superseded, true);
    }

    /// T-32: a second vote reverts, whether it repeats the first one or changes it.
    function test_T32_cannotVoteTwice() public {
        uint256 id = _propose(guarded, A, SharedFund.Kind.Spend, payee, 1);
        _vote(guarded, id, A, true);
        _vote(guarded, id, B, false);
        vm.prank(A);
        vm.expectRevert(SharedFund.AlreadyVoted.selector);
        guarded.vote(id, true);
        vm.prank(B);
        vm.expectRevert(SharedFund.AlreadyVoted.selector);
        guarded.vote(id, true);
        assertEq(guarded.votes(id, A), 1);
        assertEq(guarded.votes(id, B), 2);
        assertEq(guarded.getProposal(id).approvals, 1);
        assertEq(guarded.getProposal(id).rejections, 1);
    }

    // ------------------------------------------------------------ T-34 (veto window)

    /// T-34: a normal veto while `Active` or at `t = executableAt`; the replaced member's own veto once `Executable`.
    function test_T34_vetoOutsideWindow() public {
        _contribute(guarded, A, 10);
        uint256 id = _propose(guarded, A, SharedFund.Kind.Spend, payee, 1);
        vm.prank(D);
        vm.expectRevert(SharedFund.NotVetoable.selector);
        guarded.veto(id);
        _vote(guarded, id, A, true);
        _vote(guarded, id, B, true);
        _vote(guarded, id, C, true);
        vm.warp(guarded.getProposal(id).executableAt);
        vm.prank(D);
        vm.expectRevert(SharedFund.NotVetoable.selector);
        guarded.veto(id);

        uint256 replace = _propose(guarded, A, SharedFund.Kind.ReplaceMember, C, uint160(outsider));
        assertEq(guarded.requiredApprovals(replace), 4);
        _vote(guarded, replace, A, true);
        _vote(guarded, replace, B, true);
        _vote(guarded, replace, D, true);
        _vote(guarded, replace, E, true);
        vm.warp(guarded.getProposal(replace).executableAt);
        assertEq(uint8(guarded.state(replace)), uint8(SharedFund.State.Executable));
        vm.prank(C);
        vm.expectRevert(SharedFund.NotVetoable.selector);
        guarded.veto(replace);
    }

    // ------------------------------------------------------------ T-37, T-38 (cancel, execute)

    /// T-37: the proposer cannot cancel an `Executed`, `Expired` or `Superseded` proposal (nor a `Rejected`, `Vetoed`
    /// or already `Cancelled` one).
    function test_T37_cannotCancelFinishedProposal() public {
        _contribute(fund, A, 10);
        bytes4 notCancellable = SharedFund.NotCancellable.selector;

        uint256 executed = _pass(fund, SharedFund.Kind.Spend, payee, 1, _list(A, B));
        vm.prank(A);
        vm.expectRevert(notCancellable);
        fund.cancel(executed);

        uint256 expired = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        vm.warp(block.timestamp + VOTING);
        vm.prank(A);
        vm.expectRevert(notCancellable);
        fund.cancel(expired);

        uint256 approvedExpired = _timelocked(fund, _list(A, B));
        vm.warp(fund.getProposal(approvedExpired).executionDeadline);
        assertEq(uint8(fund.state(approvedExpired)), uint8(SharedFund.State.Expired));
        vm.prank(A);
        vm.expectRevert(notCancellable);
        fund.cancel(approvedExpired);

        uint256 rejected = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _vote(fund, rejected, B, false);
        _vote(fund, rejected, C, false);
        vm.prank(A);
        vm.expectRevert(notCancellable);
        fund.cancel(rejected);

        uint256 cancelled = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        vm.prank(A);
        fund.cancel(cancelled);
        vm.prank(A);
        vm.expectRevert(notCancellable);
        fund.cancel(cancelled);

        uint256 superseded = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        vm.prank(C);
        fund.leave();
        vm.prank(A);
        vm.expectRevert(notCancellable);
        fund.cancel(superseded);

        _contribute(guarded, A, 10);
        uint256 vetoed = _timelocked(guarded, _list(A, B, C));
        vm.prank(D);
        guarded.veto(vetoed);
        vm.prank(E);
        guarded.veto(vetoed);
        vm.prank(A);
        vm.expectRevert(notCancellable);
        guarded.cancel(vetoed);
    }

    /// T-38: execute reverts `NotExecutable()` when `Active`; `Timelocked` at `executableAt − 1`; at
    /// `executionDeadline`; `Vetoed`; `Superseded`; a second time (and `Rejected`, `Cancelled`).
    function test_T38_executeNeedsExecutable() public {
        _contribute(guarded, A, 100);
        bytes4 notExecutable = SharedFund.NotExecutable.selector;

        uint256 active = _propose(guarded, A, SharedFund.Kind.Spend, payee, 1);
        vm.expectRevert(notExecutable);
        guarded.execute(active);

        uint256 waiting = _timelocked(guarded, _list(A, B, C));
        vm.warp(guarded.getProposal(waiting).executableAt - 1);
        vm.expectRevert(notExecutable);
        guarded.execute(waiting);
        vm.warp(guarded.getProposal(waiting).executionDeadline);
        vm.expectRevert(notExecutable);
        guarded.execute(waiting);

        uint256 vetoed = _timelocked(guarded, _list(A, B, C));
        vm.prank(D);
        guarded.veto(vetoed);
        vm.prank(E);
        guarded.veto(vetoed);
        vm.warp(guarded.getProposal(vetoed).executableAt);
        vm.expectRevert(notExecutable);
        guarded.execute(vetoed);

        uint256 rejected = _propose(guarded, A, SharedFund.Kind.Spend, payee, 1);
        _vote(guarded, rejected, B, false);
        _vote(guarded, rejected, C, false);
        _vote(guarded, rejected, D, false);
        vm.expectRevert(notExecutable);
        guarded.execute(rejected);

        uint256 cancelled = _timelocked(guarded, _list(A, B, C));
        vm.warp(guarded.getProposal(cancelled).executableAt);
        vm.prank(A);
        guarded.cancel(cancelled);
        vm.expectRevert(notExecutable);
        guarded.execute(cancelled);

        uint256 twice = _timelocked(guarded, _list(A, B, C));
        vm.warp(guarded.getProposal(twice).executableAt);
        guarded.execute(twice);
        vm.expectRevert(notExecutable);
        guarded.execute(twice);

        uint256 superseded = _timelocked(guarded, _list(A, B, C));
        vm.warp(guarded.getProposal(superseded).executableAt);
        vm.prank(E);
        guarded.leave();
        vm.expectRevert(notExecutable);
        guarded.execute(superseded);
    }
}
