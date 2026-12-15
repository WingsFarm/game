# Automated playtest — 2026-12-15

Build: `dc0242d` (main). Headless: 4 personas × 50 runs × 7 simulated days, fresh saves, real core + real offline function (`npm run playtest -- --jobs 4`). Visual: one 375×812 Chrome playthrough of the tutorial + ~30 game-minutes at ×20 (`npm run playtest:visual`). Charts: [charts.html](charts.html). Raw data: [data/](data/). No game code or balance was changed.

## 1. Executive summary

**Verdict: the core loop is stable (0 soft-locks, 0 NaN/negative values, 0 errors in 200 runs; 60 FPS, no console errors), but mid-game pacing is ~2× slower than the design targets and the first session has two traps that cost new players most of their early income.**

Top 5 problems:
1. **Blocker — tutorial "Got it" leaves AUTO SELL off.** The visual run's player ended 30 game-minutes with 13 unsold Stools and 10 coins earned; nothing sells by itself until the next app reload.
2. **Major — workers, not stations, are the bottleneck all week.** Stations sit at "No worker" 65–74% of play time; a 2nd/3rd Saw *lowers* chain income by 18–20%; Worker #4 lands on day 5.3 (target 2.5), Worker #5 never (target day 5–7).
3. **Major — Village and content gates run ~2× slow.** Village level 2 at day 1.9 (target 1), level 3 at day 5.3 (target 2.75), level 4 never → Roof Kit / Dresser / Cabinet / Picnic Table never unlock in week 1. 62% of orders expire (90% for casual players) on 3–8 minute deadlines.
4. **Major — Giant Trees: targets and HP disagree, and passive players never fell one.** Oak takes 1.5 h of play (target 17 min), then Birch and Cherry fall 5–7× faster than their targets and Maple is a 7-day+ wall. Casual / idle players never staff a crew → no Giant, no chair-tier recipes, Village stays level 1.
5. **Major — Tasks trophy only responds in its top-left corner** (centre taps do nothing on every screen), and the Bonus Bush is lost on every reload (reload = a fresh bush timer of 3–5 min instead of 10–20).

## 2. Personas and method

| Persona | Sessions per day | Play style |
|---|---|---|
| Active optimizer | 4 × 15 min (8:00, 12:30, 18:00, 21:30 ±30 min) | Best ROI by measuring chain income on a copy of the state; one stable layout for the best product; one bench lent to the most urgent order; Giant crew = 1 per 3 workers; catches 90% of birds and bushes; claims tasks / chest / milestones / daily reward |
| Casual | 2 × 5 min | Buys the cheapest affordable thing; catches 50%; never assigns roles |
| Idle-only | 1 × 2 min (19:00) | Same as casual, one check-in |
| Diamond spender | like Active | Spends every diamond at once in the diamond shop, cheapest first |

- Every run starts from `createInitialState` and plays the real tutorial step by step: `updateTutorial`, then the action each step asks for.
- Between sessions the save goes through `applyOfflineProgress`.
- Birds and bushes use the real rolls (`nextBirdDelay`, `rollBirdKind`, `rollBirdReward`, `updateBush`, `startFrenzy`, `frenzyTap`).
- After every session the save is serialized and loaded through `SaveManager`, then compared to the live state.
- `Math.random` and `Date.now` are seeded and simulated, so every run can be replayed (persona + run index).
- Stamps: **since start** = time since the save was created; **play** = live session seconds.

**Bot caveat:** the first full run used a bot that re-pointed every station every 5 s and auto-sold logs/boards. That halved live income, so it was discarded. A 3-way A/B (no managing vs managing vs stable layout) picked the current bot. The only gap left between the current bot and "no managing" is the Giant crew's share of workers, which is a real trade-off.

## 3. Progression timeline (median, p10–p90)

Targets come from `giantTrees.ts targetSeconds` and the economy-pass targets: worker #4 day 2–3, #5 day 5–7, Village 2 ≈ day 1, each later level 1.5–2× longer. The Tutorial v3 target is "under a minute". Flag: deviation > 30%. **n/a** = most runs never reached it and the run is shorter than the target, so nothing can be said yet.

#### Active optimizer (50 runs, 6.8 h of play in 7 days)

