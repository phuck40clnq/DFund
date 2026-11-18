// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

/// @notice A majority-governed fund for a single ERC-20 token. Members, the vote threshold, the approval policy and
///         every payout change only through proposals the members vote on; nobody, including the deployer, holds
///         special powers.
/// @dev Approval policy (all optional, all changed by vote):
///      - Tiered approval: a payout bigger than `largeSpendBps` of the fund balance, and every rule change, needs
///        `largeThreshold` approvals instead of `threshold`.
///      - Timelock: an approved proposal must be queued and wait `timelock` seconds before it can be executed, which
///        gives members time to react (or to `leave()` with their share).
///      - Veto: while a proposal waits, `vetoThreshold` members can block it.
///      Members can also vote by signature (EIP-712) through a relayer, so a wallet without gas can still vote,
///      and a lost wallet can be replaced by every other member, after a delay in which its owner can still veto.
contract CommunityFund is ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    enum State {
        Active,
        Approved,
        Rejected,
        Expired,
        Executed,
        Superseded,
        Queued,
        Cancelled,
        Vetoed
    }

    enum Kind {
        Spend,
        AddMember,
        RemoveMember,
        SetThreshold,
        SetPolicy,
        ReplaceMember
    }

    struct Policy {
        uint32 largeSpendBps;
        uint32 largeThreshold;
        uint32 timelock;
        uint32 vetoThreshold;
    }

    struct Proposal {
        address proposer;
        address recipient;
        uint256 amount;
        uint64 deadline;
        uint32 approvals;
        uint32 rejections;
        bool executed;
        Kind kind;
        uint32 epoch;
        uint64 executableAt;
        uint32 vetoes;
        bool cancelled;
        string description;
    }

    uint256 public constant MAX_MEMBERS = 20;
    uint256 public constant MIN_VOTING_DURATION = 1 hours;
    uint256 public constant MAX_VOTING_DURATION = 30 days;
    uint256 public constant MIN_TIMELOCK = 1 minutes;
    uint256 public constant MAX_TIMELOCK = 14 days;
    uint256 public constant BPS = 10_000;
    /// @dev Replacing a member moves their share to a new address, so it always waits this long (or the fund's own
    ///      timelock, if longer) and the member being replaced can veto it alone.
    uint256 public constant RECOVERY_DELAY = 3 days;
    bytes32 public constant VOTE_TYPEHASH = keccak256("Vote(uint256 id,bool approve,address voter)");

    IERC20 public immutable token;
    uint256 public immutable votingDuration;
    uint256 public threshold;
    /// @dev Bumped whenever membership, the threshold or the policy changes. Proposals from an older epoch were
    ///      voted under different rules, so they can no longer be executed.
    uint32 public epoch;
    uint256 public totalContributions;
    string public name;
    Policy public policy;

    address[] internal _members;
    Proposal[] private _proposals;
    mapping(address => bool) public isMember;
    mapping(address => uint256) public contributions;
    mapping(uint256 => mapping(address => uint8)) public votes;
    mapping(uint256 => mapping(address => bool)) public vetoed;

    error InvalidConfig();
    error NotMember();
    error InvalidAmount();
    error InvalidRecipient();
    error InvalidDescription();
    error UnknownProposal();
    error NotActive();
    error NotApproved();
    error NotApprover();
    error AlreadyVoted();
    error InsufficientFundBalance();
    error InvalidMemberChange();
    error InvalidThreshold();
    error InvalidPolicy();
    error TimelockDisabled();
    error TimelockActive();
    error MustQueueFirst();
    error NotQueued();
    error VetoDisabled();
    error VetoWindowClosed();
    error NotProposer();
    error InvalidSignature();
    error InvalidEvidence();

    event Contribution(address indexed member, uint256 amount);
    event ProposalCreated(
        uint256 indexed id,
        address indexed proposer,
        address indexed recipient,
        uint256 amount,
        uint64 deadline,
        Kind kind,
        string description
    );
    event VoteCast(uint256 indexed id, address indexed member, bool approve);
    event ProposalQueued(uint256 indexed id, address indexed member, uint256 required, uint64 executableAt);
    event VetoCast(uint256 indexed id, address indexed member, uint256 vetoes);
    event ProposalCancelled(uint256 indexed id, address indexed proposer);
    event ProposalExecuted(uint256 indexed id, address indexed executor, address indexed recipient, uint256 amount);
    event MemberAdded(address indexed member);
    event MemberRemoved(address indexed member, uint256 refund, bool voluntary);
    event ThresholdChanged(uint256 threshold);
    event PolicyChanged(uint32 largeSpendBps, uint32 largeThreshold, uint32 timelock, uint32 vetoThreshold);
    event MemberReplaced(address indexed oldMember, address indexed newMember);
    event EvidenceAttached(uint256 indexed id, address indexed member, bytes32 digest, string label);

    constructor(
        string memory fundName,
        IERC20 fundToken,
        address[] memory initialMembers,
        uint256 requiredVotes,
        uint256 duration,
        Policy memory initialPolicy
    ) EIP712("DFund Community Fund", "1") {
        uint256 count = initialMembers.length;
        if (
            bytes(fundName).length == 0 || bytes(fundName).length > 80 || address(fundToken) == address(0) || count < 2
                || count > MAX_MEMBERS || requiredVotes <= count / 2 || requiredVotes > count
                || duration < MIN_VOTING_DURATION || duration > MAX_VOTING_DURATION
        ) revert InvalidConfig();
        _checkPolicy(initialPolicy);

        name = fundName;
        token = fundToken;
        threshold = requiredVotes;
        votingDuration = duration;
        policy = initialPolicy;
        for (uint256 i; i < count; ++i) {
            address member = initialMembers[i];
            if (member == address(0) || isMember[member]) revert InvalidConfig();
            isMember[member] = true;
            _members.push(member);
        }
        emit PolicyChanged(
            initialPolicy.largeSpendBps,
            initialPolicy.largeThreshold,
            initialPolicy.timelock,
            initialPolicy.vetoThreshold
        );
    }

    modifier onlyMember() {
        if (!isMember[msg.sender]) revert NotMember();
        _;
    }

    function members() external view returns (address[] memory) {
        return _members;
    }

    function proposalCount() external view returns (uint256) {
        return _proposals.length;
    }

    function getProposal(uint256 id) external view returns (Proposal memory) {
        if (id >= _proposals.length) revert UnknownProposal();
        return _proposals[id];
    }

    /// @notice Packs a policy into the `value` of a `SetPolicy` proposal.
    function packPolicy(Policy calldata packed) external pure returns (uint256) {
        return uint256(packed.largeSpendBps) | (uint256(packed.largeThreshold) << 32) | (uint256(packed.timelock) << 64)
            | (uint256(packed.vetoThreshold) << 96);
    }

    /// @notice Approvals `id` needs right now. Under tiered approval this depends on the current balance.
    function requiredApprovals(uint256 id) public view returns (uint256) {
        if (id >= _proposals.length) revert UnknownProposal();
        return _required(_proposals[id]);
    }

    function state(uint256 id) public view returns (State) {
        if (id >= _proposals.length) revert UnknownProposal();
        Proposal storage proposal = _proposals[id];
        if (proposal.executed) return State.Executed;
        if (proposal.cancelled) return State.Cancelled;
        if (proposal.epoch != epoch) return State.Superseded;
        // Once queued the outcome is locked in: only a veto, a cancel or a rule change can still stop it.
        if (proposal.executableAt != 0) {
            uint256 limit = policy.vetoThreshold;
            if (limit != 0 && proposal.vetoes >= _min(limit, _members.length)) return State.Vetoed;
            if (proposal.kind == Kind.ReplaceMember && vetoed[id][proposal.recipient]) return State.Vetoed;
            return State.Queued;
        }
        uint256 required = _required(proposal);
        if (proposal.approvals >= required) return State.Approved;
        if (_members.length - proposal.rejections < required) return State.Rejected;
        if (block.timestamp >= proposal.deadline) return State.Expired;
        return State.Active;
    }

    /// @notice What `member` would receive if they left or were removed right now: the current balance split in
    ///         proportion to what each member contributed.
    function shareOf(address member) public view virtual returns (uint256) {
        uint256 total = totalContributions;
        if (total == 0) return 0;
        return token.balanceOf(address(this)) * contributions[member] / total;
    }

    function contribute(uint256 amount) external virtual onlyMember nonReentrant {
        if (amount == 0) revert InvalidAmount();
        contributions[msg.sender] += amount;
        totalContributions += amount;
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Contribution(msg.sender, amount);
    }

    /// @param target Payee for `Spend`; the member concerned for `AddMember` and `RemoveMember`; unused otherwise.
    /// @param value Token amount for `Spend`; the new vote threshold for `SetThreshold`; a packed policy (see
    ///        `packPolicy`) for `SetPolicy`; unused otherwise.
    /// @dev Deliberately uncapped: every lookup is by index, so a long proposal list costs other members
    ///      nothing, while a lifetime cap would let one member exhaust it and strand the remaining balance.
    function createProposal(Kind kind, address target, uint256 value, string calldata description)
        public
        onlyMember
        returns (uint256 id)
    {
        if (bytes(description).length == 0 || bytes(description).length > 280) revert InvalidDescription();
        _validate(kind, target, value);
        id = _proposals.length;
        uint64 deadline = uint64(block.timestamp + votingDuration);
        _proposals.push(
            Proposal({
                proposer: msg.sender,
                recipient: target,
                amount: value,
                deadline: deadline,
                approvals: 0,
                rejections: 0,
                executed: false,
                kind: kind,
                epoch: epoch,
                executableAt: 0,
                vetoes: 0,
                cancelled: false,
                description: description
            })
        );
        emit ProposalCreated(id, msg.sender, target, value, deadline, kind, description);
    }

    function vote(uint256 id, bool approve) external onlyMember {
        _castVote(id, msg.sender, approve);
    }

    /// @notice Casts `voter`'s vote from their EIP-712 signature, so anyone (typically a relayer paying the gas)
    ///         can submit it. The signature binds the proposal, the choice and this fund, and a member can only
    ///         ever vote once, so it cannot be replayed.
    function voteBySig(uint256 id, bool approve, address voter, bytes calldata signature) external {
        if (!isMember[voter]) revert NotMember();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(VOTE_TYPEHASH, id, approve, voter)));
        if (!SignatureChecker.isValidSignatureNow(voter, digest, signature)) revert InvalidSignature();
        _castVote(id, voter, approve);
    }

    /// @notice Anchors a document to a proposal: only its hash goes on-chain, the file lives elsewhere. Anyone can
    ///         later check the file against the hash, so evidence cannot be swapped after members voted.
    function attachEvidence(uint256 id, bytes32 digest, string calldata label) external onlyMember {
        if (id >= _proposals.length) revert UnknownProposal();
        if (digest == bytes32(0) || bytes(label).length == 0 || bytes(label).length > 80) revert InvalidEvidence();
        emit EvidenceAttached(id, msg.sender, digest, label);
    }

    /// @notice Starts the waiting period of an approved proposal. Only needed when the fund has a timelock.
    function queue(uint256 id) external onlyMember {
        if (state(id) != State.Approved) revert NotApproved();
        if (votes[id][msg.sender] != 1) revert NotApprover();
        Proposal storage proposal = _proposals[id];
        uint256 delay = _delay(proposal.kind);
        if (delay == 0) revert TimelockDisabled();
        uint64 executableAt = uint64(block.timestamp + delay);
        proposal.executableAt = executableAt;
        emit ProposalQueued(id, msg.sender, _required(proposal), executableAt);
    }

    /// @notice While a proposal waits in the queue, any member may veto it; enough vetoes block it for good.
    function veto(uint256 id) external onlyMember {
        if (id >= _proposals.length) revert UnknownProposal();
        Proposal storage proposal = _proposals[id];
        // The member being replaced can always stop their own replacement, whatever the fund's veto setting.
        bool ownRecovery = proposal.kind == Kind.ReplaceMember && proposal.recipient == msg.sender;
        if (policy.vetoThreshold == 0 && !ownRecovery) revert VetoDisabled();
        if (state(id) != State.Queued) revert NotQueued();
        if (block.timestamp >= proposal.executableAt) revert VetoWindowClosed();
        if (vetoed[id][msg.sender]) revert AlreadyVoted();
        vetoed[id][msg.sender] = true;
        ++proposal.vetoes;
        emit VetoCast(id, msg.sender, proposal.vetoes);
    }

    /// @notice The proposer can withdraw their proposal until it is executed.
    function cancel(uint256 id) external onlyMember {
        State current = state(id);
        Proposal storage proposal = _proposals[id];
        if (proposal.proposer != msg.sender) revert NotProposer();
        if (current != State.Active && current != State.Approved && current != State.Queued) revert NotActive();
        proposal.cancelled = true;
        emit ProposalCancelled(id, msg.sender);
    }

    /// @dev Restricted to members who voted to approve, so only supporters of a proposal can trigger it.
    function execute(uint256 id) external onlyMember nonReentrant {
        State current = state(id);
        if (current == State.Queued) {
            if (block.timestamp < _proposals[id].executableAt) revert TimelockActive();
        } else if (current == State.Approved) {
            if (_delay(_proposals[id].kind) != 0) revert MustQueueFirst();
        } else {
            revert NotApproved();
        }
        if (votes[id][msg.sender] != 1) revert NotApprover();
        Proposal storage proposal = _proposals[id];
        Kind kind = proposal.kind;
        address target = proposal.recipient;
        uint256 value = proposal.amount;
        _validate(kind, target, value);
        if (kind == Kind.Spend && token.balanceOf(address(this)) < value) revert InsufficientFundBalance();
        proposal.executed = true;

        if (kind == Kind.Spend) {
            token.safeTransfer(target, value);
        } else if (kind == Kind.AddMember) {
            isMember[target] = true;
            _members.push(target);
            ++epoch;
            emit MemberAdded(target);
            // A bigger group needs a bigger absolute majority, or two disjoint halves could both approve.
            uint256 count = _members.length;
            if (threshold <= count / 2) {
                threshold = count / 2 + 1;
                emit ThresholdChanged(threshold);
            }
        } else if (kind == Kind.RemoveMember) {
            _removeMember(target, false);
        } else if (kind == Kind.SetThreshold) {
            threshold = value;
            ++epoch;
            emit ThresholdChanged(value);
        } else if (kind == Kind.ReplaceMember) {
            _replaceMember(target, address(uint160(value)));
        } else {
            Policy memory next = _unpack(value);
            policy = next;
            ++epoch;
            emit PolicyChanged(next.largeSpendBps, next.largeThreshold, next.timelock, next.vetoThreshold);
        }
        emit ProposalExecuted(id, msg.sender, target, value);
    }

    /// @notice Leave without a vote and take your share while another member remains. The final member can
    ///         spend the remaining balance with a 1-of-1 vote, but cannot leave an empty fund.
    function leave() external virtual onlyMember nonReentrant {
        if (_members.length <= 1) revert InvalidMemberChange();
        _removeMember(msg.sender, true);
    }

    /// @dev Waiting period of a proposal kind: the fund's timelock, and for a member replacement at least the
    ///      recovery delay.
    function _delay(Kind kind) private view returns (uint256) {
        uint256 base = policy.timelock;
        return kind == Kind.ReplaceMember && base < RECOVERY_DELAY ? RECOVERY_DELAY : base;
    }

    function _required(Proposal storage proposal) private view returns (uint256) {
        // Every member but the one being replaced, who may have lost their wallet.
        if (proposal.kind == Kind.ReplaceMember) return _members.length - 1;
        Policy memory current = policy;
        if (current.largeSpendBps == 0) return threshold;
        // Rule changes always take the stricter tier; a payout only when it is big compared with the balance.
        bool large = proposal.kind != Kind.Spend
            || proposal.amount > token.balanceOf(address(this)) * current.largeSpendBps / BPS;
        if (!large) return threshold;
        uint256 strict = _min(current.largeThreshold, _members.length);
        return strict > threshold ? strict : threshold;
    }

    function _min(uint256 a, uint256 b) private pure returns (uint256) {
        return a < b ? a : b;
    }

    function _unpack(uint256 packed) private pure returns (Policy memory next) {
        next = Policy({
            largeSpendBps: uint32(packed),
            largeThreshold: uint32(packed >> 32),
            timelock: uint32(packed >> 64),
            vetoThreshold: uint32(packed >> 96)
        });
    }

    function _checkPolicy(Policy memory candidate) private pure {
        bool tiered = candidate.largeSpendBps != 0;
        if (
            candidate.largeSpendBps > BPS || candidate.largeThreshold > MAX_MEMBERS
                || candidate.vetoThreshold > MAX_MEMBERS || tiered != (candidate.largeThreshold != 0)
                || (candidate.timelock != 0 && (candidate.timelock < MIN_TIMELOCK || candidate.timelock > MAX_TIMELOCK))
                || (candidate.vetoThreshold != 0 && candidate.timelock == 0)
        ) revert InvalidPolicy();
    }

    function _validate(Kind kind, address target, uint256 value) private view {
        if (kind == Kind.Spend) {
            if (target == address(0) || target == address(this)) revert InvalidRecipient();
            if (value == 0) revert InvalidAmount();
        } else if (kind == Kind.AddMember) {
            if (target == address(0) || isMember[target] || _members.length >= MAX_MEMBERS) {
                revert InvalidMemberChange();
            }
        } else if (kind == Kind.RemoveMember) {
            if (!isMember[target] || _members.length <= 1) revert InvalidMemberChange();
        } else if (kind == Kind.SetThreshold) {
            if (value <= _members.length / 2 || value > _members.length || value == threshold) {
                revert InvalidThreshold();
            }
        } else if (kind == Kind.ReplaceMember) {
            // Needs at least two other members to agree, so one member can never replace another alone.
            if (value >> 160 != 0) revert InvalidMemberChange();
            address replacement = address(uint160(value));
            if (
                !isMember[target] || replacement == address(0) || isMember[replacement] || replacement == target
                    || _members.length < 3
            ) revert InvalidMemberChange();
        } else {
            if (value >> 128 != 0) revert InvalidPolicy();
            Policy memory next = _unpack(value);
            _checkPolicy(next);
            Policy memory current = policy;
            if (
                next.largeSpendBps == current.largeSpendBps && next.largeThreshold == current.largeThreshold
                    && next.timelock == current.timelock && next.vetoThreshold == current.vetoThreshold
            ) revert InvalidPolicy();
        }
    }

    /// @dev Moves the seat and the contribution record to the new address; the balance does not change.
    function _replaceMember(address oldMember, address newMember) internal virtual {
        isMember[oldMember] = false;
        isMember[newMember] = true;
        contributions[newMember] = contributions[oldMember];
        contributions[oldMember] = 0;
        uint256 length = _members.length;
        for (uint256 i; i < length; ++i) {
            if (_members[i] == oldMember) {
                _members[i] = newMember;
                break;
            }
        }
        ++epoch;
        emit MemberReplaced(oldMember, newMember);
    }

    function _castVote(uint256 id, address voter, bool approve) private {
        if (state(id) != State.Active) revert NotActive();
        if (votes[id][voter] != 0) revert AlreadyVoted();
        votes[id][voter] = approve ? 1 : 2;
        if (approve) ++_proposals[id].approvals;
        else ++_proposals[id].rejections;
        emit VoteCast(id, voter, approve);
    }

    /// @dev Pays the leaving member their share, so a majority can never remove someone and keep their money.
    function _removeMember(address member, bool voluntary) internal virtual {
        uint256 refund = shareOf(member);
        totalContributions -= contributions[member];
        contributions[member] = 0;
        isMember[member] = false;
        uint256 length = _members.length;
        for (uint256 i; i < length; ++i) {
            if (_members[i] == member) {
                _members[i] = _members[length - 1];
                _members.pop();
                break;
            }
        }
        // Keep the threshold a strict majority of the members who remain.
        uint256 count = length - 1;
        if (threshold > count) threshold = count;
        else if (threshold <= count / 2) threshold = count / 2 + 1;
        ++epoch;
        if (refund != 0) token.safeTransfer(member, refund);
        emit MemberRemoved(member, refund, voluntary);
        emit ThresholdChanged(threshold);
    }
}
