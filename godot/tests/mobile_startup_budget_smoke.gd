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
 var shadow_count:=RenderingServer.viewport_get_render_info(rid,sh,primitives)
 assert(shadow_count==0,"Permanent cloudy world must not render expensive sun shadow passes")
 if label=="mobile-startup-high":
  assert(RenderingServer.viewport_get_render_info(rid,typ,calls)<295,"Private castle draw submissions must improve over exact 278 high baseline")
 print("MOBILE_NATIVE ",label," visible_primitives=",RenderingServer.viewport_get_render_info(rid,typ,primitives)," shadow_primitives=",shadow_count," calls=",RenderingServer.viewport_get_render_info(rid,typ,calls))
 var folder:=OS.get_environment("LOTV_MOBILE_STARTUP_VISUAL")
 if not folder.is_empty():
  DirAccess.make_dir_recursive_absolute(folder)
  var im:=root.get_texture().get_image()
  assert(im.get_size()==Vector2i(720,1600))
  assert(im.save_png(folder.path_join(label+".png"))==OK)

# Compare exactly the two actual native 2D draw streams without the moving
# 3D water/actors underneath them. On each path the canvas retains its
# original font, texture, position, overlap, color and draw order. Only add
# two inexpensive 2D frame captures to the existing native startup process.
func _verify_retained_hud_pixels()->void:
 if DisplayServer.get_name()=="headless":return
 var hud:Control=scene.private_court
 var prior_disabled:bool=root.disable_3d
 root.disable_3d=true
 hud.legacy_full_hud_pan_redraw_review=true
 hud.queue_redraw()
 await process_frame
 await process_frame
 await RenderingServer.frame_post_draw
 var old:Image=root.get_texture().get_image()
 hud.legacy_full_hud_pan_redraw_review=false
 hud.queue_redraw()
 await process_frame
 await process_frame
 await RenderingServer.frame_post_draw
 var retained:Image=root.get_texture().get_image()
 assert(old.get_size()==Vector2i(720,1600) and retained.get_size()==old.get_size())
 assert(old.get_data()==retained.get_data(),"Retained private HUD changed native canvas pixels")
 root.disable_3d=prior_disabled
 print("PRIVATE_HUD_RETAINED native_exact_pixels=",old.get_width()*old.get_height()," same_2d_draw_order=true")