| Milestone | Reached | Median since start (p10–p90) | Median play time | Target | Flag |
|---|---|---|---|---|---|
| First coin | 100% | 7.9 h (7.6 h–8.2 h) | 14 s |  |  |
| Tutorial done | 100% | 7.9 h (7.6 h–8.2 h) | 21 s | 1.0 min (play) | ok |
| Worker #2 | 100% | 8.1 h (7.8 h–12.3 h) | 5.0 min |  |  |
| Worker #3 | 100% | 1.5 d (1.5 d–1.7 d) | 1.3 h |  |  |
| Worker #4 | 100% | 5.3 d (4.7 d–5.9 d) | 5.1 h | 2.5 d (since start) | **SLOW** 2.1× |
| Worker #5 | 0% | – | – | 6.0 d (since start) | n/a |
| Worker #6 | 0% | – | – | | |
| Plot #2 | 100% | 7.9 h (7.6 h–8.3 h) | 2.3 min |  |  |
| Plot #3 | 100% | 8.0 h (7.7 h–8.3 h) | 5.7 min |  |  |
| Plot #4 | 100% | 12.9 h (12.4 h–18.2 h) | 26.0 min |  |  |
| Plot #5 | 100% | 3.7 d (2.9 d–3.9 d) | 3.5 h |  |  |
| Plot #6 | 90% | 6.5 d (6.1 d–6.9 d) | 6.4 h |  |  |
| First saw | 100% | 7.9 h (7.6 h–8.2 h) | 6 s |  |  |
| Bench #2 | 100% | 18.2 h (17.8 h–21.6 h) | 39.5 min |  |  |
| Bench #3 | 100% | 2.7 d (2.3 d–2.9 d) | 2.5 h |  |  |
| Bench #4 | 94% | 4.7 d (4.3 d–6.0 d) | 4.5 h |  |  |
| First stool | 100% | 7.9 h (7.6 h–8.2 h) | 11 s |  |  |
| First chair | 0% | – | – | | |
| First table | 2% | 3.5 d (3.5 d–3.5 d) | 3.5 h |  |  |
| Village lv 2 | 100% | 1.9 d (1.8 d–2.4 d) | 1.8 h | 1.0 d (since start) | **SLOW** 1.9× |
| Village lv 3 | 90% | 5.3 d (3.1 d–6.2 d) | 5.0 h | 2.8 d (since start) | **SLOW** 1.9× |
| Village lv 4 | 0% | – | – | | |
| Giant Oak felled | 100% | 1.7 d (1.7 d–1.9 d) | 1.5 h |  |  |
| Giant Birch felled | 100% | 2.3 d (2.3 d–2.4 d) | 2.0 h |  |  |
| Giant Cherry felled | 100% | 3.8 d (3.7 d–4.3 d) | 3.6 h |  |  |
| Giant Maple felled | 0% | – | – | | |
| First diamond-shop buy | 0% | – | – | | |
| Giant Oak (play time to fell, from the previous) | 100% | 1.7 d | 1.5 h | 17.0 min (play) | **SLOW** 5.3× |
| Giant Birch (play time to fell, from the previous) | 100% | 14.1 h | 29.6 min | 3.0 h (play) | **FAST** 0.2× |
| Giant Cherry (play time to fell, from the previous) | 100% | 1.4 d | 1.6 h | 10.0 h (play) | **FAST** 0.2× |
| Giant Maple (play time to fell, from the previous) | 0% | – | – | 1.0 d (play) | n/a |

#### Casual (50 runs, 1.1 h of play in 7 days)

| Milestone | Reached | Median since start (p10–p90) | Median play time | Target | Flag |
|---|---|---|---|---|---|
| First coin | 100% | 8.9 h (8.6 h–9.2 h) | 14 s |  |  |
| Tutorial done | 100% | 8.9 h (8.6 h–9.2 h) | 21 s | 1.0 min (play) | ok |
| Worker #2 | 100% | 1.4 d (1.4 d–1.4 d) | 9.9 min |  |  |
| Worker #3 | 100% | 3.4 d (3.4 d–3.4 d) | 30.2 min |  |  |
| Worker #4 | 0% | – | – | | |
| Worker #5 | 0% | – | – | | |
| Worker #6 | 0% | – | – | | |
| Plot #2 | 100% | 8.9 h (8.6 h–9.2 h) | 30 s |  |  |
| Plot #3 | 100% | 19.6 h (8.8 h–20.3 h) | 4.5 min |  |  |
| Plot #4 | 100% | 1.4 d (1.4 d–1.4 d) | 10.1 min |  |  |
| Plot #5 | 100% | 3.8 d (3.8 d–3.8 d) | 34.9 min |  |  |
| Plot #6 | 0% | – | – | | |
| First saw | 100% | 8.9 h (8.6 h–9.2 h) | 6 s |  |  |
| Bench #2 | 100% | 1.8 d (1.8 d–1.8 d) | 15.1 min |  |  |
| Bench #3 | 100% | 2.8 d (2.8 d–2.9 d) | 25.1 min |  |  |
| Bench #4 | 0% | – | – | | |
| First stool | 100% | 8.9 h (8.6 h–9.2 h) | 11 s |  |  |
| First chair | 0% | – | – | | |
| First table | 0% | – | – | | |
| Village lv 2 | 0% | – | – | | |
| Village lv 3 | 0% | – | – | | |
| Village lv 4 | 0% | – | – | | |
| Giant Oak felled | 0% | – | – | | |
| Giant Birch felled | 0% | – | – | | |
| Giant Cherry felled | 0% | – | – | | |
| Giant Maple felled | 0% | – | – | | |
| First diamond-shop buy | 0% | – | – | | |

