extends SceneTree
const PANEL=preload("res://scripts/strategy/hero_panel.gd")
const START=1800000000000
class FakeSession extends Node:
	var progress:=0
	var level:=0
	var home:=1
	var chapter:=false
	var training:Variant=null
	var now:=START
	var last_req:Dictionary={}
	var fail_once:=false
	var open_calls:=0
	var wallet:Dictionary={}
	func hero_request(req:Dictionary)->Dictionary:
		await get_tree().process_frame
		var receipt:Variant=null
		if req.action=="open":open_calls+=1
		if req.action!="open":
			last_req=req.duplicate()
			if fail_once:
				fail_once=false
				return {"ok":false,"error":"NETWORK_ERROR"}
			assert(req.expectedRevision==progress)
			match req.action:
				"recruit":assert(home>=2 and chapter);level=1
				"start_training":training={"startedAtMs":now,"readyAtMs":now+PANEL.DURATIONS[level],"targetLevel":level+1}
				"finish_training":assert(now>=training.readyAtMs);level=training.targetLevel;training=null
				"claim_shard_reward":
					assert(req.expectedShardRevision==wallet.revision and req.reward=="fixture-milestone" and not req.has("amount"))
					wallet.revision+=1
					wallet.balance+=3
					wallet.availableRewards=[]
				"upgrade_with_shards":
					assert(req.expectedShardRevision==wallet.revision and wallet.balance>=2 and not req.has("price"))
					wallet.revision+=1
					wallet.balance-=2
					wallet.upgradeCount+=1
					level+=1
			if req.action!="claim_shard_reward":progress+=1
			receipt={"requestId":req.requestId,"action":req.action,"replayed":false}
		var active:Variant=null
		if training!=null:active={ "startedAtMs":training.startedAtMs,"readyAtMs":training.readyAtMs,"targetLevel":training.targetLevel,"ready":now>=training.readyAtMs,"remainingMs":maxi(0,training.readyAtMs-now)}
		var state:={"schemaVersion":1,"hero":"road-companion","revision":progress,"serverTimeMs":now,"homeTier":home,"minimumHome":2,"chapterComplete":chapter,"recruitAvailable":level==0 and home>=2 and chapter,"level":level,"maxLevel":3,"lockedCompanions":2,"training":active,"trainingDurationMs":PANEL.DURATIONS.get(level,0) if training==null else 0,"receipt":receipt}
		if not wallet.is_empty():state.shards=wallet.duplicate(true)
		return {"ok":true,"hero":state}
func _initialize()->void:call_deferred("_run")
func _settle()->void:
	for i in 4:await process_frame
func _button(node:Node,caption:String)->Button:
	if node is Button and node.text==caption:return node
	for c in node.get_children():
		var found:=_button(c,caption)
		if found!=null:return found
	return null
