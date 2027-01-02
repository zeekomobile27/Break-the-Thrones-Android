extends "res://tests/route_frontage_smoke.gd"
func _run()->void:
 root.size=Vector2i(720,1600)
 scene=load("res://scenes/strategy/live_village.tscn").instantiate()
 scene.defer_exterior_build=true
 scene.mobile_runtime_budget=true
 var session:=OfflineSession.new()
 scene.add_child(session)
 session.verified=true
 scene.session=session
 var data:=_receipt()
 data.plots[44].homeTier=10
 scene.boot_snapshot=data.duplicate(true)
 root.add_child(scene)
 await process_frame
 var estate:Node3D=scene.private_court.estate
 var src:Node3D=load("res://art/character/reference_resident.glb").instantiate()
 var rows:Array=[estate.horse_handler]
 for row in estate.court_residents+estate.seated_residents:rows.append(row.node)
 var old:=0
 var new:=0
 var hidden:=0
 var verts:=0
 var triangles:=0
 var unique:Dictionary={}
 var names_to_mesh:Dictionary={}
 for actor:Node3D in rows:
  assert(actor.has_meta("private_wardrobe_batch"))
  var metric:Vector3i=actor.get_meta("private_wardrobe_batch")
  assert(metric.x==33 and metric.y==13 and metric.z==28,str(metric))
  old+=metric.x
  new+=metric.y
  hidden+=metric.z
  for node in actor.find_children("*","MeshInstance3D",true,false):
   if not node.has_meta("private_wardrobe_sources"):continue
   assert(node.visible)
   var names:Array=node.get_meta("private_wardrobe_sources")
   var k:=str(names)
   if names_to_mesh.has(k):assert(names_to_mesh[k]==node.mesh)
   else:names_to_mesh[k]=node.mesh
   var raw:Dictionary=node.mesh.get("_surfaces")[0]
   var out_indices:PackedInt32Array=node.mesh.surface_get_arrays(0)[Mesh.ARRAY_INDEX]
   var off:=0
   var idx_off:=0
   for item in names:
    var original:MeshInstance3D=src.find_child(item[0],true,false)
    assert(original!=null and original.skin!=null and node.skin.get_bind_count()==original.skin.get_bind_count())
    for bind in node.skin.get_bind_count():
     assert(node.skin.get_bind_bone(bind)==original.skin.get_bind_bone(bind))
     assert(node.skin.get_bind_pose(bind).is_equal_approx(original.skin.get_bind_pose(bind)))
    var q:Dictionary=original.mesh.get("_surfaces")[item[1]]
    var n:int=q.vertex_count
    assert(raw.vertex_data.slice(off*12,(off+n)*12)==q.vertex_data.slice(0,n*12))
    assert(raw.vertex_data.slice(raw.vertex_count*12+off*8,raw.vertex_count*12+(off+n)*8)==q.vertex_data.slice(n*12))
    assert(raw.attribute_data.slice(off*8,(off+n)*8)==q.attribute_data)
    assert(raw.skin_data.slice(off*16,(off+n)*16)==q.skin_data)
    assert(raw.aabb.grow(.0001).encloses(q.aabb))
    assert(node.get_active_material(0).resource_name==original.get_active_material(item[1]).resource_name)
    for bi in q.bone_aabbs.size():
     var box:AABB=q.bone_aabbs[bi]
     if box.size.x>=0.0:assert(raw.bone_aabbs[bi].grow(.0001).encloses(box))
    var ix:PackedInt32Array=original.mesh.surface_get_arrays(item[1])[Mesh.ARRAY_INDEX]
    for j in ix.size():assert(out_indices[idx_off+j]==ix[j]+off)
    off+=n
    idx_off+=ix.size()
   assert(off==raw.vertex_count and idx_off==raw.index_count)
   verts+=off
   triangles+=idx_off/3
   unique[node.mesh.get_instance_id()]=true
 assert(rows.size()==5 and old==165 and new==65 and hidden==140,str([rows.size(),old,new,hidden]))
 assert(names_to_mesh.size()==unique.size() and unique.size()<30,str(unique.size()))
 assert(scene.snapshot==data and session.attempted_network==0 and is_equal_approx(root.scaling_3d_scale,0.8) and root.msaa_3d==Viewport.MSAA_2X)
 print("PRIVATE_WARDROBE actual fixed scene actors=",rows.size()," potential_surfaces=",old,"/",new," hidden_removed=",hidden," exact_raw_vertices=",verts," triangles=",triangles," cached_unique=",unique.size())
 src.free()
 scene.free()
 quit(0)
