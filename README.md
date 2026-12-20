# Privict

A prediction market on Starknet. Bet YES or NO on real events, bet privately against friends, or pitch the next market.

Privict runs on **Starknet Sepolia, a test network**. The contracts have not been audited. Do not use them with real money.

## What it does

**Public markets.** Everyone's stakes go into one pool per question. Winners split the pool, minus a 2% fee. On pitched markets, half of the fee goes to the person who pitched it. The fee never takes more than the losing side staked. If everyone picks the right side, they get their stakes back. If everyone is wrong, Privict keeps the pool.

**Group bets.** Start a bet, send the link, and everyone stakes the same amount. Picks are stored as hashes until betting closes. A judge who isn't betting enters the result. If two thirds of the group dispute it, everyone is refunded.

**Pitch a Bet.** Anyone can pitch a question. With enough votes an AI that searches the web reviews it: clear questions are listed, bad ones are rejected with a reason, and unclear ones go to the admin. If the same question is on Polymarket, its result posts automatically.

## Results and disputes

1. A result is posted after betting closes.
2. Anyone with a stake has 24 hours to dispute it with a 5 STRK deposit.
3. A separate arbiter account decides. If the result changes, the deposit is returned. If not, it goes to the winners.

Pitched markets without a Polymarket match work differently. Anyone except the arbiter can post the result with a 5 STRK deposit. If it stands, they get the deposit back and a quarter of the fee. If someone disputes it, whoever was wrong loses their deposit to whoever was right. The app shows when the person who pitched a market has bet on it.
4. Stakes are returned if a market is called off, or if no result or ruling arrives in time.

## Privacy today

Bets and wallet addresses on public markets are **visible on Starknet**. Group picks are hidden until they are opened. Hiding who placed a public bet, using STRK20, is planned and not built.

## How it fits together

| Folder | What it holds |
|---|---|
| `docs/` | The app. Plain HTML and JavaScript, served by Vercel |
| `contracts/` | The Cairo contracts and their tests |
| `chain/` | The updater, compiled contracts and the full product test |

The **updater** runs every 5 minutes on a free Render web service. It deploys the contracts the first time, then lists questions, stops betting when an answer is known, posts results and settles markets. It keeps no files: questions, categories and results all live on Starknet.

Question ideas, guide odds and results come from Polymarket. Privict is not affiliated with Polymarket. Check their terms before any paid or real-money use. Bets on people being killed or hurt, or on their bodies, sex lives or private medical matters, are never listed.

## Running it

1. In Render, choose **New > Blueprint** and pick this repository. Enter your wallet's public address as `ADMIN_ADDRESS`. Render creates `PRIVICT_SECRET` itself. Keep a copy and never change it.
2. Open the service's web address. It shows an address to fund with test STRK from [faucet.starknet.io](https://faucet.starknet.io). A few minutes after funding, it shows the contract addresses. Save them in `docs/chain.json`.
3. In an uptime monitor such as UptimeRobot, add an HTTP check on the same address every 5 minutes. Without it, Render puts the free service to sleep and markets stop updating.
4. Import the repository in Vercel. `vercel.json` already holds the settings.
5. Open the site with your wallet, go to the **Admin page** from the wallet menu, and tap **Accept**.

## Who controls what

| Role | Can | Can't |
|---|---|---|
| **Admin** (your wallet) | Approve pitches, call off markets, collect fees, choose the arbiter, invite a new admin | Take stakes, or rule on a result it posted |
| **Updater** (automatic) | List markets, post results, call off markets | Take fees, or change any role |
| **Arbiter** (you at first) | Rule on disputed results | Post results on pitched markets |

A new admin has to accept before anything changes, so a mistyped address can't take control. If the admin wallet is lost, nobody can replace it.

To test a change, see `.github/workflows/product.yml`. It deploys everything to a local Starknet and uses the app in a browser.

## AI check on pitches

When a pitch reaches its votes, the updater asks an AI that searches the web whether the answer is already known, the source fits, the wording is clear and the market is new. It asks twice, and a third time if the answers differ. Two have to agree before a pitch is listed or rejected. Anything else, or anything on a sensitive subject, goes to the admin. Each reason is saved on Starknet.

The admin can turn the AI off, change how many votes a pitch needs, and call off any open market, all on the Admin page. The AI never posts results or rules on disputes.

To turn it on for free, add two keys on Render: `GEMINI_API_KEY` (Google AI Studio) and `TAVILY_API_KEY` (web search). Neither needs a card. Or use one paid key: `ANTHROPIC_API_KEY` (Claude), or `GEMINI_API_KEY` alone with billing turned on. Keep keys on Render only. It runs at most 20 checks a day. `AI_MODEL` is optional and picks another model.

## Result alerts

Bettors see an alert in the app when a result is posted on one of their bets. To also post alerts to a Telegram channel, add `TELEGRAM_TOKEN` (the bot's token) and `TELEGRAM_CHAT` (like `@yourchannel`) on Render, make the bot an admin of the channel, and add `"telegram": "https://t.me/yourchannel"` to `docs/chain.json`.
