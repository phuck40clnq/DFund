// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {TestUSD} from "../src/TestUSD.sol";
import {FundFactory} from "../src/FundFactory.sol";
import {CommunityFund} from "../src/CommunityFund.sol";

/// @dev Signature votes, evidence anchoring and member replacement (wallet recovery).
contract CommunityFundExtrasTest is Test {
    TestUSD internal token;
    FundFactory internal factory;
    CommunityFund internal fund;
    uint256 internal aliceKey = 0xA11CE;
    uint256 internal bobKey = 0xB0B;
    address internal alice;
    address internal bob;
    address internal carol;
    address internal dave;
    address internal erin;
    address internal relayer;
    address internal recipient;

    function setUp() public {
        token = new TestUSD();
        factory = new FundFactory(IERC20(address(token)));
        alice = vm.addr(aliceKey);
        bob = vm.addr(bobKey);
        carol = makeAddr("carol");
        dave = makeAddr("dave");
        erin = makeAddr("erin");
        relayer = makeAddr("relayer");
        recipient = makeAddr("recipient");
        address[] memory initial = new address[](4);
        initial[0] = alice;
        initial[1] = bob;
        initial[2] = carol;
        initial[3] = dave;
        vm.prank(alice);
        fund = CommunityFund(factory.createFund("Extras", initial, 3, 7 days, CommunityFund.Policy(0, 0, 0, 0)));
        _contribute(alice, 60e6);
        _contribute(carol, 40e6);
    }

    // ---- voting by signature ------------------------------------------------------------------------------

    function test_RelayerCanSubmitASignedVote() public {
        uint256 id = _spend();
        bytes memory signature = _signVote(aliceKey, id, true, alice);
        vm.expectEmit(true, true, false, true, address(fund));
        emit CommunityFund.VoteCast(id, alice, true);
        vm.prank(relayer);
        fund.voteBySig(id, true, alice, signature);
        assertEq(fund.votes(id, alice), 1);
        assertEq(fund.getProposal(id).approvals, 1);
    }

    function test_SignedVotesCanApproveAProposal() public {
        uint256 id = _spend();
        vm.startPrank(relayer);
        fund.voteBySig(id, true, alice, _signVote(aliceKey, id, true, alice));
        fund.voteBySig(id, true, bob, _signVote(bobKey, id, true, bob));
        vm.stopPrank();
        vm.prank(carol);
        fund.vote(id, true);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Approved));
    }

    function test_SignatureCannotBeReplayedOrSwitchedToAnotherChoice() public {
        uint256 id = _spend();
        bytes memory signature = _signVote(aliceKey, id, true, alice);
        vm.prank(relayer);
        fund.voteBySig(id, true, alice, signature);
        vm.prank(relayer);
        vm.expectRevert(CommunityFund.AlreadyVoted.selector);
        fund.voteBySig(id, true, alice, signature);
        // The same signature does not authorise the opposite vote.
        vm.prank(relayer);
        vm.expectRevert(CommunityFund.InvalidSignature.selector);
        fund.voteBySig(id, false, bob, signature);
    }

    function test_SignatureFromAnotherKeyOrProposalIsRejected() public {
        uint256 id = _spend();
        uint256 other = _spend();
        bytes memory wrongKey = _signVote(bobKey, id, true, alice);
        bytes memory wrongProposal = _signVote(aliceKey, id, true, alice);
        vm.startPrank(relayer);
        vm.expectRevert(CommunityFund.InvalidSignature.selector);
        fund.voteBySig(id, true, alice, wrongKey);
        vm.expectRevert(CommunityFund.InvalidSignature.selector);
        fund.voteBySig(other, true, alice, wrongProposal);
        vm.stopPrank();
    }

    function test_SignatureForAnotherFundIsRejected() public {
        address[] memory initial = new address[](2);
        initial[0] = alice;
        initial[1] = bob;
        vm.prank(alice);
        CommunityFund twin =
            CommunityFund(factory.createFund("Twin", initial, 2, 7 days, CommunityFund.Policy(0, 0, 0, 0)));
        vm.prank(alice);
        uint256 id = twin.createProposal(CommunityFund.Kind.Spend, recipient, 1e6, "Twin spend");
        uint256 same = _spend();
        assertEq(id, same);
        // Signed for `fund`, replayed against `twin`.
        bytes memory signature = _signVote(aliceKey, id, true, alice);
        vm.prank(relayer);
        vm.expectRevert(CommunityFund.InvalidSignature.selector);
        twin.voteBySig(id, true, alice, signature);
    }

    function test_SignedVoteNeedsAMemberAndAnOpenProposal() public {
        uint256 id = _spend();
        uint256 strangerKey = 0xDEAD;
        address stranger = vm.addr(strangerKey);
        bytes memory strangerVote = _signVote(strangerKey, id, true, stranger);
        vm.prank(relayer);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.voteBySig(id, true, stranger, strangerVote);

        bytes memory bobVote = _signVote(bobKey, id, true, bob);
        vm.prank(alice);
        fund.cancel(id);
        vm.prank(relayer);
        vm.expectRevert(CommunityFund.NotActive.selector);
        fund.voteBySig(id, true, bob, bobVote);
    }

    // ---- evidence -----------------------------------------------------------------------------------------

    function test_MembersAnchorEvidenceToAProposal() public {
        uint256 id = _spend();
        bytes32 digest = sha256("receipt.pdf bytes");
        vm.expectEmit(true, true, false, true, address(fund));
        emit CommunityFund.EvidenceAttached(id, bob, digest, "Hotel invoice");
        vm.prank(bob);
        fund.attachEvidence(id, digest, "Hotel invoice");
    }

    function test_EvidenceInputsAreChecked() public {
        uint256 id = _spend();
        bytes32 digest = sha256("x");
        string memory tooLong = "0123456789012345678901234567890123456789012345678901234567890123456789012345678901";
        vm.startPrank(bob);
        vm.expectRevert(CommunityFund.InvalidEvidence.selector);
        fund.attachEvidence(id, bytes32(0), "Empty hash");
        vm.expectRevert(CommunityFund.InvalidEvidence.selector);
        fund.attachEvidence(id, digest, "");
        vm.expectRevert(CommunityFund.InvalidEvidence.selector);
        fund.attachEvidence(id, digest, tooLong);
        vm.expectRevert(CommunityFund.UnknownProposal.selector);
        fund.attachEvidence(99, digest, "Missing");
        vm.stopPrank();
        vm.prank(erin);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.attachEvidence(id, digest, "Outsider");
    }

    // ---- replacing a member (wallet recovery) -------------------------------------------------------------

    function test_ReplaceMemberMovesSeatAndShareAfterTheRecoveryDelay() public {
        uint256 id = _replace(carol, erin);
        // Every member but the one being replaced must approve.
        assertEq(fund.requiredApprovals(id), 3);
        _approve(id, alice, bob, dave);
        vm.prank(alice);
        vm.expectRevert(CommunityFund.MustQueueFirst.selector);
        fund.execute(id);

        vm.prank(alice);
        fund.queue(id);
        vm.warp(block.timestamp + 3 days - 1);
        vm.prank(alice);
        vm.expectRevert(CommunityFund.TimelockActive.selector);
        fund.execute(id);
        vm.warp(block.timestamp + 1);

        uint256 shareBefore = fund.shareOf(carol);
        assertEq(shareBefore, 40e6);
        vm.prank(alice);
        fund.execute(id);
        assertFalse(fund.isMember(carol));
        assertTrue(fund.isMember(erin));
        assertEq(fund.members().length, 4);
        assertEq(fund.contributions(carol), 0);
        assertEq(fund.contributions(erin), 40e6);
        assertEq(fund.shareOf(erin), shareBefore);
        assertEq(fund.totalContributions(), 100e6);
        assertEq(token.balanceOf(address(fund)), 100e6);
        assertEq(fund.epoch(), 1);

        vm.prank(carol);
        vm.expectRevert(CommunityFund.NotMember.selector);
        fund.contribute(1);
        // The new wallet is a full member and can take the share out.
        vm.prank(erin);
        fund.leave();
        assertEq(token.balanceOf(erin), 40e6);
    }

    function test_TheMemberBeingReplacedCanVetoAlone() public {
        uint256 id = _replace(carol, erin);
        _approve(id, alice, bob, dave);
        vm.prank(alice);
        fund.queue(id);
        // The fund has no veto setting, so only the member concerned may veto, and nobody else can.
        vm.prank(bob);
        vm.expectRevert(CommunityFund.VetoDisabled.selector);
        fund.veto(id);
        vm.prank(carol);
        fund.veto(id);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Vetoed));
        vm.warp(block.timestamp + 4 days);
        vm.prank(alice);
        vm.expectRevert(CommunityFund.NotApproved.selector);
        fund.execute(id);
        assertTrue(fund.isMember(carol));
        assertFalse(fund.isMember(erin));
    }

    function test_ReplacementCannotBeVetoedAfterTheWindow() public {
        uint256 id = _replace(carol, erin);
        _approve(id, alice, bob, dave);
        vm.prank(alice);
        fund.queue(id);
        vm.warp(block.timestamp + 3 days);
        vm.prank(carol);
        vm.expectRevert(CommunityFund.VetoWindowClosed.selector);
        fund.veto(id);
    }

    function test_OneMemberCannotReplaceAnotherAlone() public {
        uint256 id = _replace(carol, erin);
        vm.prank(alice);
        fund.vote(id, true);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Active));
        vm.prank(bob);
        fund.vote(id, true);
        assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Active));
    }

    function test_ReplacementNeedsAtLeastThreeMembers() public {
        vm.prank(dave);
        fund.leave();
        assertEq(fund.members().length, 3);
        vm.prank(alice);
        uint256 id = fund.createProposal(CommunityFund.Kind.ReplaceMember, carol, uint256(uint160(erin)), "Recover");
        assertEq(fund.requiredApprovals(id), 2);
        vm.prank(carol);
        fund.leave();
        vm.prank(alice);
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.createProposal(CommunityFund.Kind.ReplaceMember, bob, uint256(uint160(erin)), "Too few members");
    }

    function test_InvalidReplacementsAreRejected() public {
        vm.startPrank(alice);
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.createProposal(CommunityFund.Kind.ReplaceMember, erin, uint256(uint160(relayer)), "Not a member");
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.createProposal(CommunityFund.Kind.ReplaceMember, carol, 0, "Zero address");
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.createProposal(CommunityFund.Kind.ReplaceMember, carol, uint256(uint160(bob)), "Already a member");
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.createProposal(CommunityFund.Kind.ReplaceMember, carol, uint256(uint160(carol)), "Same wallet");
        vm.expectRevert(CommunityFund.InvalidMemberChange.selector);
        fund.createProposal(CommunityFund.Kind.ReplaceMember, carol, uint256(1) << 170, "Dirty address bits");
        vm.stopPrank();
    }

    function test_ReplacementWaitsForALongerFundTimelock() public {
        address[] memory initial = new address[](3);
        initial[0] = alice;
        initial[1] = bob;
        initial[2] = carol;
        vm.prank(alice);
        CommunityFund slow =
            CommunityFund(factory.createFund("Slow", initial, 2, 7 days, CommunityFund.Policy(0, 0, 7 days, 0)));
        vm.prank(alice);
        uint256 id = slow.createProposal(CommunityFund.Kind.ReplaceMember, carol, uint256(uint160(erin)), "Recover");
        vm.prank(alice);
        slow.vote(id, true);
        vm.prank(bob);
        slow.vote(id, true);
        vm.prank(alice);
        slow.queue(id);
        vm.warp(block.timestamp + 4 days);
        vm.prank(alice);
        vm.expectRevert(CommunityFund.TimelockActive.selector);
        slow.execute(id);
        vm.warp(block.timestamp + 3 days);
        vm.prank(alice);
        slow.execute(id);
        assertTrue(slow.isMember(erin));
    }

    function test_ReplacementSupersedesOpenProposals() public {
        uint256 spend = _spend();
        uint256 id = _replace(carol, erin);
        _approve(id, alice, bob, dave);
        vm.prank(alice);
        fund.queue(id);
        vm.warp(block.timestamp + 3 days);
        vm.prank(alice);
        fund.execute(id);
        assertEq(uint8(fund.state(spend)), uint8(CommunityFund.State.Superseded));
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    function _contribute(address member, uint256 amount) internal {
        token.mint(member, amount);
        vm.startPrank(member);
        token.approve(address(fund), amount);
        fund.contribute(amount);
        vm.stopPrank();
    }

    function _spend() internal returns (uint256 id) {
        vm.prank(alice);
        id = fund.createProposal(CommunityFund.Kind.Spend, recipient, 1e6, "Pay");
    }

    function _replace(address lost, address fresh) internal returns (uint256 id) {
        vm.prank(alice);
        id = fund.createProposal(CommunityFund.Kind.ReplaceMember, lost, uint256(uint160(fresh)), "Lost wallet");
    }

    function _approve(uint256 id, address first, address second, address third) internal {
        vm.prank(first);
        fund.vote(id, true);
        vm.prank(second);
        fund.vote(id, true);
        vm.prank(third);
        fund.vote(id, true);
    }

    function _signVote(uint256 key, uint256 id, bool approve, address voter) internal view returns (bytes memory) {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256(bytes("DFund Community Fund")),
                keccak256(bytes("1")),
                block.chainid,
                address(fund)
            )
        );
        bytes32 structHash = keccak256(abi.encode(fund.VOTE_TYPEHASH(), id, approve, voter));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, MessageHashUtils.toTypedDataHash(domain, structHash));
        return abi.encodePacked(r, s, v);
    }
}
