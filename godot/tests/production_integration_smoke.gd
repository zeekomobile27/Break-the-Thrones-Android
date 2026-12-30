extends SceneTree
## Offline, test-only session/host doubles. The actual production panel,
## controller, action signals, exact transaction bodies and receipt validation
## run here end to end; no credentials, live Firebase, or actual purchases.
const COORD=preload("res://scripts/strategy/production_coordinator.gd")
class MockSession extends Node:
	var requests:Array[Dictionary]=[]
	func strategy_request(body:Dictionary)->void:
		requests.append(body.duplicate(true))

class MockHost extends Node:
	signal outdoor_context_requested(action:String,landmark:Dictionary)
	var world_ready:=true
	var private_view:=false
	var own_seat:=2
	var selected_landmark:Dictionary={}
	var language:="ar"
	var snapshot:Dictionary={}
	var pending_action:Dictionary={}
	var request_busy:=false
	var session:MockSession
	var update_count:=0
	func _update_info()->void:update_count+=1
	func _clear_outdoor_selection()->void:selected_landmark={}

var host:MockHost
var coord:Node

func _initialize()->void:call_deferred("_run")

func _receipt_fixture()->Dictionary:
	var defs:Dictionary={}
	var rows:Dictionary={}
	var specs:Dictionary={"farm":["wheat",100,5],"marble":["marble",30,1],"mine":["gold",60,2],"wood":["wood",120,4],"stone":["stone",90,3]}
	for key in specs:
		var spec:Array=specs[key]
		defs[key]={"resource":spec[0],"capacity":spec[1],"unitsPerMinute":spec[2]}
		rows[key]={"resource":spec[0],"capacity":spec[1],"unitsPerMinute":spec[2],"workers":0,"active":false,"stock":0,"unlocked":true,"nextTickAtMs":null}
	rows.farm.workers=1
	rows.farm.active=true
	rows.farm.stock=9
	rows.farm.nextTickAtMs=1700000005000
	rows.mine.workers=1
	rows.mine.stock=7
	return {
		"schemaVersion":2,"capacity":100,"npcHomes":20,"ownSeat":2,"ownRevision":3,"revision":11,
		"serverTimeMs":1700000000000,
		"resources":{"gold":45,"wood":100,"stone":100,"marble":15,"wheat":0},
		"production":{"hiredWorkers":3,"availableWorkers":1,"sites":rows},
		"catalog":{"production":{"hireGold":30,"maxWorkers":5,"sites":defs}},
		"receipt":null
	}

func _deliver(data:Dictionary)->bool:
	if not coord.accept_receipt(data):return false
	var clear_pending:bool=coord.should_clear_pending(data)
	host.request_busy=false
	host.snapshot=data.duplicate(true)
	if clear_pending:host.pending_action={}
	coord.update_receipt(host.snapshot)
	return true

