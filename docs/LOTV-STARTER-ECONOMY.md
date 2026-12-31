# Stage 3 — inherited home, free starter provisions, castle upgrades

Owner instruction, 31 Dec 2026: the player begins in the resident-style
level-one house, then reaches the approved first storey at 2, second storey
at 5, and full castle at 10. Do not change courtyard, camera, lighting,
palace, assets, or old signing/package identity.

## Starting account and provisions

- New registered players receive the inherited level-one house and existing
  baseline endowment of 500 gold, 400 wood, 400 stone and 80 marble, at
  no purchase or deduction. Existing schema-2 players retain their exact
  level, seat, resources and revisions; legacy level-zero accounts can build
  normally at the existing server price.
- Every active verified account, including existing accounts, can tap the
  shared Bag / الحقيبة HUD control and claim the free, one-time
  Heir's provisions / زاد الوريث pack: 300 gold, 250 wood, 300 stone,
  40 marble and 100 wheat. A small gold dot identifies an unclaimed pack.
  The bag displays the server-provided grant, current balance after claim,
  and safe retry/refresh controls. No reward on opening the bag or login.
- The existing authenticated callable validates the action and membership.
  One atomic player-document write credits only that player's resources and
  records the permanent versioned claim marker. Repeat ID replay returns
  the original confirmation; a fresh ID cannot repeat the grant. A snapshot
  or renewed login reads the marker. A missing network response never changes
  a local balance. No payment/ads, cross-account grant, extra public writes,
  realtime polling or additional Firebase function.
- Prior account and village schemas remain version 2; older clients ignore
  the optional receipt field. New UI only enables the bag when the authenticated
  server response contains a valid starter pack.

## Upgrade schedule

The original build and first four upgrades remain the same prices.
The initial build price remains for existing level-zero accounts only.
Upgrades are server-authoritative, consume real resources atomically and
cannot skip levels. The new schedule is:

| target level | gold | wood | stone | marble |
| ---: | ---: | ---: | ---: | ---: |
| 1 (legacy build only) | 10 | 20 | 20 | 0 |
| 2 | 30 | 45 | 50 | 0 |
| 3 | 75 | 90 | 100 | 0 |
| 4 | 150 | 150 | 160 | 20 |
| 5 | 300 | 250 | 270 | 60 |
| 6 | 360 | 300 | 330 | 75 |
| 7 | 430 | 360 | 400 | 90 |
| 8 | 510 | 430 | 480 | 110 |
| 9 | 610 | 510 | 570 | 130 |
| 10 | 720 | 610 | 690 | 160 |

The free starting pack and baseline resources support hiring all five
workers, level 5, initial expansion and farm upgrade. Continued in-game
production and collection (without a paid shortcut) supports reaching
level 10. This is a first-pass economy table for playtesting, not a promise
about actual calendar time; production stock is capped and collection timing
matters. No extra paid services are required.

## Verification and deployment

Tests exercise legacy/new accounts, owner and village membership, simultaneous
claims and transaction retries, permanent idempotency, invalid/forged claims,
server resource limits, stage progression via real worker production, and
latency route parity. Godot production-scene smoke uses an explicitly
test-only session double for the bilingual Bag, real input, unknown outcome
retry, server receipt and level changes. No live Firebase or handset claim
is made from offline tests. The existing callable must be safely updated
before the optional starter field and upgrades 6–10 become available to
real users; do not alter existing live data or deploy without authenticated
scoped access and the owner's standing authorization.
