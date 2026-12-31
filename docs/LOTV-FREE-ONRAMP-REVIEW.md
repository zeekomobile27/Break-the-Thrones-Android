# Free starter economy: deterministic progression review

Source baseline: exact strategic economy through resident-request review. Simulation uses the real server `strategyAction` transaction domain and private in-memory test records only. The clock is advanced deliberately in a test, not in the production client. No live Firebase account, purchase, paid boost, invented balances, market purchases or external payments are involved. No economy values are changed by this review.

## First five server minutes

| Action | Home level | Gold | Wood | Stone | Marble | Wheat |
|---|---:|---:|---:|---:|---:|---:|
| Fresh account: inherited house | 1 | 500 | 400 | 400 | 80 | 0 |
| Claim permanent starter pack once | 1 | 800 | 650 | 700 | 120 | 100 |
| Upgrade | 2 | 770 | 605 | 650 | 120 | 100 |
| Hire five workers and assign/start all five sites | 2 | 620 | 605 | 650 | 120 | 100 |
| Collect after five complete simulated server-clock minutes | 2 | 630 | 625 | 665 | 125 | 125 |
| Upgrade to level 5 | 5 | 105 | 135 | 135 | 45 | 125 |
| Expand land and establish farm tier 1 | 5 | 55 | 80 | 82 | 45 | 125 |

Each hire costs 30 in-game gold. The first five-minute collection produced 10 gold from the mine, 20 wood, 15 stone, 5 marble and 25 wheat. All five were confirmed by actual server receipts. Upgrading immediately to level 6 is rejected for inadequate resources; no negative account balance or free local grant.

## Optional play rhythms

From that exact starting position, each test collects all five sites and upgrades as soon as the cost is affordable. Storage caps are enforced across unattended periods. The four-visit scenarios use times +0.5, +4.5, +8.5, +12.5 hours each day relative to the session start to avoid requiring overnight play. Times below are elapsed simulated server-clock time since entering the game, excluding real interaction/network delays. These are comparisons, not promises or recommendations for demanding a particular schedule.

| Cadence | Level 6 | Level 7 | Level 8 | Level 9 | Level 10 | Regular visits |
|---|---:|---:|---:|---:|---:|---:|
| Collect every half hour (no trades) | 3h 5m | 6h 35m | 10h 35m | 15h 35m | 21h 35m | 43 |
| Four visits per day (no trades) | 1d 4h 30m | 3d 0h 30m | 5d 0h 30m | 7d 12h 30m | 10d 12h 30m | 44 |
| Four visits per day; sell surplus wheat only | 12h 30m | 2d 0h 30m | 3d 8h 30m | 5d 8h 30m | 7d 8h 30m | 31 |

The market scenario protects at least 100 wheat; each actual transaction sells 25 surplus wheat for 6 gold. There were 125 such sale receipts, with the real server's 20-trade/day limit enforced; no items were bought back. Ending resources are 25 gold, 1,570 wood, 387 stone, 405 marble, and 100 wheat. Extra activities and resident requests are optional and were not needed for castle progression. Reputation is not spendable and was not treated as currency.

## Recommendation

The starter resources support a welcoming, fast transition from level 1 to level 5 while leaving a functioning village and all five workers. From level 6 onward gold is the main constraint; the mine stores at most 60 gold, while other basic resources accumulate more quickly. A player with a realistic daytime-only routine can reach the full level-10 castle in about seven to eleven simulated days without buying anything. Avoid incentives that demand overnight collection; absence does not erase inventory. Do **not** increase starter balances, introduce another free grant, change rates/caps, or adjust prior asset tiers without actual owner feedback on gameplay. Real handset and live two-account tests remain separate.

The deterministic regression in `backend/tests/starter-pack.test.mjs` pins these reviewed baseline values and exact receipts, with three cadences. Deliberate future balance changes should update the baseline transparently.
