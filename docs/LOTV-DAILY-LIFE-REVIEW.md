# Daily life — source review

Optional world activities alongside the existing weekly chapter, not daily
cinematics or forced attendance. No streaks, countdowns, notifications,
punishment for absence, real-money purchases, or speculative council/voting
benefits. The reputation is a visible, persistent server ledger for future
social phases; it does not currently buy items or confer a combat advantage.

| Daily activity | Actual qualifying action | Reputation |
| --- | --- | ---: |
| Household provisions | Collect 25 wheat from own farm | 1 |
| Build the valley | Collect 30 combined wood, stone or marble from own production | 2 |
| Valley merchants | Sell one real bundle to NPC market | 1 |

The server records progress atomically within the existing successful strategy
action. Starter resources, purchases, old/replayed operations, failed actions,
local stock estimates, opening a dialog, hiring or moving the same worker do
not create progress. Individual claims are optional: only completed goals
can grant their small fixed reputation, once per server UTC day; a claim
never changes gold or material balances. All four possible reputation points
can be earned through existing free gameplay.

Day projection resets progress/claims only on the next real UTC server date,
never via a client clock or periodic write. Stored reputation survives
rollover or absence. Backward server clock cannot restore earlier claims.
The authenticated same-player strategy transaction validates request ID,
revision, task, quote version and day before the private write. Exact
replays return the original receipt even after midnight; stale previous-day
requests cannot claim the new day's task. Each new registration or old
account starts with absent daily data and receives a read-only projection;
no live migration or account rewrites required. Existing scenario/story,
heroes, starter, market, production and village state remain intact.

The existing Missions HUD continues opening the weekly chapter. A visible
Today’s Work button leads to the separate bilingual life panel when the
server returns a valid daily receipt; users can return to the chapter. The
client never advances progress or reputation locally, retains the request
identifier across uncertain responses, and rejects mismatched receipts.
Older servers remain weekly-only.

Backend tests cover actual action evidence, failed/forged actions,
idempotency, race/retry, rollover and backward clock, legacy accounts and
resource/state preservation. Godot live fixture covers the actual Missions
button, daily/weekly switching, AR/EN, pending and lost-response retry,
server claim and day rollover. This is source review only: no live server
deployment, production publishing, or real account testing.
