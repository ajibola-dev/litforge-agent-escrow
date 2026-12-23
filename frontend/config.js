// ─────────────────────────────────────────────────────────────────────────
// ForgeEscrow frontend configuration
//
// CONTRACT_ADDRESS: paste the deployed LiteForgeAgentEscrow address here
// after deployment. Until then the UI honestly shows "not deployed yet"
// and disables all write actions. Never put a private key in this file.
// ─────────────────────────────────────────────────────────────────────────
window.FORGE_ESCROW_CONFIG = {
  contractAddress: "0x6490B873e06419fDB04E50326AbeBa3c01223EeF", // v2 deployed 2026-12-23 on LiteForge; v1 0x6cF4D698d1d1b4282CE04f70d689354fCCd98089 archived
  chainId: 4441,
  chainIdHex: "0x1159",
  chainName: "LitVM LiteForge",
  rpcUrl: "https://rpc.testnet.liteforge.zeeve.net/",
  explorerUrl: "https://explorer.testnet.liteforge.zeeve.net",
  faucetUrl: "https://faucet.testnet.liteforge.zeeve.net/",
  currencySymbol: "zkLTC",
};
