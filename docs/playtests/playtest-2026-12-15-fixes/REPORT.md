# Playtest after the fixes: 2026-12-15

Compared with [the first report](../playtest-2026-12-15/REPORT.md) (build `dc0242d`).

- **Build tested:** `dc0242d` plus the playtest fixes (commit `0088a54`) and the offline-recipe fix from `b38e6bc`. Market prices, Big Orders and Expeditions are **not** in these numbers.
- **Headless:** 4 personas x 50 runs x 7 days, 4 jobs, 0 failed runs. Data: [data/](data/), charts: [charts.html](charts.html).
- **Visual:** one 375x812 Chrome playthrough, 42 screenshots in [screens/](screens/).
- Values are medians of 50 runs. "Earned" is all coins earned, offline included.

## 1. Result

**Active and Diamond players progress much better. Casual and Idle players now fell Giants, but earn about half as much as before.**

1. **Active / Diamond:** income in 7 days is 2.2x higher, worker #4 comes 2 days sooner, worker #5 is now reached, Village level 3 comes on day 1.8 instead of 5.3-5.7.
2. **Casual / Idle fell 2 Giants** in every run (before: none). They are still at Village level 1 after a week.
3. **Casual / Idle income fell by 47-49%.** The cause is the new automatic Giant crew: at 2 workers, it takes half the workforce. **Changed to 3 workers after this run, see section 4.**
4. **First session:** the AUTO SELL trap (B1) is gone. In the visual run, 30 game-minutes earned 240 coins instead of 10, with 0 unsold Stools instead of 13.
5. **Days 4-7:** fewer runs have a gap over 24 h (Active 44% to 24%), but it isn't gone, and nobody reaches Maple. Options in section 5.

## 2. Before and after

| | Active | Casual | Idle | Diamond |
|---|---|---|---|---|
| Coins earned in 7 days | 2.49M → **5.65M** | 503K → **266K** | 116K → **58.6K** | 3.42M → **7.51M** |
| Giants felled | 3 → 3 | 0 → **2** | 0 → **2** | 3 → 3 |
| Village level on day 7 | 3 → 3 (42% of runs reach 4) | 1 → 1 | 1 → 1 | 3 → 3 (18% reach 4) |
| Furniture lines on day 7 | 3 → 6 | 1 → 4 | 2 → 1 | 6 → 6 |
| Best product | Fence → Rocking Chair | Stool → Bookshelf | Stool → Stool | Rocking Chair → Rocking Chair |
| Workers on day 7 | 4 → 5 | 3 → 3 | 3 → 2 | 4 → 5 |
| Worker #4 | day 5.3 → 3.3 | never | never | day 4.5 → 2.7 |
| Worker #5 | never → day 5.9 | never | never | never → day 5.4 |
| Village level 2 | day 1.9 → 1.3 | never | never | day 1.9 → 1.3 |
| Village level 3 | day 5.3 → 1.8 | never | never | day 5.7 → 1.8 |
| Giant Oak | day 1.7 → 1.5 | never → day 1.8 | never → day 3.8 | day 1.8 → 1.5 |
| Giant Birch | day 2.3 → 2.3 | never → day 3.4 | never → day 6.8 | day 2.3 → 2.3 |
| Giant Cherry | day 3.8 → 4.5 | never | never | day 3.8 → 4.3 |
| Orders delivered | 37% → 55% | 4% → 5% | 8% → 19% | 38% → 53% |
| Orders expired | 62% → 43% | 90% → 79% | 80% → 27% | 61% → 46% |
| Runs with a gap over 24 h | 44% → 24% | 0% → 0% | 0% → 0% | 38% → 26% |
| Diamonds per day | 42.9 → 43.4 | 20.9 → 25.1 | 11.7 → 15.0 | 44.1 → 43.2 |
| Soft-locks, bad numbers | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

## 3. The points you asked about

### First-session income (B1)

