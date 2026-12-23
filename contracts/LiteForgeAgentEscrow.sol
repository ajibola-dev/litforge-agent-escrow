// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

/// @title LiteForgeAgentEscrow
/// @notice Testnet-only escrow for AI-agent tasks on LitVM LiteForge.
/// @dev Settlement uses pull payments: terminal transitions credit
///      `pendingWithdrawals`, and each payee withdraws independently.
///      This prevents a rejecting recipient from blocking settlement of
///      the other party's share. The arbiter is trusted for disputed tasks.
///      This contract is unaudited and must not custody real funds.
contract LiteForgeAgentEscrow {
    enum TaskState {
        Funded,
        ProofSubmitted,
        Disputed,
        Released,
        Refunded,
        Resolved
    }

    struct Task {
        address client;
        address agent;
        address arbiter;
        uint256 amount;
        bytes32 metadataHash;
        string metadataURI;
        bytes32 proofHash;
        string proofURI;
        uint64 createdAt;
        uint64 deadline;
        uint64 reviewPeriod;
        uint64 proofSubmittedAt;
        uint64 reviewEndsAt;
        TaskState state;
    }

    struct AgentReputation {
        uint256 completedTasks;
        uint256 refundedTasks;
        uint256 disputedTasks;
        uint256 resolvedTasks;
        uint256 totalEarned;
        uint256 totalRefunded;
    }

    uint256 public constant MAX_TASK_DURATION = 180 days;
    uint256 public constant MIN_REVIEW_PERIOD = 1 hours;
    uint256 public constant MAX_REVIEW_PERIOD = 30 days;
    uint256 public constant MAX_URI_LENGTH = 512;
    uint256 public constant BASIS_POINTS = 10_000;

    uint256 public taskCount;
    mapping(uint256 => Task) private _tasks;
    mapping(address => AgentReputation) private _reputation;
    mapping(address => uint256) public pendingWithdrawals;

    uint256 private _reentrancyStatus = 1;

    event TaskCreated(
        uint256 indexed taskId,
        address indexed client,
        address indexed agent,
        address arbiter,
        uint256 amount,
        bytes32 metadataHash,
        string metadataURI,
        uint64 deadline,
        uint64 reviewPeriod
    );
    event ProofSubmitted(
        uint256 indexed taskId,
        address indexed agent,
        bytes32 proofHash,
        string proofURI,
        uint64 reviewEndsAt
    );
    event TaskReleased(uint256 indexed taskId, address indexed agent, uint256 amount, bool automatic);
    event TaskRefunded(uint256 indexed taskId, address indexed client, uint256 amount);
    event TaskDisputed(uint256 indexed taskId, address indexed client, uint64 disputedAt);
    event DisputeResolved(
        uint256 indexed taskId,
        address indexed arbiter,
        uint256 agentBasisPoints,
        uint256 agentAmount,
        uint256 clientAmount
    );
    event Withdrawal(address indexed account, uint256 amount);

    error ZeroAddress();
    error InvalidParties();
    error ZeroAmount();
    error ZeroHash();
    error UriTooLong();
    error InvalidDeadline();
    error InvalidReviewPeriod();
    error TaskNotFound();
    error InvalidState();
    error Unauthorized();
    error DeadlinePassed();
    error DeadlineNotReached();
    error ReviewPeriodEnded();
    error ReviewPeriodActive();
    error InvalidBasisPoints();
    error NothingToWithdraw();
    error WithdrawalFailed();
    error ReentrantCall();

    modifier nonReentrant() {
        if (_reentrancyStatus != 1) revert ReentrantCall();
        _reentrancyStatus = 2;
        _;
        _reentrancyStatus = 1;
    }

    /// @notice Create and fund a task for a named agent.
    /// @param agent Address that must submit proof and receives released funds.
    /// @param arbiter Independent address that resolves disputes.
    /// @param metadataHash Hash of the canonical task specification.
    /// @param metadataURI Optional URI for the task specification.
    /// @param deadline Unix timestamp by which proof must be submitted.
    /// @param reviewPeriod Seconds the client has to approve or dispute proof.
    function createTask(
        address agent,
        address arbiter,
        bytes32 metadataHash,
        string calldata metadataURI,
        uint64 deadline,
        uint64 reviewPeriod
    ) external payable returns (uint256 taskId) {
        if (agent == address(0) || arbiter == address(0)) revert ZeroAddress();
        if (agent == msg.sender || arbiter == msg.sender || arbiter == agent) {
            revert InvalidParties();
        }
        if (msg.value == 0) revert ZeroAmount();
        if (metadataHash == bytes32(0)) revert ZeroHash();
        if (bytes(metadataURI).length > MAX_URI_LENGTH) revert UriTooLong();
        if (deadline <= block.timestamp || deadline > block.timestamp + MAX_TASK_DURATION) {
            revert InvalidDeadline();
        }
        if (reviewPeriod < MIN_REVIEW_PERIOD || reviewPeriod > MAX_REVIEW_PERIOD) {
            revert InvalidReviewPeriod();
        }

        taskId = ++taskCount;
        Task storage task = _tasks[taskId];
        task.client = msg.sender;
        task.agent = agent;
        task.arbiter = arbiter;
        task.amount = msg.value;
        task.metadataHash = metadataHash;
        task.metadataURI = metadataURI;
        task.createdAt = uint64(block.timestamp);
        task.deadline = deadline;
        task.reviewPeriod = reviewPeriod;
        task.state = TaskState.Funded;

        emit TaskCreated(
            taskId,
            msg.sender,
            agent,
            arbiter,
            msg.value,
            metadataHash,
            metadataURI,
            deadline,
            reviewPeriod
        );
    }

    /// @notice Submit proof for a funded task before its deadline.
    function submitProof(uint256 taskId, bytes32 proofHash, string calldata proofURI) external {
        Task storage task = _taskOrRevert(taskId);
        if (msg.sender != task.agent) revert Unauthorized();
        if (task.state != TaskState.Funded) revert InvalidState();
        if (block.timestamp > task.deadline) revert DeadlinePassed();
        if (proofHash == bytes32(0)) revert ZeroHash();
        if (bytes(proofURI).length > MAX_URI_LENGTH) revert UriTooLong();

        task.proofHash = proofHash;
        task.proofURI = proofURI;
        task.proofSubmittedAt = uint64(block.timestamp);
        task.reviewEndsAt = uint64(block.timestamp + task.reviewPeriod);
        task.state = TaskState.ProofSubmitted;

        emit ProofSubmitted(taskId, msg.sender, proofHash, proofURI, task.reviewEndsAt);
    }

    /// @notice Client approval: credit the full escrow to the agent.
    function approveTask(uint256 taskId) external {
        Task storage task = _taskOrRevert(taskId);
        if (msg.sender != task.client) revert Unauthorized();
        if (task.state != TaskState.ProofSubmitted) revert InvalidState();
        _release(taskId, task, false);
    }

    /// @notice Agent claim after the review period ends without a dispute.
    function claimAfterReview(uint256 taskId) external {
        Task storage task = _taskOrRevert(taskId);
        if (msg.sender != task.agent) revert Unauthorized();
        if (task.state != TaskState.ProofSubmitted) revert InvalidState();
        if (block.timestamp < task.reviewEndsAt) revert ReviewPeriodActive();
        _release(taskId, task, true);
    }

    /// @notice Client refund when no proof arrived by the deadline.
    function refundAfterDeadline(uint256 taskId) external {
        Task storage task = _taskOrRevert(taskId);
        if (msg.sender != task.client) revert Unauthorized();
        if (task.state != TaskState.Funded) revert InvalidState();
        if (block.timestamp <= task.deadline) revert DeadlineNotReached();

        task.state = TaskState.Refunded;
        pendingWithdrawals[task.client] += task.amount;
        AgentReputation storage reputation = _reputation[task.agent];
        reputation.refundedTasks += 1;
        reputation.totalRefunded += task.amount;

        emit TaskRefunded(taskId, task.client, task.amount);
    }

    /// @notice Client dispute during the review period. Freezes auto-release
    ///         until the named arbiter resolves the split.
    function disputeTask(uint256 taskId) external {
        Task storage task = _taskOrRevert(taskId);
        if (msg.sender != task.client) revert Unauthorized();
        if (task.state != TaskState.ProofSubmitted) revert InvalidState();
        if (block.timestamp >= task.reviewEndsAt) revert ReviewPeriodEnded();

        task.state = TaskState.Disputed;
        _reputation[task.agent].disputedTasks += 1;

        emit TaskDisputed(taskId, msg.sender, uint64(block.timestamp));
    }

    /// @notice Arbiter resolution. `agentBasisPoints` is the agent share:
    ///         0 = full client refund, 10_000 = full agent payment.
    /// @dev Any integer-division remainder goes to the client, so the two
    ///      credited amounts always sum to the escrowed amount.
    function resolveDispute(uint256 taskId, uint256 agentBasisPoints) external {
        Task storage task = _taskOrRevert(taskId);
        if (msg.sender != task.arbiter) revert Unauthorized();
        if (task.state != TaskState.Disputed) revert InvalidState();
        if (agentBasisPoints > BASIS_POINTS) revert InvalidBasisPoints();

        uint256 agentAmount = (task.amount * agentBasisPoints) / BASIS_POINTS;
        uint256 clientAmount = task.amount - agentAmount;

        task.state = TaskState.Resolved;
        if (agentAmount > 0) pendingWithdrawals[task.agent] += agentAmount;
        if (clientAmount > 0) pendingWithdrawals[task.client] += clientAmount;

        AgentReputation storage reputation = _reputation[task.agent];
        reputation.resolvedTasks += 1;
        reputation.totalEarned += agentAmount;
        reputation.totalRefunded += clientAmount;
        if (agentBasisPoints == BASIS_POINTS) {
            reputation.completedTasks += 1;
        } else if (agentBasisPoints == 0) {
            reputation.refundedTasks += 1;
        }

        emit DisputeResolved(taskId, msg.sender, agentBasisPoints, agentAmount, clientAmount);
    }

    /// @notice Withdraw funds credited by settled tasks.
    function withdraw() external nonReentrant {
        uint256 amount = pendingWithdrawals[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        pendingWithdrawals[msg.sender] = 0;

        (bool success, ) = msg.sender.call{value: amount}("");
        if (!success) revert WithdrawalFailed();

        emit Withdrawal(msg.sender, amount);
    }

    function getTask(uint256 taskId) external view returns (Task memory) {
        if (taskId == 0 || taskId > taskCount) revert TaskNotFound();
        return _tasks[taskId];
    }

    function getReputation(address agent) external view returns (AgentReputation memory) {
        if (agent == address(0)) revert ZeroAddress();
        return _reputation[agent];
    }

    function _release(uint256 taskId, Task storage task, bool automatic) private {
        task.state = TaskState.Released;
        pendingWithdrawals[task.agent] += task.amount;
        AgentReputation storage reputation = _reputation[task.agent];
        reputation.completedTasks += 1;
        reputation.totalEarned += task.amount;

        emit TaskReleased(taskId, task.agent, task.amount, automatic);
    }

    function _taskOrRevert(uint256 taskId) private view returns (Task storage task) {
        if (taskId == 0 || taskId > taskCount) revert TaskNotFound();
        return _tasks[taskId];
    }
}
