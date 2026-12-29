# LOTV historical village realism asset provenance

The original LOTV commissioned/generated village geometry and authoritative layout are retained (same layout revision, same building doors, stall and well positions). Reconstructed sandstone landscape, pinnae/date-palm trunks, and stone socles are authored using the deterministic mesh code in `tools/world_realism.py`. No paid assets or user identity data are added. Two openly licensed pottery models and a photographic sky are described below.

Photographic PBR maps (1K, diffuse, OpenGL normal, roughness) are redistributed under [Poly Haven CC0](https://polyhaven.com/license). Their original asset pages and source authors are credited here; CC0 permits commercial use and modification. The generator uses original public asset HTTPS URLs and verifies content pins before any use.

- [Sand 01](https://polyhaven.com/a/sand_01) — Rob Tuytel.
- [Rough Plaster 03](https://polyhaven.com/a/rough_plaster_03) — Rob Tuytel.
- [Sandstone Blocks 04](https://polyhaven.com/a/sandstone_blocks_04) — Rob Tuytel.
- [Cliff Side](https://polyhaven.com/a/cliff_side) — Dario Barresi and James Ray Cock (photography), Jenelle van Heerden (processing).
- [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) — Rob Tuytel.
- [Worn Rock Natural 01](https://polyhaven.com/a/worn_rock_natural_01) — Dimitrios Savva (photography), Rob Tuytel (processing).
- [Wood Planks Dirt](https://polyhaven.com/a/wood_planks_dirt) — Rob Tuytel.
- [Dirt Aerial 03](https://polyhaven.com/a/dirt_aerial_03) — Rob Tuytel.

- [Hessian 230](https://polyhaven.com/a/hessian_230) — colormass (photography), Rico Cilliers (processing). Scanned woven fibers for all cloth normal/roughness maps and sackcloth diffuse; original dyed palette retained.

Original village wares are reconstructed in `tools/world_props.py`, including hand-thrown pottery and actual modeled vessel rims and interior walls, clay/copper wares, date fruit, woven baskets, textiles and sacks, furniture cushions/wall hanging, timber/iron fittings and rope. No modern artifacts.

The asset pages provide complete creator credits. This package does not contain a claim of photorealism or any proprietary engine assets.

## Architectural refinement pass
- [Plaster Stone Wall 01](https://polyhaven.com/a/plaster_stone_wall_01) — Charlotte Baglioni.
- [Rustic Stone Wall](https://polyhaven.com/a/rustic_stone_wall) — Dimitrios Savva.
- [Palm Tree Bark](https://polyhaven.com/a/palm_tree_bark) — see complete asset page creator credits.
All are pinned CC0 photo maps. Original local architecture is preserved geometrically; deterministic new rafters, reeds, stone piers and window surrounds are designed within the same footprint. This is not a claim that the village is scanned photogrammetry.

- [Kloppenheim 03 Pure Sky](https://polyhaven.com/a/kloppenheim_03_puresky) — Greg Zaal and Jarod Guest; 1K photographic sky only, no modern ground objects.
- [Planter Pot Clay](https://polyhaven.com/a/planter_pot_clay) — Amal Kumar; weathered earthenware modeled geometry.
- [Ceramic Pot](https://polyhaven.com/a/ceramic_pot) — see full source creator credits; glazed ceramic vessel modeled geometry.
The original public glTF binary and textures are individually pinned in `art/WORLD-SOURCE-PINS.json`; converted to self-contained GLBs without altering author materials. Pot dimensions are scaled to fit the original merchant table without collision changes.
