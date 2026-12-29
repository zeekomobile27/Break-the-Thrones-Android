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

- [Kloppenheim 05 Pure Sky](https://polyhaven.com/a/kloppenheim_05_puresky) — Greg Zaal and Jarod Guest; 1K photographic sky only, no modern ground objects.
- [Planter Pot Clay](https://polyhaven.com/a/planter_pot_clay) — Amal Kumar; weathered earthenware modeled geometry.
- [Ceramic Pot](https://polyhaven.com/a/ceramic_pot) — see full source creator credits; glazed ceramic vessel modeled geometry.
The original public glTF binary and textures are individually pinned in `art/WORLD-SOURCE-PINS.json`; converted to self-contained GLBs without altering author materials. Pot dimensions are scaled to fit the original merchant table without collision changes.

## Measured Al Hajar mountain relief — Oman, 230 terrain pass

Terrain data courtesy of the U.S. Geological Survey (SRTM). Mapzen Terrain
Tiles public dataset, accessed 2026-12-29 from
[Registry of Open Data on AWS](https://registry.opendata.aws/terrain-tiles/).
[Terrain tile attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
and [Terrarium elevation format](https://github.com/tilezen/joerd/blob/master/docs/formats.md).

- Original tile: [Terrarium 12/2701/1776](https://elevation-tiles-prod.s3.amazonaws.com/terrarium/12/2701/1776.png).
- HTTP source metadata: `srtm/N23E057.tif`; object last modified 2017-11-18 00:23:00 GMT.
- Original PNG SHA-256: `f653a1e45ef5bc86ec9e8808a8d955b69b8667d19f06f631e5b5c22563c0778a`.
- Original pixel window: x=94..237, y=14..157 inclusive, zero-based; all 20,736 samples have zero fractional blue channel. The actual 144×144 signed integer-metre elevations (630–1877m) are losslessly delta-coded, zlib-compressed and base85-encoded in `tools/hajar_dem.py`. Signed little-endian int16 decoded-crop SHA-256: `68774c5a660e6f1286ed3de7d6f096a54c6988d9db583af2b47f833372fe0cae`.
- Crop midpoint approximately 23.2142° N, 57.4496° E (Al Hajar Mountains, near the Wadi Bani Awf area). The game terrain reproduces original DEM samples as mesh vertices after horizontal scaling to a 642m square and vertical scaling by 0.105; the fictional central town survey is flattened, with a smooth 32m apron. This is real measured elevation transformed for gameplay, not a 1:1 survey or a photographic background. No satellite photograph, additional texture, or proprietary elevation dataset is redistributed. No download/account is needed for production builds because the verified elevation samples are preserved locally in source.

### 231 measured relief shading and geological microgeometry

The pinned SRTM crop above remains the macro heightfield. The landscape now spans
890m horizontally (rather than 642m), vertical elevation scale is 0.132, and the
flat central town is buffered by a 24m alluvial strip and a 56m blending apron.
Every original DEM sample outside that apron remains unchanged after this
game-scale transform. Selected higher-gradient DEM intervals are subdivided.
Only those interstitial vertices receive subtle additional scanned rock relief.

Geological microdisplacement source: [Poly Haven Cliff Side](https://polyhaven.com/a/cliff_side),
Dario Barresi and James Ray Cock (photography), Jenelle van Heerden (processing), CC0.
Original [1K displacement map](https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cliff_side/cliff_side_disp_1k.jpg)
SHA-256 `ea5b276f7ecc84e0f8052229499d0db2af56907e26a66768509047fdff3507bd`,
MD5 `c80689a88e38487c36cc92f21b2e1604` matches [official asset metadata](https://api.polyhaven.com/files/cliff_side).
The source contains a compact 64×64 grayscale Lanczos resample, losslessly coded
and hash-pinned in `tools/hajar_dem.py`. It is interpreted as artistically scaled
surface displacement only, not additional satellite-measured local elevation.
No runtime bitmap or background image is added. A static ambient and directional
horizon visibility field is calculated from the actual SRTM relief for mesh
vertex shading. Flat grass and earth remain unoccluded; actual mountain mesh
casts shadows. Fine and macro photographic normal maps expose real rock detail.

### 234 extended measured far horizon

At the same fixed original world sample spacing, the landscape now covers
a 1686.64m square (±843.32m from center) and vertical scale 0.155. The inner
144×144 SRTM samples from above remain exact; the surrounding measured
terrain uses a 4× coarser outer LOD grid to minimize mobile geometry. 10,240
new actual samples are taken from four verified public Terrarium tiles;
the additional values are losslessly encoded in the same offline source.
Their source metadata all reports `srtm/N23E057.tif`.

- [12/2701/1775](https://elevation-tiles-prod.s3.amazonaws.com/terrarium/12/2701/1775.png) SHA-256 `3825add2ef305a76d6247484bb54fda1dca9495b5c7cf25bc75a038ffc681460`.
- 12/2701/1776 remains the original verified tile.
- [12/2702/1775](https://elevation-tiles-prod.s3.amazonaws.com/terrarium/12/2702/1775.png) SHA-256 `9105c2669f28e3cd33bbd94e8df3e4c7f266c54e1fe38b3c572b3c56187fdd78`.
- [12/2702/1776](https://elevation-tiles-prod.s3.amazonaws.com/terrarium/12/2702/1776.png) SHA-256 `72e33817256c8613b6eae4ec3c06be09c946839ca8df06f97b71ac1a6af86c60`.

The 176×176 nonuniform source grid contains the existing 144×144 crop plus
coarse exterior samples in crop-relative positions -64..-4 and 147..207
(step 4), in both axes. The decoded little-endian signed-int16 exterior-only
row-major sample SHA-256 is
`6420df2305ad506645d3534d4791781f3d68ef5a1636fbae11f68792ed31faf5`.
No runtime texture or exterior image added. Genuine larger distant landform,
same scanned PBR material and terrain shadows, no changes to village parcels.
