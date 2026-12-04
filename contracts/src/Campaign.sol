// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @dev The factory that deployed a campaign keeps an index of donations (see CampaignFactory).
interface ICampaignFactory {
    function recordDonation(address donor, uint256 amount) external;
}

/**
 * @title Campaign (v2)
 * @notice All-or-nothing charity campaign governed by a board of trustees.
 *
 * Safety rules (see paper, Section "Formal Model"):
 *   I1  balance == totalDonated - withdrawn - refunded
 *   I2  totalDonated never decreases
 *   I3  a refund and a withdrawal can never both happen on the same campaign
 *   I4  one vote per trustee per request, one execution per request
 *   I5  the campaigner is never a trustee
 *
 * There is no stored "status": the phase is a pure function of
 * (totalDonated, goalAmount, deadline, block.timestamp).
 */
contract Campaign is ReentrancyGuard {

    // ─────────────────────────────────────────
    //  TYPES
    // ─────────────────────────────────────────

    enum RequestStatus { Pending, Approved, Rejected }

    struct WithdrawalRequest {
        string  description;
        uint256 amount;
        uint256 approvalCount;
        uint256 rejectionCount;
        RequestStatus status;
        bool    executed;
        mapping(address => bool) hasVoted;
    }

    // ─────────────────────────────────────────
    //  STATE
    // ─────────────────────────────────────────

    address public immutable factory;   // the deployer (CampaignFactory); receives donation notifications

    address public campaigner;
    string  public title;
    string  public description;
    string  public ipfsHash;
    uint256 public goalAmount;
    uint256 public deadline;
    uint256 public totalDonated;        // total ever raised; never decreases (I2)

    mapping(address => uint256) public donations;
    address[] public donorList;

    address[] public boardMembers;
    mapping(address => bool) public isBoardMember;
    uint256 public boardSize;

    WithdrawalRequest[] public requests;

    uint256 public constant MIN_DONATION = 0.01 ether;

    // ─────────────────────────────────────────
    //  EVENTS
    // ─────────────────────────────────────────

    event DonationReceived(address indexed donor, uint256 amount, uint256 newTotal);
    event RefundClaimed(address indexed donor, uint256 amount);
    event WithdrawalRequested(uint256 indexed requestId, string description, uint256 amount);
    event RequestVoted(uint256 indexed requestId, address indexed boardMember, bool approved);
    event RequestExecuted(uint256 indexed requestId, uint256 amount, address indexed campaigner);
    event RequestRejected(uint256 indexed requestId);

    // ─────────────────────────────────────────
    //  MODIFIERS
    // ─────────────────────────────────────────

    modifier onlyCampaigner() {
        require(msg.sender == campaigner, "Not the campaigner");
        _;
    }

    modifier onlyBoardMember() {
        require(isBoardMember[msg.sender], "Not a board member");
        _;
    }

    /// @dev Donations are accepted only before the deadline. Pure time check: nothing is written.
    modifier whenActive() {
        require(block.timestamp < deadline, "Campaign is not active");
        _;
    }

    // ─────────────────────────────────────────
    //  CONSTRUCTOR
    // ─────────────────────────────────────────

    constructor(
        address          _campaigner,
        string  memory   _title,
        string  memory   _description,
        string  memory   _ipfsHash,
        uint256          _goalAmount,
        uint256          _deadline,
        address[] memory _boardMembers
    ) {
        require(_campaigner != address(0),     "Zero address not allowed");
        require(_goalAmount > 0,               "Goal must be > 0");
        require(_deadline > block.timestamp,   "Deadline must be in the future");
        require(_boardMembers.length >= 3,     "Need at least 3 board members");

        factory     = msg.sender;
        campaigner  = _campaigner;
        title       = _title;
        description = _description;
        ipfsHash    = _ipfsHash;
        goalAmount  = _goalAmount;
        deadline    = _deadline;

        for (uint256 i = 0; i < _boardMembers.length; i++) {
            address member = _boardMembers[i];
            require(member != address(0),        "Zero address not allowed");
            require(member != _campaigner,       "Campaigner cannot be a board member"); // I5
            require(!isBoardMember[member],      "Duplicate board member");
            isBoardMember[member] = true;
            boardMembers.push(member);
        }
        boardSize = _boardMembers.length;
    }

    // ─────────────────────────────────────────
    //  DONATE
    // ─────────────────────────────────────────

    function donate() external payable nonReentrant whenActive {
        require(msg.value >= MIN_DONATION, "Minimum donation is 0.01 ETH");

        // EFFECTS
        if (donations[msg.sender] == 0) {
            donorList.push(msg.sender);
        }
        donations[msg.sender] += msg.value;
        totalDonated           += msg.value;

        emit DonationReceived(msg.sender, msg.value, totalDonated);

        // Best-effort notification so the factory can index this donor.
        // A failure here must never block a donation, and the factory call
        // cannot reach back into this campaign's funds (it only emits an event).
        if (factory.code.length > 0) {
            try ICampaignFactory(factory).recordDonation(msg.sender, msg.value) {} catch {}
        }
    }

    // ─────────────────────────────────────────
    //  CLAIM REFUND (donors)
    // ─────────────────────────────────────────

    /**
     * @dev Available only once the deadline has passed AND the goal was not met.
     *      Because withdrawals require the goal to be met (and totalDonated never
     *      decreases), a failed campaign has never paid anything out, so every
     *      refund is fully backed (I3, I6).
     */
    function claimRefund() external nonReentrant {
        require(block.timestamp >= deadline,  "Campaign deadline not reached yet");
        require(totalDonated < goalAmount,    "Goal was met no refunds available");

        uint256 amount = donations[msg.sender];
        require(amount > 0, "No donation to refund");

        donations[msg.sender] = 0;                       // EFFECTS first

        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "Refund transfer failed");

        emit RefundClaimed(msg.sender, amount);
    }

    // ─────────────────────────────────────────
    //  WITHDRAWAL REQUEST (campaigner)
    // ─────────────────────────────────────────

    /// @dev Goal-gated: requests can only exist once the goal has been reached.
    function createWithdrawalRequest(
        string memory _description,
        uint256       _amount
    ) external onlyCampaigner {
        require(totalDonated >= goalAmount,         "Goal not reached yet");
        require(_amount > 0,                        "Amount must be > 0");
        require(_amount <= address(this).balance,   "Insufficient contract balance");

        WithdrawalRequest storage newReq = requests.push();
        newReq.description    = _description;
        newReq.amount         = _amount;
        newReq.status         = RequestStatus.Pending;

        emit WithdrawalRequested(requests.length - 1, _description, _amount);
    }

    // ─────────────────────────────────────────
    //  VOTE (board members)
    // ─────────────────────────────────────────

    /**
     * @dev Approves or rejects a request. When approvals reach ceil(2n/3) the request
     *      is approved and paid out in the same transaction (CEI, nonReentrant).
     */
    function voteOnRequest(uint256 _requestId, bool _approve)
        external
        nonReentrant
        onlyBoardMember
    {
        require(_requestId < requests.length, "Invalid request ID");

        WithdrawalRequest storage req = requests[_requestId];

        require(req.status == RequestStatus.Pending, "Request already finalised");
        require(!req.hasVoted[msg.sender],            "Already voted");

        req.hasVoted[msg.sender] = true;

        if (_approve) {
            req.approvalCount++;
        } else {
            req.rejectionCount++;
        }

        emit RequestVoted(_requestId, msg.sender, _approve);

        uint256 threshold = (2 * boardSize + 2) / 3;     // ceil(2n/3)

        if (req.approvalCount >= threshold) {
            req.status = RequestStatus.Approved;
            _executeRequest(_requestId);
        } else if (req.rejectionCount >= threshold) {
            req.status = RequestStatus.Rejected;
            emit RequestRejected(_requestId);
        }
    }

    // ─────────────────────────────────────────
    //  EXECUTE (internal)
    // ─────────────────────────────────────────

    function _executeRequest(uint256 _requestId) internal {
        WithdrawalRequest storage req = requests[_requestId];

        require(totalDonated >= goalAmount,          "Goal not reached yet");   // defence in depth (I3)
        require(!req.executed,                       "Already executed");
        require(req.amount <= address(this).balance, "Insufficient balance");

        req.executed = true;                                                    // EFFECTS first

        (bool success, ) = payable(campaigner).call{value: req.amount}("");
        require(success, "Transfer failed");

        emit RequestExecuted(_requestId, req.amount, campaigner);
    }

    // ─────────────────────────────────────────
    //  VIEWS
    // ─────────────────────────────────────────

    function getContractBalance() external view returns (uint256) { return address(this).balance; }
    function getTotalRequests()   external view returns (uint256) { return requests.length; }
    function getDonorCount()      external view returns (uint256) { return donorList.length; }
    function getBoardMembers()    external view returns (address[] memory) { return boardMembers; }

    /// @dev True once the deadline has passed (same boundary as donate and claimRefund).
    function isExpired() external view returns (bool) { return block.timestamp >= deadline; }

    function goalReached() external view returns (bool) { return totalDonated >= goalAmount; }
}