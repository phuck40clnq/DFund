// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SharedFund} from "./SharedFund.sol";

/// @notice Deploys immutable SharedFunds for one token; this factory has no control over them.
/// @dev `createFund` and `FundCreated` keep TreasuryFactory's signatures, so the app verifies both the same way.
contract SharedFundFactory {
    uint16 public constant VERSION = 1;

    IERC20 public immutable token;
    address[] private _funds;

    error InvalidConfig();
    error CreatorNotMember();
    error IndexOutOfRange();

    event FundCreated(address indexed fund, address indexed creator, string name);

    constructor(IERC20 fundToken) {
        if (address(fundToken) == address(0)) revert InvalidConfig();
        token = fundToken;
    }

    function createFund(
        string calldata name,
        address[] calldata members,
        uint256 threshold,
        uint256 votingDuration,
        SharedFund.Policy calldata policy
    ) external returns (address fund) {
        bool creatorIncluded;
        for (uint256 i; i < members.length; ++i) {
            if (members[i] == msg.sender) {
                creatorIncluded = true;
                break;
            }
        }
        if (!creatorIncluded) revert CreatorNotMember();
        fund = address(new SharedFund(name, token, members, threshold, votingDuration, policy));
        _funds.push(fund);
        emit FundCreated(fund, msg.sender, name);
    }

    function fundCount() external view returns (uint256) {
        return _funds.length;
    }

    function fundAt(uint256 index) external view returns (address) {
        if (index >= _funds.length) revert IndexOutOfRange();
        return _funds[index];
    }
}
