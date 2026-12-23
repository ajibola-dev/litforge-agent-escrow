const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

const DAY = 24 * 60 * 60;
const HASH = ethers.keccak256(ethers.toUtf8Bytes("task spec"));
const PROOF = ethers.keccak256(ethers.toUtf8Bytes("proof bundle"));
const AMOUNT = ethers.parseEther("1");

describe("LiteForgeAgentEscrowV2", function () {
  let escrow, client, agent, arbiter, stranger;

  beforeEach(async function () {
    [client, agent, arbiter, stranger] = await ethers.getSigners();
    const Escrow = await ethers.getContractFactory("LiteForgeAgentEscrowV2");
    escrow = await Escrow.deploy();
    await escrow.waitForDeployment();
  });

  async function createTask(overrides = {}) {
    const now = await time.latest();
    const args = {
      agent: agent.address,
      arbiter: arbiter.address,
      metadataHash: HASH,
      metadataURI: "ipfs://task-spec",
      deadline: now + 7 * DAY,
      reviewPeriod: DAY,
      arbiterWindow: 7 * DAY,
      value: AMOUNT,
      ...overrides,
    };
    const tx = await escrow.createTask(
      args.agent,
      args.arbiter,
      args.metadataHash,
      args.metadataURI,
      args.deadline,
      args.reviewPeriod,
      args.arbiterWindow,
      { value: args.value }
    );
    await tx.wait();
    return escrow.taskCount();
  }

  async function createWithProof() {
    const taskId = await createTask();
    await escrow.connect(agent).submitProof(taskId, PROOF, "ipfs://proof");
    return taskId;
  }

  it("creates and funds a task with the expected fields", async function () {
    const taskId = await createTask();
    const task = await escrow.getTask(taskId);
    expect(task.client).to.equal(client.address);
    expect(task.agent).to.equal(agent.address);
    expect(task.arbiter).to.equal(arbiter.address);
    expect(task.amount).to.equal(AMOUNT);
    expect(task.metadataHash).to.equal(HASH);
    expect(task.state).to.equal(0n); // Funded
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(AMOUNT);
  });

  it("happy path: proof, client approval, pull withdrawal, reputation", async function () {
    const taskId = await createWithProof();
    await expect(escrow.approveTask(taskId))
      .to.emit(escrow, "TaskReleased")
      .withArgs(taskId, agent.address, AMOUNT, false);

    expect(await escrow.pendingWithdrawals(agent.address)).to.equal(AMOUNT);
    await expect(escrow.connect(agent).withdraw()).to.changeEtherBalance(agent, AMOUNT);
    expect(await escrow.pendingWithdrawals(agent.address)).to.equal(0n);

    const rep = await escrow.getReputation(agent.address);
    expect(rep.completedTasks).to.equal(1n);
    expect(rep.totalEarned).to.equal(AMOUNT);
    expect(rep.refundedTasks).to.equal(0n);
  });

  it("auto-release: agent claims after the review period", async function () {
    const taskId = await createWithProof();
    await expect(escrow.connect(agent).claimAfterReview(taskId)).to.be.revertedWithCustomError(
      escrow,
      "ReviewPeriodActive"
    );
    await time.increase(DAY + 1);
    await expect(escrow.connect(agent).claimAfterReview(taskId))
      .to.emit(escrow, "TaskReleased")
      .withArgs(taskId, agent.address, AMOUNT, true);
    expect(await escrow.pendingWithdrawals(agent.address)).to.equal(AMOUNT);
  });

  it("timeout refund: client recovers funds when no proof arrives", async function () {
    const taskId = await createTask();
    await expect(escrow.refundAfterDeadline(taskId)).to.be.revertedWithCustomError(
      escrow,
      "DeadlineNotReached"
    );
    await time.increase(7 * DAY + 1);
    await expect(escrow.refundAfterDeadline(taskId))
      .to.emit(escrow, "TaskRefunded")
      .withArgs(taskId, client.address, AMOUNT);
    expect(await escrow.pendingWithdrawals(client.address)).to.equal(AMOUNT);

    const rep = await escrow.getReputation(agent.address);
    expect(rep.refundedTasks).to.equal(1n);
    expect(rep.totalRefunded).to.equal(AMOUNT);
  });

  it("rejects proof submitted after the deadline", async function () {
    const taskId = await createTask();
    await time.increase(7 * DAY + 1);
    await expect(
      escrow.connect(agent).submitProof(taskId, PROOF, "ipfs://late")
    ).to.be.revertedWithCustomError(escrow, "DeadlinePassed");
  });

  it("dispute split: arbiter divides escrow by basis points", async function () {
    const taskId = await createWithProof();
    await expect(escrow.disputeTask(taskId)).to.emit(escrow, "TaskDisputed");

    // Auto-release is frozen while disputed, even after review ends.
    await time.increase(DAY + 1);
    await expect(escrow.connect(agent).claimAfterReview(taskId)).to.be.revertedWithCustomError(
      escrow,
      "InvalidState"
    );

    const agentShare = (AMOUNT * 7000n) / 10000n;
    await expect(escrow.connect(arbiter).resolveDispute(taskId, 7000))
      .to.emit(escrow, "DisputeResolved")
      .withArgs(taskId, arbiter.address, 7000, agentShare, AMOUNT - agentShare);
    expect(await escrow.pendingWithdrawals(agent.address)).to.equal(agentShare);
    expect(await escrow.pendingWithdrawals(client.address)).to.equal(AMOUNT - agentShare);

    const rep = await escrow.getReputation(agent.address);
    expect(rep.disputedTasks).to.equal(1n);
    expect(rep.resolvedTasks).to.equal(1n);
    expect(rep.totalEarned).to.equal(agentShare);
    expect(rep.totalRefunded).to.equal(AMOUNT - agentShare);
  });

  it("dispute resolved at 0 bps counts as a refund; 10000 bps as completed", async function () {
    const first = await createWithProof();
    await escrow.disputeTask(first);
    await escrow.connect(arbiter).resolveDispute(first, 0);

    const second = await createWithProof();
    await escrow.disputeTask(second);
    await escrow.connect(arbiter).resolveDispute(second, 10000);

    const rep = await escrow.getReputation(agent.address);
    expect(rep.refundedTasks).to.equal(1n);
    expect(rep.completedTasks).to.equal(1n);
    expect(rep.resolvedTasks).to.equal(2n);
    expect(await escrow.pendingWithdrawals(client.address)).to.equal(AMOUNT);
    expect(await escrow.pendingWithdrawals(agent.address)).to.equal(AMOUNT);
  });

  it("client cannot dispute after the review period ends", async function () {
    const taskId = await createWithProof();
    await time.increase(DAY + 1);
    await expect(escrow.disputeTask(taskId)).to.be.revertedWithCustomError(
      escrow,
      "ReviewPeriodEnded"
    );
  });

  it("only the named parties can act on a task", async function () {
    const taskId = await createTask();
    await expect(
      escrow.connect(stranger).submitProof(taskId, PROOF, "")
    ).to.be.revertedWithCustomError(escrow, "Unauthorized");
    await expect(
      escrow.connect(client).submitProof(taskId, PROOF, "")
    ).to.be.revertedWithCustomError(escrow, "Unauthorized");

    await escrow.connect(agent).submitProof(taskId, PROOF, "ipfs://proof");
    await expect(escrow.connect(agent).approveTask(taskId)).to.be.revertedWithCustomError(
      escrow,
      "Unauthorized"
    );
    await expect(escrow.connect(stranger).disputeTask(taskId)).to.be.revertedWithCustomError(
      escrow,
      "Unauthorized"
    );

    await escrow.disputeTask(taskId);
    await expect(escrow.resolveDispute(taskId, 5000)).to.be.revertedWithCustomError(
      escrow,
      "Unauthorized"
    );
    await expect(
      escrow.connect(agent).resolveDispute(taskId, 5000)
    ).to.be.revertedWithCustomError(escrow, "Unauthorized");
  });

  it("rejects invalid creation inputs", async function () {
    const now = await time.latest();
    const base = [agent.address, arbiter.address, HASH, "ipfs://spec", now + DAY, DAY, 7 * DAY];

    await expect(
      escrow.createTask(ethers.ZeroAddress, arbiter.address, HASH, "", now + DAY, DAY, 7 * DAY, { value: AMOUNT })
    ).to.be.revertedWithCustomError(escrow, "ZeroAddress");
    await expect(
      escrow.createTask(client.address, arbiter.address, HASH, "", now + DAY, DAY, 7 * DAY, { value: AMOUNT })
    ).to.be.revertedWithCustomError(escrow, "InvalidParties");
    await expect(
      escrow.createTask(agent.address, agent.address, HASH, "", now + DAY, DAY, 7 * DAY, { value: AMOUNT })
    ).to.be.revertedWithCustomError(escrow, "InvalidParties");
    await expect(escrow.createTask(...base, { value: 0 })).to.be.revertedWithCustomError(
      escrow,
      "ZeroAmount"
    );
    await expect(
      escrow.createTask(agent.address, arbiter.address, ethers.ZeroHash, "", now + DAY, DAY, 7 * DAY, { value: AMOUNT })
    ).to.be.revertedWithCustomError(escrow, "ZeroHash");
    await expect(
      escrow.createTask(agent.address, arbiter.address, HASH, "", now - 1, DAY, 7 * DAY, { value: AMOUNT })
    ).to.be.revertedWithCustomError(escrow, "InvalidDeadline");
    await expect(
      escrow.createTask(agent.address, arbiter.address, HASH, "", now + 181 * DAY, DAY, 7 * DAY, { value: AMOUNT })
    ).to.be.revertedWithCustomError(escrow, "InvalidDeadline");
    await expect(
      escrow.createTask(agent.address, arbiter.address, HASH, "", now + DAY, 60, 7 * DAY, { value: AMOUNT })
    ).to.be.revertedWithCustomError(escrow, "InvalidReviewPeriod");
    await expect(
      escrow.createTask(agent.address, arbiter.address, HASH, "x".repeat(513), now + DAY, DAY, 7 * DAY, { value: AMOUNT })
    ).to.be.revertedWithCustomError(escrow, "UriTooLong");
  });

  it("rejects invalid proof and resolution inputs", async function () {
    const taskId = await createTask();
    await expect(
      escrow.connect(agent).submitProof(taskId, ethers.ZeroHash, "")
    ).to.be.revertedWithCustomError(escrow, "ZeroHash");

    await escrow.connect(agent).submitProof(taskId, PROOF, "");
    await escrow.disputeTask(taskId);
    await expect(
      escrow.connect(arbiter).resolveDispute(taskId, 10001)
    ).to.be.revertedWithCustomError(escrow, "InvalidBasisPoints");
  });

  it("prevents double settlement on every terminal path", async function () {
    const released = await createWithProof();
    await escrow.approveTask(released);
    await expect(escrow.approveTask(released)).to.be.revertedWithCustomError(escrow, "InvalidState");
    await expect(escrow.disputeTask(released)).to.be.revertedWithCustomError(escrow, "InvalidState");
    await expect(escrow.refundAfterDeadline(released)).to.be.revertedWithCustomError(
      escrow,
      "InvalidState"
    );

    const refunded = await createTask();
    await time.increase(7 * DAY + 1);
    await escrow.refundAfterDeadline(refunded);
    await expect(escrow.refundAfterDeadline(refunded)).to.be.revertedWithCustomError(
      escrow,
      "InvalidState"
    );
    await expect(
      escrow.connect(agent).submitProof(refunded, PROOF, "")
    ).to.be.revertedWithCustomError(escrow, "InvalidState");

    const resolved = await createWithProof();
    await escrow.disputeTask(resolved);
    await escrow.connect(arbiter).resolveDispute(resolved, 5000);
    await expect(
      escrow.connect(arbiter).resolveDispute(resolved, 5000)
    ).to.be.revertedWithCustomError(escrow, "InvalidState");
  });

  it("reverts for unknown task ids and empty withdrawals", async function () {
    await expect(escrow.getTask(0)).to.be.revertedWithCustomError(escrow, "TaskNotFound");
    await expect(escrow.getTask(99)).to.be.revertedWithCustomError(escrow, "TaskNotFound");
    await expect(escrow.approveTask(99)).to.be.revertedWithCustomError(escrow, "TaskNotFound");
    await expect(escrow.connect(stranger).withdraw()).to.be.revertedWithCustomError(
      escrow,
      "NothingToWithdraw"
    );
    await expect(escrow.getReputation(ethers.ZeroAddress)).to.be.revertedWithCustomError(
      escrow,
      "ZeroAddress"
    );
  });

  it("accumulates reputation across multiple tasks", async function () {
    const a = await createWithProof();
    await escrow.approveTask(a);

    const b = await createTask();
    await time.increase(7 * DAY + 1);
    await escrow.refundAfterDeadline(b);

    const c = await createWithProof();
    await escrow.disputeTask(c);
    await escrow.connect(arbiter).resolveDispute(c, 2500);

    const rep = await escrow.getReputation(agent.address);
    expect(rep.completedTasks).to.equal(1n);
    expect(rep.refundedTasks).to.equal(1n);
    expect(rep.disputedTasks).to.equal(1n);
    expect(rep.resolvedTasks).to.equal(1n);
    expect(rep.totalEarned).to.equal(AMOUNT + AMOUNT / 4n);
    expect(rep.totalRefunded).to.equal(AMOUNT + (AMOUNT * 3n) / 4n);
  });

  it("keeps contract balance equal to unsettled escrow plus pending withdrawals", async function () {
    const a = await createWithProof();
    await escrow.approveTask(a); // 1 pending for agent
    await createTask(); // 1 still escrowed
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(AMOUNT * 2n);
    await escrow.connect(agent).withdraw();
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(AMOUNT);
  });

  // ---- v2: arbiter-timeout fallback ----

  async function createDisputed(overrides = {}) {
    const taskId = await createTask(overrides);
    await escrow.connect(agent).submitProof(taskId, PROOF, "ipfs://proof");
    await escrow.disputeTask(taskId);
    return taskId;
  }

  it("v2: records dispute time and arbiter deadline from the agreed window", async function () {
    const taskId = await createDisputed({ arbiterWindow: 3 * DAY });
    const task = await escrow.getTask(taskId);
    expect(task.arbiterWindow).to.equal(3n * BigInt(DAY));
    expect(task.disputedAt).to.be.gt(0n);
    expect(task.arbiterDeadline).to.equal(task.disputedAt + 3n * BigInt(DAY));
    expect(task.state).to.equal(2n); // Disputed
  });

  it("v2: rejects arbiter windows outside 1 day to 30 days", async function () {
    await expect(createTask({ arbiterWindow: DAY - 1 })).to.be.revertedWithCustomError(
      escrow,
      "InvalidArbiterWindow"
    );
    await expect(createTask({ arbiterWindow: 30 * DAY + 1 })).to.be.revertedWithCustomError(
      escrow,
      "InvalidArbiterWindow"
    );
    await createTask({ arbiterWindow: DAY }); // floor accepted
    await createTask({ arbiterWindow: 30 * DAY }); // cap accepted
    expect(await escrow.taskCount()).to.equal(2n);
  });

  it("v2: fallback reverts before the window expires, succeeds after (client triggers)", async function () {
    const taskId = await createDisputed({ arbiterWindow: DAY });
    await expect(escrow.resolveDisputeByTimeout(taskId)).to.be.revertedWithCustomError(
      escrow,
      "ArbiterWindowActive"
    );
    await time.increase(DAY + 1);
    await expect(escrow.resolveDisputeByTimeout(taskId))
      .to.emit(escrow, "DisputeTimeoutResolved")
      .withArgs(taskId, client.address, AMOUNT / 2n, AMOUNT / 2n);
    expect(await escrow.pendingWithdrawals(agent.address)).to.equal(AMOUNT / 2n);
    expect(await escrow.pendingWithdrawals(client.address)).to.equal(AMOUNT / 2n);
    expect((await escrow.getTask(taskId)).state).to.equal(6n); // ResolvedByTimeout
    await expect(escrow.connect(agent).withdraw()).to.changeEtherBalance(agent, AMOUNT / 2n);
    await expect(escrow.withdraw()).to.changeEtherBalance(client, AMOUNT / 2n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(0n);
  });

  it("v2: agent can trigger the fallback; arbiter and strangers cannot", async function () {
    const taskId = await createDisputed({ arbiterWindow: DAY });
    await time.increase(DAY + 1);
    await expect(
      escrow.connect(stranger).resolveDisputeByTimeout(taskId)
    ).to.be.revertedWithCustomError(escrow, "Unauthorized");
    await expect(
      escrow.connect(arbiter).resolveDisputeByTimeout(taskId)
    ).to.be.revertedWithCustomError(escrow, "Unauthorized");
    await expect(escrow.connect(agent).resolveDisputeByTimeout(taskId))
      .to.emit(escrow, "DisputeTimeoutResolved")
      .withArgs(taskId, agent.address, AMOUNT / 2n, AMOUNT / 2n);
  });

  it("v2: arbiter can still resolve at the deadline, but not after it", async function () {
    const inTime = await createDisputed({ arbiterWindow: DAY });
    const deadline = (await escrow.getTask(inTime)).arbiterDeadline;
    await time.setNextBlockTimestamp(Number(deadline));
    await escrow.connect(arbiter).resolveDispute(inTime, 7000); // exactly at deadline: allowed

    const late = await createDisputed({ arbiterWindow: DAY });
    await time.increase(DAY + 1);
    await expect(escrow.connect(arbiter).resolveDispute(late, 7000)).to.be.revertedWithCustomError(
      escrow,
      "ArbiterWindowExpired"
    );
    // ...and the fallback is the only remaining exit, which works.
    await escrow.connect(agent).resolveDisputeByTimeout(late);
    expect(await escrow.pendingWithdrawals(agent.address)).to.equal(
      (AMOUNT * 7000n) / 10000n + AMOUNT / 2n
    );
  });

  it("v2: timeout reputation is distinct from arbiter resolution", async function () {
    const timedOut = await createDisputed({ arbiterWindow: DAY });
    await time.increase(DAY + 1);
    await escrow.resolveDisputeByTimeout(timedOut);

    const resolved = await createDisputed();
    await escrow.connect(arbiter).resolveDispute(resolved, 5000);

    const rep = await escrow.getReputation(agent.address);
    expect(rep.disputedTasks).to.equal(2n);
    expect(rep.timeoutResolvedTasks).to.equal(1n);
    expect(rep.resolvedTasks).to.equal(1n); // arbiter only
    expect(rep.completedTasks).to.equal(0n);
    expect(rep.refundedTasks).to.equal(0n);
    expect(rep.totalEarned).to.equal(AMOUNT); // 0.5 + 0.5
    expect(rep.totalRefunded).to.equal(AMOUNT);
  });

  it("v2: odd-amount dust goes to the client; 1 wei settles fully to client", async function () {
    const odd = await createDisputed({ arbiterWindow: DAY, value: 1001n });
    await time.increase(DAY + 1);
    await expect(escrow.resolveDisputeByTimeout(odd))
      .to.emit(escrow, "DisputeTimeoutResolved")
      .withArgs(odd, client.address, 500n, 501n);

    const dust = await createDisputed({ arbiterWindow: DAY, value: 1n });
    await time.increase(DAY + 1);
    await escrow.connect(agent).resolveDisputeByTimeout(dust);
    expect(await escrow.pendingWithdrawals(agent.address)).to.equal(500n);
    expect(await escrow.pendingWithdrawals(client.address)).to.equal(502n);
    const rep = await escrow.getReputation(agent.address);
    expect(rep.timeoutResolvedTasks).to.equal(2n);
    expect(rep.totalEarned + rep.totalRefunded).to.equal(1002n);
  });

  it("v2: no double settlement across timeout and arbiter paths", async function () {
    const taskId = await createDisputed({ arbiterWindow: DAY });
    await time.increase(DAY + 1);
    await escrow.resolveDisputeByTimeout(taskId);
    await expect(escrow.resolveDisputeByTimeout(taskId)).to.be.revertedWithCustomError(
      escrow,
      "InvalidState"
    );
    await expect(escrow.connect(arbiter).resolveDispute(taskId, 5000)).to.be.revertedWithCustomError(
      escrow,
      "InvalidState"
    );
    await expect(escrow.approveTask(taskId)).to.be.revertedWithCustomError(escrow, "InvalidState");
    await expect(escrow.refundAfterDeadline(taskId)).to.be.revertedWithCustomError(
      escrow,
      "InvalidState"
    );
  });

  it("v2: fallback only applies to disputed tasks", async function () {
    const funded = await createTask();
    await expect(escrow.resolveDisputeByTimeout(funded)).to.be.revertedWithCustomError(
      escrow,
      "InvalidState"
    );
    const proven = await createWithProof();
    await time.increase(30 * DAY);
    await expect(escrow.connect(agent).resolveDisputeByTimeout(proven)).to.be.revertedWithCustomError(
      escrow,
      "InvalidState"
    );
    await expect(escrow.resolveDisputeByTimeout(99)).to.be.revertedWithCustomError(
      escrow,
      "TaskNotFound"
    );
  });
});