#### Idle-only (50 runs, 11.9 min of play in 7 days)

| Milestone | Reached | Median since start (p10–p90) | Median play time | Target | Flag |
|---|---|---|---|---|---|
| First coin | 100% | 19.0 h (18.7 h–19.4 h) | 14 s |  |  |
| Tutorial done | 100% | 19.0 h (18.7 h–19.4 h) | 21 s | 1.0 min (play) | ok |
| Worker #2 | 100% | 2.8 d (2.8 d–2.8 d) | 4.1 min |  |  |
| Worker #3 | 100% | 6.8 d (6.8 d–6.8 d) | 11.9 min |  |  |
| Worker #4 | 0% | – | – | | |
| Worker #5 | 0% | – | – | | |
| Worker #6 | 0% | – | – | | |
| Plot #2 | 100% | 19.0 h (18.7 h–19.4 h) | 30 s |  |  |
| Plot #3 | 100% | 1.8 d (1.8 d–1.8 d) | 2.1 min |  |  |
| Plot #4 | 100% | 2.8 d (2.8 d–2.8 d) | 4.2 min |  |  |
| Plot #5 | 0% | – | – | | |
| Plot #6 | 0% | – | – | | |
| First saw | 100% | 19.0 h (18.7 h–19.4 h) | 6 s |  |  |
| Bench #2 | 100% | 3.8 d (3.8 d–3.8 d) | 6.3 min |  |  |
| Bench #3 | 100% | 5.8 d (5.8 d–6.8 d) | 11.1 min |  |  |
| Bench #4 | 0% | – | – | | |
| First stool | 100% | 19.0 h (18.7 h–19.4 h) | 11 s |  |  |
| First chair | 0% | – | – | | |
| First table | 0% | – | – | | |
| Village lv 2 | 0% | – | – | | |
| Village lv 3 | 0% | – | – | | |
| Village lv 4 | 0% | – | – | | |
| Giant Oak felled | 0% | – | – | | |
| Giant Birch felled | 0% | – | – | | |
| Giant Cherry felled | 0% | – | – | | |
| Giant Maple felled | 0% | – | – | | |
| First diamond-shop buy | 0% | – | – | | |

#### Diamond spender (50 runs, 6.8 h of play in 7 days)

