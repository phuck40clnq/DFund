// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {CommunityFund} from "./CommunityFund.sol";

/// @notice An organization treasury: contributions are donations, not redeemable shares.
///         Only the council approves spending. Removing an approver never transfers treasury assets.
contract CommunityTreasury is CommunityFund {
    using SafeERC20 for IERC20;
    mapping(uint256 => bytes32) public requestHash;
    error NoWithdrawalRights();

    constructor(
        string memory n,
        IERC20 t,
        address[] memory council,
        uint256 approvals,
        uint256 duration,
        Policy memory p
    ) CommunityFund(n, t, council, approvals, duration, p) {}

    function treasuryVersion() external pure returns (uint256) {
        return 2;
    }

    function contribute(uint256 amount) external override nonReentrant {
        if (amount == 0) revert InvalidAmount();
        contributions[msg.sender] += amount;
        totalContributions += amount;
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Contribution(msg.sender, amount);
    }

    function shareOf(address) public pure override returns (uint256) {
        return 0;
    }

    function leave() external pure override {
        revert NoWithdrawalRights();
    }

    function createRequestProposal(address recipient, uint256 amount, string calldata description, bytes32 digest)
        external
        returns (uint256 id)
    {
        if (digest == bytes32(0)) revert InvalidEvidence();
        id = createProposal(Kind.Spend, recipient, amount, description);
        requestHash[id] = digest;
        emit EvidenceAttached(id, msg.sender, digest, "Request details");
    }

    function _removeMember(address member, bool voluntary) internal override {
        if (voluntary) revert NoWithdrawalRights();
        isMember[member] = false;
        uint256 length = _members.length;
        for (uint256 i; i < length; ++i) {
            if (_members[i] == member) {
                _members[i] = _members[length - 1];
                _members.pop();
                break;
            }
        }
        uint256 count = length - 1;
        if (threshold > count) threshold = count;
        else if (threshold <= count / 2) threshold = count / 2 + 1;
        ++epoch;
        emit MemberRemoved(member, 0, false);
        emit ThresholdChanged(threshold);
    }

    function _replaceMember(address oldMember, address newMember) internal override {
        isMember[oldMember] = false;
        isMember[newMember] = true;
        for (uint256 i; i < _members.length; ++i) {
            if (_members[i] == oldMember) {
                _members[i] = newMember;
                break;
            }
        }
        ++epoch;
        emit MemberReplaced(oldMember, newMember);
    }
}
