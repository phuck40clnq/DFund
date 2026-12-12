// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {CommunityFund} from "./CommunityFund.sol";
import {CommunityTreasury} from "./CommunityTreasury.sol";

/// @notice Deploys immutable funds; this factory has no control over them.
contract TreasuryFactory {
    IERC20 public immutable token;
    address[] private _funds;

    event FundCreated(address indexed fund, address indexed creator, string name);

    constructor(IERC20 fundToken) {
        require(address(fundToken) != address(0), "zero token");
        token = fundToken;
    }

    function createFund(
        string calldata name,
        address[] calldata members,
        uint256 threshold,
        uint256 votingDuration,
        CommunityFund.Policy calldata policy
    ) external returns (address fund) {
        bool creatorIncluded = false;
        for (uint256 i; i < members.length; ++i) {
            if (members[i] == msg.sender) creatorIncluded = true;
        }
        require(creatorIncluded, "creator is not a member");
        fund = address(new CommunityTreasury(name, token, members, threshold, votingDuration, policy));
        _funds.push(fund);
        emit FundCreated(fund, msg.sender, name);
    }

    function fundCount() external view returns (uint256) {
        return _funds.length;
    }

    function fundAt(uint256 index) external view returns (address) {
        return _funds[index];
    }
}
