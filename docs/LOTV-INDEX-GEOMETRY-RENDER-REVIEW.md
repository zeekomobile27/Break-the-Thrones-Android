# Offline graphical vertex indexing A/B

Test-only branch on d3ed873. No production export references, dependencies, signed work, live changes or additional CI. Run in the already imported project with actual graphical Godot (e.g. local xvfb software renderer) at 540x960:
```sh
set -o pipefail
export LOTV_INDEX_RENDER_OUTPUT_DIR=/your/scratch/index-render
xvfb-run -a godot --path godot --rendering-method gl_compatibility --script res://tests/index_geometry_render_review.gd 2>&1 | tee index-render.log
! grep -E 'SCRIPT ERROR|Parse Error|Assertion failed|STRESS FIXTURE: attempted' index-render.log
grep 'PASS INDEX_RENDER' index-render.log
```

Actual existing production entry + synthetic 100-receipt fixture, zero outbound calls. Build paired original unindexed meshes from original generators, retaining exact indexed source material references. Rebind only repeated tree, crop, foliage and bird mesh resources in the loaded scene; check all per-node transforms/flags, actual MultiMesh buffers and count unchanged. No camera or scene layout change. Freeze simulation/animation and nearly freeze shader clock in the test process. Same default private estate and same exterior owner close pose. Three alternating paired trials, warm 1 completed frame after every switch, sample two completed frames per mode, report wall samples/counters and medians. Original and indexed pictures for each viewpoint; compare decoded pixels and inspect as actual rendering (allow shader clock/dynamic backend residue to be reported, never assume equality). Same triangles and draw/shadow counters expected, no phone FPS claims. Desktop software timing may show no reliable difference and is not evidence for handset GPU behavior. No additional render pipeline or production behavior is changed by this probe.
