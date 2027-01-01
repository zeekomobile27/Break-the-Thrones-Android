"""Materialize only the actual production hero panel and own dependencies.

This offline review project tests the exact source Controls, stage and skinned
GLB without packaging Firebase runtime configuration, accounts or world data.
"""
from pathlib import Path
import re,shutil,sys
ROOT=Path(__file__).resolve().parents[1]/"godot"
dest=Path(sys.argv[1]).resolve()
dest.mkdir(parents=True,exist_ok=True)
allowed=("scripts/strategy/hero_", "scripts/strategy/royal_window.gd",
         "assets/castle/icons/","assets/ui/","art/character/road_companion_idle.glb","art/overnight/",
         "scripts/strategy/overnight_assets.gd","scripts/strategy/cosmetic_lightning.gd",
         "tests/hero_showroom_","tests/owner_hero_preview_smoke.gd")
pending=["tests/hero_showroom_owner_smoke.gd","tests/hero_showroom_smoke.gd","tests/owner_hero_preview_smoke.gd"]
visited=set()
while pending:
    relative=pending.pop()
    if relative in visited:continue
    assert relative.startswith(allowed),relative
    src=(ROOT/relative).resolve()
    assert src.is_relative_to(ROOT.resolve()) and src.is_file(),relative
    out=dest/relative;out.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,out);visited.add(relative)
    if src.suffix==".gd":
        pending.extend(re.findall(r'"res://([^"\n]+)"',src.read_text()))
raw=(ROOT/"project.godot").read_text()
# Remove world startup and image links, preserve renderer/display/portrait exactly.
skip=("run/main_scene=","config/icon=","boot_splash/image=")
project="\n".join(line for line in raw.splitlines() if not line.startswith(skip))
(dest/"project.godot").write_text(project+"\n")
print("PASS isolated exact production hero resource closure:",len(visited),"files; no runtime config")