| Milestone | Reached | Median since start (p10–p90) | Median play time | Target | Flag |
|---|---|---|---|---|---|
| First coin | 100% | 8.0 h (7.7 h–8.4 h) | 14 s |  |  |
| Tutorial done | 100% | 8.0 h (7.7 h–8.4 h) | 21 s | 1.0 min (play) | ok |
| Worker #2 | 100% | 8.4 h (7.8 h–12.6 h) | 5.0 min |  |  |
| Worker #3 | 100% | 1.5 d (1.5 d–1.8 d) | 1.3 h |  |  |
| Worker #4 | 100% | 4.5 d (4.3 d–4.9 d) | 4.2 h | 2.5 d (since start) | **SLOW** 1.8× |
| Worker #5 | 0% | – | – | 6.0 d (since start) | n/a |
| Worker #6 | 0% | – | – | | |
| Plot #2 | 100% | 8.0 h (7.7 h–8.5 h) | 2.3 min |  |  |
| Plot #3 | 100% | 8.1 h (7.7 h–8.5 h) | 6.0 min |  |  |
| Plot #4 | 100% | 12.9 h (12.3 h–18.3 h) | 27.2 min |  |  |
| Plot #5 | 100% | 3.3 d (2.8 d–3.7 d) | 3.0 h |  |  |
| Plot #6 | 98% | 5.9 d (5.4 d–6.7 d) | 5.8 h |  |  |
| First saw | 100% | 8.0 h (7.7 h–8.4 h) | 6 s |  |  |
| Bench #2 | 100% | 18.3 h (17.8 h–21.3 h) | 39.0 min |  |  |
| Bench #3 | 100% | 2.5 d (1.9 d–2.7 d) | 2.3 h |  |  |
| Bench #4 | 100% | 4.3 d (3.8 d–4.9 d) | 4.1 h |  |  |
| First stool | 100% | 8.0 h (7.7 h–8.4 h) | 11 s |  |  |
| First chair | 42% | 6.5 d (5.7 d–6.8 d) | 6.3 h |  |  |
| First table | 4% | 3.9 d (3.6 d–4.2 d) | 3.7 h |  |  |
| Village lv 2 | 100% | 1.9 d (1.8 d–2.6 d) | 1.9 h | 1.0 d (since start) | **SLOW** 1.9× |
| Village lv 3 | 86% | 5.7 d (3.8 d–6.5 d) | 5.5 h | 2.8 d (since start) | **SLOW** 2.1× |
| Village lv 4 | 0% | – | – | | |
| Giant Oak felled | 100% | 1.8 d (1.7 d–1.9 d) | 1.6 h |  |  |
| Giant Birch felled | 100% | 2.3 d (2.3 d–2.4 d) | 2.0 h |  |  |
| Giant Cherry felled | 100% | 3.8 d (3.7 d–3.9 d) | 3.5 h |  |  |
| Giant Maple felled | 0% | – | – | | |
| First diamond-shop buy | 100% | 8.0 h (7.7 h–8.5 h) | 4.3 min |  |  |
| Giant Oak (play time to fell, from the previous) | 100% | 1.8 d | 1.6 h | 17.0 min (play) | **SLOW** 5.5× |
| Giant Birch (play time to fell, from the previous) | 100% | 13.8 h | 28.9 min | 3.0 h (play) | **FAST** 0.2× |
| Giant Cherry (play time to fell, from the previous) | 100% | 1.4 d | 1.5 h | 10.0 h (play) | **FAST** 0.1× |
| Giant Maple (play time to fell, from the previous) | 0% | – | – | 1.0 d (play) | n/a |

Other notes on the timeline:
- **First chair** shows 0% for Active only because the bot switches to Fence, Bench or Rocking Chair once the Oak falls (better value per log).
- Diamond spender reaches a chair in 42% of runs.
- The milestone that matters is **first Giant-gated recipe**, which coincides with the Oak felling.

## 4. Issues (ranked)

### Blocker

**B1. Tutorial: "Got it" on the AUTO SELL step finishes the step with auto-sell still OFF.**
- **What happens:** the overlay at step 7 points at the switch but offers "Got it". Tapping it (the natural thing) completes the step (`ack: true`). Products stay `autoSell: {}`: the truck sells nothing and the only income is Village orders. In the visual run: 13 Stools + 13 Boards in stock, **10 coins earned in 30 game-minutes**, 1 worker, nothing affordable. Offline progress also only sells auto-sell items. `SaveManager.migrate` turns auto-sell on for products the next time the game loads (`autoSell[id] === undefined`), so the trap lasts exactly until the first reload: the whole first session.
- **Evidence:** `screens/08-tutorial-autosell.png`, `screens/41-play-28min-map.png`, `data/visual.json` → `endState.autoSell = {}`, `stock.stool = 13`, `earned = 10`.
- **Where:** `src/core/tutorial.ts` step `autosell` (`ack: true, complete: autoSellOn`), `src/scenes/TutorialScene.ts` guide `case 'autosell'` (`ok: 'Got it'`), `src/core/GameState.ts` (`autoSell: {}`) vs `src/platform/SaveManager.ts:134` (defaults on load).
- **Fix:** make the ack switch it on: in `ackTutorialStep`, when the step id is `autosell`, call `setAutoSell(s, 'stool', true)`, and relabel the button "Turn it on". Also make `createInitialState` use the same default as `migrate`: products auto-sell ON. That removes the fresh-save vs reloaded-save inconsistency.

### Major

**M1. Workers are the real bottleneck; more stations make things worse.**
- **Live station status** (share of sampled play minutes):

  | | Active workshop | Active sawmill | Casual workshop | Casual sawmill |
  |---|---|---|---|---|
  | No worker | 74% | 65% | 50% | 65% |
  | Waiting for input | 21% | 4% | | |
  | Output full | | 22% | | |
  | Working | **3%** | **9%** | | |

  Worker idle time is only 1%.