func _run()->void:
	root.size=Vector2i(720,1280)
	host=MockHost.new()
	root.add_child(host)
	host.session=MockSession.new()
	host.add_child(host.session)
	coord=COORD.new()
	host.add_child(coord)
	coord.setup(host)
	await process_frame
	var production_panel:Control=coord.panel
	assert(not production_panel.visible and host.session.requests.is_empty())
	var first:=_receipt_fixture()
	assert(COORD.valid_production(first))
	var malformed:=first.duplicate(true)
	malformed.production.availableWorkers=4
	assert(not COORD.valid_production(malformed) and not coord.accept_receipt(malformed))
	var old:=first.duplicate(true)
	old.erase("production")
	old.catalog.erase("production")
	old.erase("serverTimeMs")
	assert(_deliver(old))
	host.private_view=true
	coord.open_site("farm")
	assert(production_panel.visible and production_panel.action_buttons.is_empty())
	coord.close()
	assert(_deliver(first))
	host.private_view=false
	host.selected_landmark={"kind":"palace"}
	host.outdoor_context_requested.emit("hire",host.selected_landmark)
	assert(not production_panel.visible)
	host.selected_landmark={"kind":"market"}
	host.outdoor_context_requested.emit("hire",host.selected_landmark.duplicate(true))
	await process_frame
	assert(production_panel.visible and coord.blocks_world_touch() and host.session.requests.is_empty())
	production_panel.action_buttons.hire_worker.pressed.emit()
	production_panel.action_buttons.hire_worker.pressed.emit()
	assert(host.session.requests.size()==1 and host.request_busy)
	var hire_body:Dictionary=host.session.requests[0]
	assert(hire_body.keys().size()==3 and hire_body.action=="hire_worker" and hire_body.requestId.length()==32 and hire_body.expectedRevision==3)
	assert(host.snapshot.resources.gold==45 and host.pending_action==hire_body)
	assert(coord.on_failure("NETWORK_ERROR") and not host.request_busy)
	assert(production_panel._retry_button.visible and production_panel.action_buttons.hire_worker.disabled)
	assert(_deliver(first)) # snapshot after transport error cannot confirm the exact charge
	assert(host.pending_action==hire_body and production_panel._retry_button.visible)
	production_panel._retry_button.pressed.emit()
	assert(host.session.requests.size()==2 and host.session.requests[1]==hire_body)
	assert(host.pending_action==hire_body and host.request_busy)
	assert(not coord.accept_receipt(first)) # actual mutation response must carry receipt
	var hired:=first.duplicate(true)
	hired.ownRevision=4
	hired.resources.gold=15
	hired.production.hiredWorkers=4
	hired.production.availableWorkers=2
	hired.receipt={"action":"hire_worker","requestId":hire_body.requestId,"replayed":true}
	var wrong:=hired.duplicate(true)
	wrong.receipt.requestId="wrong-transaction"
	assert(not coord.accept_receipt(wrong) and host.pending_action==hire_body)
	assert(_deliver(hired))
	assert(host.pending_action.is_empty() and not host.request_busy and host.snapshot.resources.gold==15)
	assert(production_panel.action_buttons.hire_worker.disabled)
	coord.close()
	host.private_view=true
	coord.open_site("farm")
	await process_frame
	assert(host.session.requests.size()==2)
	production_panel._receipt_ticks=Time.get_ticks_msec()-6000
	production_panel._update_estimate()
	assert(production_panel._estimated_stock("farm")==14 and host.snapshot.production.sites.farm.stock==9)
	production_panel.action_buttons.collect_production.pressed.emit()
	assert(host.session.requests.size()==3)
	var collect_body:Dictionary=host.session.requests[2]
	assert(collect_body.action=="collect_production" and collect_body.site=="farm" and collect_body.expectedRevision==4)
	assert(host.snapshot.resources.wheat==0)
	var collected:=hired.duplicate(true)
	collected.ownRevision=5
	collected.serverTimeMs+=6000
	collected.resources.wheat=14
	collected.production.sites.farm.stock=0
	collected.production.sites.farm.nextTickAtMs=collected.serverTimeMs+59000
	collected.receipt={"action":"collect_production","requestId":collect_body.requestId,"site":"farm","resource":"wheat","amount":14,"replayed":false}
	var fake_claim:=collected.duplicate(true)
	fake_claim.receipt.site="mine"
	assert(not coord.accept_receipt(fake_claim))
	assert(_deliver(collected))
	assert(host.snapshot.resources.wheat==14 and host.pending_action.is_empty())
	coord.open_site("wood")
	assert(not production_panel.action_buttons.assign_worker.disabled)
	production_panel.action_buttons.assign_worker.pressed.emit()
	assert(host.pending_action.site=="wood" and host.pending_action.expectedRevision==5)
	assert(coord.on_failure("NO_AVAILABLE_WORKERS") and host.pending_action.is_empty())
	assert(not production_panel._retry_button.visible)
	coord.close()
	# Never overwrite or handle a construction transaction.
	host.pending_action={"action":"upgrade","expectedRevision":5,"requestId":"upgrade-transaction"}
	coord.open_site("farm")
	assert(production_panel.action_buttons.collect_production.disabled)
	production_panel.action_buttons.collect_production.pressed.emit()
	assert(host.pending_action.action=="upgrade" and host.session.requests.size()==4)
	assert(not coord.on_failure("NETWORK_ERROR"))
	coord.clear()
	assert(not production_panel.visible and not coord.blocks_world_touch())
	print("PASS real contextual production UI -> authenticated host transaction slot -> exact idempotent retry -> validated server receipt; no local resource mutation, no automatic popup, legacy refusal and construction isolation")
	quit()
