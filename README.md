# Privict

A prediction market for Starknet with three parts: public YES/NO markets, group bets with friends, and Pitch a Bet, where popular ideas become markets.

Built by Charliebrown.

## Status

| Part | State |
|---|---|
| App interface (`docs/`) | Working points demo. Nothing is on-chain. |
| Market data (`scripts/`) | Questions, odds and results from Polymarket, every 3 hours |
| Public market contract (`contracts/`) | First version with tests. Not audited or deployed. |
| Group bets and Pitch a Bet contracts | Not started |
| Privacy through STRK20 | Not started. **Bettor addresses are public in the current contract.** |

Do not use this with real money.

## How a public market works

1. The owner creates a market with a question, a result source and a closing time.
2. People stake 1x, 2x or 10x a fixed unit on YES or NO.
3. After closing, the resolver proposes the result.
4. Anyone with a stake has 24 hours to dispute it by paying a deposit. A separate arbiter then decides. If the result changes, the deposit is returned. If not, it goes to the winners.
5. Winners split the whole pool, minus the fee. The contract limits the fee to 5%.

Everyone is refunded if the market is cancelled, if nobody took one side, if no result is proposed before the deadline, or if the arbiter does not rule within 7 days.

## Market data

The Markets workflow reads Polymarket's public API and saves YES/NO questions to `docs/markets.json`. Categories are sport, crypto, politics, world (conflict and public health), entertainment, tech, crime and gossip. It never lists bets on people being killed or hurt, or on their bodies, sex lives or private medical matters. Pool sizes in the demo are samples: only the questions, opening odds and results are real.

Privict is not affiliated with Polymarket. Check their terms before using this data in a paid or real-money product.

## Run the tests

Every push to `main` builds the contract and runs the tests. See the Actions tab.

With Scarb and Starknet Foundry installed (versions in `.tool-versions`):

```
cd contracts
snforge test
```

## Put the demo online

In the repository: Settings > Pages > Deploy from a branch > `main` and `/docs`.
