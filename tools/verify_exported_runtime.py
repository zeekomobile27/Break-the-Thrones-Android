"""Run the actual exported Android resource tree with Godot headless.
No production Firebase config, account, or native Android API is used.
The exact compiled scripts, imported scenes and textures are checked, rather
than just checking names or re-testing the unexported editor checkout.
"""
import os, pathlib, re, struct, subprocess, sys, tempfile, zipfile
from prepare_strategy_export import selected_resources, references
ROOT=pathlib.Path(__file__).resolve().parents[1]
RUNTIME_SMOKES = (
    ("mobile_startup_budget_smoke.gd", "PASS MOBILE_STARTUP_BUDGET actual private-first scene"),
    ("occupied_mobile_render_smoke.gd", "PASS 100 local preview and genuine-format synthetic receipts"),
    ("private_wardrobe_batch_smoke.gd", "PRIVATE_WARDROBE actual fixed scene actors="),
    ("strategy_sync_retry_smoke.gd", "PASS bounded silent exact strategy wire retry"),
    ("lion_storm_visual_smoke.gd", "PASS LION_FULL_STORM_VISUAL"),
    ("house_practice_smoke.gd", "PASS HOUSE_PRACTICE all 20 NPC action cards"),
    ("market_story_stage_smoke.gd", "PASS optional actual market scene"),
    ("owner_hero_preview_smoke.gd", "PASS exact four living portraits"),
    ("hero_showroom_owner_smoke.gd", "PASS approved static showroom + exact four 2D living portraits"),
    ("hero_showroom_smoke.gd", "PASS build/release standing and mounted showroom"),
    ("royal_window_skin_smoke.gd", "PASS Royal window R4: 64 real bilingual Control layouts"),
    ("royal_archive_layout_smoke.gd", "PASS Archive layout R5: 24 bilingual native layouts"),
    ("royal_remaining_layout_smoke.gd", "PASS remaining windows R6: 40 bilingual actual Control layouts"),
    ("route_frontage_smoke.gd", "PASS route-ready visual frontage"),
    ("overnight_cosmetics_smoke.gd", "PASS local integration of four living portraits"),
    ("hero_trial_motion_smoke.gd", "PASS all four exact imported heroes, five skeletal clips"),
    ("hero_archery_smoke.gd", "PASS four original heroes with grounded visual archery"),
    ("palace_practice_smoke.gd", "PASS PALACE_REHEARSAL intact palace control"),
)
# External test-only bases needed by three harnesses. They are never
# placed in the APK/AAB, and pack verification still forbids tests/*.
RUNTIME_TEST_BASES = ("market_live_smoke.gd", "royal_window_skin_smoke.gd", "route_frontage_smoke.gd", "local_castles_preview_smoke.gd")

def verify_marker_contract():
    # Catch a stale expected PASS before the expensive native rendering and
    # signing steps. The actual exported-runtime results must still pass.
    dependencies=set()
    for test, marker in RUNTIME_SMOKES:
        source=(ROOT/"godot/tests"/test).read_text(encoding="utf-8")
        if 'print("'+marker not in source:
            raise SystemExit("Stale exported runtime PASS marker: "+test+": "+marker)
        dependencies.update(re.findall(r'"res://tests/([^"/]+\.gd)"',source))
    if dependencies!=set(RUNTIME_TEST_BASES):
        raise SystemExit("Exported runtime external test fixture contract changed: "+str(sorted(dependencies)))
    for base in RUNTIME_TEST_BASES:
        if not (ROOT/"godot/tests"/base).is_file():
            raise SystemExit("Missing external test-only base: "+base)
    print(f"PASS {len(RUNTIME_SMOKES)} exact exported runtime marker contracts")

verify_marker_contract()
if sys.argv[1:] == ["--check-markers"]:
    raise SystemExit(0)
apk=pathlib.Path(sys.argv[1])
godot=sys.argv[2]
expected=references(selected_resources())-{"res://config/runtime.json"}
def audit(z,prefix):
    paths={n.removeprefix(prefix) for n in z.namelist() if n.startswith(prefix)}
    missing=[]
    for res in sorted(expected):
        p=res.removeprefix("res://")
        if not any(p+suffix in paths for suffix in ("",".remap",".import")):
            missing.append(res)
    if missing:
        raise SystemExit("Missing exported assets: "+", ".join(missing))
    assert "config/runtime.json" in paths, "Production runtime config missing"
    assert "project.binary" in paths, "Expected actual exported Godot project"
    # Godot flattens feature-specific overrides when exporting project.binary.
    # Check the actual APK/AAB configuration instead of trusting source defaults.
    data=z.read(prefix+"project.binary")
    assert data[:4]==b"ECFG", "Invalid Godot project config header"
    count=struct.unpack_from("<I",data,4)[0]
    offset=8
    settings={}
    for _ in range(count):
        key_len=struct.unpack_from("<I",data,offset)[0];offset+=4
        key=data[offset:offset+key_len].decode("utf-8");offset+=key_len
        value_len=struct.unpack_from("<I",data,offset)[0];offset+=4
        settings[key]=data[offset:offset+value_len];offset+=value_len
    assert offset==len(data), "Invalid project config length"
    for key in ("rendering/renderer/rendering_method","rendering/renderer/rendering_method.mobile"):
        value=settings.get(key)
        if key.endswith(".mobile") and value is None:
            continue
        assert value and len(value)>=8 and struct.unpack_from("<I",value,0)[0]==4, "Missing renderer setting"
        string_len=struct.unpack_from("<I",value,4)[0]
        assert value[8:8+string_len]==b"gl_compatibility", "Android requires GL Compatibility, not mandatory Vulkan"
    print("PASS exported Android renderer is GL Compatibility (OpenGL ES; no mandatory Vulkan)")
