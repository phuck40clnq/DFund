// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TestUSD} from "../src/TestUSD.sol";
import {FundFactory} from "../src/FundFactory.sol";
import {CommunityFund} from "../src/CommunityFund.sol";

/// @dev Drives the fund with random but mostly-valid calls from a fixed set of actors.
contract FundHandler is Test {
    CommunityFund public fund;
    TestUSD public token;
    address[] public actors;
    uint32 public lastEpoch;
    bool public epochRegressed;
    mapping(uint256 => uint256) public executions;
    uint256 public executedCount;

    constructor(CommunityFund fund_, TestUSD token_, address[] memory actors_) {
        fund = fund_;
        token = token_;
        actors = actors_;
        for (uint256 i; i < actors_.length; ++i) {
            for (uint256 k; k < 50; ++k) {
                token.mint(actors_[i], 1_000e6);
            }
            vm.prank(actors_[i]);
            token.approve(address(fund_), type(uint256).max);
        }
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function contribute(uint256 actorSeed, uint256 amount) external {
        amount = bound(amount, 1, 1_000e6);
        vm.prank(_actor(actorSeed));
        try fund.contribute(amount) {} catch {}
        _track();
    }

    function createProposal(uint256 actorSeed, uint8 kind, uint256 targetSeed, uint256 value) external {
        kind = uint8(bound(kind, 0, 3));
        address target = _actor(targetSeed);
        if (kind == 0) value = bound(value, 1, 500e6);
        else if (kind == 3) value = bound(value, 0, 22);
        vm.prank(_actor(actorSeed));
        try fund.createProposal(CommunityFund.Kind(kind), target, value, "fuzz") {} catch {}
        _track();
    }

    /// @dev Random calls almost never line up create, enough votes and execute for a rule change, so this
    ///      drives one whole governance proposal through with every current member approving.
    function governanceRound(uint256 actorSeed, uint8 kind, uint256 targetSeed, uint256 value) external {
        kind = uint8(bound(kind, 1, 3));
        if (kind == 3) value = bound(value, 0, 22);
        address[] memory current = fund.members();
        vm.prank(current[actorSeed % current.length]);
        try fund.createProposal(CommunityFund.Kind(kind), _actor(targetSeed), value, "governance") returns (
            uint256 id
        ) {
            for (uint256 i; i < current.length; ++i) {
                vm.prank(current[i]);
                try fund.vote(id, true) {} catch {}
            }
            bool done;
            for (uint256 i; i < current.length && !done; ++i) {
                vm.prank(current[i]);
                try fund.execute(id) {
                    ++executions[id];
                    ++executedCount;
                    done = true;
                } catch {}
            }
        } catch {}
        _track();
    }

    function vote(uint256 actorSeed, uint256 idSeed, bool approve) external {
        uint256 count = fund.proposalCount();
        if (count == 0) return;
        vm.prank(_actor(actorSeed));
        try fund.vote(idSeed % count, approve) {} catch {}
        _track();
    }

    function execute(uint256 actorSeed, uint256 idSeed) external {
        uint256 count = fund.proposalCount();
        if (count == 0) return;
        uint256 id = idSeed % count;
        vm.prank(_actor(actorSeed));
        try fund.execute(id) {
            ++executions[id];
            ++executedCount;
        } catch {}
        _track();
    }

    function leave(uint256 actorSeed) external {
        vm.prank(_actor(actorSeed));
        try fund.leave() {} catch {}
        _track();
    }

    function warp(uint256 seconds_) external {
        vm.warp(block.timestamp + bound(seconds_, 0, 10 days));
    }

    function _track() internal {
        uint32 current = fund.epoch();
        if (current < lastEpoch) epochRegressed = true;
        lastEpoch = current;
    }
}

contract CommunityFundInvariantTest is Test {
    TestUSD internal token;
    CommunityFund internal fund;
    FundHandler internal handler;
    address[] internal actors;

    function setUp() public {
        token = new TestUSD();
        FundFactory factory = new FundFactory(IERC20(address(token)));
        for (uint256 i; i < 6; ++i) {
            actors.push(makeAddr(string.concat("actor", vm.toString(i))));
        }
        // The first four are founding members; the last two can only join by vote.
        address[] memory initial = new address[](4);
        for (uint256 i; i < 4; ++i) {
            initial[i] = actors[i];
        }
        vm.prank(actors[0]);
        fund = CommunityFund(factory.createFund("Invariants", initial, 3, 1 days));
        handler = new FundHandler(fund, token, actors);
        targetContract(address(handler));
        bytes4[] memory selectors = new bytes4[](7);
        selectors[0] = FundHandler.contribute.selector;
        selectors[1] = FundHandler.createProposal.selector;
        selectors[2] = FundHandler.vote.selector;
        selectors[3] = FundHandler.execute.selector;
        selectors[4] = FundHandler.leave.selector;
        selectors[5] = FundHandler.warp.selector;
        selectors[6] = FundHandler.governanceRound.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    function invariant_MemberCountWithinBounds() public view {
        uint256 count = fund.members().length;
        assertGe(count, 1);
        assertLe(count, fund.MAX_MEMBERS());
    }

    function invariant_ThresholdIsStrictMajority() public view {
        uint256 count = fund.members().length;
        uint256 threshold = fund.threshold();
        assertGt(threshold, count / 2);
        assertLe(threshold, count);
    }

    function invariant_MembershipMappingMatchesList() public view {
        address[] memory list = fund.members();
        for (uint256 i; i < list.length; ++i) {
            assertTrue(fund.isMember(list[i]));
            for (uint256 j = i + 1; j < list.length; ++j) {
                assertTrue(list[i] != list[j]);
            }
        }
        uint256 counted;
        for (uint256 i; i < actors.length; ++i) {
            if (fund.isMember(actors[i])) ++counted;
        }
        assertEq(counted, list.length);
    }

    function invariant_TotalContributionsMatchMembers() public view {
        address[] memory list = fund.members();
        uint256 sum;
        for (uint256 i; i < list.length; ++i) {
            sum += fund.contributions(list[i]);
        }
        assertEq(fund.totalContributions(), sum);
        // Former members must be fully zeroed out.
        for (uint256 i; i < actors.length; ++i) {
            if (!fund.isMember(actors[i])) assertEq(fund.contributions(actors[i]), 0);
        }
    }

    function invariant_SharesNeverExceedBalance() public view {
        address[] memory list = fund.members();
        uint256 sum;
        for (uint256 i; i < list.length; ++i) {
            sum += fund.shareOf(list[i]);
        }
        assertLe(sum, token.balanceOf(address(fund)));
    }

    function invariant_NoProposalExecutesTwice() public view {
        uint256 count = fund.proposalCount();
        for (uint256 id; id < count; ++id) {
            assertLe(handler.executions(id), 1);
            if (handler.executions(id) == 1) {
                assertEq(uint8(fund.state(id)), uint8(CommunityFund.State.Executed));
            }
        }
    }

    function invariant_EpochNeverDecreases() public view {
        assertFalse(handler.epochRegressed());
    }
}
