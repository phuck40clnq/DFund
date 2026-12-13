// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice A shared fund with two pockets (docs/plan-1112/03-contract.md). Members contribute capital and receive
///         ownership units; anyone can donate to the common pool, which nobody takes away when leaving. Every
///         payout or rule change is a proposal: once enough members approve, a mandatory waiting period starts,
///         during which members can leave with their share or veto. After the wait anyone can execute it.
/// @dev No owner, admin, pause, upgrade, receive, fallback or delegatecall. Spending draws on the common pool
///      first; member capital only covers the rest, split by ownership units (plan-1112 O15).
contract SharedFund is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum State {
        Active,
        Rejected,
        Expired,
        Timelocked,
        Executable,
        Executed,
        Cancelled,
        Vetoed,
        Superseded
    }

    enum Kind {
        Spend,
        AddMember,
        RemoveMember,
        SetThreshold,
        SetPolicy,
        ReplaceMember,
        Dissolve
    }

    struct Policy {
        uint32 largeSpendBps;
        uint32 largeThreshold;
        uint32 timelock;
        uint32 vetoThreshold;
    }

    /// @dev The first 13 fields keep the order and types of CommunityFund's proposal; the last 4 are new.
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
        uint32 required;
        uint64 approvedAt;
        uint64 executionDeadline;
        bool isVetoed;
    }

    uint256 public constant MAX_MEMBERS = 20;
    uint256 public constant MIN_MEMBERS = 2;
    uint256 public constant MIN_VOTING_DURATION = 1 hours;
    uint256 public constant MAX_VOTING_DURATION = 30 days;
    uint256 public constant MIN_TIMELOCK = 60;
    uint256 public constant MAX_TIMELOCK = 14 days;
    uint256 public constant EXECUTION_WINDOW = 7 days;
    uint256 public constant RECOVERY_DELAY = 3 days;
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_NAME_BYTES = 80;
    uint256 public constant MAX_DESCRIPTION_BYTES = 280;
    uint256 public constant MAX_LABEL_BYTES = 80;
    uint256 public constant INITIAL_SHARES_PER_UNIT = 1e6;
    uint256 public constant MAX_SHARES_PER_UNIT = 1e12;

    uint8 private constant EXIT_LEFT = 0;
    uint8 private constant EXIT_REMOVED = 1;
    uint8 private constant EXIT_CLAIMED = 2;

    IERC20 public immutable token;
    uint256 public immutable votingDuration;
    string public name;
    uint256 public threshold;
    Policy public policy;
    uint32 public epoch;
    bool public closed;

    address[] private _members;
    mapping(address => bool) public isMember;
    mapping(address => uint256) public sharesOf;
    uint256 public totalShares;
    /// @dev Bookkept, never derived from the balance; the common pool is whatever the balance holds beyond it.
    uint256 public memberCapital;
    mapping(address => uint256) public contributedBy;
    uint256 public totalContributed;
    uint256 public totalDonated;
    uint256 public totalPaidOut;
    uint256 public totalExitPaid;

    Proposal[] private _proposals;
    mapping(uint256 => mapping(address => uint8)) public votes;
    mapping(uint256 => mapping(address => bool)) public vetoed;
    mapping(uint256 => bytes32) public requestHash;

    error InvalidConfig();
    error InvalidName();
    error InvalidMembers();
    error InvalidThreshold();
    error InvalidPeriod();
    error InvalidPolicy();
    error Closed();
    error NotClosed();
    error NotMember();
    error InvalidAmount();
    error ZeroShares();
    error CannotLeave();
    error UnknownProposal();
    error InvalidDescription();
    error InvalidRecipient();
    error InvalidAccount();
    error InvalidPayload();
    error InvalidMemberChange();
    error ThresholdUnchanged();
    error PolicyUnchanged();
    error NotActive();
    error AlreadyVoted();
    error VetoDisabled();
    error NotVetoable();
    error AlreadyVetoed();
    error NotProposer();
    error NotCancellable();
    error NotExecutable();
    error InsufficientBalance();
    error InvalidEvidence();

    event Contributed(address indexed member, uint256 amount, uint256 shares);
    event SharesReset(uint256 previousTotalShares, uint256 previousMemberCapital);
    event Donated(address indexed donor, uint256 amount);
    event MemberExited(address indexed member, uint8 reason, uint256 sharesBurned, uint256 payout);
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
    event ProposalApproved(uint256 indexed id, uint64 executableAt, uint64 executionDeadline);
    event ProposalRejected(uint256 indexed id);
    event VetoCast(uint256 indexed id, address indexed member, uint256 vetoes);
    event ProposalVetoed(uint256 indexed id);
    event ProposalCancelled(uint256 indexed id, address indexed proposer);
    event ProposalExecuted(uint256 indexed id, address indexed executor, address indexed recipient, uint256 amount);
    event MemberAdded(address indexed member);
    event MemberReplaced(address indexed oldMember, address indexed newMember);
    event ThresholdChanged(uint256 threshold);
    event PolicyChanged(uint32 largeSpendBps, uint32 largeThreshold, uint32 timelock, uint32 vetoThreshold);
    event EvidenceAttached(uint256 indexed id, address indexed member, bytes32 digest, string label);
    event EpochAdvanced(uint32 epoch);
    event FundClosed(
        uint256 indexed proposalId,
        uint256 balance,
        uint256 memberCapital,
        address commonPoolRecipient,
        uint256 commonPoolPaid
    );

    constructor(
        string memory fundName,
        IERC20 fundToken,
        address[] memory initialMembers,
        uint256 requiredVotes,
        uint256 duration,
        Policy memory initialPolicy
    ) {
        uint256 nameLength = bytes(fundName).length;
        if (nameLength == 0 || nameLength > MAX_NAME_BYTES) revert InvalidName();
        if (address(fundToken) == address(0)) revert InvalidConfig();
        uint256 count = initialMembers.length;
        if (count < MIN_MEMBERS || count > MAX_MEMBERS) revert InvalidMembers();
        for (uint256 i; i < count; ++i) {
            address member = initialMembers[i];
            if (member == address(0) || member == address(fundToken) || isMember[member]) revert InvalidMembers();
            isMember[member] = true;
            _members.push(member);
        }
        if (!_validThreshold(requiredVotes, count)) revert InvalidThreshold();
        if (duration < MIN_VOTING_DURATION || duration > MAX_VOTING_DURATION) revert InvalidPeriod();
        if (!_validPolicy(initialPolicy)) revert InvalidPolicy();

        name = fundName;
        token = fundToken;
        threshold = requiredVotes;
        votingDuration = duration;
        policy = initialPolicy;
        emit PolicyChanged(
            initialPolicy.largeSpendBps,
            initialPolicy.largeThreshold,
            initialPolicy.timelock,
            initialPolicy.vetoThreshold
        );
    }

    // ---------------------------------------------------------------- reads

    function sharedFundVersion() external pure returns (uint256) {
        return 1;
    }

    function members() external view returns (address[] memory) {
        return _members;
    }

    function memberCount() external view returns (uint256) {
        return _members.length;
    }

    function commonPool() public view returns (uint256) {
        return token.balanceOf(address(this)) - memberCapital;
    }

    function proposalCount() external view returns (uint256) {
        return _proposals.length;
    }

    function getProposal(uint256 id) external view returns (Proposal memory) {
        return _proposal(id);
    }

    function requiredApprovals(uint256 id) external view returns (uint256) {
        return _proposal(id).required;
    }

    /// @notice Packs a policy into the `value` of a `SetPolicy` proposal.
    function packPolicy(Policy calldata packed) external pure returns (uint256) {
        return uint256(packed.largeSpendBps) | (uint256(packed.largeThreshold) << 32) | (uint256(packed.timelock) << 64)
            | (uint256(packed.vetoThreshold) << 96);
    }

    /// @notice Units `contribute(amount)` would mint right now, including a reset of exhausted units.
    function previewContribute(uint256 amount) external view returns (uint256) {
        uint256 shares = totalShares;
        uint256 capital = memberCapital;
        if (_needsReset(shares, capital)) shares = 0;
        return shares == 0 ? amount * INITIAL_SHARES_PER_UNIT : Math.mulDiv(amount, shares, capital);
    }

    /// @notice What `member` would receive if they left or were removed right now. Excludes the common pool.
    function previewExit(address member) external view returns (uint256) {
        if (!isMember[member]) return 0;
        return _exitPayout(sharesOf[member]);
    }

    /// @notice What `member` can claim after the fund was dissolved; 0 while it is open.
    function previewClaim(address member) external view returns (uint256) {
        if (!closed || !isMember[member]) return 0;
        return _claimPayout(sharesOf[member]);
    }

    function state(uint256 id) public view returns (State) {
        Proposal storage p = _proposal(id);
        if (p.executed) return State.Executed;
        if (p.cancelled) return State.Cancelled;
        if (p.isVetoed) return State.Vetoed;
        if (p.epoch != epoch) return State.Superseded;
        if (p.approvedAt != 0) {
            if (block.timestamp < p.executableAt) return State.Timelocked;
            if (block.timestamp < p.executionDeadline) return State.Executable;
            return State.Expired;
        }
        if (_members.length - p.rejections < p.required) return State.Rejected;
        if (block.timestamp >= p.deadline) return State.Expired;
        return State.Active;
    }

    // ---------------------------------------------------------------- money in

    function contribute(uint256 amount) external nonReentrant returns (uint256 shares) {
        if (closed) revert Closed();
        if (!isMember[msg.sender]) revert NotMember();
        if (amount == 0) revert InvalidAmount();
        uint256 supply = totalShares;
        uint256 capital = memberCapital;
        bool reset = _needsReset(supply, capital);
        if (reset) {
            uint256 count = _members.length;
            for (uint256 i; i < count; ++i) {
                sharesOf[_members[i]] = 0;
            }
            totalShares = 0;
            memberCapital = 0;
            emit SharesReset(supply, capital);
            supply = 0;
            capital = 0;
        }
        shares = supply == 0 ? amount * INITIAL_SHARES_PER_UNIT : Math.mulDiv(amount, supply, capital);
        if (shares == 0) revert ZeroShares();
        sharesOf[msg.sender] += shares;
        totalShares = supply + shares;
        memberCapital = capital + amount;
        contributedBy[msg.sender] += amount;
        totalContributed += amount;
        emit Contributed(msg.sender, amount, shares);
        token.safeTransferFrom(msg.sender, address(this), amount);
    }

    /// @notice Gives `amount` to the common pool for good: it creates no units and nobody takes it when leaving.
    function donate(uint256 amount) external nonReentrant {
        if (closed) revert Closed();
        if (amount == 0) revert InvalidAmount();
        totalDonated += amount;
        emit Donated(msg.sender, amount);
        token.safeTransferFrom(msg.sender, address(this), amount);
    }

    // ---------------------------------------------------------------- money out without a vote

    /// @notice Leave at any time and take your share of member capital. Supersedes every open proposal.
    function leave() external nonReentrant returns (uint256 payout) {
        if (closed) revert Closed();
        if (!isMember[msg.sender]) revert NotMember();
        if (_members.length < 2) revert CannotLeave();
        payout = _exit(msg.sender, EXIT_LEFT);
        _clampThreshold();
        _advanceEpoch();
        if (payout != 0) token.safeTransfer(msg.sender, payout);
    }

    /// @notice After dissolution, each member takes their share; the last one takes whatever remains.
    function claim() external nonReentrant returns (uint256 payout) {
        if (!closed) revert NotClosed();
        if (!isMember[msg.sender]) revert NotMember();
        uint256 units = sharesOf[msg.sender];
        payout = _claimPayout(units);
        sharesOf[msg.sender] = 0;
        totalShares -= units;
        memberCapital -= Math.min(payout, memberCapital);
        totalExitPaid += payout;
        _removeFromList(msg.sender);
        emit MemberExited(msg.sender, EXIT_CLAIMED, units, payout);
        if (payout != 0) token.safeTransfer(msg.sender, payout);
    }

    // ---------------------------------------------------------------- proposals

    /// @param target Payee for `Spend`; the member concerned for `AddMember`, `RemoveMember` and the old wallet for
    ///        `ReplaceMember`; the common pool recipient for `Dissolve`; zero otherwise.
    /// @param value Amount for `Spend`; new threshold for `SetThreshold`; packed policy for `SetPolicy`; the new
    ///        wallet for `ReplaceMember`; zero otherwise.
    function createProposal(Kind kind, address target, uint256 value, string calldata description)
        external
        returns (uint256)
    {
        return _create(kind, target, value, description);
    }

    /// @notice A spend proposal that anchors the hash of an off-chain funding request.
    function createRequestProposal(address recipient, uint256 amount, string calldata description, bytes32 digest)
        external
        returns (uint256 id)
    {
        if (digest == bytes32(0)) revert InvalidEvidence();
        id = _create(Kind.Spend, recipient, amount, description);
        requestHash[id] = digest;
        emit EvidenceAttached(id, msg.sender, digest, "Request details");
    }

    /// @notice Anchors a document hash to a proposal, in any state, even after the fund closed.
    function attachEvidence(uint256 id, bytes32 digest, string calldata label) external {
        _proposal(id);
        if (!isMember[msg.sender]) revert NotMember();
        uint256 length = bytes(label).length;
        if (digest == bytes32(0) || length == 0 || length > MAX_LABEL_BYTES) revert InvalidEvidence();
        emit EvidenceAttached(id, msg.sender, digest, label);
    }

    function vote(uint256 id, bool approve) external {
        Proposal storage p = _proposal(id);
        if (!isMember[msg.sender]) revert NotMember();
        if (state(id) != State.Active) revert NotActive();
        if (votes[id][msg.sender] != 0) revert AlreadyVoted();
        votes[id][msg.sender] = approve ? 1 : 2;
        bool approvedNow;
        if (approve) {
            ++p.approvals;
            if (p.approvals == p.required) {
                approvedNow = true;
                p.approvedAt = uint64(block.timestamp);
                p.executableAt = uint64(block.timestamp + _delay(p.kind));
                p.executionDeadline = uint64(p.executableAt + EXECUTION_WINDOW);
            }
        } else {
            ++p.rejections;
        }
        emit VoteCast(id, msg.sender, approve);
        if (approvedNow) emit ProposalApproved(id, p.executableAt, p.executionDeadline);
        else if (!approve && _members.length - p.rejections < p.required) emit ProposalRejected(id);
    }

    /// @notice During the waiting period members can veto. The member being replaced can always stop their own
    ///         replacement alone, while it is voted on or waiting, whatever the fund's veto setting.
    function veto(uint256 id) external {
        Proposal storage p = _proposal(id);
        if (!isMember[msg.sender]) revert NotMember();
        if (p.kind == Kind.ReplaceMember && p.recipient == msg.sender) {
            State current = state(id);
            if (current != State.Active && current != State.Timelocked) revert NotVetoable();
            vetoed[id][msg.sender] = true;
            p.isVetoed = true;
            emit VetoCast(id, msg.sender, p.vetoes);
            emit ProposalVetoed(id);
            return;
        }
        uint256 limit = policy.vetoThreshold;
        if (limit == 0) revert VetoDisabled();
        if (state(id) != State.Timelocked) revert NotVetoable();
        if (vetoed[id][msg.sender]) revert AlreadyVetoed();
        vetoed[id][msg.sender] = true;
        uint32 count = ++p.vetoes;
        emit VetoCast(id, msg.sender, count);
        if (count >= Math.min(limit, _members.length)) {
            p.isVetoed = true;
            emit ProposalVetoed(id);
        }
    }

    function cancel(uint256 id) external {
        Proposal storage p = _proposal(id);
        if (p.proposer != msg.sender) revert NotProposer();
        State current = state(id);
        if (current != State.Active && current != State.Timelocked && current != State.Executable) {
            revert NotCancellable();
        }
        p.cancelled = true;
        emit ProposalCancelled(id, msg.sender);
    }

    /// @notice Anyone can execute once the waiting period is over; the content was fixed by the vote.
    function execute(uint256 id) external nonReentrant {
        Proposal storage p = _proposal(id);
        if (state(id) != State.Executable) revert NotExecutable();
        Kind kind = p.kind;
        address target = p.recipient;
        uint256 value = p.amount;

        if (kind == Kind.Spend) {
            uint256 balance = token.balanceOf(address(this));
            if (balance < value) revert InsufficientBalance();
            p.executed = true;
            uint256 pool = balance - memberCapital;
            if (value > pool) memberCapital -= value - pool;
            totalPaidOut += value;
            emit ProposalExecuted(id, msg.sender, target, value);
            token.safeTransfer(target, value);
        } else if (kind == Kind.AddMember) {
            if (isMember[target] || _members.length >= MAX_MEMBERS) revert InvalidMemberChange();
            p.executed = true;
            isMember[target] = true;
            _members.push(target);
            emit ProposalExecuted(id, msg.sender, target, value);
            emit MemberAdded(target);
            _clampThreshold();
            _advanceEpoch();
        } else if (kind == Kind.RemoveMember) {
            if (!isMember[target] || _members.length < 2) revert InvalidMemberChange();
            p.executed = true;
            emit ProposalExecuted(id, msg.sender, target, value);
            uint256 payout = _exit(target, EXIT_REMOVED);
            _clampThreshold();
            _advanceEpoch();
            if (payout != 0) token.safeTransfer(target, payout);
        } else if (kind == Kind.ReplaceMember) {
            address replacement = address(uint160(value));
            if (_members.length < 3 || !isMember[target] || isMember[replacement]) revert InvalidMemberChange();
            p.executed = true;
            _replace(target, replacement);
            emit ProposalExecuted(id, msg.sender, target, value);
            emit MemberReplaced(target, replacement);
            _advanceEpoch();
        } else if (kind == Kind.SetThreshold) {
            if (!_validThreshold(value, _members.length) || value == threshold) revert InvalidThreshold();
            p.executed = true;
            threshold = value;
            emit ProposalExecuted(id, msg.sender, target, value);
            emit ThresholdChanged(value);
            _advanceEpoch();
        } else if (kind == Kind.SetPolicy) {
            Policy memory next = _unpack(value);
            if (!_validPolicy(next) || _samePolicy(next)) revert InvalidPolicy();
            p.executed = true;
            policy = next;
            emit ProposalExecuted(id, msg.sender, target, value);
            emit PolicyChanged(next.largeSpendBps, next.largeThreshold, next.timelock, next.vetoThreshold);
            _advanceEpoch();
        } else {
            uint256 balance = token.balanceOf(address(this));
            uint256 capital = memberCapital;
            uint256 pool = balance - capital;
            p.executed = true;
            p.amount = pool;
            totalPaidOut += pool;
            closed = true;
            emit ProposalExecuted(id, msg.sender, target, pool);
            emit FundClosed(id, balance, capital, target, pool);
            _advanceEpoch();
            if (pool != 0) token.safeTransfer(target, pool);
        }
    }

    // ---------------------------------------------------------------- internals

    function _create(Kind kind, address target, uint256 value, string calldata description)
        private
        returns (uint256 id)
    {
        if (closed) revert Closed();
        if (!isMember[msg.sender]) revert NotMember();
        uint256 length = bytes(description).length;
        if (length == 0 || length > MAX_DESCRIPTION_BYTES) revert InvalidDescription();
        _validate(kind, target, value);

        id = _proposals.length;
        uint64 deadline = uint64(block.timestamp + votingDuration);
        Proposal storage p = _proposals.push();
        p.proposer = msg.sender;
        p.recipient = target;
        p.amount = value;
        p.deadline = deadline;
        p.kind = kind;
        p.epoch = epoch;
        p.description = description;
        p.required = uint32(_required(kind, value));
        emit ProposalCreated(id, msg.sender, target, value, deadline, kind, description);
    }

    function _validate(Kind kind, address target, uint256 value) private view {
        uint256 count = _members.length;
        if (kind == Kind.Spend) {
            if (!_validAccount(target)) revert InvalidRecipient();
            if (value == 0) revert InvalidAmount();
        } else if (kind == Kind.AddMember) {
            if (value != 0) revert InvalidPayload();
            if (!_validAccount(target)) revert InvalidAccount();
            if (isMember[target] || count >= MAX_MEMBERS) revert InvalidMemberChange();
        } else if (kind == Kind.RemoveMember) {
            if (value != 0) revert InvalidPayload();
            if (!isMember[target] || count < 2) revert InvalidMemberChange();
        } else if (kind == Kind.SetThreshold) {
            if (target != address(0)) revert InvalidPayload();
            if (!_validThreshold(value, count)) revert InvalidThreshold();
            if (value == threshold) revert ThresholdUnchanged();
        } else if (kind == Kind.SetPolicy) {
            if (target != address(0)) revert InvalidPayload();
            if (value >> 128 != 0 || !_validPolicy(_unpack(value))) revert InvalidPolicy();
            if (_samePolicy(_unpack(value))) revert PolicyUnchanged();
        } else if (kind == Kind.ReplaceMember) {
            if (count < 3 || !isMember[target]) revert InvalidMemberChange();
            if (value >> 160 != 0 || !_validAccount(address(uint160(value)))) revert InvalidAccount();
            if (isMember[address(uint160(value))]) revert InvalidMemberChange();
        } else {
            if (value != 0) revert InvalidPayload();
            if (!_validAccount(target)) revert InvalidRecipient();
        }
    }

    /// @dev Fixed when the proposal is created (R-33), so donations cannot change the votes it needs.
    function _required(Kind kind, uint256 value) private view returns (uint256) {
        uint256 count = _members.length;
        if (kind == Kind.ReplaceMember) return count - 1;
        Policy memory current = policy;
        if (current.largeSpendBps == 0) return threshold;
        if (kind == Kind.Spend && value * BPS <= token.balanceOf(address(this)) * current.largeSpendBps) {
            return threshold;
        }
        return Math.max(threshold, Math.min(current.largeThreshold, count));
    }

    function _delay(Kind kind) private view returns (uint256) {
        uint256 base = policy.timelock;
        return kind == Kind.ReplaceMember ? Math.max(base, RECOVERY_DELAY) : base;
    }

    function _proposal(uint256 id) private view returns (Proposal storage) {
        if (id >= _proposals.length) revert UnknownProposal();
        return _proposals[id];
    }

    function _needsReset(uint256 shares, uint256 capital) private pure returns (bool) {
        return shares != 0 && (capital == 0 || shares > capital * MAX_SHARES_PER_UNIT);
    }

    function _exitPayout(uint256 units) private view returns (uint256) {
        uint256 supply = totalShares;
        if (units == supply) return memberCapital;
        return Math.mulDiv(units, memberCapital, supply);
    }

    function _claimPayout(uint256 units) private view returns (uint256) {
        if (_members.length == 1) return token.balanceOf(address(this));
        return _exitPayout(units);
    }

    /// @dev Burns the member's units, pays out of member capital and removes the seat. Caller transfers.
    function _exit(address member, uint8 reason) private returns (uint256 payout) {
        uint256 units = sharesOf[member];
        payout = _exitPayout(units);
        sharesOf[member] = 0;
        totalShares -= units;
        memberCapital -= payout;
        totalExitPaid += payout;
        _removeFromList(member);
        emit MemberExited(member, reason, units, payout);
    }

    function _removeFromList(address member) private {
        isMember[member] = false;
        uint256 length = _members.length;
        for (uint256 i; i < length; ++i) {
            if (_members[i] == member) {
                _members[i] = _members[length - 1];
                _members.pop();
                return;
            }
        }
    }

    function _replace(address oldMember, address newMember) private {
        isMember[oldMember] = false;
        isMember[newMember] = true;
        sharesOf[newMember] = sharesOf[oldMember];
        sharesOf[oldMember] = 0;
        contributedBy[newMember] += contributedBy[oldMember];
        contributedBy[oldMember] = 0;
        uint256 length = _members.length;
        for (uint256 i; i < length; ++i) {
            if (_members[i] == oldMember) {
                _members[i] = newMember;
                return;
            }
        }
    }

    /// @dev Keeps the threshold an absolute majority of the current members (R-14).
    function _clampThreshold() private {
        uint256 count = _members.length;
        uint256 next = Math.min(Math.max(threshold, count / 2 + 1), count);
        if (next != threshold) {
            threshold = next;
            emit ThresholdChanged(next);
        }
    }

    function _advanceEpoch() private {
        emit EpochAdvanced(++epoch);
    }

    function _validAccount(address account) private view returns (bool) {
        return account != address(0) && account != address(this) && account != address(token);
    }

    function _validThreshold(uint256 votes_, uint256 count) private pure returns (bool) {
        return votes_ > count / 2 && votes_ <= count;
    }

    function _validPolicy(Policy memory candidate) private pure returns (bool) {
        return candidate.largeSpendBps <= BPS && candidate.largeThreshold <= MAX_MEMBERS
            && candidate.vetoThreshold <= MAX_MEMBERS
            && (candidate.largeSpendBps == 0) == (candidate.largeThreshold == 0) && candidate.timelock >= MIN_TIMELOCK
            && candidate.timelock <= MAX_TIMELOCK;
    }

    function _samePolicy(Policy memory next) private view returns (bool) {
        Policy memory current = policy;
        return next.largeSpendBps == current.largeSpendBps && next.largeThreshold == current.largeThreshold
            && next.timelock == current.timelock && next.vetoThreshold == current.vetoThreshold;
    }

    function _unpack(uint256 packed) private pure returns (Policy memory) {
        return Policy({
            largeSpendBps: uint32(packed),
            largeThreshold: uint32(packed >> 32),
            timelock: uint32(packed >> 64),
            vetoThreshold: uint32(packed >> 96)
        });
    }
}
