// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Test.sol";
import "../src/Campaign.sol";
import "../src/CampaignFactory.sol";
import "./v1/CampaignV1.sol";
// ─────────────────────────────────────────
//  ATTACKERS
// ─────────────────────────────────────────

/// Donor that tries to re-enter claimRefund from its receive hook.
contract RefundReentrancyAttacker {
    Campaign public target;
    uint256 public reentryAttempts;
    uint256 public reentryBlocked;

    constructor(address _target) { target = Campaign(payable(_target)); }

    function donate() external payable { target.donate{value: msg.value}(); }
    function attackRefund() external { target.claimRefund(); }

    receive() external payable {
        reentryAttempts++;
        try target.claimRefund() {} catch { reentryBlocked++; }
    }
}

/// Campaigner that tries to re-enter donate / createWithdrawalRequest while being paid out.
contract CampaignerReentrancyAttacker {
    Campaign public target;
    uint256 public attempts;
    uint256 public blocked;

    function setTarget(address _target) external { target = Campaign(payable(_target)); }

    function create(string memory d, uint256 a) external { target.createWithdrawalRequest(d, a); }

    receive() external payable {
        attempts++;
        try target.donate{value: 0.01 ether}() {} catch { blocked++; }
        try target.claimRefund() {} catch { blocked++; }
    }
}

// ─────────────────────────────────────────
//  TESTS
// ─────────────────────────────────────────

