// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

/// @title TestUSD
/// @notice Valueless ERC-20 used as the demo asset for DFund funds on test networks.
/// @dev Not a real stablecoin and must never be presented as one. There is no owner or
///      admin role: anyone may mint, but every call is capped so balances stay sensible.
///      The cap is a usability limit, not a security control.
contract TestUSD is ERC20, ERC20Permit {
    /// @notice Largest amount, in base units, that a single `mint` call may create (1,000 tUSD).
    uint256 public constant MAX_MINT_PER_CALL = 1_000e6;

    /// @notice Thrown when `mint` is asked for more than `MAX_MINT_PER_CALL`.
    error MintAmountExceedsCap(uint256 requested, uint256 cap);

    constructor() ERC20("Test USD", "tUSD") ERC20Permit("Test USD") {}

    /// @notice Token amounts use 6 decimals, like USDC.
    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Mints `amount` test tokens to `to`. Open to everyone, capped per call.
    function mint(address to, uint256 amount) external {
        if (amount > MAX_MINT_PER_CALL) revert MintAmountExceedsCap(amount, MAX_MINT_PER_CALL);
        _mint(to, amount);
    }
}
