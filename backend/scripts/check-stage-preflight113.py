#!/usr/bin/env python3
import importlib.util, json
from pathlib import Path

p = Path(__file__).with_name("stage-preflight.py")
spec = importlib.util.spec_from_file_location("stage_preflight", p)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
cfg = {"project_info":{"project_id":"btt-stage-fixture","project_number":"123"},
       "client":[{"client_info":{"mobilesdk_app_id":"1:123:android:abcdef",
                                 "android_client_info":{"package_name":m.PACKAGE}},
                  "api_key":[{"current_key":"fixture"}]}]}
assert m.validate_config(cfg, "btt-stage-fixture") == "1:123:android:abcdef"
def denied(fn):
    try: fn()
    except (ValueError, TypeError, KeyError): return
    raise AssertionError("unsafe configuration accepted")
for project in ["break-the-thrones","demo-break-the-thrones","btt-stage-", "btt-stage-X","btt-stage-fixture/evil"]:
    denied(lambda: m.validate_config(cfg,project))
denied(lambda: m.validate_config(cfg,"btt-stage-other"))
bad=json.loads(json.dumps(cfg));bad["client"][0]["client_info"]["android_client_info"]["package_name"]="com.zeekoltd.breakthethrones"
denied(lambda: m.validate_config(bad,"btt-stage-fixture"))
for ids in ['[]','["OnlyOne"]','["Same","Same"]','["demo-x","Real"]','["Good","bad\n"]','{"a":1}']:
    denied(lambda: m.validate_uids(ids))
assert m.validate_uids('["RealA","RealB"]') == ["RealA","RealB"]
assert "BTT_STAGE_SCHEDULER_ENABLED=false" in m.output_env("btt-stage-fixture",["RealA","RealB"],False)
print("PASS 113 Stage preflight: refuses production, emulator, wrong project/package, mock accounts, duplicates and one-account setup; scheduler disabled unless opt-in")
