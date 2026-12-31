# Layan – original adult female character art review (not gameplay)

A distinct woman for the already published weekly market-request beat. This
source is not a repainted male resident or transferred commercial character.
Anatomy is built directly from the original MakeHuman mesh, CC0 adult female
morph and authentic anatomical skeleton/weights, with independent face
proportions and original period-inspired modest wardrobe. The wardrobe is a
loose full-length madder-dyed linen gown, long sleeves, woven flax trim, dark
indigo draped headscarf and closed leather shoes. It avoids contemporary
fashion and royal ornament; face and hands only are exposed. Facial skin is
a genuine licensed female UV photograph, but all texels unused by the
exported face/hands are overwritten (no concealed-body surface or hidden
anatomy texture is retained). Original fabric uses a licensed woven linen
texture and normal map; geometry, cut and restrained gestures are authored.

## Verified pinned sources
- MakeHuman Community repository commit `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`
  (CC0 assets, see upstream LICENSE.ASSETS.md). Female adult target Git blob
  `9d1f0cbeedc9a6a51abe33f1ebb5fa7c5a7edbf1`, head oval
  `66d8131706f7a95b763171c336801a76710f2971`, head age adjustment
  `54440c85e23e77fa51bc0585e324806deac24e4f`; the wrapper verifies all
  pinned source data and byte lengths.
- Official Toigo adult female bronze diffuse within MakeHuman Community
  CC0 female skins archive (skin pack URL
  https://files.makehumancommunity.org/asset_packs/skins01/skins01_cc0.zip,
  SHA256 `7495ab99287053bd19ff1636114e64b608994d9f7437fea6cc75ea387f96dba9`).
  Verified archive 104,227,958 bytes; exact selected PNG 4,172,187 bytes,
  SHA256 `535535f30bacd42111590df4b03cf3b6bcdb7db18f336ce670665ec332ab3e0b`.
  Only the exact chosen licensed asset is used; never render the hidden
  source body or ship the pack. The wrapper checks explicit metadata license.
- Poly Haven Rough Linen CC0 (existing project's pinned diffuse/normal),
  original garment textures derived from the real woven grain and hue.

Actual input preflight measured female height 1.60731m; source-selected face
4,235 vertices, both hands 1,636 vertices each, upper helper 1,352, closed
shoe helpers 244 each, all genuine weights with zero unbound vertices.
Proposed neutral/speaking arm targets and foot targets are reachable without
stretching (minimum leg margin 28.5mm; arm margins 91.5–154.2mm).

## Review-only generation and verification
After the ordinary review checkout's game assets are available, run:
```
blender --background --factory-startup --python-exit-code 1 \
  --python tools/generate_layan_review.py -- \
  --output godot/art/character/layan_review.glb \
  --cache-dir /absolute/path/to/layan-review-cache
python tools/verify_layan_review.py godot/art/character/layan_review.glb
godot --headless --path godot --editor --import
godot --path godot --rendering-method gl_compatibility \
  --script res://tests/layan_art_review.gd -- \
  --output-dir=/absolute/path/to/layan-screenshots
```
The generator exports true skin weights and three authored skeletal clips
(Idle, Listen, Speak; no fabricated lip sync), and evaluates 9 sampled
actual deformed mesh poses per clip. Face/scarf, hands/outside cuff, hand
through gown/scarf, non-seam gown/scarf/shoe intersections, below-floor
shoe depth and resource budgets must all pass. Small intended sewn cuff/
waist/hem/collar seam contacts are classified separately; full visual review
remains mandatory. Reviewer verifies exact artifact hash, one genuine skin,
normalized weights and three real animation tracks. The actual market scene
review is on-demand and uses unchanged approved game camera and lighting,
plus a separate **test-only** diagnostic camera of the full body and face.
Five actual rendered frames must be inspected. If numeric gate fails the
artifact remains diagnostic only; never ship a placeholder.

Nothing is integrated into live game or Android shipping flow. No hero combat
or purchase, no invented progression state, no future-story details. The
artifact is a review-only candidate; only after actual numeric and rendered
quality approval may the game load it on demand in an authenticated story
scene. Do not preload it, and do not include any UV source archive in an APK.


## Lossless animation-channel compacting
The Blender bake initially retained redundant translation/rotation/scale
channels for every bone. The compactor drops a channel only when every
sample equals that node's exact original static TRS within 1e-6 (quaternion
sign equivalence allowed; CUBICSPLINE is never pruned). Constant non-rest
pose channels and all actually moving channels are retained. Every retained
animation input/output sample byte, mesh attribute/index, skin inverse
bind and image payload is fingerprinted before/after repacking; original
node TRS is unchanged. The numeric report is re-bound to the compacted GLB
hash and records before/after counts and measured maximum rest error.
Existing valid R4 review-only output may be copied to a separate path
(with its matching JSON) and compacted without rerunning Blender:
```
python tools/compact_layan_review.py /absolute/layan_review_compacted.glb
python tools/verify_layan_review.py /absolute/layan_review_compacted.glb
```
If still over the 70-channel-per-clip budget, the verifier fails; do not
loosen the budget or discard meaningful constant poses. Numeric clearance
and actual rendered review remain required.
