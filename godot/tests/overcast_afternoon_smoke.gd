extends "res://tests/route_frontage_smoke.gd"
## Exercises the production private-first/live exterior transition with
## synthetic receipts only. A single permanent authored cloudy sky and
## non-shadowing skylight remain unchanged through all camera poses.
func _check_atmosphere()->void:
 var lights:=scene.find_children("*","DirectionalLight3D",true,false)
 assert(lights.size()==1)
 var fill:DirectionalLight3D=lights[0]
 assert(fill==scene._mobile_sun and fill.name=="OvercastSkyFill")
 assert(not fill.shadow_enabled and fill.light_energy<.5 and fill.sky_mode==DirectionalLight3D.SKY_MODE_LIGHT_ONLY)
 var env:Environment=scene.get_node("PermanentOvercastAfternoon").environment
 assert(env.background_mode==Environment.BG_SKY and env.ambient_light_energy>=.65)
 assert(env.sky.process_mode==Sky.PROCESS_MODE_QUALITY and env.sky.radiance_size==Sky.RADIANCE_SIZE_128)
 assert(env.sky.sky_material is PanoramaSkyMaterial)
 var panorama:Texture2D=env.sky.sky_material.panorama
 assert(panorama.resource_path=="res://assets/sky/overcast-afternoon.jpg" and panorama.get_size()==Vector2(2048,1024))
 assert(env.fog_light_color.r>.70 and env.fog_density<.001)
 assert(scene.render_quality_mode=="high" and is_equal_approx(root.scaling_3d_scale,0.8) and root.msaa_3d==Viewport.MSAA_2X)

func _run()->void:
 root.size=Vector2i(720,1600)
 scene=load("res://scenes/strategy/live_village.tscn").instantiate()
 scene.defer_exterior_build=true
 scene.mobile_runtime_budget=true
 var session:=OfflineSession.new()
 scene.add_child(session)
 session.verified=true
 scene.session=session
 scene.boot_snapshot=_receipt()
 root.add_child(scene)
 await process_frame
 assert(scene.world_ready and scene.private_view)
 _check_atmosphere()
 var sky_id:int=scene.get_node("PermanentOvercastAfternoon").environment.sky.get_instance_id()
 for pose in [Vector2(-27,8),Vector2(24,-9),Vector2(0,-20),Vector2(9,22)]:
  scene.private_court.target=pose
  scene.private_court._sync_estate_camera()
  for i in 16:scene._tick_mobile_budget(.08)
  _check_atmosphere()
  await process_frame
 scene._show_village()
 await process_frame
 assert(scene.exterior_ready and not scene.private_view)
 _check_atmosphere()
 assert(scene.get_node("PermanentOvercastAfternoon").environment.sky.get_instance_id()==sky_id)
 scene._focus_own()
 await process_frame
 assert(scene.private_view and not scene.exterior_ready)
 _check_atmosphere()
 assert(scene.get_node("PermanentOvercastAfternoon").environment.sky.get_instance_id()==sky_id and session.attempted_network==0)
 print("PASS OVERCAST_5PM private/village continuity, no dynamic sun shadows, static cloudy panorama, 80% world resolution, native UI, zero network")
 scene.free()
 quit()
