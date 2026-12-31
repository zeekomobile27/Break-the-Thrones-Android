# Exact farm resources and material setter review

This review changes only the generation and reuse of existing per-plot farm surfaces and skips material assignments that already equal their intended values. It does not alter camera, lighting, shadow flags, tier thresholds, picking, receipt authority, or any server state.

* A single immutable soil PlaneMesh/material and border BoxMesh/material are reused within the village scene. Each plot still owns its individual soil/border MeshInstance nodes and exact transforms.
* A single ArrayMesh is generated for each farm tier using the old seven-branch vertex/UV/normal formula. Tier 2 and 3 share the identical original crop material; tier 1 retains its distinct color. Each plot still owns its own MultiMesh buffer and exact instance transforms/count.
* Material filtering sets anisotropic filtering only if it differs; normal scale is clamped to 0.20 only when it exceeds it. Resulting settings are identical to the previous code.

## Offline A/B

Before this review, root's actual headless desktop run of the original 100-member synthetic fixture on the ambient+hero source reported:

- Authored raw geometry (before culling): 8,573,941 triangles, 2,611 surface submissions, 248 unique mesh resources, geometry tree 3,524 nodes, global static memory 204,084,249 bytes.
- Single-member scene construction 632.361ms; 100-member receipt construction 192.858ms; two stage updates 26.157ms.
- Contract passed 100 occupied plots, 20 NPC homes, 80 reserves, shared keep models, real camera pan and exact receipt updates, zero network.

Run the unchanged original fixture counters on this source, using previously imported art:

```sh
timeout 240s godot --headless --path godot --script res://tests/occupied_village_stress.gd
```

The old fixture has 34 expanded farms, all with farm tier 1. It previously created four independent mesh resources per farm (soil, two borders, crops). Exact sharing should reduce this to three resources, i.e. 133 fewer unique farm mesh objects, while retaining identical triangles and instance counts. This is a static prediction, not a measured result. The test validates exact soil/border dimensions, all 42 leaf vertices and UVs, material properties and per-lot independent buffers; optional real graphical rendering validates actual GPU instance transforms. Additional local-only receipts exercise all three farm tiers and verify only four affected visual nodes rebuild.

Compare the measured resource counts and receipt construction wall times, not desktop wall milliseconds as handset FPS.

## Verified headless A/B result

Three alternating same-environment Godot runs per candidate: median 100-member receipt 111.686 → 95.930 ms (about 14% less); single boot 582.976 → 562.008 ms; two changed levels 9.981 → 8.631 ms. Timings varied across runs and are not phone performance. Unique authored plot mesh resources fell 248 → 115; authored base triangles (8,573,941), surface submissions (2,611), and instance counts stayed exact. Cache contract passed 34 independently owned MultiMesh buffers, tier1/2/3 vertices, UVs, materials, sizes and four receipt changes. All fixtures had zero network requests.
