# Privict

A prediction market on Starknet. Bet YES or NO on real events, bet against friends, or pitch the next market.

Live at [privict.vercel.app](https://privict.vercel.app). It runs on **Starknet Sepolia, a test network**. The contracts have not been audited. Do not use them with real money.

## What it does

**Public markets.** Everyone's stakes go into one pool per question. Winners split the pool, minus a 2% fee. On pitched markets, half of the fee goes to the person who pitched it. The fee never takes more than the losing side staked. If everyone picks the right side, they get their stakes back. If everyone is wrong, Privict keeps the pool.

**Practice accounts.** Anyone can play without a wallet. The browser makes a key, and Privict puts an account on Starknet for it with 20 test STRK.

**Starting stakes.** Privict puts 20 STRK into each new pool, split like the current odds, so there is something to win from the first bet. The app shows these stakes as Privict's and doesn't count them as people.

**Automatic payouts.** Winners are paid by the updater. Nobody has to come back and collect. If the updater ever stops, anyone can still collect or pay out from the contract.

**Group bets.** Pick a market, choose a stake, and send the invite link. Only people with the link can join, up to 50. Picks are stored as hashes until betting closes. The group follows its market and settles by itself. A group can also ask its own question, with a judge who isn't betting. If two thirds of the group dispute the judge, everyone is refunded.

**Pitch a market.** Anyone can pitch a question. With enough votes an AI that searches the web reviews it: clear questions are listed, bad ones are rejected with a reason, and unclear ones go to the admin. If the same question is on Polymarket, its result posts automatically.

## Results and disputes

1. A result is posted after betting closes.
2. Anyone with a stake has 24 hours to dispute it with a 5 STRK deposit.
3. A separate arbiter account decides. If the result changes, the deposit is returned. If not, it goes to the winners.
4. Stakes are returned if a market is called off, or if no result or ruling arrives in time.

Pitched markets without a Polymarket match work differently. Anyone except the arbiter can post the result with a 5 STRK deposit. If it stands, they get the deposit back and a quarter of the fee. If someone disputes it, whoever was wrong loses their deposit to whoever was right. The app shows when the person who pitched a market has bet on it.

## Privacy

Normal bets are public: the address, side and amount are visible on Starknet. Group picks are hidden until they are opened.

**Bet privately** is a switch on each bet. The bet comes from a separate address, paid from the private balance of a wallet that supports STRK20 (Ready X or Xverse). The amount, side and time stay visible.

## How it fits together

| Folder | What it holds |
|---|---|
| `docs/` | The app. Plain HTML and JavaScript with no build step, served by Vercel |
| `api/` | Puts the question into link previews for chat apps |
| `contracts/` | The Cairo contracts and their tests |
| `chain/` | The updater, practice accounts, compiled contracts and the full product test |

The **updater** runs every 5 minutes on a free Render web service. It deploys the contracts the first time, then lists questions, starts their pools, stops betting when an answer is known, posts results, settles markets and groups, and pays winners. It keeps no files: everything it needs is on Starknet.

Questions, starting odds and results come from Polymarket. Privict is not affiliated with Polymarket. Check their terms before any paid or real-money use. Bets on people being killed or hurt, or on their bodies, sex lives or private medical matters, are never listed.

## Running it

1. In Render, choose **New > Blueprint** and pick this repository. Enter your wallet's public address as `ADMIN_ADDRESS`. Render creates `PRIVICT_SECRET` itself. Keep a copy and never change it.
2. Open the service's web address. It shows an address to fund with test STRK from [faucet.starknet.io](https://faucet.starknet.io). A few minutes after funding, it shows the contract addresses. Save them in `docs/chain.json`.
3. In an uptime monitor such as UptimeRobot, add an HTTP check on the same address every 5 minutes. Without it, Render puts the free service to sleep and markets stop updating.
4. Import the repository in Vercel. `vercel.json` already holds the settings.
5. Open the site with your wallet, tap your balance, open **Admin** and tap **Accept**.

Settings on Render, all optional:

| Name | What it does |
|---|---|
| `STARTING_STAKE` | STRK put into each new pool. 20 unless you change it, 0 turns it off. The updater keeps 700 STRK back for fees |
| `PRACTICE` | Set to `off` to stop giving out practice accounts |
| `PRACTICE_DAILY` | Practice accounts and refills in a day, 40 unless you change it |
| `GEMINI_API_KEY` and `TAVILY_API_KEY` | The free AI check on pitches |
| `ANTHROPIC_API_KEY` | A paid alternative for the AI check |
| `AI_MODEL` | Picks another AI model |
| `TELEGRAM_TOKEN` and `TELEGRAM_CHAT` | Posts results to a Telegram channel |

## Who controls what

| Role | Can | Can't |
|---|---|---|
| **Admin** (your wallet) | Approve pitches, call off markets, collect fees, choose the arbiter, invite a new admin | Take stakes, or rule on a result it posted |
| **Updater** (automatic) | List markets, post results, call off markets | Take fees, or change any role |
| **Arbiter** (you at first) | Rule on disputed results | Post results on pitched markets |

A new admin has to accept before anything changes, so a mistyped address can't take control. If the admin wallet is lost, nobody can replace it.

## AI check on pitches

When a pitch reaches its votes, the updater asks an AI that searches the web whether the answer is already known, the source fits, the wording is clear and the market is new. It asks twice, and a third time if the answers differ. Two have to agree before a pitch is listed or rejected. Anything else, or anything on a sensitive subject, goes to the admin. Each reason is saved on Starknet.

The admin can turn the AI off, change how many votes a pitch needs, and call off any open market, all on the Admin page. The AI never posts results or rules on disputes. It runs at most 20 checks a day. Keep all keys on Render only.

## Result alerts

Bettors see an alert in the app when something happens to one of their bets. To also post results to a Telegram channel, add the two Telegram settings, make the bot an admin of the channel, and add `"telegram": "https://t.me/yourchannel"` to `docs/chain.json`.

## Changing the contracts

Contract addresses are worked out from the code, so they can be saved before the contracts exist. That makes a release one step:

1. Push the change to `next`. GitHub tests it and saves the compiled contracts in `chain/release/`.
2. In `chain/`, run `node deploy.mjs <updater address> <admin address>`. It writes the new addresses to `docs/chain.json`, and lists the old market contract under `"old"` so people can still collect from it.
3. Merge into `main`. The site says it is being upgraded, the updater deploys exactly those contracts, and the site opens again by itself a few minutes later.

The updater never deploys anything whose address isn't the saved one.

`.github/workflows/product.yml` deploys everything to a local Starknet and uses the app in a browser, the way people do. Run it before publishing any change.
