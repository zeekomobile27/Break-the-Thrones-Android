# LOTV avatar: visual material sources (all CC0, commercial use allowed)

- **MakeHuman anatomy**: the exact official base mesh, adult morph, weights and skeleton pinned in SOURCE.json; CC0 1.0, existing full texts LICENSE.md and LICENSE.ASSETS.md.
- **Skin diffuse UV atlas**: "Light skin male bronze", MargaretToigo, MakeHuman Community, [official CC0 pack catalog](https://www.makehumancommunity.org/assets/assetpacks/skins02.html). The selected file in https://files.makehumancommunity.org/asset_packs/skins02/skins02_cc0.zip is `skins/toigo_light_skin_male_bronze/young_lightskinned_male_diffuse_Bronze.png`, exact archive SHA-256 `1613f1ef3afca53094511d26620ed7cf1d2dedc29ed3d384d60bdebe250698ae`. Modified for close-cropped dark beard and sideburns, subtle eyebrows, skin tone and UV-derived micro-surface relief. Only visible head/neck/hand UV islands map to geometry; no concealed anatomical mesh is exported.
- **Woven linen photo-based albedo and GL normal map**: [Rough Linen](https://polyhaven.com/a/rough_linen), Rico Cilliers / colormass, [Poly Haven CC0 license](https://polyhaven.com/license). Albedo is desaturated and tinted to period-appropriate undyed flax and ochre tones.
- **Leather normal map**: [Brown Leather](https://polyhaven.com/a/brown_leather), Rob Tuytel, Poly Haven CC0.
- Original garment mesh, geometric woven ochre embroidery, cream draped headcloth, fittings and procedural skeletal gait produced for ZEEKO ORG APPS LTD, not copied from any game. Walk and run use the pinned CMU captures described below; idle and finger articulation are authored for this rig.

All downloaded source maps use SHA-256 verification in the generator. No subscriptions, external runtime asset calls, third-party code or paid packages.

## Captured gait and mature fitted anatomy

The data used in this project was obtained from mocap.cs.cmu.edu.
The database was created with funding from NSF EIA-0196217.
CMU's original license permits including the motions in commercial products but
not reselling the motion data directly (https://mocap.cs.cmu.edu/). The two BVH
takes (35_02 walk and 35_17 run/jog) are fetched from the SHA-256-pinned
una-dinosauria/cmu-mocap conversion commit 09a07f54f3bbb58797325f009282d0b2048a2871.
Raw BVH files are not shipped or committed. Steady cycles are selected and
retargeted to the game's own skinned model, retaining actual foot/wrist
trajectories. Finger/thumb curls are independently authored because CMU states
those small joints were not captured. Regional mature face morph components
are from the same exact MakeHuman CC0 commit with checksums in SOURCE.json.
