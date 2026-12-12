// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundFactory} from "../../src/shared/SharedFundFactory.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev Case ids (T-NN) refer to docs/plan-1112/03-contract.md §11.
contract SharedFundTest is SharedFundBase {
    SharedFund internal fund;

    function setUp() public override {
        super.setUp();
        fund = _make(_list(A, B, C), 2, _simple());
    }

    // ------------------------------------------------------------ factory, constructor (T-01…T-08, T-42)

    /// T-42 (reads, version; fund address and PolicyChanged in test_T42_createFundEmitsAndReadsBack), T-08.
    function test_factoryCreatesFund() public {
        address[] memory members_ = _list(A, B, C);
        vm.expectEmit(false, true, false, true);
        emit SharedFundFactory.FundCreated(address(0), A, "Fund");
        SharedFund created = _make(members_, 2, _policy(3000, 2, WAIT, 1));
        assertEq(created.sharedFundVersion(), 1);
        assertEq(created.name(), "Fund");
        assertEq(address(created.token()), address(usd));
        assertEq(created.threshold(), 2);
        assertEq(created.votingDuration(), VOTING);
        assertEq(created.memberCount(), 3);
        (uint32 bps, uint32 large, uint32 wait, uint32 veto) = created.policy();
        assertEq(abi.encode(bps, large, wait, veto), abi.encode(uint32(3000), uint32(2), WAIT, uint32(1)));
        assertEq(factory.VERSION(), 1);
        assertEq(factory.fundCount(), 2);
        assertEq(factory.fundAt(1), address(created));
        vm.expectRevert(SharedFundFactory.IndexOutOfRange.selector);
        factory.fundAt(2);
    }

    /// T-01, T-02.
    function test_factoryRejectsBadConfig() public {
        vm.expectRevert(SharedFundFactory.InvalidConfig.selector);
        new SharedFundFactory(IERC20(address(0)));
        vm.prank(outsider);
        vm.expectRevert(SharedFundFactory.CreatorNotMember.selector);
        factory.createFund("Fund", _list(A, B), 2, VOTING, _simple());
    }

    /// T-03, T-04, T-05, T-06, T-07.
    function test_constructorValidation() public {
        _expectCreateRevert("", _list(A, B), 2, VOTING, _simple(), SharedFund.InvalidName.selector);
        _expectCreateRevert(string(new bytes(81)), _list(A, B), 2, VOTING, _simple(), SharedFund.InvalidName.selector);
        address[] memory one = new address[](1);
        one[0] = A;
        _expectCreateRevert("F", one, 1, VOTING, _simple(), SharedFund.InvalidMembers.selector);
        address[] memory many = new address[](21);
        many[0] = A;
        for (uint256 i = 1; i < 21; ++i) {
            many[i] = address(uint160(1000 + i));
        }
        _expectCreateRevert("F", many, 11, VOTING, _simple(), SharedFund.InvalidMembers.selector);
        _expectCreateRevert("F", _list(A, address(0)), 2, VOTING, _simple(), SharedFund.InvalidMembers.selector);
        _expectCreateRevert("F", _list(A, address(usd)), 2, VOTING, _simple(), SharedFund.InvalidMembers.selector);
        _expectCreateRevert("F", _list(A, B, B), 2, VOTING, _simple(), SharedFund.InvalidMembers.selector);
        address[] memory four = new address[](4);
        (four[0], four[1], four[2], four[3]) = (A, B, C, D);
        _expectCreateRevert("F", four, 2, VOTING, _simple(), SharedFund.InvalidThreshold.selector);
        _expectCreateRevert("F", four, 5, VOTING, _simple(), SharedFund.InvalidThreshold.selector);
        _expectCreateRevert("F", _list(A, B), 2, 3599, _simple(), SharedFund.InvalidPeriod.selector);
        _expectCreateRevert("F", _list(A, B), 2, 2_592_001, _simple(), SharedFund.InvalidPeriod.selector);
        bytes4 bad = SharedFund.InvalidPolicy.selector;
        _expectCreateRevert("F", _list(A, B), 2, VOTING, _policy(0, 0, 0, 0), bad);
        _expectCreateRevert("F", _list(A, B), 2, VOTING, _policy(0, 0, 59, 0), bad);
        _expectCreateRevert("F", _list(A, B), 2, VOTING, _policy(0, 0, 1_209_601, 0), bad);
        _expectCreateRevert("F", _list(A, B), 2, VOTING, _policy(10_001, 2, WAIT, 0), bad);
        _expectCreateRevert("F", _list(A, B), 2, VOTING, _policy(3000, 0, WAIT, 0), bad);
        _expectCreateRevert("F", _list(A, B), 2, VOTING, _policy(0, 2, WAIT, 0), bad);
        _expectCreateRevert("F", _list(A, B), 2, VOTING, _policy(3000, 21, WAIT, 0), bad);
        _expectCreateRevert("F", _list(A, B), 2, VOTING, _policy(0, 0, WAIT, 21), bad);
    }

    function _expectCreateRevert(
        string memory name_,
        address[] memory members_,
        uint256 threshold_,
        uint256 duration,
        SharedFund.Policy memory policy_,
        bytes4 selector
    ) internal {
        vm.prank(A);
        vm.expectRevert(selector);
        factory.createFund(name_, members_, threshold_, duration, policy_);
    }

    // ------------------------------------------------------------ money in (T-09, T-10, T-41, T-43, T-44)

    /// T-09, T-10, T-41.
    function test_moneyInErrors() public {
        usd.mint(outsider, 100);
        vm.startPrank(outsider);
        usd.approve(address(fund), 100);
        vm.expectRevert(SharedFund.NotMember.selector);
        fund.contribute(100);
        vm.expectRevert(SharedFund.InvalidAmount.selector);
        fund.donate(0);
        vm.stopPrank();
        vm.prank(A);
        vm.expectRevert(SharedFund.InvalidAmount.selector);
        fund.contribute(0);
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(fund), 0, 100));
        fund.contribute(100);
    }

    /// T-43, T-44.
    function test_donationsAndDirectTransfersGoToCommonPool() public {
        _contribute(fund, A, 100);
        _wallet(fund, outsider, 50);
        vm.expectEmit(true, false, false, true, address(fund));
        emit SharedFund.Donated(outsider, 50);
        vm.prank(outsider);
        fund.donate(50);
        _donate(fund, B, 30);
        usd.mint(address(fund), 20);
        assertEq(fund.memberCapital(), 100);
        assertEq(fund.totalShares(), 100e6);
        assertEq(fund.commonPool(), 100);
        assertEq(fund.totalDonated(), 80);
        assertEq(fund.previewExit(A), 100);
        assertEq(fund.previewExit(B), 0);
    }

    /// T-15, T-16.
    function test_leaveErrors() public {
        vm.prank(outsider);
        vm.expectRevert(SharedFund.NotMember.selector);
        fund.leave();
        SharedFund pair = _make(_list(A, B), 2, _simple());
        vm.prank(B);
        pair.leave();
        vm.prank(A);
        vm.expectRevert(SharedFund.CannotLeave.selector);
        pair.leave();
    }

    // ------------------------------------------------------------ proposal validation (T-17…T-28)

    /// T-17, T-18, T-19, T-20, T-21, T-24, T-25, T-26, T-27, T-28; part of T-22 and T-23.
    function test_createProposalErrors() public {
        _expectProposeRevert(outsider, SharedFund.Kind.Spend, payee, 1, "x", SharedFund.NotMember.selector);
        _expectProposeRevert(A, SharedFund.Kind.Spend, payee, 1, "", SharedFund.InvalidDescription.selector);
        _expectProposeRevert(
            A, SharedFund.Kind.Spend, payee, 1, string(new bytes(281)), SharedFund.InvalidDescription.selector
        );
        bytes4 recipient = SharedFund.InvalidRecipient.selector;
        _expectProposeRevert(A, SharedFund.Kind.Spend, address(0), 1, "x", recipient);
        _expectProposeRevert(A, SharedFund.Kind.Spend, address(fund), 1, "x", recipient);
        _expectProposeRevert(A, SharedFund.Kind.Spend, address(usd), 1, "x", recipient);
        _expectProposeRevert(A, SharedFund.Kind.Spend, payee, 0, "x", SharedFund.InvalidAmount.selector);
        bytes4 payload = SharedFund.InvalidPayload.selector;
        _expectProposeRevert(A, SharedFund.Kind.AddMember, D, 1, "x", payload);
        _expectProposeRevert(A, SharedFund.Kind.SetThreshold, D, 3, "x", payload);
        _expectProposeRevert(A, SharedFund.Kind.Dissolve, payee, 1, "x", payload);
        _expectProposeRevert(A, SharedFund.Kind.AddMember, address(usd), 0, "x", SharedFund.InvalidAccount.selector);
        bytes4 change = SharedFund.InvalidMemberChange.selector;
        _expectProposeRevert(A, SharedFund.Kind.AddMember, B, 0, "x", change);
        _expectProposeRevert(A, SharedFund.Kind.RemoveMember, outsider, 0, "x", change);
        _expectProposeRevert(A, SharedFund.Kind.ReplaceMember, B, uint160(C), "x", change);
        _expectProposeRevert(A, SharedFund.Kind.ReplaceMember, B, 0, "x", SharedFund.InvalidAccount.selector);
        _expectProposeRevert(
            A, SharedFund.Kind.ReplaceMember, B, uint256(1) << 160, "x", SharedFund.InvalidAccount.selector
        );
        _expectProposeRevert(A, SharedFund.Kind.SetThreshold, address(0), 1, "x", SharedFund.InvalidThreshold.selector);
        _expectProposeRevert(A, SharedFund.Kind.SetThreshold, address(0), 4, "x", SharedFund.InvalidThreshold.selector);
        _expectProposeRevert(
            A, SharedFund.Kind.SetThreshold, address(0), 2, "x", SharedFund.ThresholdUnchanged.selector
        );
        uint256 badPolicy = fund.packPolicy(_policy(0, 0, 0, 0));
        _expectProposeRevert(
            A, SharedFund.Kind.SetPolicy, address(0), badPolicy, "x", SharedFund.InvalidPolicy.selector
        );
        uint256 sameSimple = fund.packPolicy(_simple());
        _expectProposeRevert(
            A,
            SharedFund.Kind.SetPolicy,
            address(0),
            sameSimple | (uint256(1) << 128),
            "x",
            SharedFund.InvalidPolicy.selector
        );
        _expectProposeRevert(
            A, SharedFund.Kind.SetPolicy, address(0), sameSimple, "x", SharedFund.PolicyUnchanged.selector
        );
        _expectProposeRevert(A, SharedFund.Kind.Dissolve, address(0), 0, "x", recipient);

        SharedFund pair = _make(_list(A, B), 2, _simple());
        vm.prank(A);
        vm.expectRevert(change);
        pair.createProposal(SharedFund.Kind.ReplaceMember, B, uint160(D), "x");
    }

    function _expectProposeRevert(
        address who,
        SharedFund.Kind kind,
        address target,
        uint256 value,
        string memory description,
        bytes4 selector
    ) internal {
        vm.prank(who);
        vm.expectRevert(selector);
        fund.createProposal(kind, target, value, description);
    }

    // ------------------------------------------------------------ voting and execution (T-29…T-39, T-45…T-49)

    /// Part of T-29 (all entry points: test_T29_unknownProposal).
    function test_unknownProposal() public {
        vm.expectRevert(SharedFund.UnknownProposal.selector);
        fund.state(0);
        vm.expectRevert(SharedFund.UnknownProposal.selector);
        fund.getProposal(0);
        vm.prank(A);
        vm.expectRevert(SharedFund.UnknownProposal.selector);
        fund.vote(0, true);
        vm.expectRevert(SharedFund.UnknownProposal.selector);
        fund.execute(0);
    }

    /// T-45; part of T-30 (vote), T-31 (Timelocked), T-32 (change of mind), T-38 (second time).
    function test_spendLifecycleAnyoneExecutes() public {
        _contribute(fund, A, 600);
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 300);
        assertEq(uint8(_state(fund, id)), uint8(SharedFund.State.Active));
        assertEq(fund.requiredApprovals(id), 2);

        vm.prank(outsider);
        vm.expectRevert(SharedFund.NotMember.selector);
        fund.vote(id, true);
        _vote(fund, id, A, true);
        vm.prank(A);
        vm.expectRevert(SharedFund.AlreadyVoted.selector);
        fund.vote(id, false);

        uint64 expectedAt = uint64(block.timestamp + WAIT);
        vm.expectEmit(true, false, false, true, address(fund));
        emit SharedFund.ProposalApproved(id, expectedAt, expectedAt + 7 days);
        _vote(fund, id, B, true);
        assertEq(uint8(_state(fund, id)), uint8(SharedFund.State.Timelocked));
        vm.prank(C);
        vm.expectRevert(SharedFund.NotActive.selector);
        fund.vote(id, true);

        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(id);
        vm.warp(expectedAt);
        vm.prank(outsider);
        fund.execute(id);
        assertEq(usd.balanceOf(payee), 300);
        assertEq(fund.memberCapital(), 300);
        assertEq(uint8(_state(fund, id)), uint8(SharedFund.State.Executed));
        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(id);
    }

    /// T-48.
    function test_recipientCanExecute() public {
        _contribute(fund, A, 100);
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 100);
        _vote(fund, id, A, true);
        _vote(fund, id, B, true);
        vm.warp(block.timestamp + WAIT);
        vm.prank(payee);
        fund.execute(id);
        assertEq(usd.balanceOf(payee), 100);
    }

    /// T-46.
    function test_rejection() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _vote(fund, id, B, false);
        vm.expectEmit(true, false, false, false, address(fund));
        emit SharedFund.ProposalRejected(id);
        _vote(fund, id, C, false);
        assertEq(uint8(_state(fund, id)), uint8(SharedFund.State.Rejected));
    }

    /// T-36.
    function test_cancel() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        vm.prank(B);
        vm.expectRevert(SharedFund.NotProposer.selector);
        fund.cancel(id);
        _vote(fund, id, A, true);
        _vote(fund, id, B, true);
        vm.prank(A);
        fund.cancel(id);
        assertEq(uint8(_state(fund, id)), uint8(SharedFund.State.Cancelled));
        vm.prank(A);
        vm.expectRevert(SharedFund.NotCancellable.selector);
        fund.cancel(id);
    }

    /// T-49, T-33, T-35; part of T-34 (Active).
    function test_vetoByEnoughMembersIncludingApprover() public {
        SharedFund guarded = _make(_five(), 3, _policy(0, 0, WAIT, 2));
        _contribute(guarded, A, 100);
        uint256 id = _propose(guarded, A, SharedFund.Kind.Spend, payee, 50);
        vm.prank(D);
        vm.expectRevert(SharedFund.NotVetoable.selector);
        guarded.veto(id);
        _vote(guarded, id, A, true);
        _vote(guarded, id, B, true);
        _vote(guarded, id, C, true);
        vm.prank(C);
        guarded.veto(id);
        vm.prank(C);
        vm.expectRevert(SharedFund.AlreadyVetoed.selector);
        guarded.veto(id);
        vm.expectEmit(true, false, false, false, address(guarded));
        emit SharedFund.ProposalVetoed(id);
        vm.prank(D);
        guarded.veto(id);
        assertEq(uint8(_state(guarded, id)), uint8(SharedFund.State.Vetoed));
        vm.warp(block.timestamp + WAIT);
        vm.expectRevert(SharedFund.NotExecutable.selector);
        guarded.execute(id);

        uint256 other = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _vote(fund, other, A, true);
        _vote(fund, other, B, true);
        vm.prank(C);
        vm.expectRevert(SharedFund.VetoDisabled.selector);
        fund.veto(other);
    }

    /// T-39, INV-05.
    function test_insufficientBalanceCanRetry() public {
        _contribute(fund, A, 400);
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 500);
        _vote(fund, id, A, true);
        _vote(fund, id, B, true);
        vm.warp(block.timestamp + WAIT);
        vm.expectRevert(SharedFund.InsufficientBalance.selector);
        fund.execute(id);
        assertEq(uint8(_state(fund, id)), uint8(SharedFund.State.Executable));
        _donate(fund, outsider, 100);
        fund.execute(id);
        assertEq(usd.balanceOf(payee), 500);
        assertEq(fund.memberCapital(), 0);
    }

    // ------------------------------------------------------------ members (T-50…T-57)

    /// T-52.
    function test_leaveSupersedesOpenProposals() public {
        SharedFund five = _make(_five(), 3, _simple());
        _contribute(five, D, 200);
        _contribute(five, A, 300);
        uint256 id = _propose(five, A, SharedFund.Kind.Spend, payee, 100);
        _vote(five, id, A, true);
        _vote(five, id, B, true);
        _vote(five, id, C, true);
        uint256 expected = five.previewExit(D);
        assertEq(expected, 200);
        vm.expectEmit(false, false, false, true, address(five));
        emit SharedFund.EpochAdvanced(1);
        vm.prank(D);
        five.leave();
        assertEq(usd.balanceOf(D), expected);
        assertEq(uint8(_state(five, id)), uint8(SharedFund.State.Superseded));
        vm.warp(block.timestamp + WAIT);
        vm.expectRevert(SharedFund.NotExecutable.selector);
        five.execute(id);
    }

    /// T-53.
    function test_removedMemberIsPaid() public {
        _contribute(fund, C, 250);
        uint256 expected = fund.previewExit(C);
        uint256 id = _ready(fund, SharedFund.Kind.RemoveMember, C, 0, _list(A, B));
        vm.expectEmit(true, false, false, true, address(fund));
        emit SharedFund.MemberExited(C, 1, 250e6, 250);
        fund.execute(id);
        assertEq(usd.balanceOf(C), expected);
        assertFalse(fund.isMember(C));
        assertEq(fund.memberCount(), 2);
    }

    /// T-54 (values; events in test_T54_thresholdChangedFollowsMemberCount).
    function test_thresholdFollowsMemberCount() public {
        _pass(fund, SharedFund.Kind.AddMember, D, 0, _list(A, B));
        assertEq(fund.memberCount(), 4);
        assertEq(fund.threshold(), 3);

        SharedFund five = _make(_five(), 5, _simple());
        vm.prank(E);
        five.leave();
        assertEq(five.threshold(), 4);
    }

    /// T-55, INV-18.
    function test_lateMemberCannotVoteOnOldProposal() public {
        uint256 old = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _pass(fund, SharedFund.Kind.AddMember, D, 0, _list(A, B));
        vm.prank(D);
        vm.expectRevert(SharedFund.NotActive.selector);
        fund.vote(old, true);
    }

    /// T-56, INV-47.
    function test_requiredIsFixedAtCreation() public {
        SharedFund tiered = _make(_five(), 3, _policy(3000, 4, WAIT, 0));
        _contribute(tiered, A, 10_000_000);
        uint256 id = _propose(tiered, A, SharedFund.Kind.Spend, payee, 3_500_000);
        assertEq(tiered.requiredApprovals(id), 4);
        _vote(tiered, id, A, true);
        _vote(tiered, id, B, true);
        _vote(tiered, id, C, true);
        _donate(tiered, outsider, 5_000_000);
        assertEq(tiered.requiredApprovals(id), 4);
        assertEq(uint8(_state(tiered, id)), uint8(SharedFund.State.Active));
    }

    /// T-57, INV-47.
    function test_largeSpendNeedsMoreApprovals() public {
        SharedFund tiered = _make(_five(), 3, _policy(3000, 4, WAIT, 0));
        _contribute(tiered, A, 10_000_000);
        assertEq(tiered.requiredApprovals(_propose(tiered, A, SharedFund.Kind.Spend, payee, 3_000_000)), 3);
        assertEq(tiered.requiredApprovals(_propose(tiered, A, SharedFund.Kind.Spend, payee, 3_500_000)), 4);
        assertEq(tiered.requiredApprovals(_propose(tiered, A, SharedFund.Kind.SetThreshold, address(0), 4)), 4);
    }

    /// T-50.
    function test_replacedMemberVetoesAlone() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.ReplaceMember, C, uint160(D));
        assertEq(fund.requiredApprovals(id), 2);
        vm.prank(C);
        fund.veto(id);
        assertEq(uint8(_state(fund, id)), uint8(SharedFund.State.Vetoed));

        uint256 second = _propose(fund, A, SharedFund.Kind.ReplaceMember, C, uint160(D));
        _vote(fund, second, A, true);
        _vote(fund, second, B, true);
        assertEq(uint8(_state(fund, second)), uint8(SharedFund.State.Timelocked));
        vm.prank(C);
        fund.veto(second);
        assertEq(uint8(_state(fund, second)), uint8(SharedFund.State.Vetoed));
    }

    /// T-51.
    function test_replaceMemberMovesSeatAndShares() public {
        _contribute(fund, C, 100);
        uint256 id = _propose(fund, A, SharedFund.Kind.ReplaceMember, C, uint160(D));
        _vote(fund, id, A, true);
        _vote(fund, id, B, true);
        assertEq(fund.getProposal(id).executableAt, block.timestamp + 3 days);
        vm.warp(block.timestamp + 3 days - 1);
        vm.expectRevert(SharedFund.NotExecutable.selector);
        fund.execute(id);
        vm.warp(block.timestamp + 1);
        fund.execute(id);
        assertTrue(fund.isMember(D));
        assertFalse(fund.isMember(C));
        assertEq(fund.sharesOf(D), 100e6);
        assertEq(fund.contributedBy(D), 100);
        assertEq(fund.sharesOf(C), 0);
        assertEq(fund.members()[2], D);
    }

    /// Execution of SetThreshold and SetPolicy (03 §7.6), INV-19.
    function test_setThresholdAndPolicy() public {
        _pass(fund, SharedFund.Kind.SetThreshold, address(0), 3, _list(A, B));
        assertEq(fund.threshold(), 3);
        _pass(fund, SharedFund.Kind.SetPolicy, address(0), fund.packPolicy(_policy(0, 0, 600, 1)), _list(A, B, C));
        (,, uint32 wait, uint32 veto) = fund.policy();
        assertEq(wait, 600);
        assertEq(veto, 1);
        assertEq(fund.epoch(), 2);
    }

    // ------------------------------------------------------------ requests and evidence (T-40, T-58)

    /// T-40, T-58; part of T-30 (attachEvidence).
    function test_requestProposalAndEvidence() public {
        bytes32 digest = keccak256("request");
        vm.prank(A);
        vm.expectRevert(SharedFund.InvalidEvidence.selector);
        fund.createRequestProposal(payee, 10, "Buy", bytes32(0));
        vm.expectEmit(true, true, false, true, address(fund));
        emit SharedFund.EvidenceAttached(0, A, digest, "Request details");
        vm.prank(A);
        uint256 id = fund.createRequestProposal(payee, 10, "Buy", digest);
        assertEq(fund.requestHash(id), digest);
        assertEq(fund.getProposal(id).recipient, payee);

        vm.startPrank(B);
        vm.expectRevert(SharedFund.InvalidEvidence.selector);
        fund.attachEvidence(id, bytes32(0), "Receipt");
        vm.expectRevert(SharedFund.InvalidEvidence.selector);
        fund.attachEvidence(id, digest, "");
        vm.expectRevert(SharedFund.InvalidEvidence.selector);
        fund.attachEvidence(id, digest, string(new bytes(81)));
        fund.attachEvidence(id, digest, "Receipt");
        vm.stopPrank();
        vm.prank(outsider);
        vm.expectRevert(SharedFund.NotMember.selector);
        fund.attachEvidence(id, digest, "Receipt");
    }

    // ------------------------------------------------------------ dissolve and claim (T-12…T-14, T-59)

    /// T-59, T-12, T-13, T-14, INV-43, INV-44.
    function test_dissolveThenClaim() public {
        _contribute(fund, A, 300);
        _contribute(fund, B, 100);
        _donate(fund, outsider, 60);
        vm.prank(A);
        vm.expectRevert(SharedFund.NotClosed.selector);
        fund.claim();
        uint256 open = _propose(fund, C, SharedFund.Kind.Spend, payee, 1);
        address charity = makeAddr("charity");

        uint256 dissolve = _ready(fund, SharedFund.Kind.Dissolve, charity, 0, _list(A, B));
        vm.expectEmit(true, false, false, true, address(fund));
        emit SharedFund.FundClosed(1, 460, 400, charity, 60);
        fund.execute(dissolve);
        assertTrue(fund.closed());
        assertEq(usd.balanceOf(charity), 60);
        assertEq(uint8(_state(fund, open)), uint8(SharedFund.State.Superseded));

        _expectClosed();

        assertEq(fund.previewClaim(A), 300);
        vm.prank(A);
        assertEq(fund.claim(), 300);
        vm.prank(C);
        assertEq(fund.claim(), 0);
        // Tokens sent after closing go to the last member to claim.
        usd.mint(address(fund), 7);
        vm.prank(B);
        assertEq(fund.claim(), 107);
        assertEq(usd.balanceOf(address(fund)), 0);
        vm.prank(outsider);
        vm.expectRevert(SharedFund.NotMember.selector);
        fund.claim();
    }

    function _expectClosed() internal {
        usd.mint(A, 10);
        vm.startPrank(A);
        usd.approve(address(fund), 10);
        vm.expectRevert(SharedFund.Closed.selector);
        fund.contribute(10);
        vm.expectRevert(SharedFund.Closed.selector);
        fund.donate(10);
        vm.expectRevert(SharedFund.Closed.selector);
        fund.createProposal(SharedFund.Kind.Spend, payee, 1, "x");
        vm.expectRevert(SharedFund.Closed.selector);
        fund.leave();
        vm.stopPrank();
    }
}
