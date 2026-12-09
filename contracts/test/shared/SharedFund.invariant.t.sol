// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";
import {SharedFundHandler} from "./SharedFundHandler.t.sol";

/// @dev T-70: invariant test with a handler for every H row of docs/plan-1112/03-contract.md §10, 128 runs × depth 64.
///      The fund starts with 5 members, M = 3, large-spend approval (30 %, 4 votes), a 120 s wait and veto at 2.
///
///      Where each H row is checked:
///      - handler, after every action (`invariant_handlerSawNoViolation`): INV-01 (only exits and executions take
///        tokens out, recipients receive them), INV-04, INV-09, INV-15 (wording decided on 9/12/2026), INV-19,
///        INV-33, INV-34, INV-35, INV-36, INV-37, INV-38, INV-39, INV-43, INV-45;
///      - `invariant_accounting`: INV-01 (totals), INV-20, INV-21, INV-40, INV-41, INV-42;
///      - `invariant_membership`: INV-13 (fund), INV-17;
///      - `invariant_proposals`: INV-03, INV-10, INV-13 (proposals), INV-33, INV-34, INV-35.
contract SharedFundInvariantTest is SharedFundBase {
    SharedFund internal fund;
    SharedFundHandler internal handler;
    address[] internal everyone;

    function setUp() public override {
        super.setUp();
        fund = _make(_five(), 3, _policy(3000, 4, WAIT, 2));
        address[] memory actors = new address[](8);
        address[] memory founders = _five();
        for (uint256 i; i < 5; ++i) {
            actors[i] = founders[i];
        }
        actors[5] = makeAddr("F");
        actors[6] = makeAddr("G");
        actors[7] = makeAddr("H");
        handler = new SharedFundHandler(fund, usd, actors, outsider, payee);
        everyone = actors;
        everyone.push(outsider);

        bytes4[] memory selectors = new bytes4[](13);
        selectors[0] = SharedFundHandler.contribute.selector;
        selectors[1] = SharedFundHandler.donate.selector;
        selectors[2] = SharedFundHandler.transferDirectly.selector;
        selectors[3] = SharedFundHandler.propose.selector;
        selectors[4] = SharedFundHandler.vote.selector;
        selectors[5] = SharedFundHandler.voteRound.selector;
        selectors[6] = SharedFundHandler.veto.selector;
        selectors[7] = SharedFundHandler.cancel.selector;
        selectors[8] = SharedFundHandler.execute.selector;
        selectors[9] = SharedFundHandler.leave.selector;
        selectors[10] = SharedFundHandler.claim.selector;
        selectors[11] = SharedFundHandler.warp.selector;
        selectors[12] = SharedFundHandler.drainThenContribute.selector;
        targetContract(address(handler));
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    /// @dev Drives the handler's own actions, with fixed seeds, through every path it counts in `done`, then checks
    ///      the handler saw no violation and the invariants hold. A campaign that never reached a path would check
    ///      nothing there; this test shows each path is reachable and that the handler's checks pass on it.
    function test_handlerReachesEveryPath() public {
        _reach(SharedFundHandler.contribute.selector, "contribute");
        _reach(SharedFundHandler.donate.selector, "donate");
        _reach(SharedFundHandler.transferDirectly.selector, "direct");

        _approved(SharedFund.Kind.Spend);
        _reach(SharedFundHandler.veto.selector, "veto");
        _reach(SharedFundHandler.propose.selector, _key("propose", SharedFund.Kind.ReplaceMember));
        _reach(SharedFundHandler.veto.selector, "veto.owner");
        _reach(SharedFundHandler.propose.selector, _key("propose", SharedFund.Kind.Spend));
        _reach(SharedFundHandler.cancel.selector, "cancel");

        _executeKind(SharedFund.Kind.AddMember);
        _executeKind(SharedFund.Kind.Spend);
        _executeKind(SharedFund.Kind.SetThreshold);
        _executeKind(SharedFund.Kind.SetPolicy);
        _executeKind(SharedFund.Kind.ReplaceMember);
        _executeKind(SharedFund.Kind.RemoveMember);

        _reach(SharedFundHandler.drainThenContribute.selector, "drain.empty");
        _reach(SharedFundHandler.drainThenContribute.selector, "drain.dust");

        // An expired proposal, observed by the handler, then superseded by a leave (INV-15 as decided on 9/12).
        _reach(SharedFundHandler.propose.selector, _key("propose", SharedFund.Kind.Spend));
        vm.warp(block.timestamp + VOTING + 1);
        handler.transferDirectly(1);
        _reach(SharedFundHandler.leave.selector, "leave");

        _executeKind(SharedFund.Kind.Dissolve);
        while (fund.memberCount() != 0) {
            _reach(SharedFundHandler.claim.selector, "claim");
        }
        assertEq(usd.balanceOf(address(fund)), 0, "INV-44");

        bytes32[11] memory paths = [
            bytes32("contribute"),
            "contribute.reset",
            "donate",
            "direct",
            "vote",
            "approved",
            "veto",
            "veto.owner",
            "cancel",
            "leave",
            "terminal.superseded"
        ];
        for (uint256 i; i < paths.length; ++i) {
            assertGt(handler.done(paths[i]), 0, string(abi.encodePacked("path not reached: ", paths[i])));
        }
        for (uint8 k; k <= uint8(SharedFund.Kind.Dissolve); ++k) {
            assertGt(handler.done(_key("propose", SharedFund.Kind(k))), 0, "a kind was never proposed");
            assertGt(handler.done(_key("execute", SharedFund.Kind(k))), 0, "a kind was never executed");
        }
        invariant_handlerSawNoViolation();
        invariant_accounting();
        invariant_membership();
        invariant_proposals();
    }

    /// @dev Calls a handler action with seeds 1, 2, … until counter `key` grows; fails after 256 tries. The third
    ///      argument is 0 or 1 so it also decodes as `vote`'s bool; extra arguments are ignored.
    function _reach(bytes4 action, bytes32 key) internal {
        uint256 start = handler.done(key);
        for (uint256 s = 1; s <= 256 && handler.done(key) == start; ++s) {
            (bool ok,) = address(handler).call(abi.encodeWithSelector(action, s, s + 1e6, s % 2, s + 2e6));
            assertTrue(ok, "handler action reverted");
        }
        assertGt(handler.done(key), start, "handler path not reached in 256 tries");
    }

    /// @dev Proposes `kind` through `propose` and votes on it through `voteRound` until it is `Timelocked`.
    function _approved(SharedFund.Kind kind) internal returns (uint256 id) {
        for (uint256 attempt; attempt < 16; ++attempt) {
            _reach(SharedFundHandler.propose.selector, _key("propose", kind));
            id = fund.proposalCount() - 1;
            for (uint256 s = 1; s <= 64 && fund.state(id) == SharedFund.State.Active; ++s) {
                handler.voteRound(s, s);
            }
            if (fund.state(id) == SharedFund.State.Timelocked) return id;
        }
        revert("no proposal of this kind reached the timelock");
    }

    /// @dev Approves a proposal of `kind`, then calls `execute` until the handler counts an execution of that kind.
    function _executeKind(SharedFund.Kind kind) internal {
        bytes32 key = _key("execute", kind);
        uint256 start = handler.done(key);
        for (uint256 attempt; attempt < 16 && handler.done(key) == start; ++attempt) {
            uint256 id = _approved(kind);
            for (uint256 s = 1; s <= 64 && handler.done(key) == start && _waiting(id); ++s) {
                handler.execute(s, s);
            }
        }
        assertGt(handler.done(key), start, "kind not executed");
    }

    function _waiting(uint256 id) internal view returns (bool) {
        SharedFund.State state = fund.state(id);
        return state == SharedFund.State.Timelocked || state == SharedFund.State.Executable;
    }

    function _key(string memory action, SharedFund.Kind kind) internal pure returns (bytes32) {
        return keccak256(abi.encode(action, kind));
    }

    /// forge-config: default.invariant.runs = 128
    /// forge-config: default.invariant.depth = 64
    function invariant_handlerSawNoViolation() public view {
        assertEq(handler.violations(), 0, handler.firstViolation());
    }

    /// forge-config: default.invariant.runs = 128
    /// forge-config: default.invariant.depth = 64
    function invariant_accounting() public view {
        uint256 balance = usd.balanceOf(address(fund));
        uint256 capital = fund.memberCapital();
        uint256 supply = fund.totalShares();
        uint256 out = fund.totalPaidOut() + fund.totalExitPaid();
        assertEq(balance, fund.totalContributed() + fund.totalDonated() + handler.ghostDirect() - out, "INV-20");
        assertEq(handler.ghostOut(), out, "INV-01");
        assertEq(handler.ghostContributed(), fund.totalContributed(), "totalContributed");
        assertEq(handler.ghostDonated(), fund.totalDonated(), "totalDonated");
        assertLe(capital, balance, "INV-41");
        if (supply == 0) assertEq(capital, 0, "INV-42");

        uint256 contributed;
        uint256 units;
        for (uint256 i; i < everyone.length; ++i) {
            contributed += fund.contributedBy(everyone[i]);
            if (fund.isMember(everyone[i])) units += fund.sharesOf(everyone[i]);
            else assertEq(fund.sharesOf(everyone[i]), 0, "INV-40: units outside the member list");
        }
        assertEq(contributed, fund.totalContributed(), "INV-21");
        assertEq(units, supply, "INV-40");
    }

    /// forge-config: default.invariant.runs = 128
    /// forge-config: default.invariant.depth = 64
    function invariant_membership() public view {
        address[] memory list = fund.members();
        uint256 count = list.length;
        assertEq(count, fund.memberCount(), "memberCount");
        for (uint256 i; i < count; ++i) {
            assertTrue(list[i] != address(0), "INV-17: zero address");
            assertTrue(fund.isMember(list[i]), "INV-17: listed but not isMember");
            for (uint256 j; j < i; ++j) {
                assertTrue(list[i] != list[j], "INV-17: duplicate");
            }
        }
        for (uint256 i; i < everyone.length; ++i) {
            bool listed;
            for (uint256 j; j < count; ++j) {
                if (list[j] == everyone[i]) listed = true;
            }
            assertEq(fund.isMember(everyone[i]), listed, "INV-17: isMember differs from the list");
        }
        assertFalse(fund.isMember(outsider), "outsider joined");
        if (!fund.closed()) {
            assertGe(count, 1, "INV-13: N >= 1");
            assertLe(count, 20, "INV-13: N <= 20");
            uint256 threshold = fund.threshold();
            assertGe(threshold, count / 2 + 1, "INV-13: M is a majority");
            assertLe(threshold, count, "INV-13: M <= N");
        }
        (uint32 bps, uint32 large, uint32 wait, uint32 vetoes) = fund.policy();
        assertLe(bps, 10_000, "policy: bps");
        assertEq(bps == 0, large == 0, "policy: large threshold iff bps");
        assertLe(large, 20, "policy: large threshold");
        assertGe(wait, 60, "policy: timelock min");
        assertLe(wait, 1_209_600, "policy: timelock max");
        assertLe(vetoes, 20, "policy: veto threshold");
    }

    /// forge-config: default.invariant.runs = 128
    /// forge-config: default.invariant.depth = 64
    function invariant_proposals() public view {
        uint256 count = fund.proposalCount();
        for (uint256 id; id < count; ++id) {
            SharedFund.Proposal memory p = fund.getProposal(id);
            SharedFundHandler.Track memory t = handler.track(id);
            assertLe(t.executions, 1, "INV-03");
            assertEq(p.executed, t.executions == 1, "INV-03: executed flag");
            assertEq(p.approvals, t.approvals, "INV-10: approvals");
            assertEq(p.rejections, t.rejections, "INV-10: rejections");
            assertLe(uint256(p.approvals) + p.rejections, t.membersAtCreation, "INV-10: votes <= N");
            uint256 n = t.membersAtCreation;
            assertGe(p.required, n / 2 + 1, "INV-13: required is a majority");
            assertLe(p.required, n, "INV-13: required <= N");
            if (p.kind == SharedFund.Kind.ReplaceMember) assertEq(p.required, n - 1, "INV-13: replace needs N - 1");
            assertFalse(p.executed && p.isVetoed, "INV-35: vetoed and executed");
            assertEq(p.vetoes, t.vetoes, "INV-35: veto count");
            if (p.executed) {
                assertGe(t.executedAt, p.executableAt, "INV-04: executed before executableAt");
                assertGe(t.executedAt, uint256(p.approvedAt) + 60, "INV-33");
                if (p.kind == SharedFund.Kind.ReplaceMember) {
                    assertGe(t.executedAt, uint256(p.approvedAt) + 3 days, "INV-33: replace");
                }
                assertLt(t.executedAt, p.executionDeadline, "INV-34");
            }
        }
    }
}