# All private native GPU buffers are populated exactly once. Verify the
# actual source transforms and conservative bounds survive aggressive
# panning and zoom without any CPU packing or hidden geometry mutation.
func _verify_private_static(registry:Node,estate_camera:Camera3D)->void:
 var fixed:Control=scene.private_court
 var original_target:Vector2=fixed.target
 var original_view_target:Vector2=fixed.view_target
 var original_size:float=estate_camera.size
 var original_view_zoom:float=fixed.view_zoom
 var original_transform:Transform3D=estate_camera.global_transform
 var records:Array[Dictionary]=[]
 var checks:=0
 for row in registry.batches+registry.private_batches:
  var node:MultiMeshInstance3D=row.node
  var mm:=node.multimesh
  assert(mm!=null and row.transforms.size()==mm.instance_count)
  assert(mm.visible_instance_count==mm.instance_count or DisplayServer.get_name()=="headless")
  var box:=mm.custom_aabb
  # Ensure the actual engine culling box contains every exact instance, not
  # just the tiny visual origin at the center of a large tree.
  for i in row.transforms.size():
   var b:AABB=row.transforms[i]*mm.mesh.get_aabb()
   assert(box.grow(.005).encloses(b))
   checks+=1
  records.append({"node":node,"box":box,"transform":node.global_transform,
    "range":Vector4(node.visibility_range_begin,node.visibility_range_end,node.visibility_range_begin_margin,node.visibility_range_end_margin),
    "transforms":row.transforms.duplicate(),"rid":mm.get_rid(),"count":mm.instance_count})
 assert(checks==registry.static_instance_count and checks>400 and not registry.is_processing())
 for focus:Vector2 in [original_target,Vector2(-27.0,8.0),Vector2(29.0,-9.0),Vector2(0.0,-21.0),Vector2(9.0,22.0)]:
  for zoom in [13.0,34.0,58.0]:
   fixed.target=focus
   estate_camera.size=zoom
   fixed._sync_estate_camera()
   # A legacy caller requesting synchronization cannot trigger a packing
   # pass. Camera movement is now handled solely by the native renderer.
   registry.sync_camera(true,estate_camera)
   assert(not registry.is_processing())
   for record in records:
    var n:MultiMeshInstance3D=record.node
    var mm:=n.multimesh
    assert(mm.get_rid()==record.rid and mm.custom_aabb==record.box and mm.instance_count==record.count)
    assert(n.global_transform==record.transform)
    assert(Vector4(n.visibility_range_begin,n.visibility_range_end,n.visibility_range_begin_margin,n.visibility_range_end_margin)==record.range)
    assert(mm.visible_instance_count==record.count or DisplayServer.get_name()=="headless")
    assert(not n.has_meta("visible_source_indices"))
    if DisplayServer.get_name()!="headless":
     for j in record.count:assert(mm.get_instance_transform(j).is_equal_approx(record.transforms[j]))
 fixed.target=original_target
 fixed.view_target=original_view_target
 fixed.view_zoom=original_view_zoom
 estate_camera.size=original_size
 estate_camera.global_transform=original_transform
 print("PRIVATE_STATIC_IMMUTABLE buffers=",records.size()," exact_instances=",checks," camera_poses=15 no_per_camera_upload=true")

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
 if ResourceLoader.exists(scene.MOBILE_RENDER_CACHE.PATH):
  assert(scene.mobile_render_cache!=null and scene.mobile_render_cache.terrain_heights.size()>100 and scene.mobile_render_cache.wardrobe_meshes.size()==18)
  assert(scene.private_court.estate.resident_batches.offline_cache_hits==18)
 for i in 100:
  assert(scene.lots[i].holder==null and scene.lots[i].visual==null and scene.lots[i].tier==data.plots[i].homeTier)
 assert(scene.render_quality_mode=="high" and Engine.max_fps==30 and root.msaa_3d==Viewport.MSAA_2X and is_equal_approx(root.scaling_3d_scale,0.8) and root.mesh_lod_threshold==scene.MOBILE_COURT_LOD_PIXELS)
 var approved_camera:Transform3D=scene.private_court.estate_camera.global_transform
 var fill:DirectionalLight3D=scene._mobile_sun
 assert(fill.name=="OvercastSkyFill" and not fill.shadow_enabled and fill.sky_mode==DirectionalLight3D.SKY_MODE_LIGHT_ONLY)
 var overcast:Environment=scene.get_node("PermanentOvercastAfternoon").environment
 assert(overcast.sky.sky_material.panorama.resource_path=="res://assets/sky/overcast-afternoon.jpg")
 # Owner-authorized removal of floral decoration is limited to the private estate.
 assert(scene.private_court.estate.find_child("CascadingBougainvilleaGarden",true,false)==null)
 var leaves:Array=scene._frontage_plant_mesh(false).surface_get_arrays(0)
 var blossoms:Array=scene._frontage_plant_mesh(true).surface_get_arrays(0)
 assert(leaves[Mesh.ARRAY_INDEX].size()==72 and blossoms[Mesh.ARRAY_INDEX].size()==171)
 var registry:Node=scene.private_court.estate.get_node("FixedSectorInstances")
 assert(registry.draw_instances_saved>50 and registry.surface_submissions_saved>60)
 assert(not registry.is_processing())
 _verify_private_static(registry,scene.private_court.estate_camera)
 assert(scene.private_court.estate_camera.global_transform.is_equal_approx(approved_camera))
 var source_count:int=0
 for row in registry.batches:
  for i in row.sources.size():
   var source:MeshInstance3D=row.sources[i]
   assert(not source.visible and source.mesh==row.node.multimesh.mesh)
   assert((row.node.global_transform*row.transforms[i]).is_equal_approx(source.global_transform))
   assert(source.cast_shadow==row.node.cast_shadow and source.lod_bias==row.node.lod_bias)
   source_count+=1
  if row.ranged:
   assert(row.node.visibility_range_begin==row.begin and row.node.visibility_range_end==row.end)
  assert(row.node.multimesh.visible_instance_count==row.node.multimesh.instance_count or DisplayServer.get_name()=="headless")
 print("FIXED_BATCHS private source_instances=",source_count," saved_draw_instances=",registry.draw_instances_saved," saved_surfaces=",registry.surface_submissions_saved)
 # Same locked camera, high pixels/MSAA and permanent cloudy lighting.
 # Compare exact old terrain hash formula against the new baked linear
 # lattice independently of earlier directional-shadow screenshots.
 scene.set_process(false)
 scene.private_court.estate.process_mode=Node.PROCESS_MODE_DISABLED
 await _verify_retained_hud_pixels()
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
 var lut:=load("res://art/world/terrain_noise_lattice.png") as Texture2D
 assert(lut.get_size()==Vector2(1024,1024))
 var q:Color=lut.get_image().get_pixel(640,307)
 assert(absf(q.r*65280.0/65535.0+q.g*255.0/65535.0-.292724609375)<.00002)
 for mat in materials:
  mat.set_shader_parameter("baked_noise_lattice",false)
  mat.set_shader_parameter("skip_zero_terrain_work",false)
 await _draw_sample("mobile-startup-high-noise-reference")
 for mat in materials:
  mat.set_shader_parameter("baked_noise_lattice",true)
  mat.set_shader_parameter("skip_zero_terrain_work",true)
 await _draw_sample("mobile-startup-high")
 scene.private_court.estate.process_mode=Node.PROCESS_MODE_INHERIT
 for i in 160:scene._tick_mobile_budget(.08)
 for i in 3:scene._cycle_render_quality(false)
 assert(scene.render_quality_mode=="high" and is_equal_approx(root.scaling_3d_scale,0.8) and root.msaa_3d==Viewport.MSAA_2X and not fill.shadow_enabled)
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
 if scene.mobile_render_cache!=null:
  assert(scene.camera_terrain_heights==scene.mobile_render_cache.terrain_heights)
  assert(scene.occupied_plot_renderer.prepared_lod_hits>=9 and scene.occupied_plot_renderer.prepared_lod_misses==0)
  assert(not ResourceLoader.has_cached("res://art/world/referenceestatecourt.glb"))
  print("MOBILE_PREPARED_CACHE exact terrain=",scene.camera_terrain_heights.size()," cached LOD entries=",scene.occupied_plot_renderer.prepared_lod_hits," misses=",scene.occupied_plot_renderer.prepared_lod_misses)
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
 print("PASS MOBILE_STARTUP_BUDGET actual private-first scene, deferred 100 authoritative lots, local lion, both scene releases, exact GPU instances, fixed 80% world resolution, native UI and zero network")
 scene.free()
 quit()
