// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice A majority-governed fund for a single ERC-20 token. Members, the vote threshold and every payout change
///         only through proposals the members vote on; nobody, including the deployer, holds special powers.
contract CommunityFund is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum State {
        Active,
        Approved,
        Rejected,
        Expired,
        Executed,
        Superseded
    }

    enum Kind {
        Spend,
        AddMember,
        RemoveMember,
        SetThreshold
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
        string description;
    }

    uint256 public constant MAX_MEMBERS = 20;
    uint256 public constant MIN_VOTING_DURATION = 1 hours;
    uint256 public constant MAX_VOTING_DURATION = 30 days;

    IERC20 public immutable token;
    uint256 public immutable votingDuration;
    uint256 public threshold;
    /// @dev Bumped whenever membership or the threshold changes. Proposals from an older epoch were voted under
    ///      different rules, so they can no longer be executed.
    uint32 public epoch;
    uint256 public totalContributions;
    string public name;

    address[] private _members;
    Proposal[] private _proposals;
    mapping(address => bool) public isMember;
    mapping(address => uint256) public contributions;
    mapping(uint256 => mapping(address => uint8)) public votes;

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
    event ProposalExecuted(uint256 indexed id, address indexed executor, address indexed recipient, uint256 amount);
    event MemberAdded(address indexed member);
    event MemberRemoved(address indexed member, uint256 refund, bool voluntary);
    event ThresholdChanged(uint256 threshold);

    constructor(
        string memory fundName,
        IERC20 fundToken,
        address[] memory initialMembers,
        uint256 requiredVotes,
        uint256 duration
    ) {
        uint256 count = initialMembers.length;
        if (
            bytes(fundName).length == 0 || bytes(fundName).length > 80 || address(fundToken) == address(0) || count < 2
                || count > MAX_MEMBERS || requiredVotes <= count / 2 || requiredVotes > count
                || duration < MIN_VOTING_DURATION || duration > MAX_VOTING_DURATION
        ) revert InvalidConfig();

        name = fundName;
        token = fundToken;
        threshold = requiredVotes;
        votingDuration = duration;
        for (uint256 i; i < count; ++i) {
            address member = initialMembers[i];
            if (member == address(0) || isMember[member]) revert InvalidConfig();
            isMember[member] = true;
            _members.push(member);
        }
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

    function state(uint256 id) public view returns (State) {
        if (id >= _proposals.length) revert UnknownProposal();
        Proposal storage proposal = _proposals[id];
        if (proposal.executed) return State.Executed;
        if (proposal.epoch != epoch) return State.Superseded;
        if (proposal.approvals >= threshold) return State.Approved;
        if (_members.length - proposal.rejections < threshold) {
            return State.Rejected;
        }
        if (block.timestamp >= proposal.deadline) return State.Expired;
        return State.Active;
    }

    /// @notice What `member` would receive if they left or were removed right now: the current balance split in
    ///         proportion to what each member contributed.
    function shareOf(address member) public view returns (uint256) {
        uint256 total = totalContributions;
        if (total == 0) return 0;
        return token.balanceOf(address(this)) * contributions[member] / total;
    }

    function contribute(uint256 amount) external onlyMember nonReentrant {
        if (amount == 0) revert InvalidAmount();
        contributions[msg.sender] += amount;
        totalContributions += amount;
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Contribution(msg.sender, amount);
    }

    /// @param target Payee for `Spend`; the member concerned for `AddMember` and `RemoveMember`; unused otherwise.
    /// @param value Token amount for `Spend`; the new vote threshold for `SetThreshold`; unused otherwise.
    /// @dev Deliberately uncapped: every lookup is by index, so a long proposal list costs other members
    ///      nothing, while a lifetime cap would let one member exhaust it and strand the remaining balance.
    function createProposal(Kind kind, address target, uint256 value, string calldata description)
        external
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
                description: description
            })
        );
        emit ProposalCreated(id, msg.sender, target, value, deadline, kind, description);
    }

    function vote(uint256 id, bool approve) external onlyMember {
        if (state(id) != State.Active) revert NotActive();
        if (votes[id][msg.sender] != 0) revert AlreadyVoted();
        votes[id][msg.sender] = approve ? 1 : 2;
        if (approve) ++_proposals[id].approvals;
        else ++_proposals[id].rejections;
        emit VoteCast(id, msg.sender, approve);
    }

    /// @dev Restricted to members who voted to approve, so only supporters of a proposal can trigger it.
    function execute(uint256 id) external onlyMember nonReentrant {
        if (state(id) != State.Approved) revert NotApproved();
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
        } else {
            threshold = value;
            ++epoch;
            emit ThresholdChanged(value);
        }
        emit ProposalExecuted(id, msg.sender, target, value);
    }

    /// @notice Leave without a vote and take your share while another member remains. The final member can
    ///         spend the remaining balance with a 1-of-1 vote, but cannot leave an empty fund.
    function leave() external onlyMember nonReentrant {
        if (_members.length <= 1) revert InvalidMemberChange();
        _removeMember(msg.sender, true);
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
        } else if (value <= _members.length / 2 || value > _members.length || value == threshold) {
            revert InvalidThreshold();
        }
    }

    /// @dev Pays the leaving member their share, so a majority can never remove someone and keep their money.
    function _removeMember(address member, bool voluntary) private {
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
