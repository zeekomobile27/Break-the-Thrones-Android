#!/usr/bin/env python3
"""Build original historical village meshes plus pinned CC0 photographic PBR surfaces.
Preserves the original LOTV server coordinate layout and collider revision.
See art/WORLD-REALISM-LICENSES.md. Requires Python standard library and curl.
"""
import argparse, json, math, struct, zipfile, os, hashlib
from pathlib import Path
from world_realism import MATERIALS, fetch_maps, terrain_mesh, palm_mesh, masonry_details, photo_uv, weather_color
from world_sources import fetch_world_sources
from reference_village_art import residence as ref_home, valley as ref_terrain, council as ref_council, stall as ref_stall
from royal_palace_art import palace as ref_palace
from private_castle_art import castle_keep, castle_walls, court as private_court, private_keep, estate_court, estate_keep
from strategy_architecture import home as strategy_home, terrain as strategy_terrain, council as strategy_council
from world_architecture import wood_uv, historical_ceiling, historical_wall_details
from world_props import PROP_MATERIALS, stall_architecture, market_props, house_life, door_fittings, well_rope

ROOT=Path(__file__).resolve().parent.parent
def align(buf):
    buf.extend(b'\x00' * (-len(buf)%4))
def convert(z, manifest, module, output, photos):
    doc={"asset":{"version":"2.0","generator":"LOTV original geometry with reconstructed nature and CC0 PBR surfaces"},"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"name":module,"mesh":0}],"meshes":[{"name":module,"primitives":[]}],"materials":[],"textures":[],"images":[],"samplers":[{"wrapS":10497,"wrapT":10497,"minFilter":9987,"magFilter":9729}],"accessors":[],"bufferViews":[],"buffers":[{}]}
    buf=bytearray()
    def view(data,target=None):
        align(buf); n=len(doc['bufferViews']); v={"buffer":0,"byteOffset":len(buf),"byteLength":len(data)}
        if target:v['target']=target
        doc['bufferViews'].append(v); buf.extend(data); return n
    def accessor(data,count,ctype,typ,target,bounds=None):
        v={"bufferView":view(data,target),"componentType":ctype,"count":count,"type":typ}
        if bounds:v.update(min=bounds[0],max=bounds[1])
        i=len(doc['accessors']);doc['accessors'].append(v);return i
    texids={}
    def tex(key,data,mime):
        if key in texids:return {"index":texids[key]}
        # Content-addressed files are shared by ALL modules, not embedded anew
        # in each house, stall, palm, door and terrain GLB. Godot imports the URI
        # as an ordinary shared Texture2D resource.
        digest=hashlib.sha256(data).hexdigest()
        suffix='.png' if mime=='image/png' else '.jpg'
        shared=output.parent/'shared_textures'/f'{digest}{suffix}'
        shared.parent.mkdir(parents=True,exist_ok=True)
        if not shared.exists(): shared.write_bytes(data)
        i=len(doc['images']);doc['images'].append({"name":str(key),"uri":f'shared_textures/{shared.name}'})
        doc['textures'].append({"source":i,"sampler":0});texids[key]=i;return {"index":i}
    def original(path):return tex(path,z.read(path),"image/png")
    def photographic(asset,kind):return tex(asset+"_"+kind,photos[asset,kind],"image/jpeg")
    mats={m["name"]:m for m in manifest['materials']};mats.update({n:{"albedo":None,"normal":None,**m} for n,m in PROP_MATERIALS.items()});matids={}
    mats.update({n:{"albedo":None,"normal":None,"metallic":0.0,"roughness":1.0,"color":[1,1,1,1]} for n in ("LOTV_Ceiling_Reed","LOTV_Foundation_Stone")})
    for n in MATERIALS: mats.setdefault(n,{"albedo":None,"normal":None,"metallic":0.0,"roughness":1.0,"color":[1,1,1,1]})
    mats["LOTV_RefGold"]={"albedo":None,"normal":None,"metallic":0.88,"roughness":0.29,"color":[0.79,0.52,0.13,1.0]}
    mats["LOTV_RoyalGilt"]={"albedo":None,"normal":None,"metallic":0.65,"roughness":0.32,"color":[0.94,0.55,0.14,1.0]}
    mats["LOTV_RoyalWater"]={"albedo":None,"normal":None,"metallic":0.10,"roughness":0.21,"color":[0.09,0.39,0.43,1.0]}
    # Light carved limestone and sewn gold thread. Both reuse the pinned
    # plaster/linen normal and rough maps; no new image downloads or atlas.
    mats["LOTV_CarvedStone"]={"albedo":None,"normal":None,"metallic":0.0,"roughness":0.92,"color":[0.86,0.75,0.56,1.0]}
    mats["LOTV_EmbroideredGold"]={"albedo":None,"normal":None,"metallic":0.0,"roughness":0.83,"color":[0.95,0.56,0.06,1.0]}
    def material(name):
        if name in matids:return matids[name]
        m=mats[name]; p={"metallicFactor":m["metallic"],"roughnessFactor":m["roughness"]}
        mat={"name":name,"pbrMetallicRoughness":p}
        if name in MATERIALS and not (module.endswith('Lod') and name=='LOTV_Date_Bark'):
            asset,_,tint,strength=MATERIALS[name]
            p['baseColorTexture']=photographic(asset,'diff')
            p['baseColorFactor']=[*tint,1]
            p['metallicFactor']=0.0
            p['roughnessFactor']=1.0
            # Gray roughness maps use green channel as required by glTF, metal factor zero.
            p['metallicRoughnessTexture']=photographic(asset,'rough')
            mat['normalTexture']={**photographic(asset,'nor_gl'),"scale":strength}
        elif name in ('LOTV_CarvedStone','LOTV_EmbroideredGold'):
            asset='white_plaster_02' if name=='LOTV_CarvedStone' else 'hessian_230'
            p['baseColorFactor']=m['color']
            p['metallicRoughnessTexture']=photographic(asset,'rough')
            mat['normalTexture']={**photographic(asset,'nor_gl'),"scale":0.08 if name=='LOTV_CarvedStone' else 0.45}
        elif name in ('LOTV_Woven_Madder','LOTV_Woven_Indigo','LOTV_Unbleached_Linen'):
            # Preserve historically dyed stripe palettes, replace synthetic cloth bump with real scanned fibers.
            p['baseColorTexture']=original(m['albedo'])
            p['metallicFactor']=0.0
            p['roughnessFactor']=1.0
            p['metallicRoughnessTexture']=photographic('hessian_230','rough')
            mat['normalTexture']={**photographic('hessian_230','nor_gl'),"scale":.7}
            mat['doubleSided']=True
        elif name=='LOTV_Date_Palm':
            # Modeled pinnae carry subtle per-vertex variations; no opaque broad leaf textures.
            p['baseColorFactor']=[0.40,0.50,0.27,1]
            p['roughnessFactor']=0.86
            mat['doubleSided']=True
        else:
            if m['albedo']:p['baseColorTexture']=original(m['albedo'])
            else:p['baseColorFactor']=m['color']
            if m['normal']:mat['normalTexture']={**original(m['normal']),"scale":.65}
        if name=='LOTV_Lamp_Ember':mat['emissiveFactor']=[1.0,.45,.10]
        if 'Palm' in name or 'Barley' in name or name=='LOTV_Dry_Grass':mat['doubleSided']=True
        matids[name]=len(doc['materials']);doc['materials'].append(mat);return matids[name]
    def primitive(name,rows,indices,colors=None,project=False):
        nv=len(rows);ni=len(indices)
        assert nv and ni and max(indices)<nv and all(math.isfinite(x) for v in rows for x in v)
        if project:
            if name in MATERIALS and name != 'LOTV_Distant_sandstone':
                if colors is None:colors=[weather_color(v,name) for v in rows]
                rows=[photo_uv(v,name) for v in rows]
        if module.startswith('Reference'):
            # Weld exactly identical vertices only (including normals, UVs and
            # colors). No detail is removed; indexed faces avoid copying
            # adjacent triangle vertices throughout the stone masonry.
            table={}; compact=[]; compact_colors=[]; remap=[]
            for i,row in enumerate(rows):
                color=colors[i] if colors else None
                key=(tuple(round(x,7) for x in row),tuple(round(x,6) for x in color) if color else None)
                if key not in table:
                    table[key]=len(compact);compact.append(row)
                    if colors:compact_colors.append(color)
                remap.append(table[key])
            rows=compact;indices=[remap[i] for i in indices]
            if colors:colors=compact_colors
            nv=len(rows);ni=len(indices)
        bounds=([min(v[j] for v in rows) for j in range(3)],[max(v[j] for v in rows) for j in range(3)])
        pos=accessor(b''.join(struct.pack('<3f',*v[:3]) for v in rows),nv,5126,"VEC3",34962,bounds)
        norm=accessor(b''.join(struct.pack('<3f',*v[3:6]) for v in rows),nv,5126,"VEC3",34962)
        uv=accessor(b''.join(struct.pack('<2f',v[6],1-v[7]) for v in rows),nv,5126,"VEC2",34962)
        idx=accessor(struct.pack('<%dH'%ni,*indices) if nv<65536 else struct.pack('<%dI'%ni,*indices), ni,5123 if nv<65536 else 5125,"SCALAR",34963)
        attrs={"POSITION":pos,"NORMAL":norm,"TEXCOORD_0":uv}
        if colors:
            assert len(colors)==nv
            attrs['COLOR_0']=accessor(b''.join(struct.pack('<4B',*[round(max(0,min(1,x))*255) for x in c]) for c in colors),nv,5121,"VEC4",34962)
            doc['accessors'][attrs['COLOR_0']]['normalized']=True
        doc['meshes'][0]['primitives'].append({"attributes":attrs,"indices":idx,"material":material(name)})
    for c in manifest['chunks']:
        if c['module']!=module:continue
        name=c['material']
        if (module=='Stall' and name in ('LOTV_Terracotta','LOTV_Unglazed_Pottery')):continue
        if module in ('PalmA','PalmB') or (module=='Landscape' and name in ('LOTV_Distant_sandstone','LOTV_Compacted_Earth')):continue
        raw=z.read(c['path']);nv,ni=struct.unpack_from('<II',raw)
        assert nv==c['vertices'] and ni==c['triangles']*3 and len(raw)==8+nv*32+ni*4
        rows=list(struct.iter_unpack('<8f',raw[8:8+nv*32]))
        indices=struct.unpack_from('<%dI'%ni,raw,8+nv*32)
        # Remove legacy floor sacks (outside blocked table footprint) while retaining the awning.
        if module=='Stall' and name=='LOTV_Aged_Acacia_Light':
            # Old round platter props intersected the new ware; retain table, frame and shelf only.
            indices=tuple(i for j in range(0,len(indices),3) if min(rows[k][1] for k in indices[j:j+3])<1.0 or max(rows[k][1] for k in indices[j:j+3])>1.09 for i in indices[j:j+3])
        if module=='Stall' and name=='LOTV_Unbleached_Linen':
            indices=tuple(i for j in range(0,len(indices),3) if min(rows[k][1] for k in indices[j:j+3])>1.7 for i in indices[j:j+3])
        if module=='House' and name=='LOTV_Aged_Acacia':
            indices=tuple(i for j in range(0,len(indices),3) if not all(2.78<=rows[k][1]<=2.97 for k in indices[j:j+3]) for i in indices[j:j+3])
        if module=='House' and name.startswith('LOTv_Adobe'):
            ceilings=tuple(i for j in range(0,len(indices),3) if all(abs(rows[k][1]-2.93)<.012 and rows[k][4]<-.95 for k in indices[j:j+3]) for i in indices[j:j+3])
            if ceilings:
                primitive('LOTV_Ceiling_Reed',rows,ceilings,project=True)
                indices=tuple(i for j in range(0,len(indices),3) if not all(abs(rows[k][1]-2.93)<.012 and rows[k][4]<-.95 for k in indices[j:j+3]) for i in indices[j:j+3])
        if name in ('LOTV_Aged_Acacia','LOTV_Aged_Acacia_Light'):
            rows=wood_uv(rows,indices)
        if indices:primitive(name,rows,indices,project=True)
    # Opt in only architecture, never landscape, trees, actors or overlays.
    import reference_village_art as build_art
    build_art.BUILDING_MESH_90 = module in {
        "ReferenceHome1","ReferenceHome2","ReferenceHome3","ReferenceHome4","ReferenceHome5",
        "ReferenceEstateCourt","ReferenceEstateKeep1","ReferenceEstateKeep2","ReferenceEstateKeep5",
        "ReferencePrivateKeep1","ReferencePrivateKeep2","ReferencePrivateKeep5",
        "ReferenceCastleWalls","ReferenceMountedCastleWalls","ReferencePalace",
    }
    custom=[]
    if module.startswith("ReferenceHome"):custom=ref_home(int(module[-1]))
    elif module=="ReferenceTerrain":custom=ref_terrain()
    elif module=="ReferenceCouncil":custom=ref_council()
    elif module=="ReferencePalace":custom=ref_palace()
    elif module=="ReferenceCastleWalls":custom=castle_walls()
    elif module=="ReferenceMountedCastleWalls":custom=castle_walls(mounted_gate=True)
    elif module=="ReferencePrivateCourt":custom=private_court()
    elif module.startswith("ReferencePrivateKeep"):custom=private_keep(int(module[-1]))
    elif module=="ReferenceEstateCourt":custom=estate_court()
    elif module.startswith("ReferenceEstateKeep"):custom=estate_keep(int(module[-1]))
    elif module.startswith("ReferenceCastle"):custom=castle_keep(int(module[-1]))
    elif module=="ReferenceStall":custom=ref_stall()
    elif module.startswith("StrategyHome"):custom=strategy_home(int(module[-1]))
    elif module=="StrategyTerrain":custom=strategy_terrain()
    elif module=="StrategyCouncil":custom=strategy_council()
    elif module=='Landscape':custom=terrain_mesh()
    elif module=='PalmA':custom=palm_mesh(189)
    elif module=='PalmB':custom=palm_mesh(401)
    elif module=='PalmALod':custom=palm_mesh(189,distant=True)
    elif module=='PalmBLod':custom=palm_mesh(401,distant=True)
    elif module=='House':custom=masonry_details()+house_life()+historical_ceiling()+historical_wall_details()
    elif module=='Stall':custom=stall_architecture()
    elif module.startswith('Market'):custom=market_props(module.removeprefix('Market'))
    elif module=='Door':custom=door_fittings()
    elif module=='Well':custom=well_rope()
    build_art.BUILDING_MESH_90 = False
    for name,rows,inds,colors in custom:primitive(name,rows,inds,colors,project=(module=='House' or (module.startswith(('Strategy','Reference')) and name!='LOTV_Distant_sandstone') or (module=='Landscape' and name=='LOTV_WeatheredLimestone')))
    if module=="ReferenceTerrain":
        # Separate true rocky relief from the flat floors in the asset.
        # Godot can retain mountain cast shadows without shadow-map acne on
        # level grass and earth; no runtime mesh copies or extra geometry.
        primitives=doc["meshes"][0]["primitives"]
        meshes=[]; nodes=[{"name":"ReferenceTerrain","children":[]}]
        for prim in primitives:
            material=doc["materials"][prim["material"]]["name"]
            name={"LOTV_RefMountain":"TerrainMountainRelief","LOTV_RefEarth":"TerrainEarthFloor","LOTV_RefGrass":"TerrainGrassFloor"}.get(material,"TerrainFloor")
            nodes[0]["children"].append(len(nodes))
            nodes.append({"name":name,"mesh":len(meshes)})
            meshes.append({"name":name,"primitives":[prim]})
        assert len(meshes)==3 and any(n["name"]=="TerrainMountainRelief" for n in nodes)
        doc["nodes"]=nodes
        doc["meshes"]=meshes
    align(buf);doc['buffers'][0]['byteLength']=len(buf)
    meta=json.dumps(doc,separators=(',',':')).encode();meta+=b' '*(-len(meta)%4)
    output.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(meta)+8+len(buf))+struct.pack('<I4s',len(meta),b'JSON')+meta+struct.pack('<I4s',len(buf),b'BIN\x00')+buf)
