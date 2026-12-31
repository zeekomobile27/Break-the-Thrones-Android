# Optional resident request — review-only social/economy phase

One optional rotating request from an actual **existing system-owned resident
house** in each village. The authenticated village ordinal and UTC server
day select the resident index across the real 20 NPC homes (0–19); the
displayed house number is index+1. It is the same deterministic offer within
a village for that day, not a new invented account or an extra 21st home.
Every player can complete their own copy of that offer once; no private
account information is exposed across players or villages.

The rotating material request consumes a small amount of already-owned
surplus:

| Request type | Material quantity | Reward |
| --- | ---: | ---: |
| Household provisions | 10 wheat | +2 valley reputation |
| Dwelling repairs | 8 wood | +2 valley reputation |
| Wall repairs | 6 stone | +2 valley reputation |
| Artisan project | 3 marble | +2 valley reputation |

The reward is the same persistent non-spendable valley reputation ledger
from daily life. It is not gold or a new economic arbitrage path, purchase,
player-vs-player reward, or council/voting entitlement. Reputation from the
three free daily activities remains up to four points/day; this genuinely
optional delivery can add two more, for a maximum of six reputation per day across both optional systems. No streak or punishment for skipping it.
No stock is reserved or charged merely from reading the offer or visiting
a home; quote expiry at new UTC server day rejects any stale delivery.

The contract quote is derived from the verified player membership’s village
ordinal and server time. The existing strategy transaction shares request
ID/revision, validates quote version/id/day and exact resident index,
checks owned inventory, debits material and credits +2 reputation in one
private account document, preserving workers, production, hero, story,
starter, ordinary market and daily task records. No village write, public
profile exposure, scheduled writes, or new cloud service. Exact retry after
a lost response returns the committed receipt; even after midnight it
cannot repeat a debit or reputation award. Backward clock cannot reopen a
previous delivery; existing schema-2 accounts without a contract marker
receive a read-only offer without migration or gifts.

The Missions daily-life panel offers a visit button to the corresponding
real resident home. It reuses that home's normal camera focus and never
opens a transaction automatically. Only the selected matching resident
house's existing context arc has the Resident Request action; all other
resident homes continue to expose their normal info/visit actions. Its
bilingual panel identifies the house, material quantity, owned balance,
reward and optional expiry, and enables delivery only through explicit
confirmation. No local balance changes or simulated NPC delivery rewards.

Source-review tests cover stable and rotating real home identity, actual
produced inventory debit, shared private reputation, existing state,
concurrent and exact retries, stale day, clock reversal, malformed and
forged requests, insufficient material and legacy locked home.
Godot fixture covers the real Missions → visit home → matching context arc,
bilingual UI, no local grant, exact receipt retry and next-day resident
guard. No live deployment, sign/publish or live account tests are implied.
