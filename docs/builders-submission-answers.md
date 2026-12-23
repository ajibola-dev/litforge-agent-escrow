# LitVM Builders Program — ForgeEscrow submission answers

Prepared 2026-12-23 from the live form at https://builders.litvm.com/
("Register Your Interest", submit button: "Join the Testnet").
Submitted 2026-12-23 (Telegram @devajibola). Confirmation shown: "Application Received — Thanks — we review applications on a rolling basis. Teams will be contacted directly with next steps."

## Team / Project Name *
ForgeEscrow

## Website or GitHub (optional)
https://github.com/ajibola-dev/litforge-agent-escrow

## Contact Name *
Ajibola Malik Olaleke

## Email Address *
hello@devajibola.me

## Telegram Handle *
@devajibola

## What are you building? *
AI / Agents

## Brief project description *
ForgeEscrow is an AI-agent task escrow primitive built and deployed on LitVM LiteForge. A client locks zkLTC for a named agent against a task-spec hash; the agent submits a proof hash; settlement happens by client approval, auto-release after a review window, timeout refund if no proof arrives, or an arbiter-resolved dispute split in basis points. Every outcome writes to the agent's on-chain reputation record (completed/refunded/disputed/resolved counts and total earned), readable by any other LiteForge app.

LiteForge already has x402 facilitators for pay-per-call agent payments and wallet-reputation scoring. Multi-step agent work needs escrow against a spec, release against proof, and a dispute path — that is the gap ForgeEscrow fills, sized small and auditable.

Live proof: contract 0x6cF4D698d1d1b4282CE04f70d689354fCCd98089 (source verified on the LiteForge explorer), demo https://forgeescrow-litvm.vercel.app, 15/15 Hardhat tests, and two settled live demo tasks (one released, one disputed and resolved 70% agent / 30% client).

## Deployed on other chains?
ForgeEscrow is LiteForge-native. Related prior prototypes: AgentVault (AI-agent marketplace) on Arc Testnet.

## Anything else you'd like to share?
Demo: https://forgeescrow-litvm.vercel.app
Contract (source verified): https://explorer.testnet.liteforge.zeeve.net/address/0x6cF4D698d1d1b4282CE04f70d689354fCCd98089
Full live proof (faucet, deployment, both demo lifecycles, gas): https://github.com/ajibola-dev/litforge-agent-escrow/blob/main/docs/live-proof.json
Feedback/impact report: https://github.com/ajibola-dev/litforge-agent-escrow/blob/main/docs/feedback-report.md

Roadmap: arbiter-timeout fallback so disputed funds can never lock indefinitely, ERC-20 support alongside native zkLTC, milestone-based partial releases, a reputation read API for other LiteForge apps, and independent security review before any mainnet deployment.

Asks: technical feedback on the escrow/dispute design, ecosystem directory visibility once appropriate, and guidance on mainnet readiness expectations for agent/payment infrastructure.

Honest limits: unaudited testnet MVP; the arbiter is trusted for disputed tasks; proof is a hash commitment, not correctness verification. No mainnet, token, or incentive claims.

Builder: Ajibola Malik Olaleke — mathematician and developer (Python, TypeScript, React/Next.js, Solidity). Portfolio https://devajibola.me/ · GitHub https://github.com/ajibola-dev · X @devajibola
