# Original historical 3D art workbench
Not imported into the Unity production Assets folder: current source revisions
have not achieved the requested visual benchmark. No images from the design
document are used as scene textures or backgrounds.

Original Blender sources:
- family dwelling, courtyard, roof, timber doorway with hinge, interior props,
  water channel, date palms, market shelter; real geometry and procedural maps.
- new anatomically based rigged traveler with period-inspired original clothes,
  idle/walk/run actions. The anatomical mesh/rig/weights/target are the CC0
  MakeHuman **assets** listed with immutable SHA in third_party/makehuman.
  The MakeHuman program source is not incorporated. Generated dressed character
  includes only visible skin surfaces, not the full naked mesh.
- Review renders are Blender results, never APK footage.

Regenerate locally with Blender 4.3.2:
```sh
python third_party/makehuman/fetch_assets.py
blender -b -t 4 --python art/source/build_family_courtyard.py -- art/exports/family
blender -b -t 4 --python art/source/build_historical_avatar.py -- third_party/makehuman art/exports/traveler
```
Generated meshes are not yet visually approved; the next iteration must improve
realistic clothing/skin/hair, material variation, diversity, natural animations
and optimize the final imported village scene. No stock game or old-game assets.
