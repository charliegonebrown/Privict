# Question lab

An experiment, kept apart from the live Privict. It finds events by itself, writes its own YES/NO questions, checks them, picks the best forty of the day, and then compares everything with Polymarket to see how good it is.

Nothing here is used by the site or the updater.

## What it does

1. **Collects the news once.** Two days of newspaper titles from all over the world, two weeks of Wikipedia's world news, and what people read on Wikipedia.
2. **Makes questions from public lists.** Fixtures and scores, coin prices, weather, central banks, elections, awards, films, music charts, tennis, markets, ministers and leaders. No AI is involved, so these can't go wrong in the wording.
3. **Fills in forms about the news.** The AI doesn't write questions. It picks a story and fills in the names in a fixed form, like "Will … be sentenced by …?" The wording, the date and the source are always ours (`shapes.mjs`). Rules also find candidates in the headlines by themselves, so a big story isn't missed when the AI overlooks it (`spot.mjs`). For wars and threats the AI only says, twice, how things stand between two countries, and rules turn that into questions (`rivals.mjs`).
4. **Takes a second look at every news question.** Rules read the headlines about it and drop it when it already happened, hardly anyone writes about it, or the headlines don't say what the question assumes. Then the AI fills in a card about how things stand today: is he in jail, who holds the job, is the deal agreed? It never sees the question itself, because a small AI likes to say yes. Rules read the card and decide (`cards.mjs`).
5. **Checks everything** with the rules Privict already uses for pitches, and a few more (`check.mjs`).
6. **Picks the best forty of the day** by how much people read about each topic, with a limit for every topic so the list stays mixed (`pick.mjs`).
7. **Compares** with Polymarket's busiest events: how much of the betting we cover, what we miss, and how close our starting odds are.
8. **Answers last week's finished questions** from our own sources, to see if we get the same results.

## What the runs so far showed

**News questions.** Every question that got past the rules was read and marked. Good means that it makes sense on that day, isn't decided yet, can be settled by anyone, and is worth betting on.

| When | Good |
|---|---|
| The first version, on December 23 | 9 of 28 |
| This version, on December 24. Its rules were made while reading that week's news | 23 of 23 |
| Two evenings it had never seen: November 13 and 27 | 28 of 33 |
| Two more, after blocking the mistakes found there: October 23 and November 6 | 26 of 40 |
| Two more, after blocking those too: October 16 and 30 | 19 of 23 |

So on a new day, expect about three good ones out of four. The four mistakes of the last test are blocked as well, but new news brings new ones.

**How much of the betting it covers.** On the same evening's bets, the first version covered 65% of the money and this one 72%. Most of what is missing is college football and basketball, small crypto launches, prices for renting computer chips, and counting posts.

**The best forty.** They catch 26% of the money on everything that was still open. A random forty catches 6%. The best possible forty, picked by someone who already knew the bets, catches 45%.

**Results.** On 7,684 finished bets, our own sources gave the same result as Polymarket every time.

## Why a news question is left out

It already happened, or the day it will happen is known. The headlines don't say what the question assumes, or hardly anyone writes about it. The card says it makes no sense today. A "product", "law" or "job" isn't one. It can't be settled within 120 days, or it repeats another question. Or it is about a topic Privict never lists: people being killed or hurt, and anyone's health or private life.

A person should still read the news questions before they are listed.

## Running it

```
node run.mjs facts     # downloads the news once
node run.mjs news      # the news questions, needs an AI (see ai.mjs)
node run.mjs report    # everything else, writes out/REPORT.md
node --test test.mjs
```

Set `NOW` to a moment in milliseconds to try the news of an older day. Wikipedia is then read as it was on that day, so its pages can't give away how things ended.

On GitHub, `question-lab.yml` runs all three. It uses a free open AI model on GitHub's own machine, so it needs no key.

## Can these sources be used for a real product?

| Source | Used for | Real product? |
|---|---|---|
| fixturedownload.com | Fixtures and scores | **No.** Personal, non-commercial use only. Needs their permission or a paid sports feed |
| Binance | Coin prices | Check their terms first, or read prices from an oracle on Starknet |
| FRED (S&P 500, oil) | Markets | Oil is public. The S&P 500 belongs to S&P, so ask first |
| LMArena | AI ranking | Open licence (CC BY 4.0). Must be named |
| aviationweather.gov, weather from met.no | Weather | Public weather services. met.no asks for credit |
| Federal Reserve, ECB, Bank of England, US Treasury | Interest rates | Public |
| USGS, Federal Register | Earthquakes, executive orders | Public |
| Wikipedia | News, elections, awards, films, music, leaders, and what people read | Facts are fine. Copied text needs credit |
| GDELT | Newspaper titles | Open for any use, asks for credit |
| Polymarket (`yardstick.mjs`) | Only the comparison | **No.** Only for testing. Only the comparison uses it, so it can be cut out |

