# Question lab

An experiment, kept apart from the live Privict. It finds events by itself, writes its own YES/NO questions, checks them, and then compares them with Polymarket to see how good they are.

Nothing here is used by the site or the updater.

## What it does

1. **Finds events** on free public pages: fixtures and scores, coin prices, weather, central banks, elections, awards, films, world leaders and the news.
2. **Writes questions.** Most come straight from the facts. The news ones are written by an AI.
3. **Checks them** with the rules Privict already uses for pitches, and a few more.
4. **Compares** them with Polymarket's busiest events: how much of the betting we cover, what we miss, and how close our starting odds are.
5. **Answers last week's finished questions** from our own sources, to see if we get the same results.

## What the runs so far showed

- Questions that come straight from the facts are safe to use. Results from our own sources matched Polymarket every time.
- The news questions need a second pair of eyes. In every run fewer than half of what the free AI wrote was good enough, even after the rules below. It asks about things that already happened, or uses words that nobody can settle.
- The starting odds for games and coins are close to the market. The odds for weather, elections, awards and films are rough guesses.

## The rules for news questions

A question is left out when it is too vague to settle, asks if something planned goes ahead, names a website that isn't well known or isn't where the story came from, names people or teams that weren't in the news the AI read, is decided more than 120 days from now, repeats one of the other types, or is about a topic Privict never lists.

## Running it

```
node run.mjs news      # the news questions, needs an AI (see ai.mjs)
node run.mjs report    # everything else, writes out/REPORT.md
node --test test.mjs
```

On GitHub, `question-lab.yml` runs both. It uses a free open AI model on GitHub's own machine, so it needs no key.

## Can these sources be used for a real product?

| Source | Used for | Real product? |
|---|---|---|
| fixturedownload.com | Fixtures and scores | **No.** Personal, non-commercial use only. Needs their permission or a paid sports feed |
| Binance | Coin prices | Check their terms first, or read prices from an oracle on Starknet |
| aviationweather.gov, weather from met.no | Weather | Public weather services. met.no asks for credit |
| Federal Reserve, ECB, Bank of England, US Treasury | Interest rates | Public |
| USGS, Federal Register | Earthquakes, executive orders | Public |
| Wikipedia | News, elections, awards, films, leaders | Facts are fine. Copied text needs credit |
| GDELT | Headlines | Open, asks for credit |
| Polymarket (`yardstick.mjs`) | Only the comparison | **No.** Only for testing. Only the comparison uses it, so it can be cut out |
