extends Node
## Coordinates the real authenticated strategy session and an explicitly
## selected production site or market. Shares the live host transaction slot
## with construction so two mutations can never race from this client.
const PANEL=preload("res://scripts/strategy/production_panel.gd")
const MARKET=preload("res://scripts/strategy/market_contract.gd")
const ACTIONS=["hire_worker","assign_worker","unassign_worker","start_production","stop_production","collect_production","market_buy","market_sell"]
const RESOURCES={"farm":"wheat","marble":"marble","mine":"gold","wood":"wood","stone":"stone"}
const DEFINITIVE_ERRORS=[
	"RESOURCES_INSUFFICIENT","WORKER_LIMIT","WORKER_ALREADY_ASSIGNED","NO_AVAILABLE_WORKERS",
	"WORKER_REQUIRED","PRODUCTION_ALREADY_ACTIVE","PRODUCTION_NOT_ACTIVE","PRODUCTION_EMPTY",
	"PRODUCTION_SITE_LOCKED","PRODUCTION_SITE_INVALID","PRODUCTION_STATE_INVALID","RESOURCE_LIMIT",
	"STRATEGY_STATE_CHANGED","ACTION_INVALID","ACTION_FIELDS_INVALID","REQUEST_ID_REUSED",
	"STRATEGY_SERVER_UPDATE_REQUIRED","REVISION_LIMIT","MEMBERSHIP_INVALID","ACCOUNT_UNAVAILABLE",
	"MARKET_REQUEST_INVALID","MARKET_QUOTE_CHANGED","MARKET_LOCKED","MARKET_DAILY_LIMIT","MARKET_STATE_INVALID"
]
signal receipt_updated(data:Dictionary)
var host:Node
var layer:CanvasLayer
var panel:Control
var awaiting_mutation:=false
var failure_message:=""
var _selected_mode:=""
var _selected_site:=""

## Expected host fields: world_ready, private_view, own_seat, selected_landmark,
## language, snapshot, pending_action, request_busy, session; _update_info().
## Host owns authenticated receipt handling; setup connects only contextual
## selection, never opens a popup or sends any request.
func setup(owner:Node)->void:
	if is_instance_valid(panel):return
	host=owner
	name="ProductionCoordinator"
	layer=CanvasLayer.new()
	layer.name="ProductionActionCanvas"
	layer.layer=40
	add_child(layer)
	panel=PANEL.new()
	layer.add_child(panel)
	panel.action_requested.connect(_request)
	if host.has_method("_economy_can_offer"):panel.offer_checker=Callable(host,"_economy_can_offer")
	panel.retry_requested.connect(_retry)
	panel.closed.connect(_on_closed)
	if host.has_signal("outdoor_context_requested"):
		host.connect("outdoor_context_requested",_outdoor_context)
	panel.hide()

func _signed_in()->bool:
	return is_instance_valid(host) and bool(host.world_ready) and int(host.own_seat)>=0 and is_instance_valid(host.session)

func open_site(site:String)->void:
	if not _signed_in() or not bool(host.private_view) or not RESOURCES.has(site):return
	_selected_mode="site"
	_selected_site=site
	failure_message=""
	panel.open_site(site,_usable_snapshot(host.snapshot),str(host.language),bool(host.request_busy))
	_apply_pending_ui()

func open_market()->void:
	if not _signed_in() or bool(host.private_view) or str(host.selected_landmark.get("kind",""))!="market":return
	_selected_mode="market"
	_selected_site=""
	failure_message=""
	# The location remains the tapped live market; merely showing this panel
	# does not buy anything. No dialog is emitted from initial login or camera.
	if host.has_method("_clear_outdoor_selection"):host._clear_outdoor_selection()
	panel.open_market(_usable_snapshot(host.snapshot),str(host.language),bool(host.request_busy))
	_apply_pending_ui()

func _outdoor_context(action:String,landmark:Dictionary)->void:
	if action=="hire" and str(landmark.get("kind",""))=="market":open_market()

func _usable_snapshot(data:Dictionary)->Dictionary:
	# Never present partial/malformed production as playable. The old backend
	# may still serve a valid village; its production UI remains read-only.
	if valid_production(data):return data
	var old:=data.duplicate(true)
	old.erase("production")
	return old

func blocks_world_touch()->bool:
	return is_instance_valid(panel) and panel.is_visible_in_tree()

func close()->void:
	if is_instance_valid(panel) and panel.visible:panel.close()

func clear()->void:
	close()
	awaiting_mutation=false
	failure_message=""
	_selected_mode=""
	_selected_site=""
	if is_instance_valid(panel):
		panel.refresh_snapshot({},"ar",false)
		panel.set_retryable("","")
	# Host clears its session and pending_action on logout.

