# Strategy production v2
Production is part of the **existing authenticated** `lotvEnterVillage` callable:
`{"strategy":{"action":"snapshot"}}` or `{"strategy":{"action":"hire_worker","requestId":"unique-request-12345","expectedRevision":0}}`.
No second function, scheduler, external payment, anonymous access, or periodic
write is required.

All mutations send a unique request ID (12–80 ASCII alphanumeric, `_`, or `-`)
and the most recent **ownRevision**. Assigning/unassigning, starting/stopping,
and collecting additionally send `site`; hire does not send a site or count.

| Action | Required state | Effect |
| --- | --- | --- |
| `hire_worker` | ≥30 in-game gold, fewer than five permanent hires | Debit 30 gold, increment hired workers by one |
| `assign_worker` | Built castle, empty site, unassigned hired worker | Assign one worker; does not start production |
| `start_production` | Assigned worker, inactive site | Start server-timed production |
| `stop_production` | Active site | Settle stock, stop; retain worker |
| `unassign_worker` | Assigned worker | Settle stock, stop and release worker to owner's pool |
| `collect_production` | Built castle, nonempty stock | Atomically credit owner balance and empty stock; may collect while inactive or active |

Site IDs and default catalog values:

| Site | Resource | Units per minute | Storage |
| --- | --- | ---: | ---: |
| `farm` | wheat | 5 + farm tier (0–3) | 100 |
| `marble` | marble | 1 | 30 |
| `mine` | gold | 2 | 60 |
| `wood` | wood | 4 | 120 |
| `stone` | stone | 3 | 90 |

All five base sites unlock at castle tier 1. The existing paid-in-resources
farm tier, expansion, and construction rules are unchanged. The server's
catalog defines prices; no unit count, resource amount, elapsed time, UID,
or seat supplied by a client is accepted.

Snapshot/receipt additions:

- `serverTimeMs` is trusted server epoch milliseconds.
- `resources.wheat` is zero when an older record has no wheat field.
- `catalog.production` has `hireGold`, `maxWorkers`, and `sites` (same IDs,
  each with `resource`, `capacity`, and base `unitsPerMinute`).
- `production` has `hiredWorkers`, `availableWorkers`, and `sites` (same IDs,
  each with `resource`, `workers` (0 or 1), `active`, `stock`, `capacity`,
  effective `unitsPerMinute`, `unlocked`, and `nextTickAtMs`).
  `nextTickAtMs` is null when stopped or full. The UI may estimate future
  stock from these server fields; it never credits a resource balance or grants
  a worker. Upon rejection or uncertain network results, request a fresh
  authoritative snapshot and use stable request IDs for actual retries.
- Claim receipt includes `site`, `resource`, and `amount` in addition to
  the existing `requestId`, `action`, and `replayed`.

Whole minutes are calculated on server from the persisted time checkpoint;
partial minutes survive ordinary operations except start/stop, reassignment,
and a farm-rate upgrade. Storage stops accruing at capacity, and collecting
does not expose an infinite offline backlog. No writes occur on an enter/
snapshot of an existing member. A successful production mutation writes the
owner's document only; the shared 100-slot village and public revision stay
unchanged. The owner-specific revision increases on each successful mutation.
The server verifies exact latest receipt retries, rejects stale revisions, and
retains a bounded recent request ID history without separate receipt documents.
Other players see no worker count, stock, UID, or private resource balance.

Legacy schema-2 player records are accepted without production fields and
project zero workers/stock. No mass migration is needed, and old enter/snapshot/
build/upgrade/farm/expand clients preserve their behavior. Existing pricing
and player allocation remain unchanged. Production becomes available in a live
client only after the existing function is updated and verified; local tests
exercise the transaction domain, not live Firebase.

Run `npm test` from `backend` for domain, isolation, retry, capacity and
legacy regression tests.
