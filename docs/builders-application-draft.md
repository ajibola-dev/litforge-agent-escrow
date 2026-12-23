# LitVM Builders Program — application draft

> Draft updated with live LiteForge proof, public demo, and public repository
> on 2026-12-23. Ready for final review before submission.

## Project

**ForgeEscrow** — AI-agent task escrow with proof submission, arbiter-resolved
disputes, and on-chain agent reputation, built for LitVM LiteForge.

## One-liner

Lock zkLTC for an agent task, release it against submitted proof — or let a
named arbiter split it — and build a portable on-chain track record for agents.

## What we built

- `LiteForgeAgentEscrow` contract (Solidity 0.8.19): fund a task for a named
  agent with a spec hash, proof deadline, review window, and independent arbiter.
- Agent submits a proof hash/URI; client approves, disputes during review, or
  the escrow auto-releases to the agent after the review window.
- Timeout refund if no proof arrives; dispute resolution by basis-points split.
- Pull-payment withdrawals (reentrancy-guarded) so a rejecting recipient can
  never block settlement.
- Per-agent reputation: completed / refunded / disputed / resolved counts and
  total zkLTC earned/refunded, readable by any other LiteForge app.
- Static frontend: wallet connect, add/switch to chain 4441, task ledger with
  role-aware actions, reputation lookup, honest empty/error states.
- 15 Hardhat tests covering happy path, auto-release, timeout refund, dispute
  splits (including 0% and 100%), unauthorized callers, invalid inputs,
  double-settlement prevention, and reputation accounting.

## Why LitVM / why now

LiteForge already has x402 facilitators for pay-per-call agent payments and
wallet-reputation scoring. Multi-step agent work needs something else: escrow
against a task spec, release against proof, and a dispute path. ForgeEscrow is
that missing primitive, sized to be auditable and ready to port when mainnet
details are published. It fits the Builders Program's AI agents + payments tracks.

## Live proof (LiteForge, 2026-12-23)

- Contract address: `0x6cF4D698d1d1b4282CE04f70d689354fCCd98089`
- Explorer (verified source): https://explorer.testnet.liteforge.zeeve.net/address/0x6cF4D698d1d1b4282CE04f70d689354fCCd98089 (source verified: Pass - Verified)
- Demo URL: https://forgeescrow-litvm.vercel.app
- Repository: https://github.com/ajibola-dev/litforge-agent-escrow
- Example lifecycle txs:
  - Fund task: https://explorer.testnet.liteforge.zeeve.net/tx/0x7403faea0bfe1871803bc20d1319cd325b72ff1fd89591bf8f8ed7875161704b
  - Submit proof: https://explorer.testnet.liteforge.zeeve.net/tx/0xac8c577767ea6fc3738cc11551e2aa0e78676d901881d02cdf98c20f778875f6
  - Approve/release: https://explorer.testnet.liteforge.zeeve.net/tx/0xd77b5988c25e3ed9e0dacd58df75d48936cbb1b32b4556e884399b9db6a2d8f8
  - Withdraw: https://explorer.testnet.liteforge.zeeve.net/tx/0x99937a9745322a8429c26d93e09bda9deadccf3b14c7db7fde7c45d921fcefc0
  - Dispute + resolve: https://explorer.testnet.liteforge.zeeve.net/tx/0xdad4cd7ae8d53dcc565cb983c899d51f5ca29fb64decec8bdd55508a3a1ca59d / https://explorer.testnet.liteforge.zeeve.net/tx/0xad50dcf9dd787e57124fd3d1277804706d7690c03bcd8b2565e1ee2db144cd8a

## Team

- Ajibola Malik Olaleke — mathematician and developer (Python, TypeScript,
  React/Next.js, Solidity). Prior agent-marketplace and payments prototypes:
  AgentVault (AI-agent marketplace, Arc Testnet), Drip (USDC payment links),
  Intelliwork (AI-judged work marketplace), Vickrey Auction (sealed-bid).
- GitHub: https://github.com/ajibola-dev · Portfolio: https://devajibola.me/
- Contact: hello@devajibola.me · X: @devajibola

## Roadmap

1. Run public demo tasks and collect builder feedback. (Contract deployed and source-verified, demo and repository published 2026-12-23; two demo tasks settled.)
2. Arbiter-timeout fallback so disputed funds can never lock indefinitely.
3. ERC-20 support (e.g. stablecoins) alongside native zkLTC.
4. Milestone-based partial releases for longer agent tasks.
5. Reputation read API / subgraph so other LiteForge apps can gate on agent history.
6. Independent security review before any mainnet deployment.

## Asks of the program

- Technical feedback on the escrow/dispute design and LiteForge integration.
- Visibility in the testnet ecosystem directory once deployed and verified.
- Guidance on mainnet readiness expectations for agent/payment infrastructure.

## Honest limits

Unaudited testnet MVP. The arbiter is trusted for disputed tasks; proof is a
hash commitment, not correctness verification. No mainnet, token, or incentive
claims are made.
