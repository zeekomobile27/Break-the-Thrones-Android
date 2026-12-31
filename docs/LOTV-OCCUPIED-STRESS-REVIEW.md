# 100 occupied plots: local synthetic performance review

**Scope:** this test drives the actual production Godot scene using a receipt-shaped, clearly labelled local synthetic fixture. It does not represent live users, call Firebase, sign in, change server data, or publish the game. The fixture transport overrides restoration, strategy requests, HTTP, and per-frame session processing; the test requires zero outbound requests. It is not part of the Android export.

## Run (with existing generated/imported game art)

Geometry-only headless contract:

```sh
timeout 240s godot --headless --path godot --script res://tests/occupied_village_stress.gd
```

Optional genuine graphical desktop comparison (use a suitably configured software or hardware renderer, with a separate output directory):

```sh
export LOTV_STRESS_OUTPUT_DIR=/tmp/lotv-occupied-review
mkdir -p "$LOTV_STRESS_OUTPUT_DIR"
timeout 360s xvfb-run -a -s '-screen 0 720x1280x24' godot --path godot --rendering-method gl_compatibility --script res://tests/occupied_village_stress.gd
```

The test uses 540×960 for graphical runs, report resolution and renderer with counters. Software frame-wall times are **not mobile-device FPS**. No new art generation is required. It compares the same camera in a one-member village and a full 100-seat village, then pans with actual touch input. Tests maintain the exact 100/20/80 layout and check that receipt changes rebuild only the changed architectural stage.

## Existing authored scale (not visible frame geometry)

Per exact generated map GLB asset indexed-triangle counts audited in build 248: referencehome1 19,995; referenceprivatekeep1 19,100; referenceprivatekeep2 28,980; referenceprivatekeep5 38,054; referencecastlewalls 14,782. A 25/25/25/25 occupancy mix therefore has 2,653,225 authored keep triangles plus 1,478,200 wall triangles = 4,131,425 total architectural triangles before imported LOD, frustum culling or shadows. It also adds 200 garden trees, 5,200 frontage flower instances, 200 flowering vine instances, 1,000 garden flower instances, and separate farm/plant/prop geometry. These are authored resource counts, **not per-frame submissions**. The stress script measures actual current generated assets as well as real viewport visible/shadow draw and primitive counts when rendered graphically.

## Bounded optimization to consider after measurement

1. Preserve all four approved near castle meshes/materials, their exact transforms, shadows, picking and receipt-authoritative plot nodes.
2. If overview draw submission dominates, group identical wall meshes (and identical keep meshes within each stage/material combination) into small 2×2-plot spatial MultiMeshes for distant overview mode only. Individual existing mesh nodes remain the authoritative near representation and for all close/intermediate views. Never combine an entire valley in one AABB.
3. Switch representation from actual zoom with conservative hysteresis, without modifying locked camera pose/movement or sunlight. Compare same-view real screenshot and viewport counters. Do not disable real wall shadows.
4. Rebuild only affected batches on authoritative occupancy/stage receipt changes. Show unchanged originals immediately while replacement batches are rebuilt; do not show stale ownership/geometry or grant client-side state. Resource IDs, visual node identity, model bounds and picking remain testable.
5. If initial full receipt construction dominates, consider budgeting construction of distant outdoor plots over frames while the private courtyard is active, prioritizing the owner and immediate view. Preserve receipt metadata immediately; ensure actual models are ready before opening the full exterior. This is a separate change that must pass stress/receipt consistency tests.

No production behavior is modified by this test-only review.
