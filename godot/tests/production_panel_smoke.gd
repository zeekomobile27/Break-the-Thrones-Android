extends SceneTree
## Offline UI-only fixture: production data is copied from a synthetic receipt
## for assertions; no Firebase or live writes occur in this test.
const PANEL=preload("res://scripts/strategy/production_panel.gd")
var requests:Array[Array]=[]
var close_count:=0

func _initialize()->void:
	call_deferred("_run")

func _fixture()->Dictionary:
	var sites:Dictionary={}
	for site in ["farm","marble","mine","wood","stone"]:
		var resource:String="gold" if site=="mine" else ("wheat" if site=="farm" else site)
		sites[site]={"resource":resource,"workers":0,"active":false,"stock":0,"capacity":100,"unitsPerMinute":5,"unlocked":true}
	sites.farm.workers=1
	sites.farm.active=true
	sites.farm.stock=9
	sites.mine.workers=1
	sites.mine.stock=7
	return {"resources":{"gold":45,"wood":50,"stone":50,"marble":10,"wheat":0},"serverTimeMs":1700000000000,"production":{"hiredWorkers":3,"availableWorkers":1,"sites":sites},"catalog":{"production":{"hireGold":30,"maxWorkers":5,"sites":{}}}}

func _run()->void:
	root.size=Vector2i(720,1280)
	var panel:Control=PANEL.new()
	root.add_child(panel)
	await process_frame
	assert(not panel.visible)
	panel.action_requested.connect(func(action:String,site:String):requests.append([action,site]))
	panel.closed.connect(func():close_count+=1)
	var old:Dictionary={"resources":{"gold":500},"catalog":{}}
	panel.open_site("farm",old,"ar")
	await process_frame
	assert(panel.visible and panel.action_buttons.is_empty())
	panel.close()
	assert(not panel.visible and close_count==1)
	var original:=_fixture()
	panel.open_market(original,"ar")
	await process_frame
	await process_frame
	assert(panel.layout_direction==Control.LAYOUT_DIRECTION_RTL)
	assert(not panel.action_buttons.hire_worker.disabled)
	assert(panel.action_buttons.hire_worker.text.contains("30"))
	panel._request("hire_worker")
	panel._request("hire_worker")
	assert(requests.size()==1 and requests[0]==["hire_worker",""] and panel.pending)
	assert(panel.action_buttons.hire_worker.disabled)
	assert(original.resources.gold==45 and original.production.hiredWorkers==3)
	panel.set_pending(false)
	panel.set_error("RESOURCES_INSUFFICIENT")
	assert(panel._notice.visible and panel._notice.text=="RESOURCES_INSUFFICIENT")
	var poor:=original.duplicate(true)
	poor.resources.gold=29
	panel.refresh_snapshot(poor,"en")
	assert(panel.action_buttons.hire_worker.disabled and panel.layout_direction==Control.LAYOUT_DIRECTION_LTR)
	assert(not panel._notice.visible)
	var full:=original.duplicate(true)
	full.production.hiredWorkers=5
	panel.refresh_snapshot(full,"en")
	assert(panel.action_buttons.hire_worker.disabled)
	panel.close()
	panel.refresh_snapshot(original,"en")
	assert(not panel.visible)
	panel.open_site("farm",original,"en")
	await process_frame
	assert(panel.action_buttons.assign_worker.disabled)
	assert(not panel.action_buttons.unassign_worker.disabled and panel.action_buttons.start_production.disabled)
	assert(not panel.action_buttons.stop_production.disabled and not panel.action_buttons.collect_production.disabled)
	panel._receipt_ticks=Time.get_ticks_msec()-60000
	panel._update_estimate()
	assert(panel._estimated_stock("farm")==14 and panel._progress.value==14)
	assert(panel.snapshot.production.sites.farm.stock==9 and original.production.sites.farm.stock==9)
	panel._receipt_ticks=Time.get_ticks_msec()-999999999
	assert(panel._estimated_stock("farm")==100)
	panel._request("collect_production")
	assert(requests.size()==2 and requests[1]==["collect_production","farm"])
	for button in panel.action_buttons.values():assert(button.disabled)
	assert(panel.snapshot.resources.wheat==0)
	panel.open_site("mine",original,"ar")
	await process_frame
	assert(not panel.action_buttons.collect_production.disabled and not panel.action_buttons.start_production.disabled)
	assert(panel.action_buttons.stop_production.disabled)
	panel.open_site("wood",original,"en")
	await process_frame
	assert(not panel.action_buttons.assign_worker.disabled and panel.action_buttons.start_production.disabled)
	panel._request("assign_worker")
	assert(requests.size()==3 and requests[2]==["assign_worker","wood"])
	var locked:=original.duplicate(true)
	locked.production.sites.marble.unlocked=false
	panel.open_site("marble",locked,"en")
	await process_frame
	for button in panel.action_buttons.values(): assert(button.disabled)
	# Touch targets and panel remain in bounds at both portrait aspect ratios.
	for viewport_size in [Vector2i(720,1280),Vector2i(720,1600)]:
		root.size=viewport_size
		for lang in ["ar","en"]:
			panel.open_site("farm",original,lang)
			await process_frame
			await process_frame
			var view:=Rect2(Vector2.ZERO,Vector2(root.size))
			assert(view.encloses(panel._panel.get_global_rect()))
			assert(view.encloses(panel._close_button.get_global_rect()))
			for button in panel.action_buttons.values():
				assert(button.size.x>=128 and button.size.y>=58)
	panel.close()
	assert(not panel.visible and not panel.is_processing())
	print("PASS receipt-only production panel bilingual portrait layout, market hiring guards, five site details, local bounded estimate, duplicate tap protection, no balance mutation")
	quit()