func _on_closed()->void:
	_selected_mode=""
	_selected_site=""

func sync_language()->void:
	if not is_instance_valid(panel) or not is_instance_valid(host):return
	# Same receipt timestamp preserves the monotonically advancing estimate.
	panel.refresh_snapshot(_usable_snapshot(host.snapshot),str(host.language),bool(host.request_busy))
	_apply_pending_ui()

func is_production_pending()->bool:
	return is_instance_valid(host) and str(host.pending_action.get("action","")) in ACTIONS

func _pending_body()->Dictionary:
	return host.pending_action if is_production_pending() else {}

func _matches_receipt(data:Dictionary)->bool:
	var body:=_pending_body()
	var value:Variant=data.get("receipt")
	if body.is_empty() or not value is Dictionary:return false
	var receipt:Dictionary=value
	if receipt.get("requestId")!=body.get("requestId") or receipt.get("action")!=body.get("action") or receipt.get("site","")!=body.get("site","") or not receipt.get("replayed") is bool:
		return false
	# The backend returns exactly expected+1 on first success or exact replay.
	if not _integer(data.get("ownRevision"),int(body.expectedRevision)+1,int(body.expectedRevision)+1):return false
	if str(body.action) in MARKET.ACTIONS:
		return MARKET.matches(body,receipt,host.snapshot)
	if str(body.action)=="collect_production":
		var site:=str(body.site)
		if not RESOURCES.has(site) or receipt.get("resource")!=RESOURCES[site]:return false
		var row:Dictionary=data.production.sites[site]
		if not _integer(receipt.get("amount"),1,int(row.capacity)):return false
	return true

## Call BEFORE live_entry replaces host.snapshot or clears pending_action.
## A missing optional production schema is supported only for read-only old
## server use, never as confirmation of an outstanding production mutation.
func accept_receipt(data:Dictionary)->bool:
	var has_any:bool=data.has("production") or (data.get("catalog",{}) is Dictionary and data.get("catalog",{}).has("production"))
	if has_any and not valid_production(data):return false
	if data.has("market") and not MARKET.valid(data):return false
	if is_production_pending() and str(host.pending_action.action) in MARKET.ACTIONS and not MARKET.valid(data):return false
	if not is_production_pending():return true
	if not valid_production(data):return false
	if data.get("receipt")==null:
		# A manual snapshot after an unknown network outcome is useful, but
		# cannot prove whether this particular transaction was committed.
		return not awaiting_mutation
	return _matches_receipt(data)

## Existing construction flow remains unchanged. Read-only snapshots while
## waiting for a lost production response must retain the same request ID.
func should_clear_pending(data:Dictionary)->bool:
	return not is_production_pending() or _matches_receipt(data)

## Call only AFTER host verifies/accepts receipt, assigns authoritative snapshot
## and conditionally clears its pending slot.
func update_receipt(data:Dictionary)->void:
	awaiting_mutation=false
	failure_message=""
	if is_instance_valid(panel):
		panel.refresh_snapshot(_usable_snapshot(data),str(host.language),bool(host.request_busy))
		_apply_pending_ui()
	if valid_production(data):receipt_updated.emit(data.duplicate(true))

func _apply_pending_ui()->void:
	if not is_instance_valid(panel):return
	var busy:=bool(host.request_busy)
	panel.queue_caption=str(host._economy_pending_caption()) if busy and host.has_method("_economy_pending_caption") else ""
	if is_production_pending() and not busy:
		var msg:=failure_message
		if msg.is_empty():msg=_t("لم يُؤكَّد الطلب السابق بعد. أعد محاولته برقم الطلب نفسه.","The previous request is unconfirmed. Retry it with its original request ID.")
		panel.set_pending(false)
		panel.set_retryable(str(host.pending_action.action),msg)
	elif not host.pending_action.is_empty() and not busy:
		panel.set_retryable("","")
		panel.set_pending(true)
		panel.set_error(_t("حدّث القرية لتأكيد العملية السابقة.","Refresh the village to confirm the previous action."))
	else:
		panel.set_retryable("","")
		panel.set_pending(busy)
		if not failure_message.is_empty():panel.set_error(failure_message)

