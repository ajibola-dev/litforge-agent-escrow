require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-chai-matchers");

const privateKey = process.env.PRIVATE_KEY;

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.19",
    settings: {
      // solc 0.8.19 predates the "shanghai" target name; paris bytecode
      // (no PUSH0) runs safely on LiteForge's Shanghai EVM.
      evmVersion: "paris",
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    liteforge: {
      url: process.env.LITEFORGE_RPC_URL || "https://rpc.testnet.liteforge.zeeve.net/",
      chainId: 4441,
      // Environment only. Never commit a key or put one in frontend/config.js.
      accounts: privateKey ? [privateKey] : [],
    },
  },
};
