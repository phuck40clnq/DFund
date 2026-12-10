// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Vm} from "forge-std/Vm.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundFactory} from "../../src/shared/SharedFundFactory.sol";
import {SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev B2, docs/plan-1112/03-contract.md §12.3: the worst cases to measure.
///
///      The numbers assume isolate mode: Foundry runs each top-level call of a test as its own transaction, with cold
///      storage and its own refund. It is the Foundry 1.8.1 default; the line below pins it for this contract and
///      `setUp` fails if it is off. Each test builds the state, makes exactly one measured call and logs, from
///      `vm.lastFrameGas()` of that call:
///      - "charged": `gasTotalUsed`, what the transaction pays: 21,000 base, calldata and execution, after the refund;
///      - "refund": `gasRefunded`, the refund applied (EIP-3529 caps it at one fifth of the gas before the refund);
///      - "before refund": their sum.
///      Then it checks the call took the measured path. §12.3 does not say whether its targets count before or after
///      the refund, and it treats them as warnings, so no test asserts a gas limit.
///
///      Run: `forge test --match-contract SharedFundGasTest -vv` (logs) or `--gas-report`;
///      `forge snapshot --match-contract SharedFundGasTest --snap test/shared/SharedFund.gas-snapshot` (whole tests).
///
/// forge-config: default.isolate = true
contract SharedFundGasTest is SharedFundBase {
    uint256 internal constant MEMBERS = 20;

    SharedFund internal fund;
    /// @dev The same 20 members with M = 20, so a departure lowers the threshold (one more write and event).
    SharedFund internal unanimous;
    address[] internal twenty;

    /// @dev `fund`: 20 members, M = 11, large spends (30 %) need 15 votes, a 120 s wait and veto at 3, so every check
    ///      of the measured functions is on (the large-spend rule reads the balance, veto is enabled).
    function setUp() public override {
        super.setUp();
        assertTrue(vm.isIsolateMode(), "gas numbers assume isolate mode");
        address[] memory founders = _five();
        for (uint256 i; i < MEMBERS; ++i) {
            twenty.push(i < 5 ? founders[i] : makeAddr(string.concat("member", vm.toString(i))));
        }
        fund = _make(twenty, 11, _policy(3000, 15, WAIT, 3));
        unanimous = _make(twenty, MEMBERS, _policy(3000, 15, WAIT, 3));
    }

    // ------------------------------------------------------------------ §12.3 rows

    /// `createFund`: 20 members, an 80-byte name, a factory that never made a fund (its list grows from 0) and the
    /// creator last in the list (the longest creator scan). Target < 3,000,000.
    function test_gas_createFund_twentyMembersLongName() public {
        SharedFundFactory fresh = new SharedFundFactory(usd);
        string memory name = string(_bytes(80));
        vm.prank(twenty[MEMBERS - 1]);
        address created = fresh.createFund(name, twenty, 11, VOTING, _policy(3000, 15, WAIT, 3));
        _log("createFund (20 members, 80-byte name, new factory, creator last)");
        assertEq(SharedFund(created).memberCount(), MEMBERS);
        assertEq(fresh.fundCount(), 1);
    }

    /// `contribute`, the first one in the fund: every total goes from 0 to non-zero.
    function test_gas_contribute_first() public {
        _wallet(fund, A, 100e6);
        vm.prank(A);
        fund.contribute(100e6);
        _log("contribute (first in the fund)");
        assertEq(fund.sharesOf(A), 100e12);
    }

    /// `contribute` with a reset: 20 members hold units, member capital was spent to 0. Target < 250,000.
    function test_gas_contribute_resetTwentyMembers() public {
        _everyoneContributes(fund, 100e6);
        _execute(_readyToExecute(fund, SharedFund.Kind.Spend, payee, usd.balanceOf(address(fund))));
        assertEq(fund.memberCapital(), 0);
        _wallet(fund, A, 100e6);
        vm.prank(A);
        fund.contribute(100e6);
        _log("contribute with reset (20 members)");
        assertEq(fund.totalShares(), 100e12);
        assertEq(fund.sharesOf(twenty[MEMBERS - 1]), 0);
    }

    function test_gas_donate() public {
        _wallet(fund, outsider, 100e6);
        vm.prank(outsider);
        fund.donate(100e6);
        _log("donate (first donation)");
        assertEq(fund.totalDonated(), 100e6);
    }

    /// `createProposal` `Spend` with a 280-byte description, large-spend rule on (reads the balance).
    function test_gas_createProposal_spendLongDescription() public {
        _everyoneContributes(fund, 100e6);
        string memory text = string(_bytes(280));
        vm.prank(A);
        uint256 id = fund.createProposal(SharedFund.Kind.Spend, payee, 1000e6, text);
        _log("createProposal Spend (280-byte description)");
        assertEq(fund.requiredApprovals(id), 15);
    }

    /// The decisive vote: it fixes `approvedAt`, `executableAt` and the deadline.
    function test_gas_vote_decisive() public {
        _everyoneContributes(fund, 100e6);
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1000e6);
        uint256 required = fund.requiredApprovals(id);
        for (uint256 i; i + 1 < required; ++i) {
            _vote(fund, id, twenty[i], true);
        }
        vm.prank(twenty[required - 1]);
        fund.vote(id, true);
        _log("vote (decisive)");
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Timelocked));
    }

    /// The first veto: the veto count goes from 0 to 1, which costs more than the decisive one below.
    function test_gas_veto_first() public {
        _everyoneContributes(fund, 100e6);
        uint256 id = _proposeAndApprove(fund, SharedFund.Kind.Spend, payee, 10e6);
        vm.prank(twenty[0]);
        fund.veto(id);
        _log("veto (first)");
        assertEq(fund.getProposal(id).vetoes, 1);
    }

    /// The decisive veto (the third of three): it sets `isVetoed`.
    function test_gas_veto_decisive() public {
        _everyoneContributes(fund, 100e6);
        uint256 id = _proposeAndApprove(fund, SharedFund.Kind.Spend, payee, 10e6);
        vm.prank(twenty[0]);
        fund.veto(id);
        vm.prank(twenty[1]);
        fund.veto(id);
        vm.prank(twenty[2]);
        fund.veto(id);
        _log("veto (decisive)");
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Vetoed));
    }

    function test_gas_cancel() public {
        uint256 id = _propose(fund, A, SharedFund.Kind.Spend, payee, 1);
        vm.prank(A);
        fund.cancel(id);
        _log("cancel");
        assertEq(uint8(fund.state(id)), uint8(SharedFund.State.Cancelled));
    }

    /// `execute` `Spend` that takes from member capital (amount > common pool). Target < 450,000.
    function test_gas_executeSpend_twentyMembers() public {
        _everyoneContributes(fund, 100e6);
        uint256 id = _readyToExecute(fund, SharedFund.Kind.Spend, payee, 1500e6);
        _execute(id);
        _log("execute Spend (20 members)");
        assertEq(fund.memberCapital(), 500e6);
    }

    /// `execute` `RemoveMember`: M = N = 20, so the threshold drops to 19; the removed member is second to last, so
    /// the list scan is long and the last entry moves into the gap. Target < 200,000.
    function test_gas_executeRemoveMember_twentyMembers() public {
        _everyoneContributes(unanimous, 100e6);
        address member = twenty[MEMBERS - 2];
        uint256 id = _readyToExecute(unanimous, SharedFund.Kind.RemoveMember, member, 0);
        vm.prank(outsider);
        unanimous.execute(id);
        _log("execute RemoveMember (20 members, M = 20, second to last)");
        assertEq(usd.balanceOf(member), 100e6);
        assertEq(unanimous.threshold(), MEMBERS - 1);
    }

    /// `execute` `Dissolve` with a common pool to pay.
    function test_gas_executeDissolve_twentyMembers() public {
        _everyoneContributes(fund, 100e6);
        _donate(fund, outsider, 50e6);
        uint256 id = _readyToExecute(fund, SharedFund.Kind.Dissolve, payee, 0);
        _execute(id);
        _log("execute Dissolve (20 members)");
        assertEq(usd.balanceOf(payee), 50e6);
        assertTrue(fund.closed());
    }

    /// `leave`: M = N = 20 (the threshold drops to 19), the leaver second to last. Target < 200,000.
    function test_gas_leave_twentyMembers() public {
        _everyoneContributes(unanimous, 100e6);
        address member = twenty[MEMBERS - 2];
        vm.prank(member);
        unanimous.leave();
        _log("leave (20 members, M = 20, second to last)");
        assertEq(usd.balanceOf(member), 100e6);
        assertEq(unanimous.threshold(), MEMBERS - 1);
    }

    /// `claim` after dissolution by the second-to-last member, with units.
    function test_gas_claim_twentyMembers() public {
        _everyoneContributes(fund, 100e6);
        _execute(_readyToExecute(fund, SharedFund.Kind.Dissolve, payee, 0));
        address member = twenty[MEMBERS - 2];
        vm.prank(member);
        fund.claim();
        _log("claim (20 members, second to last)");
        assertEq(usd.balanceOf(member), 100e6);
    }

    // ------------------------------------------------------------------ helpers

    function _everyoneContributes(SharedFund target, uint256 amount) internal {
        for (uint256 i; i < MEMBERS; ++i) {
            _contribute(target, twenty[i], amount);
        }
    }

    /// @dev Proposes as A and gets exactly `requiredApprovals` members to approve; the proposal is `Timelocked`.
    function _proposeAndApprove(SharedFund target, SharedFund.Kind kind, address account, uint256 value)
        internal
        returns (uint256 id)
    {
        id = _propose(target, A, kind, account, value);
        uint256 required = target.requiredApprovals(id);
        for (uint256 i; i < required; ++i) {
            _vote(target, id, twenty[i], true);
        }
    }

    /// @dev `_proposeAndApprove`, then waits until `executableAt`.
    function _readyToExecute(SharedFund target, SharedFund.Kind kind, address account, uint256 value)
        internal
        returns (uint256 id)
    {
        id = _proposeAndApprove(target, kind, account, value);
        vm.warp(target.getProposal(id).executableAt);
    }

    function _execute(uint256 id) internal {
        vm.prank(outsider);
        fund.execute(id);
    }

    /// @dev Logs the gas of the last call: charged (after the refund), the refund, and the gas before the refund.
    function _log(string memory label) internal {
        Vm.Gas memory gas = vm.lastFrameGas();
        uint256 refund = gas.gasRefunded > 0 ? uint256(uint64(gas.gasRefunded)) : 0;
        emit log_named_uint(string.concat(label, ": charged"), gas.gasTotalUsed);
        emit log_named_uint(string.concat(label, ": refund"), refund);
        emit log_named_uint(string.concat(label, ": before refund"), gas.gasTotalUsed + refund);
    }

    function _bytes(uint256 length) internal pure returns (bytes memory text) {
        text = new bytes(length);
        for (uint256 i; i < length; ++i) {
            text[i] = "a";
        }
    }
}
