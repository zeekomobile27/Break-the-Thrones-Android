# World caravan and terrain render sources

The shipped WebP assets are already rendered. These scripts are optional offline authoring tools; Android does not need Python, VTK, NumPy, Pillow, or SciPy.

- `python render-caravan-v0.5.19.py <drawable-nodpi-dir> [preview.jpg]` (requires VTK offscreen rendering, NumPy, Pillow). Three atlases, each 1440×1280: eight direction rows, nine pose columns, 160×160 cells. Heading index 0 = north, 6 = east, 12 = south, 18 = west. Walk columns 0–7, idle column 8. Rendered model +X is forward; orthographic camera elevation arcsin(0.58), scale 5.5 model units per cell, ground anchor (0.5, 0.69). Assets have fixed anchor and transparent margins. The image handedness is accounted for by camera azimuth; shipped assets were verified after reordering the first render's rows.
- `python render-sand-v0.5.19.py <drawable-nodpi-dir>` (NumPy, SciPy, Pillow). Periodic seeded noise and subtle wind ripples, flat original sand texture; no baked objects or elevation.

Visual game time and simulated movement speeds are independent of physical horse speed. This is an original stylized 3D prototype, not a production-quality character rig or a competitor's art. Device review and performance profiling remain necessary.