def main():
    p=argparse.ArgumentParser();p.add_argument('--source',type=Path,default=ROOT/'art/source_packs');p.add_argument('--output',type=Path,default=ROOT/'godot/art/world');p.add_argument('--map-cache',type=Path,default=Path(os.environ.get('RUNNER_TEMP','/tmp'))/'lotv-world-cc0-textures');a=p.parse_args()
    if not a.source.exists():a.source=ROOT/'unity/Assets/Art/SourcePacks'
    a.output.mkdir(parents=True,exist_ok=True)
    photos=fetch_maps(a.map_cache)
    fetch_world_sources(a.map_cache,a.output)
    with zipfile.ZipFile(a.source/'VillageGeometry.lotvpack') as z:
        m=json.loads(z.read('manifest.json'))
        layout=json.loads((a.source/'VillageLayout.json').read_text());assert layout['sceneRevision']==m['sceneRevision']
        for module in sorted({c['module'] for c in m['chunks']} | {'PalmALod','PalmBLod','MarketPottery','MarketDates','MarketTextiles','MarketGrains','ReferenceHome1','ReferenceHome2','ReferenceHome3','ReferenceHome4','ReferenceHome5','ReferenceCouncil','ReferencePalace','ReferenceCastleWalls','ReferenceMountedCastleWalls','ReferencePrivateCourt','ReferencePrivateKeep1','ReferencePrivateKeep2','ReferencePrivateKeep5','ReferenceEstateCourt','ReferenceEstateKeep1','ReferenceEstateKeep2','ReferenceEstateKeep5','ReferenceCastle1','ReferenceCastle2','ReferenceCastle3','ReferenceCastle4','ReferenceCastle5','ReferenceTerrain','ReferenceStall'}):convert(z,m,module,a.output/(module.lower()+'.glb'),photos)
        (a.output/'layout.json').write_text(json.dumps(layout,separators=(',',':'))+'\n')
    print("Generated genuine geometry and pinned CC0 PBR material assets; original village layout unchanged.")
if __name__=='__main__':main()
