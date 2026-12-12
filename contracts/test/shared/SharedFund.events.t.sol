// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev Every event of 03 §8 that the other files do not pin field by field. Each `vm.expectEmit(address)` checks
///      every topic and the whole data, so a wrong field fails the test.
contract SharedFundEventsTest is SharedFundBase {
    SharedFund internal fund;

    function setUp() public override {
        super.setUp();
        fund = _make(_list(A, B, C), 2, _simple());
    }

    /// §8 `Contributed`: the first contribution mints `x · 10⁶` units, a later one `x · S / MC`.
    function test_contributedCarriesAmountAndUnits() public {
        _wallet(fund, A, 100);
        vm.expectEmit(address(fund));
        emit SharedFund.Contributed(A, 100, 100e6);
        vm.prank(A);
        fund.contribute(100);

        _wallet(fund, B, 50);
        vm.expectEmit(address(fund));
        emit SharedFund.Contributed(B, 50, 50e6);
        vm.prank(B);
        fund.contribute(50);
        assertEq(fund.sharesOf(B), 50e6);
    }

    /// T-43: a member's donation emits `Donated` too and leaves `MC` and `S` alone.
    function test_T43_memberDonationEmits() public {
        _contribute(fund, A, 100);
        _wallet(fund, B, 30);
        vm.expectEmit(address(fund));
        emit SharedFund.Donated(B, 30);
        vm.prank(B);
        fund.donate(30);
        assertEq(fund.memberCapital(), 100);
        assertEq(fund.totalShares(), 100e6);
        assertEq(fund.sharesOf(B), 0);
        assertEq(fund.commonPool(), 30);
    }

    /// §8 `MemberExited` with reason 0 (leave): units burned and payout, then the epoch advances.
    function test_leaveEmitsExitedWithReasonZero() public {
        _contribute(fund, A, 100);
        _contribute(fund, C, 60);
        vm.expectEmit(address(fund));
        emit SharedFund.MemberExited(C, 0, 60e6, 60);
        vm.expectEmit(address(fund));
        emit SharedFund.EpochAdvanced(1);
        vm.prank(C);
        assertEq(fund.leave(), 60);
    }

    /// §8 `MemberExited` with reason 2 (claim after dissolution); the last member takes the whole balance.
    function test_claimEmitsExitedWithReasonTwo() public {
        _contribute(fund, A, 300);
        _contribute(fund, B, 100);
        _donate(fund, outsider, 60);
        _pass(fund, SharedFund.Kind.Dissolve, payee, 0, _list(A, B));

        vm.expectEmit(address(fund));
        emit SharedFund.MemberExited(A, 2, 300e6, 300);
        vm.prank(A);
        fund.claim();
        vm.expectEmit(address(fund));
        emit SharedFund.MemberExited(C, 2, 0, 0);
        vm.prank(C);
        fund.claim();
        vm.expectEmit(address(fund));
        emit SharedFund.MemberExited(B, 2, 100e6, 100);
        vm.prank(B);
        fund.claim();
        assertEq(usd.balanceOf(address(fund)), 0);
    }

    /// §8 `ProposalCreated`: every field, with a 280-byte description and `deadline = now + votingDuration`.
    function test_proposalCreatedCarriesEveryField() public {
        string memory text = string(_bytes(280));
        uint64 deadline = uint64(block.timestamp + VOTING);
        vm.expectEmit(address(fund));
        emit SharedFund.ProposalCreated(0, B, payee, 7, deadline, SharedFund.Kind.Spend, text);
        vm.prank(B);
        fund.createProposal(SharedFund.Kind.Spend, payee, 7, text);

        uint256 packed = fund.packPolicy(_policy(0, 0, WAIT * 2, 1));
        vm.expectEmit(address(fund));
        emit SharedFund.ProposalCreated(1, C, address(0), packed, deadline, SharedFund.Kind.SetPolicy, "p");
        vm.prank(C);
        fund.createProposal(SharedFund.Kind.SetPolicy, address(0), packed, "p");
    }

    /// §8 `VoteCast` for an approval and for a rejection.
    function test_voteCastCarriesTheChoice() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        vm.expectEmit(address(fund));
        emit SharedFund.VoteCast(id, A, true);
        _vote(fund, id, A, true);
        vm.expectEmit(address(fund));
        emit SharedFund.VoteCast(id, B, false);
        _vote(fund, id, B, false);
        assertEq(fund.getProposal(id).approvals, 1);
        assertEq(fund.getProposal(id).rejections, 1);
    }

    /// §8 `ProposalCancelled` names the proposer.
    function test_proposalCancelledNamesTheProposer() public {
        uint256 id = _propose(fund, B, SharedFund.Kind.Spend, payee, 1);
        vm.expectEmit(address(fund));
        emit SharedFund.ProposalCancelled(id, B);
        vm.prank(B);
        fund.cancel(id);
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Cancelled));
    }

    /// §8 on executing `SetPolicy`: `ProposalExecuted`, then `PolicyChanged` with the new values, then
    /// `EpochAdvanced`.
    function test_setPolicyEmitsPolicyChanged() public {
        SharedFund.Policy memory next = _policy(2500, 3, WAIT * 2, 1);
        uint256 packed = fund.packPolicy(next);
        uint256 id = _ready(fund, SharedFund.Kind.SetPolicy, address(0), packed, _list(A, B));
        vm.expectEmit(address(fund));
        emit SharedFund.ProposalExecuted(id, outsider, address(0), packed);
        vm.expectEmit(address(fund));
        emit SharedFund.PolicyChanged(2500, 3, WAIT * 2, 1);
        vm.expectEmit(address(fund));
        emit SharedFund.EpochAdvanced(1);
        vm.prank(outsider);
        fund.execute(id);
        (uint32 bps, uint32 large, uint32 wait, uint32 veto) = fund.policy();
        assertEq(bps, 2500);
        assertEq(large, 3);
        assertEq(wait, WAIT * 2);
        assertEq(veto, 1);
    }

    /// §8 `EvidenceAttached` from `attachEvidence`, with the caller's label.
    function test_attachEvidenceEmitsTheLabel() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        bytes32 digest = keccak256("receipt");
        string memory label = string(_bytes(80));
        vm.expectEmit(address(fund));
        emit SharedFund.EvidenceAttached(id, C, digest, label);
        vm.prank(C);
        fund.attachEvidence(id, digest, label);
    }

    /// T-59 / §8: executing `Dissolve` emits `ProposalExecuted` with `amount = CP` before `FundClosed`, and
    /// `getProposal(id).amount` becomes `CP`.
    function test_dissolveExecutedCarriesThePool() public {
        _contribute(fund, A, 300);
        _donate(fund, outsider, 60);
        usd.mint(address(fund), 15);
        uint256 id = _ready(fund, SharedFund.Kind.Dissolve, payee, 0, _list(A, B));
        vm.expectEmit(address(fund));
        emit SharedFund.ProposalExecuted(id, C, payee, 75);
        vm.expectEmit(address(fund));
        emit SharedFund.FundClosed(id, 375, 300, payee, 75);
        vm.expectEmit(address(fund));
        emit SharedFund.EpochAdvanced(1);
        vm.prank(C);
        fund.execute(id);
        assertEq(fund.getProposal(id).amount, 75);
        assertEq(usd.balanceOf(payee), 75);
    }

    function _bytes(uint256 length) private pure returns (bytes memory text) {
        text = new bytes(length);
        for (uint256 i; i < length; ++i) {
            text[i] = "a";
        }
    }
}
