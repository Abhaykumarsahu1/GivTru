// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Test.sol";
import "../src/Campaign.sol";
import "../src/CampaignFactory.sol";

/// Random sequence generator. Foundry calls these functions in arbitrary order with arbitrary inputs;
/// the ghost variables record what happened so the invariants can check the contract against them.
contract Handler is Test {
    Campaign public campaign;
    address public campaigner;
    address[] public board;
    address[] public actors;

    uint256 public ghostWithdrawn;
    uint256 public ghostRefunded;
    uint256 public lastRaised;
    bool    public raisedDecreased;
    uint256 public calls;
    bool    public requestBeforeGoal;   // a request was created while raised < goal
    bool    public paidBeforeGoal;      // a payout happened while raised < goal

    constructor(Campaign c, address _campaigner, address[] memory _board, address[] memory _actors) {
        campaign = c; campaigner = _campaigner; board = _board; actors = _actors;
    }

    function _track() internal {
        uint256 r = campaign.totalDonated();
        if (r < lastRaised) raisedDecreased = true;
        lastRaised = r;
        calls++;
    }

    function donate(uint256 actorSeed, uint256 amount) external {
        address a = actors[actorSeed % actors.length];
        amount = bound(amount, 0.01 ether, 2 ether);
        vm.deal(a, a.balance + amount);
        vm.prank(a);
        try campaign.donate{value: amount}() {} catch {}
        _track();
    }

    function refund(uint256 actorSeed) external {
        address a = actors[actorSeed % actors.length];
        uint256 before = a.balance;
        vm.prank(a);
        try campaign.claimRefund() { ghostRefunded += a.balance - before; } catch {}
        _track();
    }

    function createRequest(uint256 amount) external {
        amount = bound(amount, 1, 8 ether);
        uint256 raisedNow = campaign.totalDonated();
        vm.prank(campaigner);
        try campaign.createWithdrawalRequest("req", amount) {
            if (raisedNow < campaign.goalAmount()) requestBeforeGoal = true;
        } catch {}
        _track();
    }

    function vote(uint256 reqSeed, uint256 memberSeed, bool approve) external {
        uint256 n = campaign.getTotalRequests();
        if (n == 0) { _track(); return; }
        uint256 id = reqSeed % n;
        address m = board[memberSeed % board.length];
        uint256 before = campaigner.balance;
        uint256 raisedNow = campaign.totalDonated();
        vm.prank(m);
        try campaign.voteOnRequest(id, approve) {
            uint256 paid = campaigner.balance - before;
            ghostWithdrawn += paid;
            if (paid > 0 && raisedNow < campaign.goalAmount()) paidBeforeGoal = true;
        } catch {}
        _track();
    }

    function warp(uint256 dt) external {
        dt = bound(dt, 1 hours, 20 days);
        vm.warp(block.timestamp + dt);
        _track();
    }

    function sumDonations() external view returns (uint256 s) {
        for (uint256 i = 0; i < actors.length; i++) s += campaign.donations(actors[i]);
    }
}

contract InvariantTest is Test {
    CampaignFactory factory;
    Campaign campaign;
    Handler handler;

    address campaigner = makeAddr("campaigner");
    uint256 constant GOAL = 10 ether;

    function setUp() public {
        factory = new CampaignFactory();

        address[] memory board = new address[](3);
        for (uint256 i = 0; i < 3; i++) board[i] = makeAddr(string.concat("board", vm.toString(i)));

        address[] memory actors = new address[](5);
        for (uint256 i = 0; i < 5; i++) actors[i] = makeAddr(string.concat("actor", vm.toString(i)));

        vm.prank(campaigner);
        campaign = Campaign(payable(factory.createCampaign("t", "d", "h", GOAL, block.timestamp + 30 days, board)));

        handler = new Handler(campaign, campaigner, board, actors);
        targetContract(address(handler));
    }

    /// I1  balance == raised - withdrawn - refunded
    function invariant_I1_conservation() public view {
        assertEq(address(campaign).balance, campaign.totalDonated() - handler.ghostWithdrawn() - handler.ghostRefunded());
    }

    /// I2  totalDonated never decreases
    function invariant_I2_raisedMonotone() public view {
        assertFalse(handler.raisedDecreased());
    }

    /// I3  a refund and a withdrawal never both happen
    function invariant_I3_refundWithdrawExclusive() public view {
        assertFalse(handler.ghostWithdrawn() > 0 && handler.ghostRefunded() > 0);
    }

    /// I5  the campaigner is never a trustee
    function invariant_I5_roleSeparation() public view {
        assertFalse(campaign.isBoardMember(campaigner));
    }

    /// I6  in a failed campaign the contract can always pay every unclaimed refund
    function invariant_I6_refundSolvency() public view {
        bool failed = block.timestamp >= campaign.deadline() && campaign.totalDonated() < GOAL;
        if (failed) assertGe(address(campaign).balance, handler.sumDonations());
    }

    /// Goal gating: no request is ever created, and no coin ever leaves, while raised < goal.
    function invariant_I3b_goalGating() public view {
        assertFalse(handler.requestBeforeGoal());
        assertFalse(handler.paidBeforeGoal());
    }

    /// Never pay out more than was raised.
    function invariant_withdrawnWithinRaised() public view {
        assertLe(handler.ghostWithdrawn(), campaign.totalDonated());
    }
}