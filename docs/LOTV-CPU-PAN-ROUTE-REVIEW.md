# CPU-only movement diagnostic

Test-only branch based on exact 2707ff7. No production source/visual lock/workflow/runtime config change. Run actual already-imported project:
```sh
set -o pipefail
godot --headless --path godot --script res://tests/cpu_pan_route_review.gd 2>&1 | tee cpu-pan-route.log
! grep -Ei 'SCRIPT ERROR|Parse Error|Assertion failed|STRESS FIXTURE: (attempted|blocked)' cpu-pan-route.log
grep 'PASS CPU_ROUTE' cpu-pan-route.log
```
Two test-only timing subclasses call the actual production super methods. Private setup duplicates the unchanged factory wiring except substituting the timing subclass; imported estate, meshes, camera and real UI unchanged. The same offline stress session blocks all network access and supplies 100 occupied plots. Real touch events enter the root viewport. Disable duplicate automatic GDScript process callbacks and manually run them at a fixed logical delta of 1/60s, then allow actual queued CanvasItem draw processing; native AnimationMixer and renderer work is not measured by these timers. Profile idle, pan, glide, pinch and overview routes. Verify actual target movement and fixed bases; no camera or input modifications. Report call counts and inclusive p50/p95/max/total function durations, not phone frame times. Nested timings overlap. Process residual = total minus timed top-level camera/UI calls and includes uninstrumented overhead/ambient movement; separate direct actor callbacks and private estate life process, distant architecture policy (not native frustum/LOD). Some headless CanvasItem draw callbacks may not occur; absence does not mean zero real renderer cost. Do not assert actual FPS. Test-only timers add CPU overhead; use relative bottleneck proportions, do not present as production performance.
