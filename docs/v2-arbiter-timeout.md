# ForgeEscrow v2 — arbiter-timeout fallback (NOT DEPLOYED)

Status: local preview only, built 2026-12-23. v1
(`0x6cF4D698d1d1b4282CE04f70d689354fCCd98089`) remains the live contract;
the frontend still points at v1. Nothing in this document is live yet.

## Problem

In v1, `Disputed` is the only non-terminal state whose exit requires a
specific third party. If the named arbiter disappears, disputed funds
lock forever — no admin, no upgrade path, no recovery.

## Design

- `createTask` gains an `arbiterWindow` parameter (seconds), agreed
  before funding and visible to the agent before it submits proof.
  Bounds: **1 day minimum, 30 days maximum**; 7 days recommended for a
  human arbiter. A per-task parameter (not a fixed constant) because
  task value and arbiter type vary — an automated arbiter can credibly
  commit to 1 day, a busy human needs longer. The floor exists for
  anti-gaming (below); the cap bounds idle disputed funds.
- `disputeTask` records `disputedAt` and
  `arbiterDeadline = disputedAt + arbiterWindow`.
- `resolveDispute` is unchanged inside the window
  (`block.timestamp <= arbiterDeadline`, basis-points split, remainder
  to client). After the deadline it reverts `ArbiterWindowExpired` —
  a late arbiter cannot override the fallback.
- New `resolveDisputeByTimeout(taskId)`: after the deadline, **either
  party** (client or agent; not the arbiter, not strangers) settles at
  a fixed **50/50 split** via the same pull-payment credits. New
  terminal state `ResolvedByTimeout`, new event
  `DisputeTimeoutResolved`.
- Reputation: `disputedTasks` increments at dispute (as v1);
  `timeoutResolvedTasks` is a new, separate counter. A timeout does
  **not** increment `resolvedTasks` (arbiter decisions only),
  `completedTasks`, or `refundedTasks`. `totalEarned`/`totalRefunded`
  include the actual halves, so amounts always reconcile.
- Dust: agent gets `amount / 2` (floor), client gets the rest — at
  most 1 wei of rounding, to the client, matching v1's remainder
  convention. A 1-wei task therefore settles 0/1.
- All v1 invariants preserved: three distinct parties, pull payments,
  reentrancy-guarded `withdraw()`, terminal states never transition,
  contract balance = unsettled escrow + pending withdrawals.

## Why 50/50 (and not refund or release)

Neither claim was proven — the arbiter never ruled — so neither side
should win by default:

- **Full client refund** rewards disputing good work and stalling:
  dispute, wait out the arbiter, recover 100%. The dispute button
  becomes a free clawback.
- **Full agent release** rewards submitting junk: get disputed, stall,
  keep 100%. The review window becomes meaningless.
- **50/50** caps the gain from stalling at half, symmetrically, for
  both sides. It is the unique split that gives neither party a
  dominant stall strategy regardless of who is in the right.

## Gaming analysis

Residual attack: a client who expects the arbiter to award the agent
more than 50% gains if the arbiter misses the window (client claws
back 50% instead of less). Symmetric attack for an agent expecting
less than 50%. Mitigations, in order of strength:

1. The 1-day minimum window prevents setting a window a human arbiter
   predictably misses; 7 days is the recommended default.
2. The window is a creation-time term: the agent sees it (and the
   arbiter's identity) before submitting proof and can refuse the task.
3. Choose a responsive arbiter; their silence is now costly to both
   sides, which aligns selection incentives.
4. `disputedTasks` + `timeoutResolvedTasks` make repeat timeout
   patterns visible in reputation.
5. Future hardening (not in v2): arbiter bond/staking, a dispute fee
   that compensates the non-stalling side, or escalating to a backup
   arbiter before the 50/50 fallback.

## Migration v1 → v2

- v2 is a **new contract** (`contracts/LiteForgeAgentEscrowV2.sol`);
  v1 source, deployment, and frontend config are untouched. There is
  no state migration: v1 tasks settle on v1 (its reputation history
  stays readable there), new tasks would be created on v2 after a
  deliberate deploy decision.
- ABI changes: `createTask` gains `arbiterWindow`; `Task` gains
  `arbiterWindow`, `disputedAt`, `arbiterDeadline`; `AgentReputation`
  gains `timeoutResolvedTasks`; `TaskDisputed` gains `arbiterDeadline`;
  new function/event/errors as above. Frontend and scripts need the
  new ABI + a window picker before any v2 deployment is pointed at.
- Deploy checklist when approved: fresh deploy, source verification,
  demo lifecycle incl. one real timeout settlement, update
  `frontend/config.js`, README live section, and `docs/live-proof.json`.

## Verification

- `test/LiteForgeAgentEscrowV2.test.js`: all 15 v1 tests adapted plus
  9 new (window recording, bounds, fallback before/after, trigger
  authorization, arbiter at/after deadline, reputation distinction,
  dust/1-wei, double-settlement, non-disputed rejection).
- Full suite: 39 passing (15 v1 + 24 v2). Deployed bytecode: v1
  6,738 bytes, v2 7,756 bytes (Solidity 0.8.19, paris, optimizer 200).
