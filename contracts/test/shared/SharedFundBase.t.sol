// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {SharedFundFactory} from "../../src/shared/SharedFundFactory.sol";

contract MockUSD is ERC20 {
    constructor() ERC20("Test USD", "tUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @dev Shared setup: a token, a factory, members A–E and an outsider. Amounts are plain numbers; tests that
///      care about 6 decimals multiply by `unit` themselves.
abstract contract SharedFundBase is Test {
    uint32 internal constant WAIT = 120;
    uint256 internal constant VOTING = 1 hours;

    MockUSD internal usd;
    SharedFundFactory internal factory;

    address internal A = makeAddr("A");
    address internal B = makeAddr("B");
    address internal C = makeAddr("C");
    address internal D = makeAddr("D");
    address internal E = makeAddr("E");
    address internal outsider = makeAddr("outsider");
    address internal payee = makeAddr("payee");

    function setUp() public virtual {
        vm.warp(1_000_000);
        usd = new MockUSD();
        factory = new SharedFundFactory(usd);
    }

    function _policy(uint32 bps, uint32 large, uint32 wait, uint32 veto)
        internal
        pure
        returns (SharedFund.Policy memory)
    {
        return SharedFund.Policy({largeSpendBps: bps, largeThreshold: large, timelock: wait, vetoThreshold: veto});
    }

    function _simple() internal pure returns (SharedFund.Policy memory) {
        return _policy(0, 0, WAIT, 0);
    }

    function _list(address a, address b) internal pure returns (address[] memory list) {
        list = new address[](2);
        list[0] = a;
        list[1] = b;
    }

    function _list(address a, address b, address c) internal pure returns (address[] memory list) {
        list = new address[](3);
        list[0] = a;
        list[1] = b;
        list[2] = c;
    }

    function _five() internal view returns (address[] memory list) {
        list = new address[](5);
        list[0] = A;
        list[1] = B;
        list[2] = C;
        list[3] = D;
        list[4] = E;
    }

    function _make(address[] memory members_, uint256 threshold_, SharedFund.Policy memory policy_)
        internal
        returns (SharedFund)
    {
        vm.prank(members_[0]);
        return SharedFund(factory.createFund("Fund", members_, threshold_, VOTING, policy_));
    }

    function _contribute(SharedFund fund, address who, uint256 amount) internal {
        usd.mint(who, amount);
        vm.startPrank(who);
        usd.approve(address(fund), amount);
        fund.contribute(amount);
        vm.stopPrank();
    }

    function _donate(SharedFund fund, address who, uint256 amount) internal {
        usd.mint(who, amount);
        vm.startPrank(who);
        usd.approve(address(fund), amount);
        fund.donate(amount);
        vm.stopPrank();
    }

    function _propose(SharedFund fund, address who, SharedFund.Kind kind, address target, uint256 value)
        internal
        returns (uint256 id)
    {
        vm.prank(who);
        id = fund.createProposal(kind, target, value, "proposal");
    }

    function _vote(SharedFund fund, uint256 id, address who, bool approve) internal {
        vm.prank(who);
        fund.vote(id, approve);
    }

    /// @dev Mints and approves, so the next call can be the fund call itself (for `vm.expectEmit`).
    function _wallet(SharedFund fund, address who, uint256 amount) internal {
        usd.mint(who, amount);
        vm.prank(who);
        usd.approve(address(fund), amount);
    }

    /// @dev Proposes, gets `voters` to approve and waits out the timelock, without executing.
    function _ready(SharedFund fund, SharedFund.Kind kind, address target, uint256 value, address[] memory voters)
        internal
        returns (uint256 id)
    {
        id = _propose(fund, voters[0], kind, target, value);
        for (uint256 i; i < voters.length; ++i) {
            _vote(fund, id, voters[i], true);
        }
        vm.warp(fund.getProposal(id).executableAt);
    }

    /// @dev `_ready`, then an outsider executes.
    function _pass(SharedFund fund, SharedFund.Kind kind, address target, uint256 value, address[] memory voters)
        internal
        returns (uint256 id)
    {
        id = _ready(fund, kind, target, value, voters);
        vm.prank(outsider);
        fund.execute(id);
    }

    function _state(SharedFund fund, uint256 id) internal view returns (SharedFund.State) {
        return fund.state(id);
    }
}
