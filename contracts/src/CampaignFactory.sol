// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "./Campaign.sol";

/**
 * @title CampaignFactory (v2)
 * @notice Deploys campaigns and keeps an event index so a client can find the campaigns an
 *         account created, donated to, or sits on the board of, with a few filtered log
 *         queries instead of one call per campaign.
 */
contract CampaignFactory {

    address[] public deployedCampaigns;
    mapping(address => address[]) public campaignerToCampaigns;
    mapping(address => bool) public isCampaign;

    // Unchanged from v1 so existing event parsing keeps working.
    event CampaignCreated(
        address indexed campaignAddress,
        address indexed campaigner,
        string  title,
        uint256 goalAmount,
        uint256 deadline
    );

    // New in v2: the index. Filter by the indexed `member` / `donor` topic.
    event BoardMemberAdded(address indexed campaign, address indexed member);
    event DonationRecorded(address indexed campaign, address indexed donor, uint256 amount);

    function createCampaign(
        string  memory   _title,
        string  memory   _description,
        string  memory   _ipfsHash,
        uint256          _goalAmount,
        uint256          _deadline,
        address[] memory _boardMembers
    ) external returns (address) {
        Campaign newCampaign = new Campaign(
            msg.sender,
            _title,
            _description,
            _ipfsHash,
            _goalAmount,
            _deadline,
            _boardMembers
        );

        address campaignAddress = address(newCampaign);

        deployedCampaigns.push(campaignAddress);
        campaignerToCampaigns[msg.sender].push(campaignAddress);
        isCampaign[campaignAddress] = true;

        emit CampaignCreated(campaignAddress, msg.sender, _title, _goalAmount, _deadline);

        for (uint256 i = 0; i < _boardMembers.length; i++) {
            emit BoardMemberAdded(campaignAddress, _boardMembers[i]);
        }

        return campaignAddress;
    }

    /// @dev Called by a campaign after each accepted donation. Only campaigns this factory
    ///      deployed can write to the index, so every DonationRecorded event is genuine.
    function recordDonation(address donor, uint256 amount) external {
        require(isCampaign[msg.sender], "Only campaigns");
        emit DonationRecorded(msg.sender, donor, amount);
    }

    function getAllCampaigns() external view returns (address[] memory) {
        return deployedCampaigns;
    }

    function getCampaignsByCampaigner(address _campaigner) external view returns (address[] memory) {
        return campaignerToCampaigns[_campaigner];
    }

    function getTotalCampaigns() external view returns (uint256) {
        return deployedCampaigns.length;
    }
}