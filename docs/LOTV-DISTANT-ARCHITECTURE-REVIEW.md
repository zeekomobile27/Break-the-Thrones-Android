# Opt-in distant architecture submission review

This candidate is **disabled by default**. Only the explicit local 100-occupied fixture calls `enable_distant_architecture_review()`. It needs real graphical A/B evidence before adopting the mode in production. It changes no server/receipt schema, levels, camera pose/motion, sun, shadow configuration, palette, architecture, skin, or parcel selection.

Identical existing wall/keep MeshInstance3D assets inside small 2×2-plot cells are grouped by exact mesh resource and geometry flags. Cells do not cross the large center avenue. Every instance uses the original authored transform, shared materials, layers, shadow casting, GI mode, LOD bias and culling margin. Skinned, overridden, custom-bounds or visibility-dependent sources are excluded. Singletons remain originals. Original per-lot nodes, bounds, resources and selection stay intact.

The review activates only at the actual world camera distance ≥160m, restores the original submissions below 144m, and restores them before private view transitions. A changed authoritative plot invokes invalidation **before** freeing its original visual: all original sources are shown, previous batches freed, then replacements are built normally. Rebuild is deferred until a new distant overview. There is no stale alternate geometry or invented owner state during a receipt.

## Test

With actual generated/imported art installed, run the local synthetic fixture:

```sh
timeout 240s godot --headless --path godot --script res://tests/occupied_village_stress.gd
```

Optional actual rendered A/B at 540×960:

```sh
export LOTV_STRESS_OUTPUT_DIR=/tmp/lotv-distant-architecture-review
mkdir -p "$LOTV_STRESS_OUTPUT_DIR"
timeout 360s xvfb-run -a -s '-screen 0 720x1280x24' godot --path godot --rendering-method gl_compatibility --script res://tests/occupied_village_stress.gd
```

Compare full-entire-village.png to full-entire-village-instanced.png, same geometry/camera/receipt. Test checks every original instance transform and shared mesh, actual GPU buffer transforms when graphical, identical shadow flags, close view restoration, no ownership/node changes, invalidation before old stage visual replacement, rebuilt source validity, and private/village fallback. Desktop renderer counts/wall times are not handset FPS.

Expected potential reduction: with 100 occupied plots, identical walls can group into approximately 30 small cells rather than 100 separate submissions, retaining all original triangles. Mixed stage keeps may group less often; a uniformly early-stage village may group much more. Batch AABBs could submit extra triangles near a cell edge or alter automatic distant mesh LOD; only adopt if actual full overview shadow/visible counts and screenshots show an improvement with no visible quality loss. First build/rebuild time is printed separately to evaluate stutter risk.
