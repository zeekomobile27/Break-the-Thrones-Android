# Mounted companion: isolated art review

**Not a production asset or a new gameplay mechanic.** The account-level companion readiness phase is separate. The current game still has no mounted companion/army/attack/paid content. Do not wire this asset into gameplay before both the numerical and actual engine/visual review gates pass.

## What this candidate source does

- Reads the existing generated CC0-backed anatomical resident and existing horse GLBs; validates the pinned MakeHuman source bytes and reuses its actual continuous anatomical clothing helper, original UVs and normalized skin weights.
- Creates **full riding trousers**, not the old short lower-leg underwear. Removes the long standing robe, the very heavy beard-fiber geometry (the original skin map has subtle stubble) and unused second/third outfits. Tailors independent short folded garment panels over the outer thighs in the actual seated pose, inverse-skins them to the original rig, and preserves an existing headwrap, tunic, cuffs, belt and footwear.
- Creates a curved leather saddle from actual horse back surface samples, closed leather strap geometry and solid oval decorative metal stirrups. It does not duplicate the existing horse GLB. Uses existing original PBR materials, no new paid downloads.
- Solves actual limb chains without stretching bone lengths. The isolated mounted Idle and Walk clips use exact authored horse gait durations, 41 samples per clip, real saddle-spin orientation and modest torso counter-motion, with actual wrist/ankle targets. No standing walk animation is relabeled as riding.
- Compacts unused meshes, animation channels, material textures and buffer data; bounds rider+accessory triangles to 55,000. The 163-joint original anatomy is retained to preserve skinning; only changed bone rotations are animated. This is a first candidate for a *single visible companion*, not permission to duplicate three full character rigs in the village.
- Measures all 41 samples per actual Idle/Walk cycle for deep overlap against a conservative animated horse torso cross-section envelope. That approximation does **not** prove exact collision-free cloth. Any deep overlap exits with code 2 after preserving the review asset and audit for repair, never a ready status.

## Build only in an isolated review checkout

Generate the ordinary project assets with the existing pinned pipeline first. Do not replace approved scene assets or alter camera/lighting. NumPy is used by the isolated generator; no additional service or model source is needed.

```bash
python tools/test_mounted_rig_math.py
python tools/build_mounted_companion.py \
  --horse godot/art/character/estate_horse.glb \
  --resident godot/art/character/reference_resident.glb \
  --makehuman third_party/makehuman \
  --out-dir godot/art/character
python tools/verify_mounted_review.py --assets-dir godot/art/character --require-clearance
```

Output files are `mounted_companion_review.glb` and `mounted_companion_review.json`. The generator refuses to overwrite an existing review output. If it fails clearance, preserve those files for art review or use a fresh output directory after correction. **Do not modify export presets or production asset manifest to ship a review candidate.**

## Actual Godot review

Import the generated candidate using the same renderer configuration and asset pipeline as the game. Use an available display/renderer, not `--headless`. The test opens the actual private courtyard with a test-only account receipt; it uses the existing castle camera, real horse wrapper and true Spine bone pose, attaches the rider using a scale-free bone delta, and checks the actual imported rider pelvis against the saddle anchor. It renders an idle frame, five walking frames and an approved-distance frame.

```bash
godot --path godot --editor --import --headless
godot --path godot --script tests/mounted_companion_review.gd -- --output-dir=/absolute/review/screenshots
python tools/verify_mounted_review.py --assets-dir godot/art/character \
  --require-clearance --engine-dir=/absolute/review/screenshots
```

The second command must be run with a real graphical renderer (for example the existing X virtual display on CI). A headless nonrendering run cannot establish visual quality. The verifier checks hashes, animation track limits, triangle budget, numerical gate, actual scene screenshot files and attachment error. The report always keeps `visual_approved:false` until real screenshots are reviewed. Check seated anatomy, cloth placement, feet and hands, tack, synchronized walk without foot sliding, posture and materials at near/far approved zoom. If any mesh intersects or looks wrong, revise garment/stance; no flat sprite, hidden proxy, or rotated standing character.

## Preconditions for actual integration

- Require clean per-frame numeric overlap report including no deep boot/trouser/side-flap intersection, real render screenshots, actual game-engine rider matching the horse motion, and visual inspection.
- Compare actual renderer draw calls, triangles, shadow work, memory and size versus approved baseline. Do not report cloud rendering as handset FPS.
- Integrate only one first companion in the approved scene and reuse the common assets. No movement or travel entitlement from visual preview, and no attacks or paid features.
- Do not put unreleased script or future story details in GitHub. This branch contains technical art pipeline and tests only.


## Revision 2: reins and legibility
Review feedback from run 52876131604: seated anatomy and attached pelvis passed;
the warm horse coat looked almost black at the approved camera and the rider's
hands were visibly open. This isolated review revision lowers both wrists,
curls the existing anatomical finger joints into a loose grip, and derives two
small leather reins from the actual moving thumb/middle-finger grip and the
horse head bone's authored mouth-side anchors. Both cheek straps, brow strap
and two metal bit rings have real 3D geometry. The original horse mesh/textures
are retained; only the candidate's coat material instance is tinted to a bay
brown and its stirrup surfaces receive a brighter bronze material. No global
scene material or lighting change.

All 41 sampled Idle and 41 sampled Walk poses are checked again using the
imported Godot skeletons. Endpoint error <2 mm, guide-side width >145 mm and
rein-path length 0.50–1.45 m are required, in addition to the original garment
envelope/attachment gates. Those guide checks are neither exact collision
proof nor a replacement for visual inspection. Seven original gameplay-view
captures remain; an eighth diagnostic uses a separate temporary close camera
only in the test scene. No gameplay camera, pan/zoom bounds or palace change,
no production integration. Inspect the screenshot for believable hand grip,
head tack, neck clearance and seated feet before approval.


### Revision 3 coat refinement
Actual revision 2 diagnostic confirms reins, realistic seated posture and
bronze stirrups, but the horse still appears almost black. The review now
creates an instance-only monotonic tonal derivative of its original imported
coat texture (preserving texture detail, patterned socks and alpha) rather than
changing lighting or copying a new horse. Both source and derived sampled
luminance are reported and tested. The separate diagnostic camera is widened
to include the entire muzzle; approved gameplay camera remains unchanged.
The derived texture is review-only and not a new production asset.
