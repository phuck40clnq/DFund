// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice A fixed-membership, majority-governed fund for a single ERC-20 token.
contract CommunityFund is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum State {
        Active,
        Approved,
        Rejected,
        Expired,
        Executed
    }

    struct Proposal {
        address proposer;
        address recipient;
        uint256 amount;
        uint64 deadline;
        uint32 approvals;
        uint32 rejections;
        bool executed;
        string description;
    }

    uint256 public constant MAX_MEMBERS = 20;
    uint256 public constant MIN_VOTING_DURATION = 1 hours;
    uint256 public constant MAX_VOTING_DURATION = 30 days;
    /// @dev Bounds proposal storage growth so no member can grief future block gas costs by spamming proposals.
    uint256 public constant MAX_PROPOSALS = 500;

    IERC20 public immutable token;
    uint256 public immutable threshold;
    uint256 public immutable votingDuration;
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
    error TooManyProposals();

    event Contribution(address indexed member, uint256 amount);
    event ProposalCreated(
        uint256 indexed id,
        address indexed proposer,
        address indexed recipient,
        uint256 amount,
        uint64 deadline,
        string description
    );
    event VoteCast(uint256 indexed id, address indexed member, bool approve);
    event ProposalExecuted(uint256 indexed id, address indexed executor, address indexed recipient, uint256 amount);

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
        if (proposal.approvals >= threshold) return State.Approved;
        if (_members.length - proposal.rejections < threshold) {
            return State.Rejected;
        }
        if (block.timestamp >= proposal.deadline) return State.Expired;
        return State.Active;
    }

    function contribute(uint256 amount) external onlyMember nonReentrant {
        if (amount == 0) revert InvalidAmount();
        contributions[msg.sender] += amount;
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Contribution(msg.sender, amount);
    }

    function createProposal(address recipient, uint256 amount, string calldata description)
        external
        onlyMember
        returns (uint256 id)
    {
        if (recipient == address(0) || recipient == address(this)) revert InvalidRecipient();
        if (amount == 0) revert InvalidAmount();
        if (bytes(description).length == 0 || bytes(description).length > 280) revert InvalidDescription();
        if (_proposals.length >= MAX_PROPOSALS) revert TooManyProposals();
        id = _proposals.length;
        uint64 deadline = uint64(block.timestamp + votingDuration);
        _proposals.push(
            Proposal({
                proposer: msg.sender,
                recipient: recipient,
                amount: amount,
                deadline: deadline,
                approvals: 0,
                rejections: 0,
                executed: false,
                description: description
            })
        );
        emit ProposalCreated(id, msg.sender, recipient, amount, deadline, description);
    }

    function vote(uint256 id, bool approve) external onlyMember {
        if (state(id) != State.Active) revert NotActive();
        if (votes[id][msg.sender] != 0) revert AlreadyVoted();
        votes[id][msg.sender] = approve ? 1 : 2;
        if (approve) ++_proposals[id].approvals;
        else ++_proposals[id].rejections;
        emit VoteCast(id, msg.sender, approve);
    }

    /// @dev Restricted to members who voted to approve, so only supporters of a spend can trigger the payout.
    function execute(uint256 id) external onlyMember nonReentrant {
        if (state(id) != State.Approved) revert NotApproved();
        if (votes[id][msg.sender] != 1) revert NotApprover();
        Proposal storage proposal = _proposals[id];
        if (token.balanceOf(address(this)) < proposal.amount) revert InsufficientFundBalance();
        proposal.executed = true;
        token.safeTransfer(proposal.recipient, proposal.amount);
        emit ProposalExecuted(id, msg.sender, proposal.recipient, proposal.amount);
    }
}