func _request(action:String,site:String)->void:
	# Intent originated from a visible, explicitly selected production panel.
	if not blocks_world_touch() or not _signed_in() or not valid_production(host.snapshot):
		_apply_pending_ui()
		return
	if not host.has_method("_economy_submit") and (bool(host.request_busy) or not host.pending_action.is_empty()):
		_apply_pending_ui()
		return
	if action not in ACTIONS:
		_apply_pending_ui()
		return
	if action=="hire_worker":
		if _selected_mode!="market" or bool(host.private_view) or not site.is_empty():
			_apply_pending_ui()
			return
	elif action in MARKET.ACTIONS:
		if _selected_mode!="market" or bool(host.private_view) or not MARKET.allowed(host.snapshot,action,site):
			_apply_pending_ui()
			return
	elif _selected_mode!="site" or not bool(host.private_view) or site!=_selected_site or not RESOURCES.has(site):
		_apply_pending_ui()
		return
	# Protect the host even if a stale or programmatically emitted GUI event
	# reaches us. The server separately verifies every restriction.
	if not _action_allowed(host.snapshot,action,site):
		panel.set_pending(false)
		panel.set_error(_t("لم يعد هذا الإجراء متاحًا. حدّث بيانات القرية.","This action is no longer available. Refresh the village."))
		return
	if host.has_method("_economy_submit"):
		if not host._economy_submit(action,site):_apply_pending_ui()
		return
	var body:Dictionary={
		"action":action,
		"requestId":Crypto.new().generate_random_bytes(16).hex_encode(),
		"expectedRevision":int(host.snapshot.ownRevision)
	}
	# Route the NPC good and quoted market version, never a client price.
	if action in MARKET.ACTIONS:
		body.good=site
		body.marketVersion=int(host.snapshot.market.version)
	elif action!="hire_worker":body.site=site
	host.pending_action=body
	_dispatch(body)

func _action_allowed(data:Dictionary,action:String,site:String)->bool:
	var p:Dictionary=data.production
	var c:Dictionary=data.catalog.production
	if action in MARKET.ACTIONS:return MARKET.allowed(data,action,site)
	if action=="hire_worker":return int(p.hiredWorkers)<int(c.maxWorkers) and int(data.resources.gold)>=int(c.hireGold)
	if not RESOURCES.has(site):return false
	var row:Dictionary=p.sites[site]
	if not bool(row.unlocked):return false
	match action:
		"assign_worker":return int(row.workers)==0 and int(p.availableWorkers)>0
		"unassign_worker":return int(row.workers)>0
		"start_production":return int(row.workers)>0 and not bool(row.active)
		"stop_production":return bool(row.active)
		"collect_production":
			# The UI may estimate a server tick between receipts, but the
			# actual callable computes stock and credits the authoritative balance.
			return int(row.stock)>0 or (bool(row.active) and panel._estimated_stock(site)>0)
	return false

func _dispatch(body:Dictionary)->void:
	host.request_busy=true
	awaiting_mutation=true
	failure_message=""
	panel.set_pending(true)
	if host.has_method("_update_info"):host._update_info()
	# Copy the same exact body; UI/state never modifies it during transport.
	host.session.strategy_request(body.duplicate(true))

func _retry()->void:
	if not blocks_world_touch() or not _signed_in() or bool(host.request_busy) or not is_production_pending():
		_apply_pending_ui()
		return
	var body:=_pending_body()
	if host.has_method("_economy_submit"):
		if not host._economy_submit(str(body.action),str(body.get("site",body.get("good","")))):_apply_pending_ui()
		return
	# Retrying an uncertain outcome is not a new purchase or a new revision.
	# The original body remains untouched, even if a snapshot arrived later.
	_dispatch(body)

## Call from live_entry's failure handler BEFORE clearing its pending slot.
## Returns true only for errors associated with a pending production action.
func on_failure(code:String)->bool:
	if not is_production_pending():return false
	host.request_busy=false
	awaiting_mutation=false
	failure_message=_error_text(code)
	if code in DEFINITIVE_ERRORS:host.pending_action={}
	_apply_pending_ui()
	return true

func _t(ar:String,en:String)->String:
	return ar if str(host.language)=="ar" else en

