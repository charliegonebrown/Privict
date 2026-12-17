# Privict

A prediction market on Starknet. Bet YES or NO on real events, bet privately against friends, or pitch the next market.

Privict runs on **Starknet Sepolia, a test network**. The contracts have not been audited. Do not use them with real money.

## What it does

**Public markets.** Everyone's stakes go into one pool per question. Winners split the pool, minus a 2% fee. If nobody takes the other side, stakes are returned.

**Group bets.** Start a bet, send the link, and everyone stakes the same amount. Picks are stored as hashes until betting closes. A judge who isn't betting enters the result. If two thirds of the group dispute it, everyone is refunded.

**Pitch a Bet.** Anyone can pitch a question. At 10 votes it is reviewed and can become a public market.

## Results and disputes

1. A result is posted after betting closes.
2. Anyone with a stake has 24 hours to dispute it with a 5 STRK deposit.
3. A separate arbiter account decides. If the result changes, the deposit is returned. If not, it goes to the winners.
4. Stakes are returned if a market is called off, or if no result or ruling arrives in time.

## Privacy today

Bets and wallet addresses on public markets are **visible on Starknet**. Group picks are hidden until they are opened. Hiding who placed a public bet, using STRK20, is planned and not built.

## How it fits together

| Folder | What it holds |
|---|---|
| `docs/` | The app. Plain HTML and JavaScript, served by Vercel |
| `contracts/` | The Cairo contracts and their tests |
| `chain/` | Deployment, the market keeper, admin actions and the full product test |
| `scripts/` | Reads questions and results from Polymarket's public API |

The **Markets** workflow runs about every 3 hours. It reads new questions, lists them on Starknet, posts results and completes settled markets.

Question ideas, guide odds and results come from Polymarket. Privict is not affiliated with Polymarket. Check their terms before any paid or real-money use. Bets on people being killed or hurt, or on their bodies, sex lives or private medical matters, are never listed.

## Running it

1. Add a repository secret named `PRIVICT_SECRET`: at least 24 random characters. The project's own accounts are made from it.
2. Run **Actions > Deploy**. It shows an address to fund with test STRK from [faucet.starknet.io](https://faucet.starknet.io).
3. Run **Deploy** again.
4. Import the repository in Vercel. `vercel.json` already holds the settings.

**Actions > Admin** approves pitches, posts results for pitched markets, rules on disputes and calls off markets.

To test a change, see `.github/workflows/product.yml`. It deploys everything to a local Starknet and uses the app in a browser.
