# Local cosmetic review integration

Base source: 885aa222886a3318db5697a749db1ae4bef2a1c9 (signed test line).
This integration preserves the approved first hero, historical hero hall,
camera, shadows, backend schema and existing readiness flow.

## Required runtime model asset contract

The normal Android workflow assembles five pinned, real GLBs from
`art/overnight_assets/manifest.json` into `godot/art/overnight/` before import.
No runtime network downloads or synthetic substitute body/decor files.

- `female_warrior.glb`: textured/skinned purple-cloak warrior.
- `wolf_warrior.glb`: textured/skinned wolf-masked warrior, with two unique
  marker nodes `SwordFXStart` and `SwordFXEnd` following its moving sword.
  Cosmetic lightning uses these exact markers, never guessed hand/face points.
- `white_knight.glb`: textured/skinned white-veiled turquoise knight.
- `lion_base.glb`: separately modeled circular stationary pedestal.
- `lion_palace.glb`: ornate lion-head palace and floating rocky underside.
  Optional exact palace child markers `LionCrownArcStart` and `LionCrownArcEnd`
  can define an overhead arc over its sculpted head.

Heroes need actual varying `HeroIdle` and `HeroWalk` skinned animation channels,
positive Y height, Y-up, independently verified GLTF facing direction. A per-model yaw corrects authored orientation (the original first hero requires 180°); the hall/camera/light remain fixed. The preview uses the approved hall and
uniform fit to keep the model grounded; there is no mannequin or image card
fallback as a character. The fixed roster strips can scroll through four
entries. Only selected GLBs load; a shared serial loader drains abandoned
requests before the next one.

Lion models must share their unit scale/front orientation; both independently
grounded and X/Z-centered, with no embedded connecting lightning/stone bridge.
A shared uniform scale fits the existing footprint, while the second model
floats gently on a 7.8-second loop. Four bounded blue cosmetic arc lines,
low dust, and a quiet original synthesized localized rumble add motion without
changing global sunlight/movement. The outdoor lot uses a real tiled mesh with the existing pinned photographic PBR marble maps
inside the existing perimeter walls.

Manifest format:

```json
{
  "format": "lotv-overnight-glb-v1",
  "assets": [
    {
      "filename": "female_warrior.glb",
      "bytes": 123,
      "sha256": "<exact 64 hex digits>",
      "parts": [
        {"name":"female_warrior-part-000.bin","size":123,"sha256":"<exact hash>"}
      ]
    }
  ]
}
```

Use the exact same record format for all five required filenames. Every part,
whole SHA-256, byte count, binary GLB, embedded textured materials, real
geometry and varying animation samples are verified; install/export fails
closed if any required asset is missing. Runtime missing assets do not enable
a preview/equip action, and are not replaced by misleading mock models.

## Ownership and billing boundaries

The three new heroes are previews only. No shard, purchase, ownership,
inventory or readiness request is created for them. Existing confirmed
server readiness remains restricted to the original road companion.

The castle skin has an isolated 3D store preview and a reversible local
free visual-test action. A current authenticated own-seat receipt is required.
It applies to the local player's own exterior plot and private keep without
changing their tier, resources, buildings' gameplay, server receipts or
other players' plots. It resets at sign-out or scene/session change.
No permanent ownership, $350 purchase flow, stat benefit or server grant is
implemented. No Play release or server deployment is intended for this test.

## Validation

`overnight_cosmetics_smoke.gd` runs the actual three hero previews plus the
store-to-own-plot/estate routes with real imported assets, fixture-only account
receipts and no production network writes. The existing workflow runs headless
and native GL compatibility checks and produces nine actual engine screenshots
under the normal visual review artifact (plus actual wrist close-ups when named wrist bones are present). `overnight_missing_asset_review.gd`
is an isolated test only (not run against a normal complete bundle and never
included in the Android export).
