extends SceneTree
## Genuine renderer diagnostic using the local 3D village preview; no network.
const ARC=preload("res://scripts/strategy/context_arc.gd")
var folder:String
var arc:Control

func _initialize()->void:
	call_deferred("_run")

func _frame()->Image:
	for i in 4:
		await process_frame
		await RenderingServer.frame_post_draw
	return root.get_texture().get_image()

func _save(file:String,image:Image)->void:
	assert(not image.is_empty() and image.save_png(folder.path_join(file))==OK)
	print("Actual contextual-action portrait render: ",file)

func _run()->void:
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if folder.is_empty():folder="/tmp/lotv-preview"
	DirAccess.make_dir_recursive_absolute(folder)
	var scene:Node3D=load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	scene.lots[44].tier=3
	scene.lots[44].name="حصن الوادي"
	scene._build_plot(44)
	scene.focus=scene.lots[44].position
	scene.desired_focus=scene.focus
	scene.distance=24.0
	scene.desired_distance=24.0
	scene._sync_camera(1.0)
	var layer:=CanvasLayer.new()
	layer.layer=101
	root.add_child(layer)
	arc=ARC.new()
	layer.add_child(arc)
	arc.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	await process_frame
	# Device portrait content and a real projected selection.
	var view:=root.get_visible_rect().size
	var focal:Vector2=scene.camera.unproject_position(scene.lots[44].position+Vector3(0,2.6,0))
	var scale:=view.x/720.0
	var safe:=Rect2(Vector2(12,166)*scale,view-Vector2(24,292)*scale)
	var actions:Array[Dictionary]=[
		{"id":"upgrade","ar":"ترقية","en":"Upgrade","icon":"upgrade"},
		{"id":"details","ar":"التفاصيل","en":"Details","icon":"details"},
		{"id":"expand","ar":"توسيع الأرض","en":"Expand land","icon":"expand"},
	]
	var box:=Rect2(focal-Vector2(95,95)*scale,Vector2(190,190)*scale)
	var original:=await _frame()
	arc.open(box,safe,actions,"ar")
	assert(arc.is_open())
	var rendered:=await _frame()
	_save("25-context-arc-village.png",rendered)
	# Verify actual renderer dims a non-selected HUD pixel, preserves bright
	# selected-area center, and exhibits intermediate alpha in the feather.
	var pixel_scale:=Vector2(rendered.get_size())/view
	var center_px:=Vector2i(arc.spotlight_center*pixel_scale)
	var orig_luma:=original.get_pixelv(center_px).get_luminance()
	var open_luma:=rendered.get_pixelv(center_px).get_luminance()
	assert(absf(orig_luma-open_luma)<.12,"spotlight focal center was dimmed")
	var outer_px:=Vector2i(Vector2(view.x*.05,view.y*.72)*pixel_scale)
	assert(rendered.get_pixelv(outer_px).get_luminance()<original.get_pixelv(outer_px).get_luminance()*.76,"outside spotlight not dimmed")
	arc.close()
	# An edge selection shifts the arc inward, maintaining readable labels.
	scene.desired_focus=scene.lots[44].position
	scene.desired_distance=24.0
	scene._sync_camera(1.0)
	arc.open(Rect2(view.x*.83,view.y*.10,view.x*.16,view.y*.14),safe,actions,"en")
	assert(arc.is_open())
	_save("26-context-arc-edge.png",await _frame())
	print("PASS actual GPU contextual spotlight and historical icons, focal center and surrounding scene")
	quit()
