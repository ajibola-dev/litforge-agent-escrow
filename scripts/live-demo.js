const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const RPC = "https://rpc.testnet.liteforge.zeeve.net/";
const EXPLORER = "https://explorer.testnet.liteforge.zeeve.net";
const FAUCET_TX =
  process.env.FAUCET_TX ||
  "0x299bab4074446a15d3f450d6bae973fe905b17807149a59771c227fdbd4e2a08";

async function loadWallet(role, provider, keystoreDir, password) {
  const json = fs.readFileSync(path.join(keystoreDir, `${role}.keystore.json`), "utf8");
  const wallet = await ethers.Wallet.fromEncryptedJson(json, password);
  return wallet.connect(provider);
}

async function send(label, txPromise, proof) {
  const tx = await txPromise;
  const receipt = await tx.wait();
  if (receipt.status !== 1) throw new Error(`${label} failed: ${tx.hash}`);
  proof.transactions[label] = {
    hash: tx.hash,
    explorer: `${EXPLORER}/tx/${tx.hash}`,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString(),
  };
  console.log(`${label}: ${tx.hash} (block ${receipt.blockNumber})`);
  return receipt;
}

async function main() {
  const keystoreDir = process.env.FORGE_KEYSTORE_DIR;
  if (!keystoreDir) throw new Error("Set FORGE_KEYSTORE_DIR to the private keystore directory.");
  const password = fs.readFileSync(path.join(keystoreDir, "keystore-password.txt"), "utf8").trim();

  const provider = new ethers.JsonRpcProvider(RPC, 4441, { staticNetwork: true });
  const network = await provider.getNetwork();
  if (network.chainId !== 4441n) throw new Error(`Expected chain 4441, got ${network.chainId}`);

  const client = await loadWallet("deployer", provider, keystoreDir, password);
  const agent = await loadWallet("agent", provider, keystoreDir, password);
  const arbiter = await loadWallet("arbiter", provider, keystoreDir, password);

  const proof = {
    network: "LitVM LiteForge testnet",
    chainId: 4441,
    rpc: RPC,
    explorer: EXPLORER,
    faucet: {
      amount: "0.05 zkLTC",
      recipient: client.address,
      hash: FAUCET_TX,
      explorer: `${EXPLORER}/tx/${FAUCET_TX}`,
    },
    wallets: { client: client.address, agent: agent.address, arbiter: arbiter.address },
    transactions: {},
    startedAt: new Date().toISOString(),
  };

  const clientBalance = await provider.getBalance(client.address);
  console.log(`Client balance: ${ethers.formatEther(clientBalance)} zkLTC`);
  if (clientBalance < ethers.parseEther("0.02")) {
    throw new Error("Client balance too low; faucet funds may not have landed yet.");
  }

  const artifact = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "../artifacts/contracts/LiteForgeAgentEscrow.sol/LiteForgeAgentEscrow.json"),
      "utf8"
    )
  );
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, client);
  const escrow = await factory.deploy();
  const deployReceipt = await escrow.deploymentTransaction().wait();
  await escrow.waitForDeployment();
  const address = await escrow.getAddress();
  proof.contract = {
    name: "LiteForgeAgentEscrow",
    address,
    explorer: `${EXPLORER}/address/${address}`,
    deploymentHash: deployReceipt.hash,
    deploymentExplorer: `${EXPLORER}/tx/${deployReceipt.hash}`,
    blockNumber: deployReceipt.blockNumber,
    gasUsed: deployReceipt.gasUsed.toString(),
  };
  console.log(`Deployed: ${address}`);

  for (const [label, wallet] of [["fundAgent", agent], ["fundArbiter", arbiter]]) {
    const bal = await provider.getBalance(wallet.address);
    if (bal < ethers.parseEther("0.004")) {
      await send(label, client.sendTransaction({ to: wallet.address, value: ethers.parseEther("0.005") }), proof);
    }
  }

  const escrowClient = escrow.connect(client);
  const escrowAgent = escrow.connect(agent);
  const escrowArbiter = escrow.connect(arbiter);
  const now = Math.floor(Date.now() / 1000);
  const deadline = now + 24 * 60 * 60;
  const reviewPeriod = 60 * 60;
  const amount = ethers.parseEther("0.001");

  const spec1 = "ForgeEscrow live demo task 1: summarise LiteForge builder feedback";
  await send(
    "task1Create",
    escrowClient.createTask(
      agent.address,
      arbiter.address,
      ethers.keccak256(ethers.toUtf8Bytes(spec1)),
      "urn:forgeescrow:demo:task-1",
      deadline,
      reviewPeriod,
      { value: amount }
    ),
    proof
  );
  const task1Id = await escrow.taskCount();
  await send(
    "task1Proof",
    escrowAgent.submitProof(
      task1Id,
      ethers.keccak256(ethers.toUtf8Bytes("ForgeEscrow demo proof 1")),
      "urn:forgeescrow:demo:proof-1"
    ),
    proof
  );
  await send("task1Approve", escrowClient.approveTask(task1Id), proof);
  await send("task1AgentWithdraw", escrowAgent.withdraw(), proof);

  const spec2 = "ForgeEscrow live demo task 2: disputed delivery split";
  await send(
    "task2Create",
    escrowClient.createTask(
      agent.address,
      arbiter.address,
      ethers.keccak256(ethers.toUtf8Bytes(spec2)),
      "urn:forgeescrow:demo:task-2",
      deadline,
      reviewPeriod,
      { value: amount }
    ),
    proof
  );
  const task2Id = await escrow.taskCount();
  await send(
    "task2Proof",
    escrowAgent.submitProof(
      task2Id,
      ethers.keccak256(ethers.toUtf8Bytes("ForgeEscrow demo proof 2")),
      "urn:forgeescrow:demo:proof-2"
    ),
    proof
  );
  await send("task2Dispute", escrowClient.disputeTask(task2Id), proof);
  await send("task2Resolve70PercentAgent", escrowArbiter.resolveDispute(task2Id, 7000), proof);
  await send("task2AgentWithdraw", escrowAgent.withdraw(), proof);
  await send("task2ClientWithdraw", escrowClient.withdraw(), proof);

  const reputation = await escrow.getReputation(agent.address);
  proof.demo = {
    task1: { id: task1Id.toString(), amount: "0.001 zkLTC", outcome: "released to agent" },
    task2: {
      id: task2Id.toString(),
      amount: "0.001 zkLTC",
      outcome: "disputed and resolved 70% agent / 30% client",
    },
    agentReputation: {
      completedTasks: reputation.completedTasks.toString(),
      refundedTasks: reputation.refundedTasks.toString(),
      disputedTasks: reputation.disputedTasks.toString(),
      resolvedTasks: reputation.resolvedTasks.toString(),
      totalEarned: `${ethers.formatEther(reputation.totalEarned)} zkLTC`,
      totalRefunded: `${ethers.formatEther(reputation.totalRefunded)} zkLTC`,
    },
  };
  proof.balancesAfter = {
    client: `${ethers.formatEther(await provider.getBalance(client.address))} zkLTC`,
    agent: `${ethers.formatEther(await provider.getBalance(agent.address))} zkLTC`,
    arbiter: `${ethers.formatEther(await provider.getBalance(arbiter.address))} zkLTC`,
    contract: `${ethers.formatEther(await provider.getBalance(address))} zkLTC`,
  };
  proof.completedAt = new Date().toISOString();

  const out = path.join(__dirname, "../docs/live-proof.json");
  fs.writeFileSync(out, JSON.stringify(proof, null, 2) + "\n");
  console.log(JSON.stringify(proof, null, 2));
}

main().catch((error) => {
  console.error(error.shortMessage || error.message || error);
  process.exitCode = 1;
});
