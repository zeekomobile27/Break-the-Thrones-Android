extends "res://tests/route_frontage_smoke.gd"
## Real scene with all 100 occupied receipts, no network, Android policy
## forced only here to validate allocation/transition on desktop CI.
func _draw_sample(label:String)->void:
 if DisplayServer.get_name()=="headless":return
 await process_frame
 await RenderingServer.frame_post_draw
 var rid:=root.get_viewport_rid()
 var typ:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE
 var sh:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW
 var primitives:=RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME
 var calls:=RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME
 print("MOBILE_NATIVE ",label," visible_primitives=",RenderingServer.viewport_get_render_info(rid,typ,primitives)," shadow_primitives=",RenderingServer.viewport_get_render_info(rid,sh,primitives)," calls=",RenderingServer.viewport_get_render_info(rid,typ,calls))
 var folder:=OS.get_environment("LOTV_MOBILE_STARTUP_VISUAL")
 if not folder.is_empty():
  DirAccess.make_dir_recursive_absolute(folder)
  var im:=root.get_texture().get_image()
  assert(im.get_size()==Vector2i(720,1600))
  assert(im.save_png(folder.path_join(label+".png"))==OK)

# Independent convex-volume proof for every omitted copy: one actual
# camera plane must exclude all eight mesh-box corners AND their swept
# directional shadow endpoints, including a healthy anti-aliasing guard.
func _omission_proof(box:AABB,casts:bool,planes:Array[Plane],sun_dir:Vector3,floor_y:float)->bool:
 var reach:=maxf(0.0,(box.end.y-floor_y)/-sun_dir.y) if casts else 0.0
 for plane in planes:
  var safe:=true
  for i in 8:
   var corner:=box.get_endpoint(i)
   if plane.distance_to(corner)<=2.0 or plane.distance_to(corner+sun_dir*reach)<=2.0:
    safe=false
    break
  if safe:return true
 return false

func _verify_private_culling(registry:Node,estate_camera:Camera3D)->void:
 var omitted:=0
 var checks:=0
 var min_omitted:=999999
 var fixed:Control=scene.private_court
 var original_target:Vector2=fixed.target
 var original_view_target:Vector2=fixed.view_target
 var original_size:float=estate_camera.size
 var original_view_zoom:float=fixed.view_zoom
 var original_transform:Transform3D=estate_camera.global_transform
 var sun_dir:Vector3=-scene._mobile_sun.global_basis.z.normalized()
 for focus:Vector2 in [original_target,Vector2(-27.0,8.0),Vector2(29.0,-9.0),Vector2(0.0,-21.0),Vector2(9.0,22.0)]:
  for zoom in [13.0,34.0,58.0]:
   fixed.target=focus
   estate_camera.size=zoom
   fixed._sync_estate_camera()
   registry.sync_camera(true,estate_camera)
   var planes:=estate_camera.get_frustum()
   var sample_omitted:=0
   for row in registry.batches:
    for j in row.range_active:
     if j in row.active:continue
     assert(_omission_proof(row.bounds[j],row.casts,planes,sun_dir,registry.receiver_floor),"Visible fixed tree or its shadow was omitted")
     sample_omitted+=1
    for j in row.active:
     assert(j in row.range_active)
     if DisplayServer.get_name()!="headless":
      var index:int=row.active.find(j)
      assert(row.node.multimesh.get_instance_transform(index).is_equal_approx(row.transforms[j]))
    checks+=row.range_active.size()
   for row in registry.private_batches:
    for j in row.bounds.size():
     if j in row.active:
      if DisplayServer.get_name()!="headless":
       var index:int=row.active.find(j)
       assert(row.node.multimesh.get_instance_transform(index).is_equal_approx(row.transforms[j]))
      continue
     assert(_omission_proof(row.bounds[j],row.casts,planes,sun_dir,registry.receiver_floor),"Visible orchard or shrub or its shadow was omitted")
     sample_omitted+=1
    checks+=row.bounds.size()
   for row in registry.private_shadow_nodes:
    if row.node.cast_shadow!=row.cast:
     assert(_omission_proof(row.box,true,planes,sun_dir,registry.receiver_floor),"Visible standalone shadow was omitted")
     sample_omitted+=1
    checks+=1
   min_omitted=mini(min_omitted,sample_omitted)
   omitted+=sample_omitted
 assert(omitted>100 and checks>omitted)
 fixed.target=original_target
 fixed.view_target=original_view_target
 fixed.view_zoom=original_view_zoom
 estate_camera.size=original_size
 estate_camera.global_transform=original_transform
 registry.sync_camera(true,estate_camera)
 print("PRIVATE_CULLING geometric_plane_checks=",checks," omitted=",omitted," min_omitted_per_camera=",min_omitted," cameras=15")

