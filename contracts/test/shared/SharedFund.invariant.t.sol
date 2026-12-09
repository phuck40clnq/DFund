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

        bytes4[] memory selectors = new bytes4[](12);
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
        targetContract(address(handler));
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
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
