// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Vm} from "forge-std/Vm.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev B2, docs/plan-1112/03-contract.md §12.3: the worst cases to measure. Each test builds the state, cools the
///      fund, the factory and the token (`vm.cool`) so the measured call pays cold storage like a real transaction,
///      makes exactly one measured call and logs `vm.lastCallGas().gasTotalUsed`: the call's own execution gas,
///      before refunds, without the 21,000 base cost and calldata of a transaction. Then it checks the call took the
///      path being measured. Targets are warnings, not failures (§12.3), so no test asserts a gas limit.
///
///      Run: `forge test --match-contract SharedFundGasTest -vv` (logs) or `--gas-report`;
///      `forge snapshot --match-contract SharedFundGasTest --snap test/shared/SharedFund.gas-snapshot` (whole tests).
contract SharedFundGasTest is SharedFundBase {
    uint256 internal constant MEMBERS = 20;

    SharedFund internal fund;
    address[] internal twenty;

    /// @dev 20 members, M = 11, large spends (30 %) need 15 votes, a 120 s wait and veto at 3: every check of the
    ///      measured functions is on (large-spend rule reads the balance, veto is enabled).
    function setUp() public override {
        super.setUp();
        address[] memory founders = _five();
        for (uint256 i; i < MEMBERS; ++i) {
            twenty.push(i < 5 ? founders[i] : makeAddr(string.concat("member", vm.toString(i))));
        }
        fund = _make(twenty, 11, _policy(3000, 15, WAIT, 3));
    }

    // ------------------------------------------------------------------ §12.3 rows

    /// `createFund`: 20 members, an 80-byte name. Target < 3,000,000.
    function test_gas_createFund_twentyMembersLongName() public {
        string memory name = string(_bytes(80));
        _cool();
        vm.prank(A);
        address created = factory.createFund(name, twenty, 11, VOTING, _policy(3000, 15, WAIT, 3));
        _log("createFund (20 members, 80-byte name)");
        assertEq(SharedFund(created).memberCount(), MEMBERS);
    }

    /// `contribute`, the first one in the fund: every total goes from 0 to non-zero.
    function test_gas_contribute_first() public {
        _wallet(fund, A, 100e6);
        _cool();
        vm.prank(A);
        fund.contribute(100e6);
        _log("contribute (first in the fund)");
        assertEq(fund.sharesOf(A), 100e12);
    }

    /// `contribute` with a reset: 20 members hold units, member capital was spent to 0. Target < 250,000.
    function test_gas_contribute_resetTwentyMembers() public {
        _everyoneContributes(100e6);
        _execute(_readyToExecute(SharedFund.Kind.Spend, payee, usd.balanceOf(address(fund))));
        assertEq(fund.memberCapital(), 0);
        _wallet(fund, A, 100e6);
        _cool();
        vm.prank(A);
        fund.contribute(100e6);
        _log("contribute with reset (20 members)");
        assertEq(fund.totalShares(), 100e12);
        assertEq(fund.sharesOf(twenty[MEMBERS - 1]), 0);
    }

    function test_gas_donate() public {
        _wallet(fund, outsider, 100e6);
        _cool();
        vm.prank(outsider);
        fund.donate(100e6);
        _log("donate (first donation)");
        assertEq(fund.totalDonated(), 100e6);
    }

    /// `createProposal` `Spend` with a 280-byte description, large-spend rule on (reads the balance).
    function test_gas_createProposal_spendLongDescription() public {
        _everyoneContributes(100e6);
        string memory text = string(_bytes(280));
        _cool();
        vm.prank(A);
        uint256 id = fund.createProposal(SharedFund.Kind.Spend, payee, 1000e6, text);
        _log("createProposal Spend (280-byte description)");
        assertEq(fund.requiredApprovals(id), 15);
    }

    /// The decisive vote: it fixes `approvedAt`, `executableAt` and the deadline.
    function test_gas_vote_decisive() public {
        _everyoneContributes(100e6);
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1000e6);
        uint256 required = fund.requiredApprovals(id);
        for (uint256 i; i + 1 < required; ++i) {
            _vote(fund, id, twenty[i], true);
        }
        _cool();
        vm.prank(twenty[required - 1]);
        fund.vote(id, true);
        _log("vote (decisive)");
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Timelocked));
    }

    /// The first veto: the veto count goes from 0 to 1, which costs more than the decisive one below.
    function test_gas_veto_first() public {
        _everyoneContributes(100e6);
        uint256 id = _proposeAndApprove(SharedFund.Kind.Spend, payee, 10e6);
        _cool();
        vm.prank(twenty[0]);
        fund.veto(id);
        _log("veto (first)");
        assertEq(fund.getProposal(id).vetoes, 1);
    }

    /// The decisive veto (the third of three): it sets `isVetoed`.
    function test_gas_veto_decisive() public {
        _everyoneContributes(100e6);
        uint256 id = _proposeAndApprove(SharedFund.Kind.Spend, payee, 10e6);
        vm.prank(twenty[0]);
        fund.veto(id);
        vm.prank(twenty[1]);
        fund.veto(id);
        _cool();
        vm.prank(twenty[2]);
        fund.veto(id);
        _log("veto (decisive)");
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Vetoed));
    }

    function test_gas_cancel() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        _cool();
        vm.prank(A);
        fund.cancel(id);
        _log("cancel");
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Cancelled));
    }

    /// `execute` `Spend` that takes from member capital (amount > common pool). Target < 450,000.
    function test_gas_executeSpend_twentyMembers() public {
        _everyoneContributes(100e6);
        uint256 id = _readyToExecute(SharedFund.Kind.Spend, payee, 1500e6);
        _cool();
        vm.prank(outsider);
        fund.execute(id);
        _log("execute Spend (20 members)");
        assertEq(fund.memberCapital(), 500e6);
    }

    /// `execute` `RemoveMember` of the last listed member, who holds units (longest list scan, payout).
    /// Target < 200,000.
    function test_gas_executeRemoveMember_twentyMembers() public {
        _everyoneContributes(100e6);
        address last = twenty[MEMBERS - 1];
        uint256 id = _readyToExecute(SharedFund.Kind.RemoveMember, last, 0);
        _cool();
        vm.prank(outsider);
        fund.execute(id);
        _log("execute RemoveMember (20 members, last listed)");
        assertEq(usd.balanceOf(last), 100e6);
        assertEq(fund.memberCount(), MEMBERS - 1);
    }

    /// `execute` `Dissolve` with a common pool to pay.
    function test_gas_executeDissolve_twentyMembers() public {
        _everyoneContributes(100e6);
        _donate(fund, outsider, 50e6);
        uint256 id = _readyToExecute(SharedFund.Kind.Dissolve, payee, 0);
        _cool();
        vm.prank(outsider);
        fund.execute(id);
        _log("execute Dissolve (20 members)");
        assertEq(usd.balanceOf(payee), 50e6);
        assertTrue(fund.closed());
    }

    /// `leave` by the last listed member, with units. Target < 200,000.
    function test_gas_leave_twentyMembers() public {
        _everyoneContributes(100e6);
        address last = twenty[MEMBERS - 1];
        _cool();
        vm.prank(last);
        fund.leave();
        _log("leave (20 members, last listed)");
        assertEq(usd.balanceOf(last), 100e6);
    }

    /// `claim` after dissolution by the last listed member, with units.
    function test_gas_claim_twentyMembers() public {
        _everyoneContributes(100e6);
        _execute(_readyToExecute(SharedFund.Kind.Dissolve, payee, 0));
        address last = twenty[MEMBERS - 1];
        _cool();
        vm.prank(last);
        fund.claim();
        _log("claim (20 members, last listed)");
        assertEq(usd.balanceOf(last), 100e6);
    }

    // ------------------------------------------------------------------ helpers

    function _everyoneContributes(uint256 amount) internal {
        for (uint256 i; i < MEMBERS; ++i) {
            _contribute(fund, twenty[i], amount);
        }
    }

    /// @dev Proposes as A and gets exactly `requiredApprovals` members to approve; the proposal is `Timelocked`.
    function _proposeAndApprove(SharedFund.Kind kind, address target, uint256 value) internal returns (uint256 id) {
        id = _propose(fund, A, kind, target, value);
        uint256 required = fund.requiredApprovals(id);
        for (uint256 i; i < required; ++i) {
            _vote(fund, id, twenty[i], true);
        }
    }

    /// @dev `_proposeAndApprove`, then waits until `executableAt`.
    function _readyToExecute(SharedFund.Kind kind, address target, uint256 value) internal returns (uint256 id) {
        id = _proposeAndApprove(kind, target, value);
        vm.warp(fund.getProposal(id).executableAt);
    }

    function _execute(uint256 id) internal {
        vm.prank(outsider);
        fund.execute(id);
    }

    function _cool() internal {
        vm.cool(address(fund));
        vm.cool(address(factory));
        vm.cool(address(usd));
    }

    function _log(string memory label) internal {
        Vm.Gas memory gas = vm.lastCallGas();
        emit log_named_uint(label, gas.gasTotalUsed);
    }

    function _bytes(uint256 length) internal pure returns (bytes memory text) {
        text = new bytes(length);
        for (uint256 i; i < length; ++i) {
            text[i] = "a";
        }
    }
}
