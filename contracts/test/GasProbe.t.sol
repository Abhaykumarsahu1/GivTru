// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Test.sol";
import "../src/Campaign.sol";
import "../src/CampaignFactory.sol";
import "./v1/CampaignV1.sol";

/// Measures gas per operation for v2 (through the factory) and the v1 baseline. Run with -vv.
contract GasProbe is Test {
    address campaigner = makeAddr("campaigner");
    address d1 = makeAddr("d1");
    address d2 = makeAddr("d2");
    address b1 = makeAddr("b1");
    address b2 = makeAddr("b2");
    address b3 = makeAddr("b3");

    function _board() internal view returns (address[] memory a) {
        a = new address[](3); a[0] = b1; a[1] = b2; a[2] = b3;
    }

    function test_gas() public {
        vm.deal(d1, 100 ether); vm.deal(d2, 100 ether);
        uint256 dl = block.timestamp + 30 days;
        uint256 g;

        // ---------- v2 ----------
        CampaignFactory f = new CampaignFactory();
        vm.prank(campaigner);
        g = gasleft();
        address a = f.createCampaign("t", "d", "h", 10 ether, dl, _board());
        console.log("v2 createCampaign n=3        ", g - gasleft());
        Campaign c = Campaign(payable(a));

        vm.prank(d1); g = gasleft(); c.donate{value: 3 ether}();  console.log("v2 donate first              ", g - gasleft());
        vm.prank(d1); g = gasleft(); c.donate{value: 3 ether}();  console.log("v2 donate repeat             ", g - gasleft());
        vm.prank(d2); c.donate{value: 4 ether}();
        vm.prank(campaigner); g = gasleft(); c.createWithdrawalRequest("x", 2 ether); console.log("v2 createRequest             ", g - gasleft());
        vm.prank(b1); g = gasleft(); c.voteOnRequest(0, true);   console.log("v2 vote (no execution)       ", g - gasleft());
        vm.prank(b2); g = gasleft(); c.voteOnRequest(0, true);   console.log("v2 vote (threshold+payout)   ", g - gasleft());

        CampaignFactory f2 = new CampaignFactory();
        vm.prank(campaigner);
        Campaign cf = Campaign(payable(f2.createCampaign("t", "d", "h", 10 ether, dl, _board())));
        vm.prank(d1); cf.donate{value: 1 ether}();
        vm.warp(dl);
        vm.prank(d1); g = gasleft(); cf.claimRefund();           console.log("v2 claimRefund               ", g - gasleft());

        // ---------- v1 baseline (direct deploy) ----------
        vm.warp(dl - 30 days);
        g = gasleft();
        CampaignV1 v1 = new CampaignV1(campaigner, "t", "d", "h", 10 ether, dl, _board());
        console.log("v1 deploy campaign           ", g - gasleft());
        g = gasleft();
        Campaign v2d = new Campaign(campaigner, "t", "d", "h", 10 ether, dl, _board());
        console.log("v2 deploy campaign (direct)  ", g - gasleft());

        vm.prank(d1); g = gasleft(); v1.donate{value: 3 ether}(); console.log("v1 donate first              ", g - gasleft());
        vm.prank(d1); g = gasleft(); v1.donate{value: 3 ether}(); console.log("v1 donate repeat             ", g - gasleft());
        vm.prank(d2); v1.donate{value: 4 ether}();
        vm.prank(campaigner); g = gasleft(); v1.createWithdrawalRequest("x", 2 ether); console.log("v1 createRequest             ", g - gasleft());
        vm.prank(b1); g = gasleft(); v1.voteOnRequest(0, true);  console.log("v1 vote (no execution)       ", g - gasleft());
        vm.prank(b2); g = gasleft(); v1.voteOnRequest(0, true);  console.log("v1 vote (threshold+payout)   ", g - gasleft());
        v2d; // silence unused
    }
}