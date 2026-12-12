// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Valueless test currency. A test payment may credit tokens exactly once.
///         The issuer can create test tokens but cannot move treasury assets.
contract TreasuryTestUSD is ERC20 {
    address public immutable issuer;
    mapping(bytes32 => bool) public credited;
    event TestCredit(bytes32 indexed paymentId, address indexed recipient, uint256 amount);
    error InvalidTestCredit();

    constructor(address creditIssuer) ERC20("DFund Test USD", "tUSD") {
        require(creditIssuer != address(0));
        issuer = creditIssuer;
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function credit(bytes32 paymentId, address recipient, uint256 amount) external {
        if (
            msg.sender != issuer || credited[paymentId] || paymentId == bytes32(0) || recipient == address(0)
                || amount == 0 || amount > 1000e6
        ) revert InvalidTestCredit();
        credited[paymentId] = true;
        _mint(recipient, amount);
        emit TestCredit(paymentId, recipient, amount);
    }
}
