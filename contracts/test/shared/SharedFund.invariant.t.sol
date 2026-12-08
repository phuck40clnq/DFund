// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {SharedFund} from "../../src/shared/SharedFund.sol";
import {MockUSD, SharedFundBase} from "./SharedFundBase.t.sol";

/// @dev Drives a 5-member fund through random contributions, donations, direct transfers, spends, exits and
///      time jumps. Kept light (few runs) so the suite stays fast; see docs/plan-1112/03-contract.md §10.
contract SharedFundHandler is Test {
    SharedFund public immutable fund;
    MockUSD public immutable usd;
    address[] public actors;
    address internal immutable outsider;

    uint256 public directIn;

    constructor(SharedFund fund_, MockUSD usd_, address[] memory actors_, address outsider_) {
        fund = fund_;
        usd = usd_;
        actors = actors_;
        outsider = outsider_;
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function contribute(uint256 who, uint256 amount) external {
        address member = actors[who % actors.length];
        if (!fund.isMember(member) || fund.closed()) return;
        amount = bound(amount, 1, 1e15);
        usd.mint(member, amount);
        vm.startPrank(member);
        usd.approve(address(fund), amount);
        fund.contribute(amount);
        vm.stopPrank();
    }

    function donate(uint256 amount) external {
        if (fund.closed()) return;
        amount = bound(amount, 1, 1e15);
        usd.mint(outsider, amount);
        vm.startPrank(outsider);
        usd.approve(address(fund), amount);
        fund.donate(amount);
        vm.stopPrank();
    }

    function transferDirectly(uint256 amount) external {
        amount = bound(amount, 1, 1e12);
        directIn += amount;
        usd.mint(address(fund), amount);
    }

    function spend(uint256 amount) external {
        if (fund.closed()) return;
        uint256 balance = usd.balanceOf(address(fund));
        if (balance == 0) return;
        amount = bound(amount, 1, balance);
        address[] memory current = fund.members();
        vm.prank(current[0]);
        uint256 id = fund.createProposal(SharedFund.Kind.Spend, outsider, amount, "spend");
        uint256 needed = fund.requiredApprovals(id);
        for (uint256 i; i < needed; ++i) {
            vm.prank(current[i]);
            fund.vote(id, true);
        }
        vm.warp(block.timestamp + 120);
        fund.execute(id);
    }

    function leave(uint256 who) external {
        address member = actors[who % actors.length];
        if (!fund.isMember(member) || fund.closed() || fund.memberCount() < 3) return;
        uint256 expected = fund.previewExit(member);
        vm.prank(member);
        uint256 paid = fund.leave();
        assertEq(paid, expected);
    }

    function warp(uint256 seconds_) external {
        vm.warp(block.timestamp + bound(seconds_, 0, 8 days));
    }
}

contract SharedFundInvariantTest is SharedFundBase {
    SharedFund internal fund;
    SharedFundHandler internal handler;

    function setUp() public override {
        super.setUp();
        fund = _make(_five(), 3, _simple());
        handler = new SharedFundHandler(fund, usd, _five(), outsider);
        targetContract(address(handler));
    }

    /// forge-config: default.invariant.runs = 24
    /// forge-config: default.invariant.depth = 24
    function invariant_accounting() public view {
        uint256 balance = usd.balanceOf(address(fund));
        uint256 capital = fund.memberCapital();
        uint256 supply = fund.totalShares();
        // INV-41, INV-42
        assertLe(capital, balance);
        if (supply == 0) assertEq(capital, 0);
        // INV-20: every token that came in is either still here or left through a tracked path.
        assertEq(
            balance,
            fund.totalContributed() + fund.totalDonated() + handler.directIn() - fund.totalPaidOut()
                - fund.totalExitPaid()
        );
        // INV-21, INV-40
        uint256 contributed;
        uint256 units;
        address[] memory everyone = _five();
        for (uint256 i; i < everyone.length; ++i) {
            contributed += fund.contributedBy(everyone[i]);
            if (fund.isMember(everyone[i])) units += fund.sharesOf(everyone[i]);
            else assertEq(fund.sharesOf(everyone[i]), 0);
        }
        assertEq(contributed, fund.totalContributed());
        assertEq(units, supply);
    }

    /// INV-37, INV-41 under fuzzed amounts (T-71): a leaving member never gets more than their exact share.
    /// forge-config: default.fuzz.runs = 64
    function testFuzz_exitNeverOverpays(uint96 a, uint96 b, uint96 spent, uint96 donated) public {
        uint256 first = bound(a, 1, 1e18);
        uint256 second = bound(b, 1, 1e18);
        _contribute(fund, A, first);
        _contribute(fund, B, second);
        _donate(fund, outsider, bound(donated, 0, 1e18) + 1);
        uint256 balance = usd.balanceOf(address(fund));
        _pass(fund, SharedFund.Kind.Spend, payee, bound(spent, 1, balance), _list(A, B, C));
        uint256 capital = fund.memberCapital();
        uint256 units = fund.sharesOf(B);
        uint256 supply = fund.totalShares();
        vm.prank(B);
        uint256 paid = fund.leave();
        assertLe(paid, units * capital / supply);
        assertLe(fund.memberCapital(), usd.balanceOf(address(fund)));
        // A now holds every unit, so A takes exactly what is left of member capital.
        uint256 rest = fund.memberCapital();
        assertEq(rest, capital - paid);
        vm.prank(A);
        assertEq(fund.leave(), rest);
    }
}
