# LORDS OF THE VALLEY – Godot original art
This is the new LOTV project's original Blender-authored historical village and dressed, rigged traveler converted to open glTF 2.0 meshes, not the prior Break the Thrones assets or flat screenshots. See repository art/README.md and third_party/makehuman/LICENSE.ASSETS.md for the source work and attribution. The village's geometry, collider positions and door/market coordinates match the backend's lotv-village-001-8ff575a7c86f scene revision.

Regenerate with Python 3 and Blender 4.3.2:

    python3 tools/generate-godot-assets.py
    blender -b -t 4 --python tools/generate-godot-avatar.py

Each GLB contains actual mesh surfaces, embedded textures and materials. The corrected avatar is generated directly from the pinned MakeHuman CC0 anatomy (163 bones), with real opaque CC0 skin and photo-based woven linen textures, face micro relief, geometric gold-ochre embroidery on actual cuff/hem/waist/torso surfaces, draped headcloth, fitted skinned clothing and complete visible head/hands. Three distinct contact-oriented articulated idle, walk and run clips plus standalone facial morphs. The avatar generation uses only hash-pinned public source assets; see third_party/makehuman/VISUAL-ASSETS.md. No runtime dependency on Blender or Unity exists. The avatar's forward direction is +Z in the imported scene; for a Godot -Z-forward character controller rotate its visual child by PI.

Visual approval and real mobile performance, clothing deformation naturalness, facial motion and fidelity still require the approved handset trial. Native scene instantiation, collider alignment, door collision toggling, and actual ankle articulation/material regressions are checked in Godot 4.8's headless runtime.
