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
 assert(scene.render_quality_mode=="auto" and Engine.max_fps==30 and root.msaa_3d==Viewport.MSAA_DISABLED and is_equal_approx(root.scaling_3d_scale,.85))
 var approved_camera:Transform3D=scene.private_court.estate_camera.global_transform
 var sun:DirectionalLight3D=scene._mobile_sun
 assert(sun.rotation_degrees.is_equal_approx(Vector3(-38,30,0)) and sun.directional_shadow_max_distance<=104 and sun.shadow_enabled)
 # Exact first rendered phone portrait, then original high budget with same
 # camera and actual world. Preserve reference files for comparison.
 scene.set_process(false)
 await _draw_sample("mobile-startup-auto")
 scene.render_quality_mode="high"
 scene._apply_mobile_render_budget()
 assert(root.msaa_3d==Viewport.MSAA_2X and is_equal_approx(root.scaling_3d_scale,1.0) and sun.directional_shadow_max_distance==180.0)
 await _draw_sample("mobile-startup-high")
 scene.render_quality_mode="auto"
 scene._apply_mobile_render_budget()
 for i in 45:scene._tick_mobile_budget(.05)
 assert(scene.mobile_auto_level==2 and is_equal_approx(root.scaling_3d_scale,.70))
 for i in 900:scene._tick_mobile_budget(1.0/30.0)
 assert(scene.mobile_auto_level==1 and is_equal_approx(root.scaling_3d_scale,.85))
 for i in 550:scene._tick_mobile_budget(1.0/30.0)
 assert(scene.mobile_auto_level==0 and is_equal_approx(root.scaling_3d_scale,.92))
 for i in 160:scene._tick_mobile_budget(.05)
 assert(scene.mobile_auto_level==2 and is_equal_approx(root.scaling_3d_scale,.70))
 assert(sun.directional_shadow_mode==DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS)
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
 scene._show_village()
 assert(scene.exterior_ready and not scene.private_view and scene.npc_homes.size()==20 and scene.relocation_plots.size()==80)
 for i in 100:
  assert(is_instance_valid(scene.lots[i].holder) and is_instance_valid(scene.lots[i].visual))
 assert(scene.lots[44].tier==5 and scene.snapshot==newer)
 var old_root=weakref(scene.root_geometry)
 scene._focus_own()
 assert(scene.private_view and not scene.exterior_ready and old_root.get_ref()==null and scene.root_geometry.get_child_count()==1)
 for i in 100:assert(scene.lots[i].holder==null and scene.lots[i].visual==null and scene.lots[i].tier==newer.plots[i].homeTier)
 scene._show_village()
 assert(scene.exterior_ready and scene.lots[44].tier==5 and scene.npc_homes.size()==20 and scene.snapshot==newer)
 scene._focus_own()
 assert(not scene.exterior_ready and scene.snapshot==newer and session.attempted_network==0)
 DirAccess.remove_absolute(ProjectSettings.globalize_path(scene._render_quality_preference_path))
 print("PASS MOBILE_STARTUP_BUDGET actual private-first scene, deferred 100 authoritative lots, local lion, exterior release/rebuild, 30 fps adaptive UI-preserving quality and zero network")
 scene.free()
 quit()
