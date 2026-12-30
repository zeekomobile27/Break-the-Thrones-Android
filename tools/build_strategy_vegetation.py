"""Simplify pinned, licensed high-detail scanned/artist vegetation for actual 3D play.
Original source archives are never exported. Keep true trunk/branch/leaf
geometry, separate surface materials, and compact 1K/512 textures.
"""
import bpy, bmesh, math, os, pathlib, sys, random
from mathutils import Vector
ROOT=pathlib.Path(__file__).resolve().parent.parent
CACHE=pathlib.Path(os.environ.get('RUNNER_TEMP','/tmp'))/'lotv-vegetation-src'
OUT=ROOT/'godot/art/world'
def tris(ob):
    ob.data.calc_loop_triangles();return len(ob.data.loop_triangles)
def preserve_leaf_islands(ob,target,leaf_scale=2.48):
    # Mesh-collapse decimation alone flattened/discarded distant leaf shapes.
    # Instead preserve complete disconnected leaf islands distributed through
    # the original scanned/artist canopy, modestly enlarging the retained ones.
    bm=bmesh.new()
    bm.from_mesh(ob.data)
    for v in bm.verts:v.tag=False
    groups=[]
    for v in bm.verts:
        if v.tag:continue
        v.tag=True;queue=[v];group=[]
        while queue:
            current=queue.pop();group.append(current)
            for e in current.link_edges:
                other=e.other_vert(current)
                if not other.tag:other.tag=True;queue.append(other)
        groups.append(group)
    rng=random.Random(91135)
    if len(groups)<50:
        bm.free()
        print("Leaf geometry is connected; retain decimation fallback",flush=True)
        return False
    # Sampling entire leaves maintains their textured silhouette rather than
    # retaining triangles without the surrounding leaf.
    rng.shuffle(groups)
    rate=min(1.0,target/max(1,len(bm.faces)))
    take=max(1,int(len(groups)*rate))
    keep=groups[:take];remove=groups[take:]
    for group in keep:
        if len(group)<150:
            center=sum((v.co for v in group),Vector())/len(group)
            for v in group:v.co=center+(v.co-center)*leaf_scale
    bmesh.ops.delete(bm,geom=[v for group in remove for v in group],context='VERTS')
    bm.to_mesh(ob.data);bm.free();ob.data.update()
    print("Preserved complete leaf islands",len(keep),"of",len(groups),flush=True)
    return True

def optimize_asset(name,out,target_h):
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=str(CACHE/name/(name+'.gltf')))
    objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
    if not objects:raise RuntimeError('No actual mesh in '+name)
    if name=='island_tree_02':
        for ob in list(objects):
            bpy.ops.object.select_all(action='DESELECT');ob.select_set(True);bpy.context.view_layer.objects.active=ob
            bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.mesh.separate(type='MATERIAL');bpy.ops.object.mode_set(mode='OBJECT')
        objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
    print(name,'source components',[(o.name,tris(o),[m.name if m else '' for m in o.data.materials]) for o in objects],flush=True)
    for ob in objects:
        mat_names=' '.join(m.name.lower() for m in ob.data.materials if m)
        leaf='leaf' in mat_names or 'leaves' in mat_names
        n=tris(ob)
        budget=56000 if leaf else (8000 if name=='island_tree_02' else 9000)
        if leaf and n>budget:
            preserve_leaf_islands(ob,budget,3.0 if name=='island_tree_02' else 2.48)
            n=tris(ob)
        if n>budget:
            bpy.context.view_layer.objects.active=ob
            bpy.ops.object.select_all(action='DESELECT');ob.select_set(True)
            mod=ob.modifiers.new('Mobile mesh reduction','DECIMATE')
            mod.ratio=max(.006,min(.95,budget/n))
            bpy.ops.object.modifier_apply(modifier=mod.name)
        for mat in ob.data.materials:
            if not mat or not mat.use_nodes:continue
            if leaf:mat.use_backface_culling=False
            for bs in mat.node_tree.nodes:
                if bs.type!='BSDF_PRINCIPLED':continue
                if leaf:
                    for key in ('Normal','Metallic','Roughness','Alpha'):
                        for link in list(bs.inputs[key].links):mat.node_tree.links.remove(link)
                    bs.inputs['Alpha'].default_value=1
                    bs.inputs['Metallic'].default_value=0
                    bs.inputs['Roughness'].default_value=.87
                else:
                    # Soften the high-frequency normal detail and keep real bark.
                    for node in mat.node_tree.nodes:
                        if node.type=='NORMAL_MAP':node.inputs['Strength'].default_value=.45
        print('optimized',ob.name,tris(ob),flush=True)
    # Normalize only world size, not geometry, to believable garden flora.
    world=[o.matrix_world@Vector(c) for o in objects for c in o.bound_box]
    low=Vector(tuple(min(v[i] for v in world) for i in range(3)));high=Vector(tuple(max(v[i] for v in world) for i in range(3)))
    k=target_h/max(.05,high.z-low.z);center=Vector(((high.x+low.x)/2,(high.y+low.y)/2,low.z))
    for ob in objects:
        ob.location=(ob.location-center)*k;ob.scale*=k
    for img in bpy.data.images:
        if not img.has_data:continue
        if 'leaves' in img.name.lower() and max(img.size)>512:
            img.scale(512,512)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objects:ob.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    count=sum(tris(o) for o in objects)
    if count>85000:raise RuntimeError(f'{name} exceeds visual foliage budget: {count}')
    bpy.ops.export_scene.gltf(filepath=str(OUT/out),export_format='GLB',use_selection=True,export_apply=True,export_animations=False)
    print('PASS',out,count,'triangles',flush=True)
optimize_asset('island_tree_02','reference_tree.glb',3.4)
optimize_asset('shrub_03','reference_shrub.glb',.82)