func _error_text(code:String)->String:
	match code:
		"WORKER_LIMIT":return _t("بلغت الحد الأقصى للعمال.","Worker limit reached.")
		"RESOURCES_INSUFFICIENT":return _t("رصيد الموارد أو الذهب غير كافٍ.","Insufficient resources or gold.")
		"MARKET_DAILY_LIMIT":return _t("بلغت حصة المعاملات اليومية.","Daily trade allowance reached.")
		"MARKET_QUOTE_CHANGED":return _t("تغيرت الأسعار؛ حدّث القرية.","Prices changed; refresh the village.")
		"MARKET_LOCKED":return _t("ابنِ المنزل الأول لفتح التبادل.","Build your first home to unlock exchange.")
		"NO_AVAILABLE_WORKERS":return _t("لا يوجد عامل متاح للتعيين.","No worker available to assign.")
		"WORKER_ALREADY_ASSIGNED":return _t("يوجد عامل معيّن في هذا الموقع.","A worker is already assigned here.")
		"WORKER_REQUIRED":return _t("عيّن عاملًا في هذا الموقع أولًا.","Assign a worker here first.")
		"PRODUCTION_ALREADY_ACTIVE":return _t("الإنتاج يعمل بالفعل.","Production is already running.")
		"PRODUCTION_NOT_ACTIVE":return _t("الإنتاج متوقف بالفعل.","Production is already stopped.")
		"PRODUCTION_EMPTY":return _t("لا توجد موارد جاهزة للجمع بعد.","No resources are ready to collect.")
		"PRODUCTION_SITE_LOCKED":return _t("ابنِ القلعة أولًا لفتح مواقع الإنتاج.","Build your castle to unlock production.")
		"STRATEGY_STATE_CHANGED","REQUEST_ID_REUSED":return _t("تغيرت بيانات القرية. حدّثها قبل عملية جديدة.","Village state changed. Refresh before a new action.")
		"STRATEGY_SERVER_UPDATE_REQUIRED":return _t("يتطلب الإنتاج تحديث سيرفر القرية.","Production requires the server update.")
		"NETWORK_ERROR","BAD_PRODUCTION_RECEIPT","BAD_STRATEGY_RESPONSE","BAD_ADMISSION_RESPONSE","SERVER_ERROR":
			return _t("تعذّر تأكيد العملية. أعد المحاولة بالطلب نفسه، ولن يتم الخصم مرتين.","Unable to confirm. Retry the same request; it cannot be charged twice.")
		_:return _t("تعذرت العملية: ","Action failed: ")+code

static func _integer(value:Variant,min_value:float,max_value:float)->bool:
	if not (value is int or value is float):return false
	var n:=float(value)
	return is_finite(n) and n==floorf(n) and n>=min_value and n<=max_value

## Strict shape/invariants for the optional production extension. No trust in
## test-only data on the production path: the host first authenticates and
## validates the rest of the village schema.
static func valid_production(data:Dictionary)->bool:
	const MAX_SAFE:=9007199254740991.0
	if not _integer(data.get("schemaVersion"),2,2) or not _integer(data.get("ownRevision"),0,MAX_SAFE) or not _integer(data.get("serverTimeMs"),1,MAX_SAFE):return false
	var p:Variant=data.get("production")
	var catalog:Variant=data.get("catalog")
	var balances:Variant=data.get("resources")
	if not p is Dictionary or not catalog is Dictionary or not balances is Dictionary:return false
	var c:Variant=catalog.get("production")
	if not c is Dictionary:return false
	for resource in ["gold","wood","stone","marble","wheat"]:
		if not _integer(balances.get(resource),0,MAX_SAFE):return false
	if not _integer(c.get("maxWorkers"),1,5) or not _integer(c.get("hireGold"),1,MAX_SAFE):return false
	var limit:=int(c.maxWorkers)
	if not _integer(p.get("hiredWorkers"),0,limit) or not _integer(p.get("availableWorkers"),0,limit):return false
	var rows:Variant=p.get("sites")
	var definitions:Variant=c.get("sites")
	if not rows is Dictionary or not definitions is Dictionary or rows.size()!=RESOURCES.size() or definitions.size()!=RESOURCES.size():return false
	var assigned:=0
	for site in RESOURCES:
		var row:Variant=rows.get(site)
		var def:Variant=definitions.get(site)
		if not row is Dictionary or not def is Dictionary:return false
		if row.get("resource")!=RESOURCES[site] or def.get("resource")!=RESOURCES[site]:return false
		if not _integer(def.get("capacity"),1,MAX_SAFE) or not _integer(def.get("unitsPerMinute"),1,MAX_SAFE):return false
		if not _integer(row.get("capacity"),int(def.capacity),int(def.capacity)) or not _integer(row.get("unitsPerMinute"),int(def.unitsPerMinute),int(def.unitsPerMinute)+(3 if site=="farm" else 0)):return false
		if not _integer(row.get("workers"),0,1) or not _integer(row.get("stock"),0,int(row.capacity)):return false
		if not row.get("active") is bool or not row.get("unlocked") is bool:return false
		if bool(row.active) and (not bool(row.unlocked) or int(row.workers)==0):return false
		var tick:Variant=row.get("nextTickAtMs")
		if tick!=null and (not bool(row.active) or not _integer(tick,int(data.serverTimeMs),MAX_SAFE)):return false
		assigned+=int(row.workers)
	return assigned<=int(p.hiredWorkers) and int(p.availableWorkers)==int(p.hiredWorkers)-assigned
