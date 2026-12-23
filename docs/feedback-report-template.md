# ForgeEscrow — LiteForge feedback / impact report

> Template. Fill with real deployment facts and observed behaviour only.
> Delete guidance notes before submitting.

## Deployment

- Contract address: `{{contract_address}}`
- Deploy tx: `{{tx_deploy}}`
- Explorer link (source verified? yes/no): `{{explorer_contract_url}}`
- Demo URL: `{{demo_url}}`
- Repository: `{{repo_url}}`
- Deployer wallet (testnet only): `{{deployer_address}}`

## What was tested on LiteForge

| Flow | Tx hash | Result / notes |
|---|---|---|
| Faucet claim | `{{tx_faucet}}` | amount received, wait time |
| Fund task | `{{tx_create}}` | gas used |
| Submit proof | `{{tx_proof}}` | |
| Approve + release | `{{tx_approve}}` | |
| Agent withdraw | `{{tx_withdraw}}` | |
| Auto-release after review | `{{tx_claim}}` | review window used |
| Timeout refund | `{{tx_refund}}` | |
| Dispute | `{{tx_dispute}}` | |
| Arbiter resolve (split %) | `{{tx_resolve}}` | |
| Reputation read | — | values observed |

## Network / tooling feedback

- RPC reliability & latency observations: `{{rpc_notes}}`
- Faucet experience (rate limit, reCAPTCHA, VPN issues): `{{faucet_notes}}`
- Explorer indexing speed & contract verification experience: `{{explorer_notes}}`
- Wallet network-add flow (MetaMask/Rabby): `{{wallet_notes}}`
- Docs gaps or inaccuracies found: `{{docs_notes}}`
- Gas costs vs expectations: `{{gas_notes}}`

## Bugs / issues encountered

1. `{{issue_1}}` — severity, repro steps, workaround.
2. `{{issue_2}}`

## Ecosystem observations

- What other LiteForge apps we interoperated with or want to: `{{interop_notes}}`
- Gaps in agent/payments infrastructure we noticed: `{{gap_notes}}`

## Metrics (only if real)

- Tasks created: `{{metric_tasks}}`
- Unique clients / agents: `{{metric_users}}`
- Total test zkLTC escrowed: `{{metric_volume}}`

## Next steps

- `{{next_step_1}}`
- `{{next_step_2}}`

## Requests

- `{{request_1}}` (e.g. directory listing, technical review, mainnet guidance)
