extends SceneTree
## Isolated developer fixture only; never run in the signed export.
## Copy authentic prior hero to female-only fixture path; wolf, white, lion
## pieces deliberately absent to verify missing asset behavior without fake models.
const H=preload("res://scripts/strategy/hero_panel.gd")
const A=preload("res://scripts/strategy/overnight_assets.gd")
const S=preload("res://scripts/strategy/store_panel.gd")
const L=preload("res://scripts/strategy/lion_decoration.gd")
const LP=preload("res://scripts/strategy/lion_preview_panel.gd")

func _initialize()->void:call_deferred("_run")
func _run()->void:
	assert(ResourceLoader.exists(A.HERO_PATHS[1]))
	assert(not ResourceLoader.exists(A.HERO_PATHS[2]) and not A.lion_available())
	var h:=H.new()
	root.add_child(h)
	h.show()
	h._choose_slot(1)
	var deadline:=Time.get_ticks_msec()+20000
	while Time.get_ticks_msec()<deadline:
		if is_instance_valid(h.preview) and h.preview.ready_for_display:break
		await create_timer(.05).timeout
	assert(h.preview.ready_for_display and h.preview.model_path==A.HERO_PATHS[1])
	var prev:Control=h.preview
	h._choose_slot(2)
	for i in 4:await process_frame
	assert(not is_instance_valid(prev) and not is_instance_valid(h.preview))
	assert(h.hero_stage_holder.has_node("HeroCentralPreview"))
	var unavailable:=false
	for c in h.hero_stage_holder.get_node("HeroCentralPreview").get_children():
		if c is Label and c.text.contains("غير متاح"):unavailable=true
	assert(unavailable)
	h.close()
	var host:=Node3D.new()
	root.add_child(host)
	assert(L.create(host,3.0)==null and host.get_child_count()==0)
	var lp:=LP.new()
	root.add_child(lp)
	lp.present("en",false)
	assert(lp.apply_button.disabled and lp.model==null)
	lp.clear()
	assert(not root.disable_3d)
	var s:=S.new()
	root.add_child(s)
	s.show()
	s.present({"ownSeat":0,"plots":[{"homeTier":1}]},"en",false)
	s._choose(2)
	var available:=false
	for card in s.cards.get_children():
		for button in card.find_children("*","Button",true,false):
			if button.text=="Not available yet":available=button.disabled
	assert(available)
	print("PASS fixture-only female GLB load/release; missing wolf and lion do not create substitute models or enable trial")
	quit()
