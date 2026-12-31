# NPC village exchange — source-review economy phase

Adds an optional exchange to the existing village market and preserves worker
hiring. No purchase is initiated by opening the market, no real money, ads,
social/player trade, private account grants, or additional Firebase services.

| Material | Bundle size | Buy (gold) | Sell (gold) |
| --- | ---: | ---: | ---: |
| Wheat | 25 | 14 | 6 |
| Wood | 20 | 16 | 8 |
| Stone | 20 | 20 | 10 |
| Marble | 10 | 24 | 12 |

Prices are server-supplied, fixed integer bundles, never supplied by the
client. Buy always costs more than sell; a round trip loses gold and cannot
mint materials. Selling own surplus is useful but does not replace
production: for example, producing 25 wheat takes 5 minutes at the base farm
rate, worth 6 gold; the mine generates 10 gold in that same interval.
Each verified player has up to 20 trades per UTC server day, counting both
buy and sell. The account's one-document counter is read/projected, not
updated on timers or snapshots. A backward server clock cannot restore the
spent allowance. No account receives resources simply for logging in.
Legacy level-zero accounts unlock exchange after their normal first build.

Market requests share the strategy transaction/revision/last-receipt history.
They specify only direction, whitelisted good, quote version, expected
revision and request ID. The server checks membership and quote, then debits
and credits the player's existing balances atomically and increments the
private counter. Duplicate or concurrent requests cannot double credit or
debit. No village or unrelated player writes. Story, heroes, existing
starter and production state are preserved.

Client uses the existing market arc and production dialog; the user sees the
confirmed balance, bundle quantity, buy/sell price and remaining allowance.
The UI blocks unaffordable and capped trades, preserves original request ID
on uncertain network response and accepts a receipt only with the expected
good, quantity, price and version. No balances are edited locally.
Older servers without the optional market receipt retain current hire-only
behavior. This is a review-only source patch and no deployed/live behavior
or Play publication is claimed. 
