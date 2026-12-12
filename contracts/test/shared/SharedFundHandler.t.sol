// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {MockUSD} from "./SharedFundBase.t.sol";

/// @dev Handler for T-70 (docs/plan-1112/03-contract.md §10). It drives every action of the fund: contribute,
///      donate, direct transfer, proposals of every kind, single votes and voting rounds, veto, cancel, execute,
///      leave, claim, time jumps of 0–8 days, and a drain followed by a contribution that hits both §5.1 reset
///      conditions. Actors: 5 founding members, 3 candidates who may join through `AddMember` or `ReplaceMember`,
///      and 1 permanent outsider.
///
///      Each action predicts whether the fund must accept or reject the call, and which error, and compares. With
///      `fail_on_revert = false` an assertion inside a handler is swallowed as a revert, so every mismatch is
///      recorded in `violations` / `firstViolation` and checked by the invariant functions instead.
contract SharedFundHandler is Test {
    uint256 internal constant MAX_AMOUNT = 1e15;
    uint256 internal constant MAX_DIRECT = 1e12;
    uint256 internal constant WINDOW = 7 days;
    uint256 internal constant RECOVERY = 3 days;
    uint256 internal constant MIN_WAIT = 60;

    SharedFund public immutable fund;
    MockUSD public immutable usd;
    address public immutable outsider;
    address public immutable payee;
    address[] internal actors;

    uint256 public ghostContributed;
    uint256 public ghostDonated;
    uint256 public ghostDirect;
    uint256 public ghostOut;

    uint256 public violations;
    string public firstViolation;

    /// @dev Per proposal: votes and vetoes seen, executions, members at creation, first terminal state (+1, 0 = none).
    struct Track {
        uint32 approvals;
        uint32 rejections;
        uint32 vetoes;
        uint32 executions;
        uint32 membersAtCreation;
        uint64 executedAt;
        uint8 terminal;
    }

    mapping(uint256 => Track) internal tracks;

    /// @dev Counts of accepted calls, to show what a campaign exercised.
    mapping(bytes32 => uint256) public done;

    /// @dev Rules and balance before an action (INV-19, INV-43, INV-01).
    struct Rules {
        uint256 count;
        uint256 threshold;
        uint256 policy;
        bool closed;
        uint32 epoch;
        uint256 balance;
    }

    /// @dev Member capital, units and every actor's exit value before an action (INV-37, INV-38, INV-45).
    struct Value {
        uint256 capital;
        uint256 supply;
        uint256 pool;
        uint256[] exits;
    }

    /// @dev The proposal recipient before `execute`: wallet balance, exit value and units.
    struct Recipient {
        uint256 wallet;
        uint256 exitValue;
        uint256 units;
    }

    constructor(SharedFund fund_, MockUSD usd_, address[] memory actors_, address outsider_, address payee_) {
        fund = fund_;
        usd = usd_;
        actors = actors_;
        outsider = outsider_;
        payee = payee_;
    }

    // ================================================================ views for the invariant test

    function track(uint256 id) external view returns (Track memory) {
        return tracks[id];
    }

    // ================================================================ money in

    /// @dev Three times in four a current member contributes; otherwise any actor (non-members must be refused).
    function contribute(uint256 who, uint256 amount) external {
        who = _mix(who);
        address member = who % 4 == 0 ? actors[(who >> 2) % actors.length] : _member(who >> 2);
        _contribute(member, bound(amount, 1, MAX_AMOUNT));
    }

    /// @dev Spends the balance down to `dust` with every member approving, waits out the timelock, executes, then a
    ///      member contributes. `dust = 0` leaves member capital at 0; a dust in [1, (S − 1) / 10¹²] leaves
    ///      S > MC · 10¹². Those are the two §5.1 reset conditions, which random spends reach only rarely.
    function drainThenContribute(uint256 who, uint256 dustSeed) external {
        (who, dustSeed) = (_mix(who), _mix(dustSeed));
        uint256 supply = fund.totalShares();
        uint256 capital = fund.memberCapital();
        if (fund.closed() || supply == 0 || capital == 0) return;
        uint256 limit = _min(capital - 1, (supply - 1) / 1e12);
        uint256 dust = dustSeed % 2 == 0 || limit == 0 ? 0 : 1 + (dustSeed >> 1) % limit;
        address[] memory current = fund.members();
        (bool created, uint256 id) = _createProposal(
            current[who % current.length], SharedFund.Kind.Spend, payee, usd.balanceOf(address(fund)) - dust
        );
        if (!created) return;
        for (uint256 i; i < current.length && fund.state(id) == SharedFund.State.Active; ++i) {
            _castVote(id, current[i], true);
        }
        if (fund.state(id) != SharedFund.State.Timelocked) {
            _fail("drain: every member approved but the spend is not Timelocked");
            return;
        }
        Rules memory beforeWait = _rules();
        vm.warp(fund.getProposal(id).executableAt);
        _after(beforeWait, false, false, 0);
        if (!_execute(id, payee)) return;
        if (fund.memberCapital() != dust) _fail("drain: member capital is not the dust left");
        if (!_contribute(_member(who >> 8), bound(dustSeed >> 8, 1, MAX_AMOUNT))) {
            _fail("5.1: the contribution after the drain did not reset");
            return;
        }
        ++done[dust == 0 ? bytes32("drain.empty") : bytes32("drain.dust")];
    }

    /// @dev Contributes `amount` as `member` and checks the result; returns whether the contribution reset the units.
    function _contribute(address member, uint256 amount) internal returns (bool reset) {
        usd.mint(member, amount);
        vm.prank(member);
        usd.approve(address(fund), amount);
        Rules memory before = _rules();
        bool allowed = !before.closed && fund.isMember(member);
        uint256 preview = fund.previewContribute(amount);
        Value memory value = _value();
        bool resets = value.supply != 0 && (value.capital == 0 || value.supply > value.capital * 1e12);
        uint256 inflow;
        vm.prank(member);
        try fund.contribute(amount) returns (uint256 shares) {
            if (!allowed) _fail("INV-08/INV-43: contribute accepted");
            inflow = amount;
            ghostContributed += amount;
            ++done["contribute"];
            if (shares == 0 || shares != preview) _fail("T-11: shares differ from preview or are zero");
            reset = resets;
            if (reset) {
                // §5.1: a reset sets MC to 0, so leftover member capital joins the common pool.
                ++done["contribute.reset"];
                if (fund.commonPool() != value.pool + value.capital) _fail("reset: common pool");
            } else {
                _checkOthersKeepValue(value, member, "INV-38");
                if (fund.commonPool() != value.pool) _fail("contribute moved the common pool");
            }
        } catch (bytes memory reason) {
            if (allowed) _fail("T-11: contribute rejected");
            else _expectError(reason, before.closed ? SharedFund.Closed.selector : SharedFund.NotMember.selector);
        }
        _after(before, false, false, inflow);
    }

    function donate(uint256 who, uint256 amount) external {
        who = _mix(who);
        address donor = _anyone(who);
        amount = bound(amount, 1, MAX_AMOUNT);
        usd.mint(donor, amount);
        vm.prank(donor);
        usd.approve(address(fund), amount);
        Rules memory before = _rules();
        Value memory value = _value();
        uint256 inflow;
        vm.prank(donor);
        try fund.donate(amount) {
            if (before.closed) _fail("INV-43: donate accepted after close");
            inflow = amount;
            ghostDonated += amount;
            ++done["donate"];
            if (fund.memberCapital() != value.capital || fund.totalShares() != value.supply) {
                _fail("T-43: donate changed member capital or units");
            }
            if (fund.commonPool() != value.pool + amount) _fail("T-43: common pool did not grow by the donation");
        } catch (bytes memory reason) {
            if (!before.closed) _fail("donate rejected");
            else _expectError(reason, SharedFund.Closed.selector);
        }
        _after(before, false, false, inflow);
    }

    function transferDirectly(uint256 amount) external {
        amount = bound(amount, 1, MAX_DIRECT);
        Rules memory before = _rules();
        uint256 capital = fund.memberCapital();
        usd.mint(address(fund), amount);
        ghostDirect += amount;
        ++done["direct"];
        if (fund.memberCapital() != capital) _fail("T-44: direct transfer changed member capital");
        _after(before, false, false, amount);
    }

    // ================================================================ proposals

    function propose(uint256 who, uint256 kindSeed, uint256 targetSeed, uint256 valueSeed) external {
        (who, kindSeed, targetSeed) = (_mix(who), _mix(kindSeed), _mix(targetSeed));
        Rules memory before = _rules();
        if (before.closed) {
            address anyone = actors[who % actors.length];
            vm.prank(anyone);
            try fund.createProposal(SharedFund.Kind.Spend, payee, 1, "after close") {
                _fail("INV-43: proposal accepted after close");
            } catch (bytes memory reason) {
                _expectError(reason, SharedFund.Closed.selector);
            }
            _after(before, false, false, 0);
            return;
        }
        address[] memory current = fund.members();
        (SharedFund.Kind kind, address target, uint256 value, bool ok) =
            _payload(kindSeed, targetSeed, valueSeed, current);
        if (ok) _createProposal(current[who % current.length], kind, target, value);
    }

    /// @dev Creates a proposal the handler built to be valid; returns whether the fund accepted it, and its id.
    function _createProposal(address proposer, SharedFund.Kind kind, address target, uint256 value)
        internal
        returns (bool created, uint256 id)
    {
        Rules memory before = _rules();
        uint256 count = fund.memberCount();
        uint256 expected = _expectedRequired(kind, value, count);
        vm.prank(proposer);
        try fund.createProposal(kind, target, value, "handler") returns (uint256 newId) {
            (created, id) = (true, newId);
            tracks[id].membersAtCreation = uint32(count);
            ++done[keccak256(abi.encode("propose", kind))];
            if (fund.requiredApprovals(id) != expected) _fail("INV-47: required differs from the formula");
        } catch {
            _fail("valid proposal rejected");
        }
        _after(before, false, false, 0);
    }

    /// @dev One vote by anyone (outsiders and former members included) on a proposal in any state.
    function vote(uint256 who, uint256 idSeed, bool approve) external {
        (who, idSeed) = (_mix(who), _mix(idSeed));
        if (fund.proposalCount() == 0) return;
        _castVote(_pick(idSeed, 0), _anyone(who), approve);
    }

    /// @dev Current members vote in order on an `Active` proposal until it leaves `Active`; bit i of `mask` is member
    ///      i's choice. Most masks approve, so proposals reach the timelock often.
    function voteRound(uint256 idSeed, uint256 mask) external {
        (idSeed, mask) = (_mix(idSeed), _mix(mask));
        if (fund.proposalCount() == 0) return;
        uint256 id = _pick(idSeed, _bit(SharedFund.State.Active));
        if (mask % 4 != 0) mask = type(uint256).max;
        address[] memory current = fund.members();
        for (uint256 i; i < current.length; ++i) {
            if (fund.state(id) != SharedFund.State.Active) break;
            if (fund.votes(id, current[i]) != 0) continue;
            _castVote(id, current[i], (mask >> i) & 1 == 1);
        }
    }

    /// @dev On a `ReplaceMember` pick, half the calls come from the wallet being replaced (the owner path of T-50).
    function veto(uint256 who, uint256 idSeed) external {
        (who, idSeed) = (_mix(who), _mix(idSeed));
        if (fund.proposalCount() == 0) return;
        uint256 id = _pick(idSeed, _bit(SharedFund.State.Timelocked) | _bit(SharedFund.State.Active));
        SharedFund.Proposal memory p = fund.getProposal(id);
        address caller = p.kind == SharedFund.Kind.ReplaceMember && who % 2 == 0 ? p.recipient : _anyone(who >> 1);
        SharedFund.State state = fund.state(id);
        (,,, uint32 vetoThreshold) = fund.policy();
        bool member = fund.isMember(caller);
        bool owner = p.kind == SharedFund.Kind.ReplaceMember && p.recipient == caller;
        bool allowed = member
            && (owner
                    ? (state == SharedFund.State.Active || state == SharedFund.State.Timelocked)
                    : (vetoThreshold > 0 && state == SharedFund.State.Timelocked && !fund.vetoed(id, caller)));
        Rules memory before = _rules();
        vm.prank(caller);
        try fund.veto(id) {
            if (!allowed) _fail("INV-35/T-34: veto accepted");
            SharedFund.Proposal memory q = fund.getProposal(id);
            if (owner) {
                ++done["veto.owner"];
                if (!q.isVetoed) _fail("T-50: owner veto did not veto");
            } else {
                ++done["veto"];
                ++tracks[id].vetoes;
                bool enough = q.vetoes >= _min(vetoThreshold, before.count);
                if (q.isVetoed != enough) _fail("T-49: isVetoed differs from vetoRequired");
            }
            if (q.vetoes != tracks[id].vetoes) _fail("INV-35: veto count differs");
        } catch (bytes memory reason) {
            if (allowed) _fail("veto rejected");
            else if (!member) _expectError(reason, SharedFund.NotMember.selector);
            else if (owner) _expectError(reason, SharedFund.NotVetoable.selector);
            else if (vetoThreshold == 0) _expectError(reason, SharedFund.VetoDisabled.selector);
            else if (state != SharedFund.State.Timelocked) _expectError(reason, SharedFund.NotVetoable.selector);
            else _expectError(reason, SharedFund.AlreadyVetoed.selector);
        }
        _after(before, false, false, 0);
    }

    function cancel(uint256 who, uint256 idSeed) external {
        (who, idSeed) = (_mix(who), _mix(idSeed));
        if (fund.proposalCount() == 0) return;
        uint256 open =
            _bit(SharedFund.State.Active) | _bit(SharedFund.State.Timelocked) | _bit(SharedFund.State.Executable);
        uint256 id = _pick(idSeed, open);
        address proposer = fund.getProposal(id).proposer;
        // One time in four the proposer cancels; otherwise anyone tries (and must be refused unless it is them).
        address caller = who % 4 == 0 ? proposer : _anyone(who >> 2);
        bool allowed = caller == proposer && (open & _bit(fund.state(id))) != 0;
        Rules memory before = _rules();
        vm.prank(caller);
        try fund.cancel(id) {
            if (!allowed) _fail("T-36/T-37: cancel accepted");
            ++done["cancel"];
        } catch (bytes memory reason) {
            if (allowed) {
                _fail("cancel rejected");
            } else {
                _expectError(
                    reason, caller != proposer ? SharedFund.NotProposer.selector : SharedFund.NotCancellable.selector
                );
            }
        }
        _after(before, false, false, 0);
    }

    /// @dev Half the time a `Timelocked` pick first waits until `executableAt` (plus up to 5 minutes), so approved
    ///      proposals reach execution before the next epoch change.
    function execute(uint256 who, uint256 idSeed) external {
        (who, idSeed) = (_mix(who), _mix(idSeed));
        if (fund.proposalCount() == 0) return;
        uint256 id = _pick(idSeed, _bit(SharedFund.State.Executable) | _bit(SharedFund.State.Timelocked));
        if (fund.state(id) == SharedFund.State.Timelocked && (who >> 8) % 2 == 0) {
            Rules memory beforeWait = _rules();
            vm.warp(fund.getProposal(id).executableAt + (who >> 9) % 300);
            _after(beforeWait, false, false, 0);
        }
        _execute(id, _anyone(who));
    }

    /// @dev Executes `id` as `caller` and checks the result; returns whether the fund executed it.
    function _execute(uint256 id, address caller) internal returns (bool executed) {
        SharedFund.Proposal memory p = fund.getProposal(id);
        SharedFund.State state = fund.state(id);
        Rules memory before = _rules();
        Value memory value = _value();
        Recipient memory target = Recipient({
            wallet: usd.balanceOf(p.recipient),
            exitValue: fund.previewExit(p.recipient),
            units: fund.sharesOf(p.recipient)
        });
        bool allowed =
            state == SharedFund.State.Executable && !(p.kind == SharedFund.Kind.Spend && before.balance < p.amount);
        vm.prank(caller);
        try fund.execute(id) {
            if (!allowed) _fail("INV-04: execute accepted outside Executable or without funds");
            executed = true;
            ++done[keccak256(abi.encode("execute", p.kind))];
            _afterExecute(id, p, value, before.balance, target);
        } catch (bytes memory reason) {
            if (allowed) _fail("execute rejected while Executable");
            else if (state == SharedFund.State.Executable) _expectError(reason, SharedFund.InsufficientBalance.selector);
            else _expectError(reason, SharedFund.NotExecutable.selector);
        }
        bool paysOut = p.kind == SharedFund.Kind.Spend || p.kind == SharedFund.Kind.RemoveMember
            || p.kind == SharedFund.Kind.Dissolve;
        _after(before, false, paysOut, 0);
    }

    // ================================================================ money out without a vote

    /// @dev One time in four a current member leaves; otherwise a non-member tries (and must be refused). Every
    ///      real leave supersedes all open proposals, so leaving on every call would starve the proposal paths.
    function leave(uint256 who) external {
        who = _mix(who);
        address member = who % 4 == 0 ? _member(who >> 2) : _nonMember(who >> 2);
        if (member == address(0)) member = outsider;
        Rules memory before = _rules();
        bool allowed = !before.closed && fund.isMember(member) && before.count >= 2;
        uint256 preview = fund.previewExit(member);
        uint256 units = fund.sharesOf(member);
        Value memory value = _value();
        uint256 wallet = usd.balanceOf(member);
        vm.prank(member);
        try fund.leave() returns (uint256 paid) {
            if (!allowed) _fail("INV-43/INV-08: leave accepted");
            ++done["leave"];
            if (paid != preview) _fail("T-52: leave paid other than previewExit");
            if (usd.balanceOf(member) != wallet + paid) _fail("INV-01: leaver did not receive the payout");
            _checkExit(value, member, units, paid);
        } catch (bytes memory reason) {
            if (allowed) _fail("INV-36: leave reverted while open with N >= 2");
            else if (before.closed) _expectError(reason, SharedFund.Closed.selector);
            else if (!fund.isMember(member)) _expectError(reason, SharedFund.NotMember.selector);
            else _expectError(reason, SharedFund.CannotLeave.selector);
        }
        _after(before, false, true, 0);
    }

    /// @dev Three times in four a current member claims; otherwise any actor (refused unless a member of a closed fund).
    function claim(uint256 who) external {
        who = _mix(who);
        address member = who % 4 == 0 ? actors[(who >> 2) % actors.length] : _member(who >> 2);
        Rules memory before = _rules();
        bool allowed = before.closed && fund.isMember(member);
        bool last = before.count == 1;
        uint256 preview = fund.previewClaim(member);
        uint256 wallet = usd.balanceOf(member);
        vm.prank(member);
        try fund.claim() returns (uint256 paid) {
            if (!allowed) _fail("T-13/T-14: claim accepted");
            ++done["claim"];
            if (paid != preview) _fail("claim paid other than previewClaim");
            if (usd.balanceOf(member) != wallet + paid) _fail("INV-01: claimer did not receive the payout");
            if (last && usd.balanceOf(address(fund)) != 0) _fail("INV-44: balance left after the last claim");
        } catch (bytes memory reason) {
            if (allowed) _fail("claim rejected");
            else _expectError(reason, before.closed ? SharedFund.NotMember.selector : SharedFund.NotClosed.selector);
        }
        _after(before, true, true, 0);
    }

    /// @dev 0–8 days (03 §10). Half the jumps stay within 3 minutes and a quarter within the 1-hour vote, so
    ///      proposals live long enough to be voted and executed; the rest reach 3 days + 1 hour and 8 days.
    function warp(uint256 seed) external {
        seed = _mix(seed);
        uint256 range = seed % 8;
        uint256 limit = range < 4 ? 180 : range < 6 ? 1 hours : range == 6 ? 3 days + 1 hours : 8 days;
        Rules memory before = _rules();
        vm.warp(block.timestamp + bound(seed >> 3, 0, limit));
        _after(before, false, false, 0);
    }

    // ================================================================ checks

    function _castVote(uint256 id, address voter, bool approve) internal {
        bool allowed = fund.isMember(voter) && fund.state(id) == SharedFund.State.Active && fund.votes(id, voter) == 0;
        Rules memory before = _rules();
        vm.prank(voter);
        try fund.vote(id, approve) {
            if (!allowed) _fail("INV-09/INV-18: vote accepted");
            ++done["vote"];
            if (approve) ++tracks[id].approvals;
            else ++tracks[id].rejections;
            if (fund.votes(id, voter) != (approve ? 1 : 2)) _fail("INV-09: vote not recorded");
            SharedFund.Proposal memory p = fund.getProposal(id);
            if (approve && p.approvals == p.required) _checkApproval(p);
        } catch (bytes memory reason) {
            if (allowed) _fail("vote rejected");
            else if (!fund.isMember(voter)) _expectError(reason, SharedFund.NotMember.selector);
            else if (fund.state(id) != SharedFund.State.Active) _expectError(reason, SharedFund.NotActive.selector);
            else _expectError(reason, SharedFund.AlreadyVoted.selector);
        }
        _after(before, false, false, 0);
    }

    /// @dev T-45: the decisive vote fixes `approvedAt`, `executableAt = approvedAt + delay(kind)` and the deadline.
    function _checkApproval(SharedFund.Proposal memory p) internal {
        ++done["approved"];
        (,, uint32 wait,) = fund.policy();
        uint256 delay = p.kind == SharedFund.Kind.ReplaceMember ? _max(wait, RECOVERY) : wait;
        if (p.approvedAt != block.timestamp) _fail("T-45: approvedAt");
        if (p.executableAt != block.timestamp + delay) _fail("T-45: executableAt");
        if (p.executionDeadline != p.executableAt + WINDOW) _fail("T-45: executionDeadline");
    }

    function _afterExecute(
        uint256 id,
        SharedFund.Proposal memory p,
        Value memory value,
        uint256 balance,
        Recipient memory target
    ) internal {
        Track storage t = tracks[id];
        ++t.executions;
        t.executedAt = uint64(block.timestamp);
        if (t.executions > 1) _fail("INV-03: executed twice");
        if (p.isVetoed) _fail("INV-35: vetoed proposal executed");
        if (block.timestamp < p.approvedAt + MIN_WAIT) _fail("INV-33: executed before approvedAt + 60");
        if (p.kind == SharedFund.Kind.ReplaceMember && block.timestamp < p.approvedAt + RECOVERY) {
            _fail("INV-33: replacement executed before approvedAt + 3 days");
        }
        if (block.timestamp >= p.executionDeadline) _fail("INV-34: executed at or after the deadline");
        uint256 got = usd.balanceOf(p.recipient) - target.wallet;
        if (p.kind == SharedFund.Kind.Spend) {
            uint256 pool = balance - value.capital;
            uint256 expectedDrop = p.amount > pool ? p.amount - pool : 0;
            if (fund.memberCapital() != value.capital - expectedDrop) _fail("INV-39: member capital after spend");
            if (got != p.amount) _fail("INV-01: payee did not receive the spend");
        } else if (p.kind == SharedFund.Kind.RemoveMember) {
            if (got != target.exitValue) _fail("T-53: removed member paid other than previewExit");
            _checkExit(value, p.recipient, target.units, got);
        } else if (p.kind == SharedFund.Kind.Dissolve) {
            if (got != value.pool) _fail("T-59: pool recipient did not receive the common pool");
            if (!fund.closed()) _fail("T-59: fund not closed");
        } else if (got != 0 || usd.balanceOf(address(fund)) != balance) {
            _fail("INV-01: rule change moved tokens");
        }
    }

    /// @dev INV-37 (payout ≤ k·MC/S and the unit value of those who stay does not fall) and INV-45 (the common pool
    ///      does not shrink) for a leave or a removal.
    function _checkExit(Value memory value, address leaver, uint256 units, uint256 paid) internal {
        if (value.supply != 0 && paid * value.supply > units * value.capital) _fail("INV-37: exit overpaid");
        if (fund.commonPool() < value.pool) _fail("INV-45: exit reduced the common pool");
        _checkOthersKeepValue(value, leaver, "INV-37");
    }

    /// @dev Every other member's exit value and the value per unit do not fall.
    function _checkOthersKeepValue(Value memory value, address actor, string memory label) internal {
        uint256 capital = fund.memberCapital();
        uint256 supply = fund.totalShares();
        if (supply != 0 && value.supply != 0 && capital * value.supply < value.capital * supply) {
            _fail(string.concat(label, ": value per unit fell"));
        }
        for (uint256 i; i < actors.length; ++i) {
            address other = actors[i];
            if (other == actor || !fund.isMember(other)) continue;
            if (fund.previewExit(other) < value.exits[i]) _fail(string.concat(label, ": another member lost value"));
        }
    }

    /// @dev Runs after every action: INV-19 (epoch discipline), INV-43 (no epoch change once closed), INV-01 (only
    ///      exits and executions take tokens out) and INV-15 (terminal states, as decided on 9/12/2026).
    function _after(Rules memory before, bool isClaim, bool mayPayOut, uint256 inflow) internal {
        Rules memory next = _rules();
        bool changed = next.count != before.count || next.threshold != before.threshold || next.policy != before.policy
            || next.closed != before.closed;
        if (next.epoch < before.epoch || next.epoch > before.epoch + 1) _fail("INV-19: epoch moved by more than 1");
        if (changed && !isClaim && next.epoch != before.epoch + 1) _fail("INV-19: rules changed, epoch did not");
        if (isClaim && next.epoch != before.epoch) _fail("INV-19: claim changed the epoch");
        if (before.closed && (next.epoch != before.epoch || !next.closed)) _fail("INV-43: change after close");
        uint256 expected = before.balance + inflow;
        if (next.balance > expected) {
            _fail("INV-20: tokens appeared");
        } else if (next.balance < expected) {
            if (!mayPayOut) _fail("INV-01: tokens left outside an exit or execution");
            ghostOut += expected - next.balance;
        }
        _observe();
    }

    /// @dev INV-15 as decided on 9/12/2026: `Executed`, `Cancelled`, `Vetoed` and `Superseded` never change;
    ///      `Rejected` and `Expired` may only become `Superseded` (03 §4.2 checks the epoch first); no terminal state
    ///      ever returns to `Active`, `Timelocked` or `Executable`.
    function _observe() internal {
        uint256 count = fund.proposalCount();
        for (uint256 id; id < count; ++id) {
            uint8 state = uint8(fund.state(id));
            uint8 seen = tracks[id].terminal;
            if (seen != 0 && seen - 1 != state) {
                bool allowed =
                    (seen - 1 == uint8(SharedFund.State.Rejected) || seen - 1 == uint8(SharedFund.State.Expired))
                        && state == uint8(SharedFund.State.Superseded);
                if (!allowed) _fail("INV-15: terminal state changed");
                else ++done["terminal.superseded"];
            }
            if (_isTerminal(state)) tracks[id].terminal = state + 1;
        }
    }

    // ================================================================ payloads

    function _payload(uint256 kindSeed, uint256 targetSeed, uint256 valueSeed, address[] memory current)
        internal
        view
        returns (SharedFund.Kind kind, address target, uint256 value, bool ok)
    {
        uint256 n = current.length;
        uint256 pick = kindSeed % 16;
        // Weights out of 16: Spend 6, AddMember 2, RemoveMember 1, SetThreshold 1, SetPolicy 2, ReplaceMember 2,
        // Dissolve 2.
        if (pick < 6) {
            // One spend in four drains the balance, so member capital can reach 0 and the next contribution resets.
            uint256 balance = usd.balanceOf(address(fund));
            if (_mix(valueSeed) % 4 == 0 && balance != 0) return (SharedFund.Kind.Spend, payee, balance, true);
            return (SharedFund.Kind.Spend, payee, bound(valueSeed >> 2, 1, balance + balance / 2 + 1), true);
        }
        if (pick < 8) {
            target = _nonMember(targetSeed);
            return (SharedFund.Kind.AddMember, target, 0, target != address(0) && n < 20);
        }
        if (pick == 8) return (SharedFund.Kind.RemoveMember, current[targetSeed % n], 0, n >= 2);
        if (pick == 9) {
            (value, ok) = _newThreshold(_mix(valueSeed), n);
            return (SharedFund.Kind.SetThreshold, address(0), value, ok);
        }
        if (pick < 12) {
            (value, ok) = _newPolicy(_mix(valueSeed));
            return (SharedFund.Kind.SetPolicy, address(0), value, ok);
        }
        if (pick < 14) {
            address replacement = _nonMember(targetSeed >> 8);
            return (
                SharedFund.Kind.ReplaceMember,
                current[targetSeed % n],
                uint160(replacement),
                n >= 3 && replacement != address(0)
            );
        }
        return (SharedFund.Kind.Dissolve, payee, 0, true);
    }

    function _newThreshold(uint256 seed, uint256 n) internal view returns (uint256 value, bool ok) {
        uint256 low = n / 2 + 1;
        uint256 current = fund.threshold();
        if (low == n && current == n) return (0, false);
        value = low + seed % (n - low + 1);
        if (value == current) value = value == n ? low : value + 1;
        return (value, true);
    }

    function _newPolicy(uint256 seed) internal view returns (uint256 value, bool ok) {
        uint32 bps = seed % 3 == 0 ? 0 : uint32(1 + (seed >> 8) % 10_000);
        uint32 large = bps == 0 ? 0 : uint32(1 + (seed >> 24) % 20);
        uint32 wait = (seed >> 40) % 4 == 0 ? uint32(60 + (seed >> 48) % 1_209_541) : uint32(60 + (seed >> 48) % 541);
        uint32 vetoes = uint32((seed >> 80) % 21);
        (uint32 a, uint32 b, uint32 c, uint32 d) = fund.policy();
        if (a == bps && b == large && c == wait && d == vetoes) return (0, false);
        return (_pack(bps, large, wait, vetoes), true);
    }

    function _expectedRequired(SharedFund.Kind kind, uint256 value, uint256 n) internal view returns (uint256) {
        if (kind == SharedFund.Kind.ReplaceMember) return n - 1;
        uint256 m = fund.threshold();
        (uint32 bps, uint32 large,,) = fund.policy();
        if (bps == 0) return m;
        uint256 largeRequired = _max(m, _min(large, n));
        if (kind != SharedFund.Kind.Spend) return largeRequired;
        if (value * 10_000 > usd.balanceOf(address(fund)) * bps) return largeRequired;
        return m;
    }

    // ================================================================ helpers

    function _rules() internal view returns (Rules memory r) {
        r.count = fund.memberCount();
        r.threshold = fund.threshold();
        (uint32 a, uint32 b, uint32 c, uint32 d) = fund.policy();
        r.policy = _pack(a, b, c, d);
        r.closed = fund.closed();
        r.epoch = fund.epoch();
        r.balance = usd.balanceOf(address(fund));
    }

    function _value() internal view returns (Value memory v) {
        v.capital = fund.memberCapital();
        v.supply = fund.totalShares();
        v.pool = usd.balanceOf(address(fund)) - v.capital;
        v.exits = new uint256[](actors.length);
        for (uint256 i; i < actors.length; ++i) {
            v.exits[i] = fund.previewExit(actors[i]);
        }
    }

    /// @dev Picks a proposal: three times in four the newest one (of the last 12) whose state is in `wanted`,
    ///      otherwise any proposal, so rejected calls are exercised too.
    function _pick(uint256 seed, uint256 wanted) internal view returns (uint256) {
        uint256 count = fund.proposalCount();
        if (wanted != 0 && seed % 4 != 0) {
            uint256 stop = count > 12 ? count - 12 : 0;
            for (uint256 id = count; id > stop; --id) {
                if ((wanted & _bit(fund.state(id - 1))) != 0) return id - 1;
            }
        }
        return (seed >> 2) % count;
    }

    function _nonMember(uint256 seed) internal view returns (address) {
        for (uint256 i; i < actors.length; ++i) {
            address candidate = actors[(seed + i) % actors.length];
            if (!fund.isMember(candidate)) return candidate;
        }
        return address(0);
    }

    /// @dev The fuzzer favours edge values (0, 1, max), which would bias `seed % k`; hashing spreads the choices.
    function _mix(uint256 seed) internal pure returns (uint256) {
        return uint256(keccak256(abi.encode(seed)));
    }

    function _member(uint256 seed) internal view returns (address) {
        address[] memory current = fund.members();
        return current.length == 0 ? actors[seed % actors.length] : current[seed % current.length];
    }

    function _anyone(uint256 seed) internal view returns (address) {
        uint256 i = seed % (actors.length + 1);
        return i == actors.length ? outsider : actors[i];
    }

    function _expectError(bytes memory reason, bytes4 selector) internal {
        if (reason.length < 4 || bytes4(reason) != selector) _fail("unexpected revert reason");
    }

    function _fail(string memory reason) internal {
        if (violations == 0) firstViolation = reason;
        ++violations;
    }

    function _isTerminal(uint8 state) internal pure returns (bool) {
        return state != uint8(SharedFund.State.Active) && state != uint8(SharedFund.State.Timelocked)
            && state != uint8(SharedFund.State.Executable);
    }

    function _bit(SharedFund.State state) internal pure returns (uint256) {
        return uint256(1) << uint8(state);
    }

    function _pack(uint32 a, uint32 b, uint32 c, uint32 d) internal pure returns (uint256) {
        return uint256(a) | (uint256(b) << 32) | (uint256(c) << 64) | (uint256(d) << 96);
    }

    function _min(uint256 a, uint256 b) internal pure returns (uint256) {
        return a < b ? a : b;
    }

    function _max(uint256 a, uint256 b) internal pure returns (uint256) {
        return a > b ? a : b;
    }
}
