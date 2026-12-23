const hre = require("hardhat");

/**
 * End-to-end smoke demo.
 * Local:    npm run demo:local
 * LiteForge: ESCROW_ADDRESS=0x... npx hardhat run scripts/demo.js --network liteforge
 * The LiteForge path needs a funded test wallet in PRIVATE_KEY and creates a
 * real testnet task where the deployer is the client. It never runs by default.
 */
async function main() {
  const signers = await hre.ethers.getSigners();
  if (signers.length === 0) throw new Error("No signer. Set PRIVATE_KEY in the environment.");
  const [client, localAgent, localArbiter] = signers;

  let escrow;
  if (process.env.ESCROW_ADDRESS) {
    escrow = await hre.ethers.getContractAt("LiteForgeAgentEscrow", process.env.ESCROW_ADDRESS);
    console.log(`Using existing escrow: ${process.env.ESCROW_ADDRESS}`);
  } else {
    if (hre.network.name !== "hardhat") {
      throw new Error("Set ESCROW_ADDRESS for non-local networks; demo will not deploy implicitly.");
    }
    const Escrow = await hre.ethers.getContractFactory("LiteForgeAgentEscrow");
    escrow = await Escrow.deploy();
    await escrow.waitForDeployment();
    console.log(`Deployed local escrow: ${await escrow.getAddress()}`);
  }

  const agentAddress = process.env.AGENT_ADDRESS || localAgent?.address;
  const arbiterAddress = process.env.ARBITER_ADDRESS || localArbiter?.address;
  if (!agentAddress || !arbiterAddress) {
    throw new Error("Set AGENT_ADDRESS and ARBITER_ADDRESS (distinct from the client).");
  }

  const latest = await hre.ethers.provider.getBlock("latest");
  const deadline = latest.timestamp + 7 * 24 * 60 * 60;
  const metadataHash = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("demo task spec v1"));
  const amount = hre.ethers.parseEther(process.env.DEMO_AMOUNT_ZKLTC || "0.001");

  const createTx = await escrow.createTask(
    agentAddress,
    arbiterAddress,
    metadataHash,
    "ipfs://placeholder-demo-task-spec",
    deadline,
    24 * 60 * 60,
    { value: amount }
  );
  const receipt = await createTx.wait();
  const taskId = await escrow.taskCount();
  console.log(`Created task #${taskId} in tx ${receipt.hash}`);

  if (hre.network.name === "hardhat" && localAgent) {
    const proofHash = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("demo proof v1"));
    await (await escrow.connect(localAgent).submitProof(taskId, proofHash, "ipfs://placeholder-demo-proof")).wait();
    await (await escrow.approveTask(taskId)).wait();
    const pending = await escrow.pendingWithdrawals(localAgent.address);
    console.log(`Agent pending withdrawal: ${hre.ethers.formatEther(pending)} (test units)`);
    await (await escrow.connect(localAgent).withdraw()).wait();
    const reputation = await escrow.getReputation(localAgent.address);
    console.log(`Agent reputation: completed=${reputation.completedTasks} earned=${hre.ethers.formatEther(reputation.totalEarned)}`);
  } else {
    console.log("Task created. Agent submits proof from the frontend or their own wallet next.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
