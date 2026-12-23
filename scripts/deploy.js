const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) {
    throw new Error(
      "No deployer account. Set PRIVATE_KEY in the environment for a fresh testnet-only wallet."
    );
  }

  const network = await hre.ethers.provider.getNetwork();
  console.log(`Network: ${hre.network.name} (chainId ${network.chainId})`);
  console.log(`Deployer: ${deployer.address}`);

  if (hre.network.name === "liteforge" && network.chainId !== 4441n) {
    throw new Error(`Refusing to deploy: expected LiteForge chainId 4441, got ${network.chainId}`);
  }

  const Escrow = await hre.ethers.getContractFactory("LiteForgeAgentEscrow");
  const escrow = await Escrow.deploy();
  await escrow.waitForDeployment();

  const address = await escrow.getAddress();
  console.log(`LiteForgeAgentEscrow deployed to: ${address}`);
  if (hre.network.name === "liteforge") {
    console.log(`Explorer: https://explorer.testnet.liteforge.zeeve.net/address/${address}`);
    console.log("Next: paste the address into frontend/config.js, then verify source on the explorer.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
