# ForgeEscrow — LiteForge feedback / impact report

Filled from the live deployment run on 2026-12-23. Testnet only; zkLTC has
no monetary value. Full hashes and gas: `live-proof.json`.

## Deployment

- Contract: `0x6cF4D698d1d1b4282ce04f70d689354fCCd98089`
- Explorer: https://explorer.testnet.liteforge.zeeve.net/address/0x6cF4D698d1d1b4282ce04f70d689354fCCd98089
- Source verified: **yes** — "Pass - Verified" via the explorer's
  Blockscout-compatible `verifysourcecode` API (Solidity
  v0.8.19+commit.7dd6d404, optimizer 200 runs, paris EVM).
- Deploy tx: `0x0885045e480c8365b32c49cf41356c353dda771dcf9ee688df74b97289b9fe54`
  (block 84187895, 1,536,845 gas, fee ≈0.00001537 zkLTC)
- Deployer/client (testnet only): `0x9B95dFfD702394Df0559Bb9c37208095C0dAee01`
- Demo: https://forgeescrow-litvm.vercel.app
- Repository: https://github.com/ajibola-dev/litforge-agent-escrow

## What was tested on LiteForge

| Flow | Result |
|---|---|
| Faucet claim | 0.05 zkLTC received; tx `0x299bab4074446a15d3f450d6bae973fe905b17807149a59771c227fdbd4e2a08` |
| Fund task #1 (0.001 zkLTC) | Success, 209,755 gas |
| Submit proof | Success, 103,368 gas |
| Approve + agent withdraw | Success; agent received 0.001 zkLTC |
| Fund task #2 (0.001 zkLTC) | Success, 192,655 gas |
| Submit proof, dispute | Success |
| Arbiter resolve 70% agent / 30% client | Success, 135,097 gas |
| Agent + client withdrawals | Success; contract balance returned to 0 |
| Reputation read | 1 completed, 1 disputed, 1 resolved, 0.0017 zkLTC earned, 0.0003 zkLTC refunded |

Auto-release after review and timeout refund are covered by the local test
suite (15/15) but were not run live, because the minimum review period is
1 hour and the proof deadline used was 24 hours.

## Network / tooling feedback

- RPC: an early direct JSON-RPC call timed out, but later calls were fast
  and reliable; the full deploy + 12-transaction demo completed in about
  14 seconds of chain time. Gas price observed: 0.01 gwei.
- Faucet: smooth. Address-only claim, reCAPTCHA v3 ran automatically, no
  wallet connection or login, clear cooldown display.
- Explorer: transactions indexed within seconds. Source verification via
  the Etherscan-compatible API worked first try; method names for some
  calls initially displayed as selectors until verification completed.
- Docs: official network configuration matched reality exactly (Chain ID
  4441, Zeeve RPC/explorer/faucet, Caldera WebSocket inactive). One gap:
  no published WebSocket replacement yet, so event-driven frontends must
  poll HTTP RPC.
- Gas: deployment ≈0.000015 zkLTC and each escrow action well under
  0.000003 zkLTC at observed prices, so one faucet claim funds a full
  builder demo with room to spare.

## Bugs / issues encountered

1. None in the escrow flows. The only friction was the initial RPC
   timeout and the missing WebSocket endpoint noted above.

## Ecosystem observations

- x402 facilitators cover pay-per-call agent payments and wallet scoring
  covers reputation signals; escrow against a task spec with proof and a
  dispute path is the missing primitive ForgeEscrow adds.
- A shared agent-reputation read standard would let escrow, x402, and
  scoring apps compose instead of siloing track records.

## Metrics (real, demo only)

- Tasks created: 2 (both settled)
- Unique clients / agents / arbiters: 1 / 1 / 1 (our own test wallets)
- Total test zkLTC escrowed: 0.002

## Next steps

- Publish frontend demo and repository; submit Builders Program application.
- Arbiter-timeout fallback so disputed funds can never lock indefinitely.
- ERC-20 support, milestone releases, reputation read API.

## Requests

- Technical feedback on the escrow/dispute design.
- Ecosystem directory listing once the public demo is live.
- Guidance on mainnet readiness expectations for agent/payment infra.

## Community feedback

- 2026-12-23 04:52 WAT: ForgeEscrow intro posted in LitVM Official
  Telegram (t.me/litecoinvm) Dev Chat topic as @devajibola, asking for
  feedback on the dispute/arbiter design and a possible reputation read
  API, offering links and a public demo task on request. Note: the
  first version containing three links was auto-deleted by the group's
  anti-spam filter (new member); the no-links version survived.
  Replies: none yet at posting time — log here as they arrive.
- 2026-12-23: X launch thread from @devajibola with generated demo
  video follow-up; correction reply tagging official @LitecoinVM.
- 2026-12-23: ForgeEscrow added to devajibola.me portfolio (project 06).

- 2026-12-23: ForgeEscrow v2 deployed on LiteForge at
  0x6490B873e06419fDB04E50326AbeBa3c01223EeF (source verified,
  Pass - Verified), fixing the v1 arbiter-disappears lock with a bounded
  arbiter window (1-30 days) and 50/50 timeout fallback. Live demo:
  task A approved/released, task B dispute resolved 70/30 in-window,
  task C disputed with 1-day window left unresolved to demonstrate the
  timeout after 2026-12-24T04:11:25Z. Frontend
  redeployed to v2 (Vercel dpl_7Sxh8Y4HuFgQP5VoZAE6xAa8c7YQ READY);
  v1 contract remains live as archive. Full tx list in
  docs/live-proof.json (v2 section).
- 2026-12-24: Task C timeout settlement completed live. After
  arbiterDeadline 1798085485 (2026-12-24T04:11:25Z) passed with the
  dispute still unresolved, `resolveDisputeByTimeout(3)` settled it
  50/50 — tx
  0xa4a0de49c935ca66769189d22a90446452a064f9d1a6c3d80998d0a2da5614ca
  (block 84553157, 117,489 gas). Client withdrew 0.0005 zkLTC (tx
  0x2496ba5eca0d2012591c2804c70aa2593fe587cc83a07cd91a5136401835c5bb,
  block 84553165) and agent withdrew 0.0005 zkLTC (tx
  0x4faa183d406dca8cf9cd291bb15a77cd2689bd46bacc986a321b317e11fab543,
  block 84553173). Verified after: task state ResolvedByTimeout,
  agent reputation 1 completed / 2 disputed / 1 resolved /
  1 timeout-resolved, 0.0022 zkLTC earned, 0.0008 zkLTC refunded,
  pending withdrawals 0, contract balance 0. All three v2 demo paths
  (approve, arbiter resolve, arbiter timeout) are now proven live.