contract CampaignV2Test is Test {
    CampaignFactory factory;
    Campaign campaign;

    address campaigner = makeAddr("campaigner");
    address donor1 = makeAddr("donor1");
    address donor2 = makeAddr("donor2");
    address donor3 = makeAddr("donor3");
    address b1 = makeAddr("b1");
    address b2 = makeAddr("b2");
    address b3 = makeAddr("b3");

    uint256 goal = 10 ether;
    uint256 deadline;

    event BoardMemberAdded(address indexed campaign, address indexed member);
    event DonationRecorded(address indexed campaign, address indexed donor, uint256 amount);

    function _board3() internal view returns (address[] memory board) {
        board = new address[](3);
        board[0] = b1; board[1] = b2; board[2] = b3;
    }

    function setUp() public {
        deadline = block.timestamp + 30 days;
        vm.deal(donor1, 100 ether);
        vm.deal(donor2, 100 ether);
        vm.deal(donor3, 100 ether);

        factory = new CampaignFactory();
        vm.prank(campaigner);
        campaign = Campaign(payable(factory.createCampaign("t", "d", "h", goal, deadline, _board3())));
    }

    // ── I5: role separation ──────────────────────────────

    function test_RevertIf_CampaignerIsBoardMember_viaFactory() public {
        address[] memory board = _board3();
        board[1] = campaigner;
        vm.prank(campaigner);
        vm.expectRevert("Campaigner cannot be a board member");
        factory.createCampaign("t", "d", "h", goal, deadline, board);
    }

    function test_RevertIf_ZeroCampaigner() public {
        vm.expectRevert("Zero address not allowed");
        new Campaign(address(0), "t", "d", "h", goal, deadline, _board3());
    }

    function test_CampaignerCannotVote() public {
        vm.prank(donor1);
        campaign.donate{value: 10 ether}();
        vm.prank(campaigner);
        campaign.createWithdrawalRequest("x", 1 ether);

        vm.prank(campaigner);
        vm.expectRevert("Not a board member");
        campaign.voteOnRequest(0, true);
    }

    // ── I3: goal gating ──────────────────────────────────

    function test_RevertIf_WithdrawalRequestBeforeGoal() public {
        vm.prank(donor1);
        campaign.donate{value: 4 ether}();

        vm.prank(campaigner);
        vm.expectRevert("Goal not reached yet");
        campaign.createWithdrawalRequest("early", 1 ether);
    }

    function test_WithdrawalRequestAllowedExactlyAtGoal() public {
        vm.prank(donor1);
        campaign.donate{value: 10 ether}(); // R == G
        vm.prank(campaigner);
        campaign.createWithdrawalRequest("ok", 1 ether);
        assertEq(campaign.getTotalRequests(), 1);
    }

    function test_WithdrawalRequestAllowedAfterDeadlineIfGoalMet() public {
        vm.prank(donor1);
        campaign.donate{value: 10 ether}();
        vm.warp(deadline + 1 days);
        vm.prank(campaigner);
        campaign.createWithdrawalRequest("funded campaign", 3 ether);
        assertEq(campaign.getTotalRequests(), 1);
    }

    function test_FullHappyPath_BoardApprovesAndPays() public {
        vm.prank(donor1);
        campaign.donate{value: 10 ether}();
        vm.prank(campaigner);
        campaign.createWithdrawalRequest("equipment", 4 ether);

        uint256 before = campaigner.balance;
        vm.prank(b1); campaign.voteOnRequest(0, true);
        assertEq(campaigner.balance, before);            // threshold for n=3 is 2
        vm.prank(b2); campaign.voteOnRequest(0, true);
        assertEq(campaigner.balance, before + 4 ether);
        assertEq(address(campaign).balance, 6 ether);
    }

    // ── refunds ──────────────────────────────────────────

    function _failedCampaign() internal {
        vm.prank(donor1); campaign.donate{value: 2 ether}();
        vm.prank(donor2); campaign.donate{value: 3 ether}();
        vm.prank(donor3); campaign.donate{value: 1 ether}();
        vm.warp(deadline);
    }

    function test_RefundsPaidInFullAfterFailure_AnyOrder() public {
        _failedCampaign();

        vm.prank(donor3); campaign.claimRefund();
        vm.prank(donor1); campaign.claimRefund();
        vm.prank(donor2); campaign.claimRefund();

        assertEq(address(campaign).balance, 0);
        assertEq(donor1.balance, 100 ether);
        assertEq(donor2.balance, 100 ether);
        assertEq(donor3.balance, 100 ether);
    }

    function test_RefundAvailableExactlyAtDeadline_DonateNot() public {
        _failedCampaign(); // warped to deadline exactly
        vm.prank(donor1);
        vm.expectRevert("Campaign is not active");
        campaign.donate{value: 1 ether}();

        vm.prank(donor1);
        campaign.claimRefund(); // no one-second dead zone
    }

    function test_RevertIf_RefundBeforeDeadline() public {
        vm.prank(donor1); campaign.donate{value: 1 ether}();
        vm.prank(donor1);
        vm.expectRevert("Campaign deadline not reached yet");
        campaign.claimRefund();
    }

    function test_RevertIf_RefundAfterGoalMet() public {
        vm.prank(donor1); campaign.donate{value: 10 ether}();
        vm.warp(deadline + 1);
        vm.prank(donor1);
        vm.expectRevert("Goal was met no refunds available");
        campaign.claimRefund();
    }

    function test_RevertIf_RefundTwice() public {
        _failedCampaign();
        vm.prank(donor1); campaign.claimRefund();
        vm.prank(donor1);
        vm.expectRevert("No donation to refund");
        campaign.claimRefund();
    }

    function test_RevertIf_NonDonorRefunds() public {
        _failedCampaign();
        vm.prank(makeAddr("stranger"));
        vm.expectRevert("No donation to refund");
        campaign.claimRefund();
    }

    // ── reentrancy (real attackers) ──────────────────────

    function test_RefundReentrancyIsBlocked() public {
        RefundReentrancyAttacker atk = new RefundReentrancyAttacker(address(campaign));
        atk.donate{value: 1 ether}();                          // funded by this test contract
        vm.prank(donor1); campaign.donate{value: 2 ether}(); // honest donor's money sits next to it
        vm.warp(deadline);

        atk.attackRefund();

        assertEq(atk.reentryAttempts(), 1);
        assertEq(atk.reentryBlocked(), 1);
        assertEq(address(atk).balance, 1 ether);              // got exactly its own money back
        assertEq(address(campaign).balance, 2 ether);         // honest donor untouched
    }

    function test_PayoutReentrancyIsBlocked() public {
        CampaignerReentrancyAttacker atk = new CampaignerReentrancyAttacker();
        vm.prank(address(atk));
        Campaign c = Campaign(payable(factory.createCampaign("t", "d", "h", goal, deadline, _board3())));
        atk.setTarget(address(c));

        vm.prank(donor1); c.donate{value: 10 ether}();
        atk.create("pay me", 2 ether);

        vm.prank(b1); c.voteOnRequest(0, true);
        vm.prank(b2); c.voteOnRequest(0, true);

        assertEq(atk.attempts(), 1);
        assertEq(atk.blocked(), 2);                           // donate and claimRefund both rejected
        assertEq(address(atk).balance, 2 ether);
        assertEq(address(c).balance, 8 ether);
    }

    // ── factory event index ──────────────────────────────

    function test_FactoryEmitsBoardMemberAdded() public {
        vm.expectEmit(false, true, false, false, address(factory));
        emit BoardMemberAdded(address(0), b1);
        vm.expectEmit(false, true, false, false, address(factory));
        emit BoardMemberAdded(address(0), b2);
        vm.expectEmit(false, true, false, false, address(factory));
        emit BoardMemberAdded(address(0), b3);
        vm.prank(campaigner);
        factory.createCampaign("t2", "d", "h", goal, deadline, _board3());
    }

    function test_FactoryIndexesDonations() public {
        vm.expectEmit(true, true, false, true, address(factory));
        emit DonationRecorded(address(campaign), donor1, 1 ether);
        vm.prank(donor1);
        campaign.donate{value: 1 ether}();
    }

    function test_RevertIf_NonCampaignWritesIndex() public {
        vm.prank(donor1);
        vm.expectRevert("Only campaigns");
        factory.recordDonation(donor1, 1 ether);
    }

    function test_DonationStillWorksIfFactoryCannotIndex() public {
        // deployed directly: its "factory" is this test contract, which has no recordDonation
        Campaign direct = new Campaign(campaigner, "t", "d", "h", goal, deadline, _board3());
        vm.prank(donor1);
        direct.donate{value: 1 ether}();
        assertEq(direct.totalDonated(), 1 ether);
    }

    // ── differential test: v1 (goal-agnostic) vs v2 ──────

    /// The scenario behind Theorem "necessity of goal gating".
    /// Goal 10, only 4 raised, board of 3 approves a 4 ether withdrawal, deadline passes, donors ask for refunds.
    function test_Differential_V1LosesRefunds() public {
        CampaignV1 v1 = new CampaignV1(campaigner, "t", "d", "h", goal, deadline, _board3());

        vm.prank(donor1); v1.donate{value: 2 ether}();
        vm.prank(donor2); v1.donate{value: 2 ether}();

        vm.prank(campaigner);
        v1.createWithdrawalRequest("early drain", 4 ether);   // v1 allows this (goal not met)
        vm.prank(b1); v1.voteOnRequest(0, true);
        vm.prank(b2); v1.voteOnRequest(0, true);              // executes, balance -> 0

        assertEq(address(v1).balance, 0);

        vm.warp(deadline + 1);
        vm.prank(donor1);
        vm.expectRevert("Refund transfer failed");            // donors cannot get their money back
        v1.claimRefund();
        vm.prank(donor2);
        vm.expectRevert("Refund transfer failed");
        v1.claimRefund();
    }

    function test_Differential_V2PreventsIt() public {
        vm.prank(donor1); campaign.donate{value: 2 ether}();
        vm.prank(donor2); campaign.donate{value: 2 ether}();

        vm.prank(campaigner);
        vm.expectRevert("Goal not reached yet");
        campaign.createWithdrawalRequest("early drain", 4 ether);

        vm.warp(deadline + 1);
        vm.prank(donor1); campaign.claimRefund();
        vm.prank(donor2); campaign.claimRefund();

        assertEq(address(campaign).balance, 0);
        assertEq(donor1.balance, 100 ether);
        assertEq(donor2.balance, 100 ether);
    }

    // ── fuzz ─────────────────────────────────────────────

    /// Any set of donations below the goal is refunded in full, in any claim order.
    function testFuzz_FailedCampaignRefundsEveryone(uint96 a, uint96 b, uint96 c) public {
        uint256 x = bound(a, 0.01 ether, 3 ether);
        uint256 y = bound(b, 0.01 ether, 3 ether);
        uint256 z = bound(c, 0.01 ether, 3 ether);   // total <= 9 ether < goal

        vm.prank(donor1); campaign.donate{value: x}();
        vm.prank(donor2); campaign.donate{value: y}();
        vm.prank(donor3); campaign.donate{value: z}();
        vm.warp(deadline);

        vm.prank(donor2); campaign.claimRefund();
        vm.prank(donor3); campaign.claimRefund();
        vm.prank(donor1); campaign.claimRefund();

        assertEq(address(campaign).balance, 0);
        assertEq(donor1.balance, 100 ether);
        assertEq(donor2.balance, 100 ether);
        assertEq(donor3.balance, 100 ether);
    }

    /// Below the goal, creating a withdrawal request always reverts.
    function testFuzz_NoRequestBelowGoal(uint256 raised, uint256 ask) public {
        raised = bound(raised, 0.01 ether, goal - 1);
        ask = bound(ask, 1, raised);

        vm.deal(donor1, raised);
        vm.prank(donor1); campaign.donate{value: raised}();

        vm.prank(campaigner);
        vm.expectRevert("Goal not reached yet");
        campaign.createWithdrawalRequest("x", ask);
    }

    /// Approval threshold equals ceil(2n/3) for every board size (Lemma on threshold correctness).
    function testFuzz_ThresholdMatchesCeil(uint8 nRaw) public {
        uint256 n = bound(nRaw, 3, 60);
        address[] memory board = new address[](n);
        for (uint256 i = 0; i < n; i++) board[i] = address(uint160(0x1000 + i));

        vm.prank(campaigner);
        Campaign c = Campaign(payable(factory.createCampaign("t", "d", "h", goal, deadline, board)));
        vm.deal(donor1, 20 ether);
        vm.prank(donor1); c.donate{value: 10 ether}();
        vm.prank(campaigner); c.createWithdrawalRequest("x", 1 ether);

        uint256 theta = (2 * n + 2) / 3;
        assertEq(theta, (2 * n + 2) / 3);
        assertEq(theta, (2 * n) / 3 + ((2 * n) % 3 == 0 ? 0 : 1)); // ceil(2n/3)

        uint256 before = campaigner.balance;
        for (uint256 i = 0; i < theta - 1; i++) { vm.prank(board[i]); c.voteOnRequest(0, true); }
        assertEq(campaigner.balance, before);                       // one short: nothing paid
        vm.prank(board[theta - 1]); c.voteOnRequest(0, true);
        assertEq(campaigner.balance, before + 1 ether);             // exactly at threshold: paid
    }
}