func _run()->void:
 root.size=Vector2i(720,1600)
 scene=load("res://scenes/strategy/live_village.tscn").instantiate()
 scene.defer_exterior_build=true
 scene.mobile_runtime_budget=true
 scene._render_quality_preference_path="user://lotv_mobile_budget_test_%d.cfg"%OS.get_process_id()
 var session:=OfflineSession.new()
 scene.add_child(session)
 session.verified=true
 scene.session=session
 var data:=_receipt()
 scene.boot_snapshot=data.duplicate(true)
 root.add_child(scene)
 await process_frame
 assert(scene.world_ready and scene.private_view and scene.snapshot==data and session.attempted_network==0)
 assert(not scene.exterior_ready and scene.root_geometry.get_child_count()==1 and scene.royal_palace==null and scene.CASTLE_WALLS==null and scene.npc_homes.is_empty())
 assert(scene.lots.size()==100 and scene.private_court.estate.visible)
 for i in 100:
  assert(scene.lots[i].holder==null and scene.lots[i].visual==null and scene.lots[i].tier==data.plots[i].homeTier)
 assert(scene.render_quality_mode=="high" and Engine.max_fps==30 and root.msaa_3d==Viewport.MSAA_2X and is_equal_approx(root.scaling_3d_scale,1.0) and root.mesh_lod_threshold==1.0)
 var approved_camera:Transform3D=scene.private_court.estate_camera.global_transform
 var sun:DirectionalLight3D=scene._mobile_sun
 assert(sun.rotation_degrees.is_equal_approx(Vector3(-38,30,0)) and sun.directional_shadow_max_distance<=104 and sun.shadow_enabled and sun.directional_shadow_mode==DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS)
 # Owner-authorized removal of floral decoration is limited to the private estate.
 assert(scene.private_court.estate.find_child("CascadingBougainvilleaGarden",true,false)==null)
 var leaves:Array=scene._frontage_plant_mesh(false).surface_get_arrays(0)
 var blossoms:Array=scene._frontage_plant_mesh(true).surface_get_arrays(0)
 assert(leaves[Mesh.ARRAY_INDEX].size()==72 and blossoms[Mesh.ARRAY_INDEX].size()==171)
 var registry:Node=scene.private_court.estate.get_node("FixedSectorInstances")
 assert(registry.draw_instances_saved>50 and registry.surface_submissions_saved>60)
 assert(registry.process_priority==100)
 if DisplayServer.get_name()=="headless":
  # The culling registry observes the actual camera after its default-
  # priority update, including instant region focus. No camera function
  # is modified. Scene lifecycle below also tests reconstruction.
  var fixed:Control=scene.private_court
  var old_target:Vector2=fixed.target
  var old_size:float=fixed.estate_camera.size
  fixed.focus_region("mine")
  await process_frame
  await process_frame
  assert(registry.last_position.distance_to(fixed.estate_camera.global_position)<.17)
  fixed.target=old_target
  fixed.estate_camera.size=old_size
  fixed._sync_estate_camera()
  await process_frame
  await process_frame
  assert(registry.last_position.distance_to(fixed.estate_camera.global_position)<.17)
  assert(fixed.estate_camera.global_transform.is_equal_approx(approved_camera))
 var source_count:int=0
 for row in registry.batches:
  for i in row.sources.size():
   var source:MeshInstance3D=row.sources[i]
   assert(not source.visible and source.mesh==row.node.multimesh.mesh)
   assert((row.node.global_transform*row.transforms[i]).is_equal_approx(source.global_transform))
   assert(source.cast_shadow==row.node.cast_shadow and source.lod_bias==row.node.lod_bias)
   source_count+=1
  if row.ranged:
   assert(row.node.multimesh.visible_instance_count==row.active.size() or DisplayServer.get_name()=="headless")
 print("FIXED_BATCHS private source_instances=",source_count," saved_draw_instances=",registry.draw_instances_saved," saved_surfaces=",registry.surface_submissions_saved)
 # Same camera, pixel scale and MSAA for both native views. The owner-approved
 # no-flowers private estate is shared by both culling A/B samples. Only repeated
 # draw submissions / useful shadow coverage change. Capture old high
 # baseline first with actual original visible nodes, then the new frame.
 scene.set_process(false)
 scene.private_court.estate.process_mode=Node.PROCESS_MODE_DISABLED
 registry.review_disable_private_culling=true
 registry.sync_camera(true)
 for row in registry.batches:
  row.node.hide()
  for source in row.sources:source.show()
 var terrain:=load("res://art/world/terrain_macro_masks.png") as Texture2D
 var im:Image=terrain.get_image()
 assert(im.get_size()==Vector2i(1024,1024))
 var pixel:Color=im.get_pixel(512,512)
 assert(absf(pixel.r-159.0/255.0)<.004 and absf(pixel.g-241.0/255.0)<.004 and absf(pixel.b-86.0/255.0)<.004 and absf(pixel.a-65.0/255.0)<.004)
 var materials:Array[ShaderMaterial]=[]
 for item in scene.private_court.estate.find_children("*","MeshInstance3D",true,false):
  if item.material_override is ShaderMaterial and item.material_override.resource_name=="ContinuousValleyTerrain" and item.material_override not in materials:
   materials.append(item.material_override)
 assert(not materials.is_empty())
 for mat in materials:mat.set_shader_parameter("baked_macros",false)
 sun.directional_shadow_max_distance=180.0
 await _draw_sample("mobile-startup-high-original")
 for row in registry.batches:
  for source in row.sources:source.hide()
  row.node.show()
 for mat in materials:mat.set_shader_parameter("baked_macros",true)
 scene._apply_mobile_render_budget()
 registry.sync_camera(true)
 await _draw_sample("mobile-startup-high-274-equivalent")
 registry.review_disable_private_culling=false
 registry.sync_camera(true)
 assert(registry.culled_private_instances>100 and registry.culled_private_shadow_nodes>10)
 print("PRIVATE_CULLING initial omitted copies=",registry.culled_private_instances," isolated shadow casters=",registry.culled_private_shadow_nodes)
 await _draw_sample("mobile-startup-high")
 _verify_private_culling(registry,scene.private_court.estate_camera)
 scene.private_court.estate.process_mode=Node.PROCESS_MODE_INHERIT
 for i in 160:scene._tick_mobile_budget(.08)
 for i in 3:scene._cycle_render_quality(false)
 assert(scene.render_quality_mode=="high" and root.scaling_3d_scale==1.0 and root.msaa_3d==Viewport.MSAA_2X and sun.directional_shadow_mode==DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS)
 assert(scene.private_court.estate_camera.global_transform==approved_camera and root.get_visible_rect().size==Vector2(720,1600))
 # Update confirmed receipt while outdoors not loaded. No fabricated map
 # state or extra network action may be triggered.
 var newer:=data.duplicate(true)
 newer.revision=2
 newer.ownRevision=2
 newer.plots[44].homeTier=5
 scene._strategy_ready(newer)
 assert(not scene.exterior_ready and scene.lots[44].tier==5 and scene.private_court.loaded_tier==5)
 # Normal and deferred lion trial are local and reversible, without
 # materializing the entire village simply to choose a decoration.
 scene.lion_preview_seat=44
 scene._set_lion_local_test(true)
 assert(scene.local_lion_test_seat==44 and not scene.exterior_ready)
 assert(scene.private_court.estate.keep_root.has_node("FloatingLionDecoration"))
 scene.lion_preview_seat=44
 scene._set_lion_local_test(false)
 assert(scene.local_lion_test_seat==-1 and not scene.exterior_ready)
 # First real outdoor entry uses still-authoritative records.
 var old_estate=weakref(scene.private_court.estate)
 scene._show_village()
 assert(old_estate.get_ref()==null and scene.private_court.estate==null)
 assert(scene.exterior_ready and not scene.private_view and scene.npc_homes.size()==20 and scene.relocation_plots.size()==80)
 for i in 100:
  assert(is_instance_valid(scene.lots[i].holder) and is_instance_valid(scene.lots[i].visual))
 assert(scene.lots[44].tier==5 and scene.snapshot==newer)
 var outdoor_registry:Node=scene.root_geometry.get_node("FixedSectorInstances")
 print("FIXED_BATCHS exterior saved_draw_instances=",outdoor_registry.draw_instances_saved," saved_surfaces=",outdoor_registry.surface_submissions_saved)
 # Received revision while outdoor: no hidden estate materializes.
 var final_receipt:=newer.duplicate(true)
 final_receipt.revision=3
 final_receipt.ownRevision=3
 final_receipt.plots[44].homeTier=3
 scene._strategy_ready(final_receipt)
 assert(scene.private_court.estate==null and scene.lots[44].tier==3)
 var old_root=weakref(scene.root_geometry)
 scene._focus_own()
 assert(scene.private_view and is_instance_valid(scene.private_court.estate) and scene.private_court.estate.loaded_tier==3 and not scene.exterior_ready and old_root.get_ref()==null and scene.root_geometry.get_child_count()==1)
 for i in 100:assert(scene.lots[i].holder==null and scene.lots[i].visual==null and scene.lots[i].tier==final_receipt.plots[i].homeTier)
 scene._show_village()
 assert(scene.exterior_ready and scene.private_court.estate==null and scene.lots[44].tier==3 and scene.npc_homes.size()==20 and scene.snapshot==final_receipt)
 scene._focus_own()
 assert(not scene.exterior_ready and scene.snapshot==final_receipt and session.attempted_network==0)
 if FileAccess.file_exists(scene._render_quality_preference_path):DirAccess.remove_absolute(ProjectSettings.globalize_path(scene._render_quality_preference_path))
 print("PASS MOBILE_STARTUP_BUDGET actual private-first scene, deferred 100 authoritative lots, local lion, both scene releases, exact GPU instances, fixed native high quality and zero network")
 scene.free()
 quit()
