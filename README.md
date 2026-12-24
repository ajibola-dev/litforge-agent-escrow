# ForgeEscrow — AI-agent task escrow on LitVM LiteForge

**Lock zkLTC. Ship proof. Release on evidence.**

A testnet-only MVP for the [LitVM Builders Program](https://builders.litvm.com/):
a client funds a task for a named AI agent in zkLTC, the agent submits a proof
hash, and settlement happens by client approval, auto-release after a review
window, timeout refund, or arbiter-resolved dispute split. Every outcome writes
to the agent's on-chain reputation record.

> ⚠️ **Unaudited testnet software.** LiteForge zkLTC has no monetary value.
> Use a fresh wallet with no real funds. Do not deploy this to any mainnet
> or custody real assets with it without an independent audit.

## Network (verified against official LitVM docs, 2026-12-23)

| Parameter | Value |
|---|---|
| Network | LitVM LiteForge (testnet) |
| Chain ID | `4441` |
| Gas token | `zkLTC` |
| RPC (HTTP) | `https://rpc.testnet.liteforge.zeeve.net/` |
| Explorer | `https://explorer.testnet.liteforge.zeeve.net` |
| Faucet | `https://faucet.testnet.liteforge.zeeve.net/` (0.05 zkLTC / wallet / 24h) |

The old Caldera WebSocket endpoint is inactive; use the HTTP RPC. Mainnet
connection details have not been published by LitVM — nothing here assumes them.


## Live on LiteForge (2026-12-23; v2 timeout settled 2026-12-24)

- **v2 contract (current):** [`0x6490B873e06419fDB04E50326AbeBa3c01223EeF`](https://explorer.testnet.liteforge.zeeve.net/address/0x6490B873e06419fDB04E50326AbeBa3c01223EeF) — **source verified** (Pass - Verified). Deployment tx [0xdf4ff41545f0a1a10321b769f53bddb7a89e827cb21296658b99d983d70d05e9](https://explorer.testnet.liteforge.zeeve.net/tx/0xdf4ff41545f0a1a10321b769f53bddb7a89e827cb21296658b99d983d70d05e9) (block 84205806, 1757712 gas). Frontend points at v2.
- v2 demo: Task A approved/released/withdrawn; Task B disputed and arbiter-resolved 70/30 in-window, both withdrew; Task C disputed with a 1-day arbiter window that expired unresolved at arbiterDeadline 1798085485 (2026-12-24T04:11:25Z), then settled live 50/50 by `resolveDisputeByTimeout(3)` on 2026-12-24 — tx [0xa4a0de49c935ca66769189d22a90446452a064f9d1a6c3d80998d0a2da5614ca](https://explorer.testnet.liteforge.zeeve.net/tx/0xa4a0de49c935ca66769189d22a90446452a064f9d1a6c3d80998d0a2da5614ca) (block 84553157, 117489 gas), client withdrew 0.0005 zkLTC ([0x2496ba5eca0d2012591c2804c70aa2593fe587cc83a07cd91a5136401835c5bb](https://explorer.testnet.liteforge.zeeve.net/tx/0x2496ba5eca0d2012591c2804c70aa2593fe587cc83a07cd91a5136401835c5bb)) and agent withdrew 0.0005 zkLTC ([0x4faa183d406dca8cf9cd291bb15a77cd2689bd46bacc986a321b317e11fab543](https://explorer.testnet.liteforge.zeeve.net/tx/0x4faa183d406dca8cf9cd291bb15a77cd2689bd46bacc986a321b317e11fab543)). Final v2 agent reputation: 1 completed, 2 disputed, 1 resolved, 1 timeout-resolved, 0.0022 zkLTC earned, 0.0008 zkLTC refunded; contract balance back to 0.
- **v1 contract (archived, still live):** [`0x6cF4D698d1d1b4282CE04f70d689354fCCd98089`](https://explorer.testnet.liteforge.zeeve.net/address/0x6cF4D698d1d1b4282CE04f70d689354fCCd98089) — **source verified** on the LiteForge explorer.
- Deployment tx: [0x0885045e480c8365b32c49cf41356c353dda771dcf9ee688df74b97289b9fe54](https://explorer.testnet.liteforge.zeeve.net/tx/0x0885045e480c8365b32c49cf41356c353dda771dcf9ee688df74b97289b9fe54) (block 84187895, 1536845 gas).
- Demo proof: Task #1 (0.001 zkLTC) funded → proof → approved → agent withdrew. Task #2 (0.001 zkLTC) funded → proof → disputed → arbiter resolved 70% agent / 30% client → both withdrew. Agent reputation after: 1 completed, 1 disputed, 1 resolved, 0.0017 zkLTC earned.
- Live demo: https://forgeescrow-litvm.vercel.app
- Repository: https://github.com/ajibola-dev/litforge-agent-escrow
- Full transaction list: [`docs/live-proof.json`](docs/live-proof.json). Frontend `config.js` already points at the live contract.
- Reproduce the live demo with fresh test wallets: `FORGE_KEYSTORE_DIR=/path/to/private-keystores node scripts/live-demo.js` (deploys a new contract; never reuse a funded mainnet key).

## Architecture

```
contracts/LiteForgeAgentEscrow.sol   Escrow + reputation (Solidity 0.8.19)
scripts/deploy.js                    Deploy (LiteForge chain-id guard)
scripts/demo.js                      Local end-to-end smoke demo
test/LiteForgeAgentEscrow.test.js    Hardhat test suite
frontend/                            Static UI (config.js, index.html, styles.css, app.js)
docs/builders-application-draft.md   Builders Program application draft
docs/feedback-report-template.md     Impact/feedback report template
```

**Settlement model — pull payments.** Terminal transitions credit
`pendingWithdrawals[payee]`; each party calls `withdraw()` independently.
A recipient that rejects native transfers therefore cannot block settlement
of the other party's share, and `withdraw()` is reentrancy-guarded with
checks-effects-interactions.

**Compiler.** Pinned to Solidity `0.8.19` with `paris` EVM bytecode (no
PUSH0), which runs safely on LiteForge's Shanghai EVM and matches the
version LitVM's developer guides pin.

## State machine

```
                 submitProof (agent, ≤ deadline)
  Funded ───────────────────────────────────▶ ProofSubmitted
    │                                              │  │  │
    │ refundAfterDeadline                          │  │  └─ claimAfterReview (agent,
    │ (client, > deadline, no proof)               │  │     ≥ reviewEndsAt) ──▶ Released
    ▼                                              │  └──── disputeTask (client,
  Refunded                                         │        < reviewEndsAt) ──▶ Disputed
                                                   │                              │
                                                   └─ approveTask (client)        │ resolveDispute
                                                      ──▶ Released                │ (arbiter, bps split)
                                                                                  ▼
                                                                               Resolved
```

Terminal states (`Released`, `Refunded`, `Resolved`) can never transition
again — double settlement is impossible by construction and covered by tests.

### Rules worth knowing

- Client, agent, and arbiter must be three distinct non-zero addresses.
- Proof must arrive by `deadline` (max 180 days out); review window is
  1 hour – 30 days, starting when proof is submitted.
- Disputes are only possible *during* the review window; after it ends the
  agent can claim, so a client cannot front-run auto-release with a late dispute.
- Dispute split is in basis points to the agent (`0` = full refund,
  `10_000` = full payment). Integer-division remainder goes to the client,
  so credited amounts always sum to the escrowed amount.
- Metadata/proof are stored as `bytes32` hash + optional URI (≤ 512 chars).
  The hash binds the off-chain spec/proof; keep the originals.
- Reputation per agent: `completedTasks`, `refundedTasks`, `disputedTasks`,
  `resolvedTasks`, `totalEarned`, `totalRefunded`. A dispute resolved at
  100% counts as completed; at 0% as refunded; partial splits count only
  as resolved, with amounts split across earned/refunded.

## Trust assumptions & security limits

- **The arbiter is trusted.** For disputed tasks the arbiter can award
  anywhere from 0% to 100% to the agent. Choose an arbiter both sides accept
  *before* funding; the contract cannot judge proof quality.
- **Proof is a hash, not verification.** The contract records *that* proof was
  submitted and *what* it hashes to. Judging correctness is the client's job
  during review (or the arbiter's in a dispute). There is no ZK/TEE attestation.
- **No admin, no upgrade path, no pause.** Nobody — including the deployer —
  can move escrowed funds outside the state machine. The flip side: bugs are
  permanent for a deployed instance; deploy a fresh contract to fix.
- **Stuck-fund paths.** Every non-terminal state has an exit that does not
  require the counterparty's cooperation, except `Disputed`, which requires
  the arbiter. If the arbiter disappears, disputed funds stay locked. This is
  the MVP's sharpest edge in v1; **v2 fixes it** with a bounded arbiter
  window and a 50/50 timeout fallback (see v2 section below).
- Native zkLTC only; no ERC-20 support, no fees, no partial proof milestones.
- Timestamps use `block.timestamp` — fine at day/hour granularity.

## v2 — arbiter-timeout fallback (DEPLOYED 2026-12-23)

`contracts/LiteForgeAgentEscrowV2.sol` fixes v1's sharpest edge: disputed
funds locking forever if the arbiter disappears. Tasks agree an arbiter
response window at creation (1–30 days, 7 recommended); if the arbiter
has not resolved by `arbiterDeadline`, either party can trigger a fixed
50/50 pull-payment fallback (`resolveDisputeByTimeout`), recorded
distinctly in reputation as `timeoutResolvedTasks`. Design rationale,
gaming analysis, and the v1→v2 migration note:
[`docs/v2-arbiter-timeout.md`](docs/v2-arbiter-timeout.md).

**v2 is live** at `0x6490B873e06419fDB04E50326AbeBa3c01223EeF` and the frontend
points at it; v1 remains live as an archive. Tests:
`test/LiteForgeAgentEscrowV2.test.js` (24 tests; full suite 39 passing).

## Local setup

```bash
npm install
npm test            # Hardhat suite (39 tests: 15 v1 + 24 v2)
npm run compile
npm run demo:local  # deploy + fund + proof + approve + withdraw on local Hardhat
npm run preview     # static frontend at http://localhost:4173
```

The frontend shows an honest "not deployed yet" state until
`frontend/config.js` contains a contract address. It reads chain state via
the public LiteForge RPC and uses a pinned ethers v6 CDN build; write actions
require a browser wallet (MetaMask/Rabby) switched to chain 4441 — the UI can
add the network for you.

## Future deployment to LiteForge (not yet done)

1. Create a **fresh testnet-only wallet**; never reuse a wallet holding real funds.
2. Claim test zkLTC from the [faucet](https://faucet.testnet.liteforge.zeeve.net/)
   (0.05 zkLTC per wallet per 24 hours; paste the public address only).
3. Export the key in your shell only — never commit it:
   `export PRIVATE_KEY=0x…`
4. Deploy: `npm run deploy:liteforge`
   (the script refuses to run if the RPC reports a chain ID other than 4441).
5. Paste the printed address into `frontend/config.js` (`contractAddress`).
6. Verify source on the [LiteForge explorer](https://explorer.testnet.liteforge.zeeve.net):
   open the contract address → *Verify & Publish* → Solidity (single file),
   compiler `v0.8.19`, EVM `paris`, optimizer on (200 runs), paste
   `contracts/LiteForgeAgentEscrow.sol`. No constructor arguments.
7. Run one full task lifecycle from the frontend (fund → proof → approve →
   withdraw) plus one dispute, and record tx hashes in
   `docs/feedback-report-template.md`.
8. Submit the Builders Program application using
   `docs/builders-application-draft.md`, replacing every `{{placeholder}}`
   with real links/hashes.

Optional smoke demo against the deployed contract (creates a small real
testnet task; needs `AGENT_ADDRESS` and `ARBITER_ADDRESS` distinct from you):

```bash
ESCROW_ADDRESS=0x… AGENT_ADDRESS=0x… ARBITER_ADDRESS=0x… \
  npx hardhat run scripts/demo.js --network liteforge
```

## Builders Program positioning

LitVM's Builders Program explicitly recruits **AI apps/agents** and
**payments** teams, and rewards deploying + feedback + an impact report.
LiteForge already has x402 payment facilitators (pay-per-API-call) and wallet
reputation scoring; what it does not have is **escrow for multi-step agent
work** — lock funds against a task spec, release against proof, resolve
disagreements with a named arbiter, and accumulate a portable agent track
record. That is the gap ForgeEscrow fills, and it is deliberately small,
auditable, and mainnet-portable when LitVM publishes mainnet details.

No snapshot, airdrop, or grant is assumed or promised anywhere in this repo;
program incentives are whatever LitVM officially announces.
