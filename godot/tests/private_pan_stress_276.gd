extends "res://tests/route_frontage_smoke.gd"
## Owner reported a crash specifically while dragging the inner castle.
## Exercise real portrait touch gestures in the actual private-first scene.
## No live account, receipt mutation, or network; no mobile FPS claim.
func _touch(index:int,at:Vector2,pressed:bool)->void:
 var e:=InputEventScreenTouch.new()
 e.index=index
 e.position=at
 e.pressed=pressed
 root.push_input(e,true)

func _drag(index:int,from:Vector2,to:Vector2)->void:
 var e:=InputEventScreenDrag.new()
 e.index=index
 e.position=to
 e.relative=to-from
 root.push_input(e,true)

func _run()->void:
 root.size=Vector2i(720,1600)
 await process_frame
 scene=load("res://scenes/strategy/live_village.tscn").instantiate()
 scene.defer_exterior_build=true
 scene.mobile_runtime_budget=true
 scene._render_quality_preference_path="user://lotv_pan276_test_%d.cfg"%OS.get_process_id()
 var session:=OfflineSession.new()
 scene.add_child(session)
 session.verified=true
 scene.session=session
 var receipt:=_receipt()
 receipt.plots[44].homeTier=10
 scene.boot_snapshot=receipt.duplicate(true)
 root.add_child(scene)
 for i in 5:await process_frame
 assert(scene.world_ready and scene.private_view and not scene.exterior_ready)
 var fixed:Control=scene.private_court
 assert(fixed.estate.loaded_tier>=5)
 var start:Vector2=fixed.target
 var center:=root.get_visible_rect().get_center()
 var initial_nodes:int=Performance.get_monitor(Performance.OBJECT_NODE_COUNT)
 var initial_resources:int=Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT)
 var first_memory:int=Performance.get_monitor(Performance.MEMORY_STATIC)
 var high_memory:=first_memory
 var gpu_start:int=Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED)
 var gpu_peak:=gpu_start
 var moved:=0
 var max_prims:=0
 var max_shadow:=0
 var max_calls:=0
 var previous:=start
 var native:=DisplayServer.get_name()!="headless"
 for cycle in 8:
  # One deliberate finger drag across the actual input surface. Alternate
  # direction and diagonals so geometry enters/leaves the camera frustum.
  var v:=Vector2(38.0*(-1 if cycle%2==1 else 1),25.0*(-1 if cycle%4>1 else 1))
  var point:=center-v*2.5
  _touch(0,point,true)
  for step in 5:
   var next:=point+v
   _drag(0,point,next)
   point=next
   await process_frame
   if native:
    await RenderingServer.frame_post_draw
    var rid:=root.get_viewport_rid()
    var metric:=RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME
    max_prims=maxi(max_prims,RenderingServer.viewport_get_render_info(rid,RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE,metric))
    max_shadow=maxi(max_shadow,RenderingServer.viewport_get_render_info(rid,RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW,metric))
    max_calls=maxi(max_calls,RenderingServer.viewport_get_render_info(rid,RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE,RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME))
   assert(is_instance_valid(fixed.estate) and fixed.estate_camera.global_transform.origin.is_finite())
   assert(scene.render_quality_mode=="high" and is_equal_approx(root.scaling_3d_scale,0.8) and root.msaa_3d==Viewport.MSAA_2X)
   high_memory=maxi(high_memory,int(Performance.get_monitor(Performance.MEMORY_STATIC)))
   gpu_peak=maxi(gpu_peak,int(Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED)))
  _touch(0,point,false)
  fixed._stop_motion()
  fixed._sync_estate_camera(1.0)
  await process_frame
  if previous.distance_to(fixed.target)>.05:moved+=1
  previous=fixed.target
  # Two genuine pinch legs. Keep points inside unblocked world window.
  if cycle==3 or cycle==6:
   var a:=center+Vector2(-75,0)
   var b:=center+Vector2(75,0)
   _touch(0,a,true)
   _touch(1,b,true)
   var offset:=Vector2(25.0 if cycle==3 else -25.0,0)
   _drag(0,a,a-offset)
   _drag(1,b,b+offset)
   await process_frame
   _touch(0,a-offset,false)
   _touch(1,b+offset,false)
   fixed._stop_motion()
   fixed._sync_estate_camera(1.0)
   await process_frame
 for i in 5:await process_frame
 var final_nodes:int=Performance.get_monitor(Performance.OBJECT_NODE_COUNT)
 var final_resources:int=Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT)
 var final_memory:int=Performance.get_monitor(Performance.MEMORY_STATIC)
 assert(moved>=4,"Expected real touchscreen camera movement")
 assert(fixed.dragging_index==-1 and fixed.touch_points.is_empty())
 assert(final_nodes<=initial_nodes+8,"Unbounded node growth on camera drag")
 assert(final_resources<=initial_resources+32,"Unbounded resource growth on camera drag")
 assert(scene.snapshot==receipt and session.attempted_network==0 and not scene.exterior_ready)
 print("PRIVATE_PAN_STRESS native=",native," cycles=8 moved=",moved," nodes=",initial_nodes,"/",final_nodes," resources=",initial_resources,"/",final_resources,
 " static_memory=",first_memory,"/",final_memory," peak=",high_memory," reported_gpu_bytes=",gpu_start,"/",int(Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED))," peak=",gpu_peak," visible_primitives_peak=",max_prims," shadow_primitives_peak=",max_shadow," visible_calls_peak=",max_calls)
 if native:
  assert(max_prims>0 and max_calls>0)
  assert(max_shadow==0,"Overcast world must not run a directional shadow pass while panning")
  var folder:=OS.get_environment("LOTV_MOBILE_STARTUP_VISUAL")
  if not folder.is_empty():
   DirAccess.make_dir_recursive_absolute(folder)
   assert(root.get_texture().get_image().save_png(folder.path_join("private-pan-stress-276.png"))==OK)
 if FileAccess.file_exists(scene._render_quality_preference_path):DirAccess.remove_absolute(ProjectSettings.globalize_path(scene._render_quality_preference_path))
 print("PASS PRIVATE_PAN_STRESS real portrait drag and pinch, stable scene counts, high quality and no network")
 scene.free()
 quit(0)