- **Top bottlenecks every day** (`advice.ts`): `noBed`, `noWorker`, `stumps`.
- **Upgrade probe** on the day-7 state, the effect of one more level:

  | Upgrade | Price | Effect on chain income |
  |---|---|---|
  | **Saw** | 120K | **−18%** (casual −20%) |
  | Workbench | 300K | ±0% |
  | Chop Speed | 164K | +0.4% |
  | Sawmill Speed | 118K | +0.2% |
  | Workshop Speed | 83K | +0.1% |
  | Tree Growth | 67K | 0% |
  | Truck Price | 300K | +4.2% (the only one above 1%) |

- **Evidence:** `data/summary.json` → `personas.*.stationStatus`, `upgrades.effect`, `bottleneckByDay`; charts "Bottlenecks".
- **Where:** `BALANCE.upgrades.hireWorker.costs [15, 150, 2500, 80000, 1000000]` and `addBed.costs [800, 25000, 300000]`, against `addSaw.costs [10, 4000, 120000]` / `addWorkshopStation.costs [500, 2000, 40000, 300000, …]`.
- **Fix:**
  - Bring worker #4/#5 and their beds forward; see the balance override in §5.
  - Make the shop warn when stations ≥ workers + 1. For example, the Saw/Workbench buy row says "No one to run it: hire first" (`advice.ts upgradeChange` already computes the effect, so show a negative/zero effect).
  - Alternatively, give each new station a slow unmanned trickle (like the tutorial's `updateTutorialWork`) so it never lowers income.

**M2. Village levels and recipe gates run about 2× slower than the targets; most orders expire.**
- **Village levels:** level 2 at **1.9 d** for Active and Diamond (target ~1 d), level 3 at **5.3 d** (target 2.75 d), level 4 never. Casual and Idle stay at level 1 all week.
- **Recipes locked as a result:** `recipeLevels` (roofKit 4, bookshelf 4, dresser 5, cabinet 5, picnicTable 6), so 4 recipes are never bought by anyone.
- **Orders:**

  | | Active | Casual | Idle |
  |---|---|---|---|
  | Offered per week | 177 | | |
  | Delivered | 37% | 4% | 8% |
  | Expired | 62% | 90% | 80% |
  | Ask for a locked item | 0 | 0 | 0 |

- **Where:** `BALANCE.city.deadline [180, 480]` s, `city.levelXp { base: 400, growth: 1.75 }`.
- **Fix:**
  - Deadlines of 5–15 min (`city.deadline` → [300, 900]) so a 15-minute session can finish one.
  - `levelXp.base` 400 → 350.
  - Optional code change: pause order timers while the game is closed. Today an order offered at the end of a session can't be delivered.

**M3. Giant Trees: HP, targets and crew access disagree.**
- **Time to fell, by play time:**

  | Giant | Measured | Target | Ratio |
  |---|---|---|---|
  | Oak | 1.5 h | 17 min | 5.3× slow |
  | Birch | 30 min | 3 h | 0.2× (too fast) |
  | Cherry | 1.6 h | 10 h | 0.2× (too fast) |
  | Maple | not felled in 7 days (0% of runs) | | |

- **By calendar:** Oak day 1.7, Birch day 2.3, Cherry day 3.8, then nothing for 3+ days ("later" stalls of more than 24 h without a meaningful unlock in 44% of Active runs, mostly days 4–7).
- **Inconsistent config:** `targetSeconds` assumes Oak HP 25,000 is felled at `expectedDps.oak` 2.2, but 25,000 / 2.2 = 3.2 h. The `hp` comment itself says "think in days, not play time".
- **Passive players never fell anything:** Casual and Idle never assign a Giant crew. No Workers-sheet tip or tutorial step asks for one; the Giant screen says "No crew yet: assign workers below", with the tip bubble over that panel. So 100% of Casual/Idle runs end the week with no Giant felled, no Giant-gated recipes, only stools, and Village level 1.
- **Where:** `src/config/giantTrees.ts` `targetSeconds`, `BALANCE.giant.hp`, `BALANCE.giant.expectedDps`, the Workers sheet.
- **Fix:**
  - Re-express the targets as calendar days: Oak ~day 1.5, Birch ~day 2.5, Cherry ~day 4.5, Maple ~day 7.
  - Rebalance HP (§5: birch 640,000, cherry 4,000,000; cutting Oak HP alone does nothing, as the Oak waits for a crew).
  - Auto-assign the first worker to the crew when the Giant first becomes playable, or add a tutorial tip with a "+" target on the Workers sheet's Giant crew row.

**M4. Tasks trophy bubble: only its top-left corner takes taps.**
- **What happens:** `TasksBubble` sets `setInteractive(new Phaser.Geom.Circle(0, 0, R + 4))` on a Container. Container hit areas are measured from the container's top-left (display origin), so the circle covers only the top-left quadrant. A tap on the trophy's centre does nothing on Base and on Shop; a tap 3 px inside its top-left corner opens Tasks (verified in Chrome).
- **Effect:** the "A task is done! Tap the trophy" tip points at a button that ignores the tap; claiming missions (~35–50 diamonds/day) depends on it.
- **Evidence:** `screens/30-screen-tasks(from shop).png`, `screens/32-screen-tasks.png`; `data/visual.json` issues `tap-no-response`.
- **Where:** `src/render/ui/TasksBubble.ts:43`.
- **Fix:** `new Phaser.Geom.Circle(this.root.width / 2, this.root.height / 2, R + 4)`.

**M5. Bonus Bush state is dropped on load → reloading farms bushes.**
- **What happens:** `SaveManager.migrate` rebuilds the state field by field and never copies `saved.bush`. After every reload `bushOf` creates a fresh bush with `firstInterval` [180, 300] s instead of `interval` [600, 1200] s, and a frenzy in progress is lost.
- **Effect:** reloading every ~4 min yields a bush every 3–5 min (2–4× the intended rate, with coins and diamond chances).
- **Evidence:** save round-trip after every session: 100% of runs report `bush (object vs undefined)`.
- **Where:** `src/platform/SaveManager.ts` (the `state` object in `migrate`).
- **Fix:** add `bush: saved.bush ? { ...saved.bush } : undefined`.

### Minor

- **m1. Round-trip leftovers.** `createInitialState` still creates `buildings.*.dock: {}`, which `migrate` deletes again (`absorbHauls`), so every save/load diff shows it. Fix: drop `dock` from `GameState.ts:30`.
- **m2. Dead config.** `BALANCE.upgrades.carryCapacity` (balance.ts:577) and the `carryCapacity` effect type/advice branch remain, but no upgrade uses them since the shirt "push" change. Remove them, or the admin panel shows a dead knob.
- **m3. Upgrades that do nothing measurable.**
  - Never bought by the ROI bot in 50 runs while affordable: `warehouseCapacity`, `truckLoad`, `cartLoad`, `orderSlots`, `giantCrew`, `bushTime`, `bushCoins`, `bushBloom`.
  - Casual bought `warehouseCapacity` / `truckLoad` ~12 times each, with a measured 0% effect on chain income. The bush and order upgrades are outside the income estimate, so this is a measurement limit there.
  - Truck load and storage never bind before day 7, so these are wasted coins for casual players.
  - Fix: hide or deprioritize them until they bind (show "Truck full" / "Storage full" first), or fold them into one upgrade.
- **m4. Diamonds run ~30% over the pacing target, front-loaded.**

  | | Active | Casual | Idle |
  |---|---|---|---|
  | Diamonds per day | 42.9 | 20.9 | 11.7 |
  | Pacing target | 30–35 | | |

  - Active earns day 1: 94, day 2: 39, day 3: 57, then 16–41/day.
  - Of the 7-day total (~300), one-off milestones give 106, the daily reward 17, Giant fellings 30 and weekly tasks 50.
  - The cheapest shop level (15) is affordable within minutes of the first session: the Diamond spender's first shop buy comes at 4.3 min of play.
  - Diamond spender sinks (week): `g_birdValue` 50, `g_storage` 49, `g_income` 37, crit 60, … It never reaches `g_startWorker` (50), `g_orders` (40) or `g_overnight` (40) with cheapest-first.
  - Fix (optional): spread milestone diamonds (`BALANCE.missions.milestone`) so day 1 lands nearer 60.
- **m5. Idle check-ins buy 5+ unlocks in two minutes (96% of Idle runs).** They are mostly 30–150c recipe unlocks bought from a full offline wallet. Harmless, but a burst of recipe toasts; a batched "3 new recipes" toast would read better.
- **m6. Hour-1 cadence.**
  - Active: 4 meaningful unlocks in the first ~10 min of play (plots, worker #2, saw).
  - Then the gap between meaningful unlocks grows to a median 18 min (p90 23 min), while incremental upgrades remain affordable throughout. So it is not a hard stall: no run ever had nothing meaningful affordable.
  - Fix (optional): a mid-priced milestone around 500–1,500c, for example bench #2 at 1,200 instead of 2,000 (`addWorkshopStation.costs.1`).
- **m7. Tutorial "early Go" edge.**
  - If the cart is sent before all 4 tutorial logs are loaded (possible only if the spotlight lets a tap through), the second Stool never comes: the cart waits at home with 2 logs, with no hauler and no auto-go below `tasks.groundLogs` 4.
  - The `sell` step then waits forever ("Your second Stool is almost ready...").
  - Found by the headless bot; the overlay normally prevents it.
  - Fix: on the `sell` step, auto-send a non-empty cart (`s.cart.sendNow = true`) when no stool is in reach.
- **m8. `anchors.ts screenRect` checks only the object, not its parent container.** The tutorial OK anchor resolves while its bubble is hidden, so the test bot saw phantom tips. The overlay could also spotlight hidden targets. Fix: walk `parentContainer` and require `visible` on each.
- **m9. UI overlaps** (no tap blocked, but content hidden):
  - Giant screen: the "A Giant Tree!" tip and the owner sprite cover the Crew panel and its boost button (`screens/23-screen-giant.png`).
  - Sawmill with Upgrades open: the sheet cuts the "New Saw" slot label (`screens/16-sheet-upgrades-sawmill.png`).
  - Shop: the trophy bubble sits on the first row's buy button (`screens/29-screen-shop.png`). Hide it on Shop, or keep its default `y` below the list header.

### Checked, OK

- **Soft-locks:** 0 in 200 runs. No state without coins, stock, workers or growing trees.
- **Stations:** no station blocked for 30+ min of play in the final bot.
- **Numbers:** 0 NaN, Infinity, negative values or overflow (> 1e15).
- **Coin ledger:** sources − sinks = coins exactly in every run (residual 0).
- **Orders:** 0 orders asked for a locked or unproducible item.
- **Offline vs live:** Idle never out-earns Active (116K vs 2.57M a week).
  - Active earns 35K/h live vs 17K/h offline, so playing pays.
  - Offline is 92% of Active's weekly income, 98% of Casual's and 99% of Idle's, as expected for an idle game.
- **Errors:** 0 crashes or exceptions in 200 runs.

## 5. Balance recommendations

The override below pastes into **Admin → Import**: flat `balance.ts` paths, the panel's import format. It is also stored as [balance-override.json](balance-override.json). Every key applies live except the order deadlines, which apply to new orders.

```json
{
  "upgrades.hireWorker.costs.3": 25000,
  "upgrades.hireWorker.costs.4": 150000,
  "upgrades.addBed.costs.1": 8000,
  "upgrades.addBed.costs.2": 60000,
  "giant.hp.birch": 640000,
  "giant.hp.cherry": 4000000,
  "city.deadline.0": 300,
  "city.deadline.1": 900,
  "city.levelXp.base": 350
}
```

| Change | Why |
|---|---|
| `hireWorker.costs` #4 80K → 25K, #5 1M → 150K | M1: workers are the bottleneck; targets day 2–3 and day 5–7 |
| `addBed.costs` 25K → 8K, 300K → 60K | Beds gate hires from #3 on (`noBed` is the top bottleneck on most days) |
| `giant.hp` birch 400K → 640K, cherry 2.5M → 4M | M3: Birch and Cherry fell 5× faster than their targets; spacing them shrinks the dead zone before Maple |
| `city.deadline` [180, 480] → [300, 900] | M2: orders fit a session |
| `city.levelXp.base` 400 → 350 | M2: Village 3 nearer day 2.75 (300 overshoots once deadlines are longer) |

**Measured effect.** Same bots, 20 runs per persona, 7 days, run with `npm run playtest -- --override reports/playtest-2026-12-15/balance-override.json`; output in [proposal/](proposal/):

| Metric (median since start) | Active now | Active proposed | Casual now | Casual proposed |
|---|---|---|---|---|
| Worker #4 | 5.3 d | 3.3 d | never | never |
| Worker #5 | never | 6.7 d | never | never |
| Village lv 2 | 1.9 d | 1.8 d | never | never |
| Village lv 3 | 5.3 d | 2.3 d | never | never |
| Village lv 4 | never | 30% of runs | never | never |
| Giant Oak felled | 1.7 d | 1.8 d | never | never |
| Giant Birch felled | 2.3 d | 2.3 d | never | never |
| Giant Cherry felled | 3.8 d | 4.8 d | never | never |
| Giant Maple felled | never | never | never | never |
| Bench #3 | 2.7 d | 2.5 d | 2.8 d | 2.8 d |
| Plot #6 | 6.5 d | 5.5 d | never | never |
| Orders delivered / expired | 37% / 62% | 40% / 59% | 4% / 90% | 5% / 88% |
| Coins earned in 7 days | 2.57M | 3.76M | 0.51M | 0.51M |
| Workers at day 7 | 4 | 5 | 3 | 3 |
| Runs with a >24 h gap without a meaningful unlock | 44% | 40% | 0% | 0% |
| Workshop "No worker" share of play | 74% | 68% | 50% | 48% |

**Diamond spender:**

| Metric | Now | Proposed |
|---|---|---|
| Worker #4 | 4.5 d | 2.4 d |
| Coins earned in 7 days | 3.50M | 5.03M |

**What the measured results show:**
- **Hitting the targets:** Active now meets the worker targets (#4 at 3.3 d, just outside ±30% of 2.5 d; #5 at 6.7 d, inside day 5–7) and Village 3 (2.3 d vs 2.75 d). Village 4 opens in 30% of runs, so the level-4 recipes appear in week 1.
- **Unchanged:** Village 2 (1.8 d), the Oak and Casual/Idle progression. These are gated by crew assignment and order expiry (code fixes M2/M3), not prices.
- **Checks:** still 0 soft-locks and 0 bad numbers, and Idle still never out-earns Active.
- **Iterations:** a first version also cut Oak HP to 12,000 and used milder worker prices (#4 40K, #5 300K, beds 12K/100K, XP base 300). Its 20-run results (Active): Worker #4 4.3 d, Worker #5 never, Village 3 1.9 d, Village 4 3.4 d, Oak 1.8 d, coins 3.27M. Only the v2 run's data is kept in proposal/. The Oak HP cut changed nothing (Oak still falls at day 1.8, waiting for a crew), so it was dropped. That version moved Worker #4 only to 4.3 d and Worker #5 not at all.

Code fixes from §4 that no balance override can express: B1, M3 (crew prompt), M4, M5, m1, m7, m8.

## 6. UI / flow (visual smoke run)

**Setup:** Chrome headless 375×812 at DPR 2, fresh save via `?reset`, time scale via `__game.fast` (dev-only; it already existed, so no game change). Tap targets come from the game's own anchor registry, imported through Vite. Data: `data/visual.json`; 42 screenshots in `screens/`.

| Check | Result |
|---|---|
| Tutorial | 11 steps in 13 s real at ×3, no stuck step; target spotlight always inside the viewport |
| Screens visited | Base, Sawmill, Workshop, Warehouse, House, Forest, Giant Tree, Village, Workers, Shop, Tasks, Map (locked: toast); swipes Base → Forest → Giant → Forest → Base → Village all responded |
| Sheets closing on screen change | Upgrades sheets on Sawmill, Workshop and Warehouse all closed on nav (no panel stays open) |
| Console | 0 errors, 0 warnings; 0 failed requests |
| Frames | 8,329 frames: median 60 FPS, p10 60, min 56; worst frame 34 ms; 0 frames over 50 ms |
| Anchors | No tappable anchor outside the canvas, under the top bar or nav, or overlapping another (>25%) |
| Issues | B1 auto-sell trap, M4 trophy taps, m9 overlaps (above) |

Screens worth a look:
- `screens/08-tutorial-autosell.png`: the "Got it" button next to the AUTO OFF switch (B1).
- `screens/41-play-28min-map.png`, `screens/42-end.png`: ~30 game-minutes later: coins 17, stock full of Stools.
- `screens/29-screen-shop.png`: trophy over the first buy button.
- `screens/23-screen-giant.png`: tip over the crew panel.
- `screens/16-sheet-upgrades-sawmill.png`: the sheet cuts the "New Saw" slot label.

## 7. What works well

- **Tutorial v3:** every mechanic once in ~21 s of play, deterministic in all 200 runs, no stuck step.
- **Production chain:** with the stable layout no station is stuck for long, and worker idle time is 1%.
- **Offline model:** consistent with live play (no idle-beats-active exploit), no number blow-ups, exact coin ledger.
- **Early game (first 10 min):** a quick burst of unlocks (plot #2 at 2 min, worker #2 at 5 min, plot #3 at 6 min).
- **Orders:** never ask for a locked item.
- **Performance:** a steady 60 FPS on the mobile viewport, and a clean console.

## Tooling added

| File | Purpose |
|---|---|
| `scripts/playtest/bot.ts` | Personas and one run |
| `scripts/playtest/playtest.ts` | Pool of at most 4 worker processes; `--runs --days --personas --jobs --out --override` |
| `scripts/playtest/analyze.ts` | Aggregation and targets |
| `scripts/playtest/charts.ts` | Self-contained `charts.html` |
| `scripts/playtest/visual.mjs` | Playwright smoke run; starts its own Vite on :5179 |

- npm scripts: `playtest`, `playtest:visual`.
- New devDependency: `playwright-core`, which drives the installed Chrome or Edge with no browser download.