func _run()->void:
	var fake:=FakeSession.new()
	root.add_child(fake)
	var panel:=PANEL.new()
	root.add_child(panel)
	panel.open_for(fake,"ar")
	panel.clear_session()
	await _settle()
	assert(not panel.visible and panel.snapshot.is_empty())
	panel.open_for(fake,"ar")
	await _settle()
	assert(PANEL.valid_snapshot(panel.snapshot))
	assert(_button(panel,"استقبال الرفيق مجانًا").disabled)
	fake.home=2
	fake.chapter=true
	var first_stage:Control=panel.hero_stage_holder
	var first_card:Control=panel.roster.get_child(0)
	_button(panel,"تحديث الحالة").pressed.emit()
	assert(panel.requesting and panel.snapshot.level==0)
	assert(panel.hero_stage_holder==first_stage and panel.roster.get_child(0)==first_card)
	await _settle()
	assert(panel.hero_stage_holder==first_stage and panel.roster.get_child(0)==first_card)
	assert(not _button(panel,"استقبال الرفيق مجانًا").disabled)
	fake.fail_once=true
	_button(panel,"استقبال الرفيق مجانًا").pressed.emit()
	assert(panel.requesting and panel.snapshot.level==0 and not panel.pending.is_empty())
	await _settle()
	assert(panel.snapshot.level==0)
	var id:String=panel.pending.requestId
	_button(panel,"تحديث الحالة").pressed.emit()
	await _settle()
	assert(panel.pending.requestId==id and panel.snapshot.level==0)
	_button(panel,"إعادة المحاولة").pressed.emit()
	await _settle()
	assert(fake.last_req.requestId==id and panel.snapshot.level==1)
	# The approved ready footer exposes refresh through Help and shows the
	# real free duration on the primary button. Exercise the actual controls.
	_button(panel,"مساعدة").pressed.emit()
	await _settle()
	var refresh_help:=_button(panel,"تحديث الحالة")
	assert(refresh_help!=null and not refresh_help.disabled)
	var previous_opens:=fake.open_calls
	refresh_help.pressed.emit()
	await _settle()
	assert(fake.open_calls==previous_opens+1 and panel.snapshot.level==1)
	_button(panel,"إغلاق التفاصيل").pressed.emit()
	await _settle()
	var train_ar:=_button(panel,"التأهيل\n%d دقيقة • مجانًا"%int(PANEL.DURATIONS[1]/60000))
	assert(train_ar!=null and not train_ar.disabled and train_ar.tooltip_text=="بدء التأهيل المجاني")
	train_ar.pressed.emit()
	await _settle()
	assert(panel.snapshot.level==1 and panel.snapshot.training!=null)
	assert(_button(panel,"تأكيد اكتمال التأهيل").disabled)
	# Moving the on-device monotonic estimate cannot grant a level. A real
	# server readiness response remains necessary.
	panel.receipt_tick-=PANEL.DURATIONS[1]
	panel._update_countdown()
	assert(panel.snapshot.level==1)
	fake.now+=PANEL.DURATIONS[1]
	_button(panel,"تأكيد اكتمال التأهيل").pressed.emit()
	await _settle()
	assert(panel.snapshot.level==2)
	panel.open_for(fake,"en")
	await _settle()
	assert(panel.heading.text.contains("Heroes"))
	var train_en:=_button(panel,"Train\n%d min • Free"%int(PANEL.DURATIONS[2]/60000))
	assert(train_en!=null and not train_en.disabled and train_en.tooltip_text=="Start free readiness")
	train_en.pressed.emit()
	await _settle()
	fake.now+=PANEL.DURATIONS[2]
	_button(panel,"Refresh").pressed.emit()
	await _settle()
	assert(not _button(panel,"Confirm readiness").disabled)
	_button(panel,"Confirm readiness").pressed.emit()
	await _settle()
	assert(panel.snapshot.level==3 and panel.snapshot.training==null)
	var corrupt:Dictionary=panel.snapshot.duplicate(true)
	corrupt.level=4
	assert(not PANEL.valid_snapshot(corrupt))
	panel.clear_session()
	assert(not panel.visible and panel.snapshot.is_empty() and panel.session==null)
	# An explicitly provisioned fixture enables the same native controls.
	# The original live-compatible response above never exposed them.
	fake.level=1
	fake.progress=1
	fake.wallet={"balance":0,"revision":0,"upgradeCount":0,"upgradeCost":2,"availableRewards":[{"key":"fixture-milestone","amount":3}]}
	panel.open_for(fake,"ar")
	await _settle()
	panel._show_detail("gear")
	var claim:=_button(panel,"تحصيل 3 شظية")
	assert(claim!=null and not claim.disabled and _button(panel,"ترقية • 2 شظية").disabled)
	claim.pressed.emit()
	assert(panel.snapshot.shards.balance==0)
	await _settle()
	assert(panel.snapshot.shards.balance==3 and panel.snapshot.level==1)
	panel.open_for(fake,"en")
	await _settle()
	panel._show_detail("gear")
	var upgrade:=_button(panel,"Upgrade • 2 shards")
	assert(upgrade!=null and not upgrade.disabled)
	upgrade.pressed.emit()
	assert(panel.snapshot.shards.balance==3 and panel.snapshot.level==1)
	await _settle()
	assert(panel.snapshot.shards.balance==1 and panel.snapshot.level==2)
	assert(not fake.last_req.has("price"))
	panel.clear_session()
	print("PASS HeroReadinessPanel AR/EN, locked requirements, retry IDs, server-only training and stale-session disposal")
	quit(0)