| | Before | After |
|---|---|---|
| Visual run, 30 game-minutes: coins earned | 10 | 240 |
| Visual run: Stools left unsold | 13 | 0 |
| Casual bot, day 1, coins earned while playing | 90 | 154 |
| Idle bot, day 1, coins earned while playing | 10 | 10 |
| Active bot, day 1, coins earned while playing | 2.5K | 2.2K |

The bots show less of the fix than real players will see: the old bot switched AUTO SELL on by itself, so it never fell into the trap.

### Stations with "No worker"

| Share of play time | Active | Casual | Idle | Diamond |
|---|---|---|---|---|
| Sawmill | 65% → 51% | 65% → 53% | 49% → 62% | 65% → 50% |
| Workshop | 74% → 31% | 50% → 33% | 43% → 40% | 70% → 34% |

**This looks better than it is.** Much of that time moved from "No worker" to "waiting for input", not to working. For Active, the share of time a Workshop station is really working fell from 2.8% to 0.6%. The extra income comes from better products and offline production, not from busier stations.

Buying a station no longer hurts. Estimated income change at the end of the week from one more Saw: Active -17.9% → -0.5%.

### Casual and Idle

- Both fell Oak and Birch in every run, so the Bookshelf is unlocked. Casual makes it; Idle stays on Stools.
- Both stay at Village level 1, because they deliver few orders (5% and 19%). A likely reason is that the truck sells goods the orders need. I have not tested that.

### Visual run

0 console messages, 0 page errors, 0 failed requests, 60 FPS median (lowest 57). One flagged issue, which is intended: the Tasks button is hidden in the Shop.

## 4. When does the automatic Giant crew start?

In this run it started at 2 workers. Tested on Casual and Idle:

| | Casual: coins, Giants | Idle: coins, Giants |
|---|---|---|
| No automatic crew | 552K, 0 | 117K, 0 |
| At 2 workers (this run) | 266K, 2 | 58.6K, 2 |
| At 3 workers (now) | **691K, 2** | 118K, 0 |

**Decided after this run: 3 workers** (now in the game; the numbers in section 2 are from 2). Casual gets both the Giants and the highest income. The cost is that Idle players (one 2-minute visit a day) don't fell a Giant in the first week. It is one number: `BALANCE.giant.autoCrewWorkers`.

## 5. Days 4-7: options (not implemented)

The remaining gaps start on day 4.5-5.9. The most common one is between buying a plot and the next bed (5 of 12). After Cherry (4M health, day 4.5) the next Giant is Maple at 10M, about 4 to 5.5 more days away, so around day 9.

The effects below are estimates from these runs, not simulated.

| Option | What changes | Expected effect | Cost |
|---|---|---|---|
| **A. A Giant between Cherry and Maple** | About 2M health, with its own recipe and diamonds | Falls on day 5-6, inside the gap. Maple moves about 1 day later unless its health drops too | New tree, art, recipe |
| **B. A reason to reach Village level 4** | Level 4 gives a visible reward (an order slot or a crew slot), and needs about 700 reputation instead of 1,072 | Most Active runs reach it around day 5-6 (now 42% by day 7), which also unlocks Roof Kit, Dresser and Cabinet | Balance and a small reward |
| **C. A mid-price purchase** | One big buy at 300-600K, such as the second Workshop floor, and Maple at 6M | Something to save for between plot and bed. Maple falls around day 7 | Balance and a small feature |

**Recommendation: B first.** It is the cheapest, and it opens content that already exists. Add A later if day 5-6 still feels empty.

Prestige, now being built, opens at Cherry (day 4.5 for Active). It gives those players a new goal at the same point, so re-measure before building A.

## 6. Still open

1. **Bench inputs:** a Beam needs 3 logs at once, but the Board saw takes every log as it comes. The Bookshelf line starves and falls back to Stools. With 2 workers, an extra Board saw cost 63% of live income in one test. This was there before the fixes. Suggested fix: hold inputs for recipes that need several.
2. **Existing saves** that already have AUTO SELL off keep it off; the B1 fix covers new players only.
3. **Offline and live income** still differ a lot for products made from parts.
4. **Longer order deadlines** also made orders bigger, which is part of why Casual still lets 79% expire.