with zipfile.ZipFile(apk) as z:
    audit(z,"assets/")
    with tempfile.TemporaryDirectory(prefix="lotv-pack-test-") as folder:
        dest=pathlib.Path(folder)
        for n in z.namelist():
            if not n.startswith("assets/") or n.endswith("/") or n=="assets/config/runtime.json":
                continue
            out=dest/n.removeprefix("assets/")
            assert out.resolve().is_relative_to(dest.resolve())
            out.parent.mkdir(parents=True,exist_ok=True)
            out.write_bytes(z.read(n))
        # Source test harness is external, not shipped. It opens the production
        # boot scene and performs a test-only session handoff into the EXPORTED
        # live world, with no real network or security credentials.
        result=subprocess.run([godot,"--headless","--path",str(dest),"--script",
            str(ROOT/"godot/tests/boot_smoke.gd")],capture_output=True,text=True,timeout=90)
        log=result.stdout+result.stderr
        print(log)
        if result.returncode or "PASS threaded world loading" not in log or "PASS private estate and approved external castle switch" not in log or "SCRIPT ERROR" in log:
            raise SystemExit("Exported app runtime smoke failed")
        # Exercise the actual exported UI action flow using a test-only session
        # double, with no credentials or live Firebase production writes.
        production=subprocess.run([godot,"--headless","--path",str(dest),"--script",
            str(ROOT/"godot/tests/live_production_smoke.gd")],capture_output=True,text=True,timeout=90)
        plog=production.stdout+production.stderr
        print(plog)
        if production.returncode or "PASS actual live scene: market arc-hire" not in plog or "SCRIPT ERROR" in plog:
            raise SystemExit("Exported production UI runtime smoke failed")
        # Reproduce the owner's tall Arabic Android locale regression on the
        # compiled APK itself. Click the real button controls, not simulated
        # calculated rectangles; the screenshot bug happened after RTL layout.
        env={**os.environ,"LOTV_TEST_TALL_ROUNDTRIP":"1"}
        tall=subprocess.run([godot,"--headless","--language","ar","--path",str(dest),"--script",
            str(ROOT/"godot/tests/live_production_smoke.gd")],capture_output=True,text=True,timeout=120,env=env)
        tlog=tall.stdout+tall.stderr
        print(tlog)
        if tall.returncode or "PASS 720x1600 Arabic-device actual visual control bounds" not in tlog or "PASS actual live scene: market arc-hire" not in tlog or "SCRIPT ERROR" in tlog:
            raise SystemExit("Exported tall Arabic-device actual controls failed")
        # These external source harnesses exercise the exact signed assets,
        # both actual story/restoration and the on-demand articulated preview.
        # Test-only base class stays outside the shipped APK; stage it only
        # in the temporary extracted runtime, not the export or resource audit.
        for base in RUNTIME_TEST_BASES:
            fixture=dest/"tests"/base
            fixture.parent.mkdir(parents=True,exist_ok=True)
            fixture.write_bytes((ROOT/"godot/tests"/base).read_bytes())
        for test, marker in RUNTIME_SMOKES:
            try:
                result=subprocess.run([godot,"--headless","--language","ar","--path",str(dest),"--script",
                    str(ROOT/"godot/tests"/test)],capture_output=True,text=True,timeout=180,
                    env={**os.environ,"LOTV_TEST_LAZY_MOBILE":"1"} if test=="palace_practice_smoke.gd" else None)
            except subprocess.TimeoutExpired as error:
                for output in (error.stdout,error.stderr):
                    if output:
                        print(output.decode(errors="replace") if isinstance(output,bytes) else output)
                raise SystemExit("Exported runtime smoke timed out: "+test) from None
            log=result.stdout+result.stderr
            print(log)
            if result.returncode or marker not in log or any(word in log for word in ("SCRIPT ERROR","Parse Error","Lambda capture","ObjectDB instance was leaked","ObjectDB instances were leaked")):
                raise SystemExit("Exported story/companion runtime smoke failed: "+test)
        print("PASS actual signed APK production UI with test-only authoritative receipts")
print(f"PASS actual signed APK exported runtime and {len(expected)} resource paths")
if len(sys.argv)>3:
    with zipfile.ZipFile(sys.argv[3]) as aab:
        names=set(aab.namelist())
        candidates=[prefix for prefix in ("assetPackInstallTime/assets/","base/assets/")
                    if prefix+"project.binary" in names]
        if len(candidates)!=1:
            raise SystemExit("No unique Godot install-time asset root in AAB")
        print("Godot AAB resource root:",candidates[0])
        audit(aab,candidates[0])
    print(f"PASS signed AAB contains all {len(expected)} production resource paths")
