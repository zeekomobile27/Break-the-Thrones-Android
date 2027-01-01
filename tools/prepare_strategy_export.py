"""Add all statically named production resource dependencies to both selective exports.

Godot 4.8's selected-resource export did not follow a texture preload in
village.gd. The editor project passed, but the shipped script could not parse.
Use the exact selected production scene/script closure (not a blanket export).
"""
import json, pathlib, re, struct
ROOT=pathlib.Path(__file__).resolve().parents[1]/"godot"
PAT=re.compile(r'"(res://[^"\n]+)"')

def references(selected):
    pending=list(selected)
    seen=set()
    while pending:
        name=pending.pop()
        if name in seen:
            continue
        seen.add(name)
        source=ROOT/name.removeprefix("res://")
        if not source.is_file():
            if name=="res://config/runtime.json": # created only in protected CI step
                continue
            raise RuntimeError("Missing source asset: "+name)
        if source.suffix in (".gd",".tscn",".tres"):
            for resource in PAT.findall(source.read_text(encoding="utf-8")):
                if resource not in seen:
                    pending.append(resource)
        elif source.suffix == ".glb" and source.parent == ROOT/"art/overnight":
            # Godot extracts embedded GLB image bufferViews under these
            # model-specific names during import. Include only those actual
            # imported textures, not arbitrary art or test fixture paths.
            for image in source.parent.glob(source.stem+"_*"):
                if image.is_file() and image.suffix.lower() in (".png",".jpg",".jpeg",".webp",".ktx2"):
                    pending.append("res://"+image.relative_to(ROOT).as_posix())
        elif source.name in ('reference_tree.glb','reference_tree_far.glb','reference_tree_overview.glb'):
            # The real olive detail levels reference the same external
            # texture files. Explicitly include them in both signed packs.
            data=source.read_bytes()
            size=struct.unpack_from('<I',data,12)[0]
            document=json.loads(data[20:20+size])
            for image in document.get('images',[]):
                uri=image.get('uri')
                if uri is not None:
                    p=(source.parent/uri).resolve()
                    pending.append('res://'+p.relative_to(ROOT.resolve()).as_posix())
    return seen

def selected_resources():
    presets=(ROOT/"export_presets.cfg").read_text()
    rows=re.findall(r'(?m)^export_files=PackedStringArray\((.*)\)$',presets)
    if len(rows)!=2:
        raise RuntimeError("Expected two selective Android exports")
    selections=[set(PAT.findall(row)) for row in rows]
    if selections[0]!=selections[1]:
        raise RuntimeError("APK/AAB export lists differ")
    return selections[0]

def main():
    p=ROOT/"export_presets.cfg"
    selected=selected_resources()
    assets=references(selected | {"res://scripts/diagnostics/local_exit_diagnostics.gd"})
    # Runtime JSON is included by the original include_filter, not editor import.
    assets.discard("res://config/runtime.json")
    row="export_files=PackedStringArray("+",".join(json.dumps(x) for x in sorted(assets))+")"
    p.write_text(re.sub(r'(?m)^export_files=PackedStringArray\(.*\)$',lambda _:row,p.read_text()))
    print(f"PASS explicit production resource closure: {len(assets)} selected, {len(assets-selected)} added")
if __name__=="__main__":
    main()
