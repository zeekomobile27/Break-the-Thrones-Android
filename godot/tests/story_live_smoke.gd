extends SceneTree
## Real private-castle Missions button and panel, server-shaped story fixture.
## The fixture exists only in tests and never grants local game progression.
const PANEL=preload("res://scripts/strategy/story_panel.gd")
const CONT=preload("res://scripts/strategy/story_text.gd")
const START=1800000000000
class FakeSession extends VillageSession:
	var progress:=0
	var chosen:Array=[]
	var actual_home:=0
	var attempted:Dictionary={}
	var reject_once:=false
	func story_request(action:Dictionary)->Dictionary:
		await get_tree().process_frame
		var receipt:Variant=null
		if action.action=="choose":
			attempted=action.duplicate()
			if reject_once:
				reject_once=false
				return {"ok":false,"error":"NETWORK_ERROR"}
			assert(int(action.expectedRevision)==progress)
			assert(actual_home>=PANEL.LEVELS[progress])
			assert(action.choice in PANEL.CHOICES[progress])
			chosen.append({"beat":action.beat,"choice":action.choice})
			progress+=1
			receipt={"requestId":action.requestId,"beat":action.beat,"choice":action.choice,"replayed":false}
		var beat:Variant=null
		if progress<PANEL.IDS.size():
			beat={"id":PANEL.IDS[progress],"minimumHome":PANEL.LEVELS[progress],"available":actual_home>=PANEL.LEVELS[progress],"choices":PANEL.CHOICES[progress].duplicate()}
		return {"ok":true,"story":{"schemaVersion":1,"chapter":"heirs-oath","week":1,"revision":progress,"startedAtMs":START,"serverTimeMs":START,"nextChapterEarliestMs":START+PANEL.WEEK_MS,"complete":progress==PANEL.IDS.size(),"nextChapterPublished":false,"homeTier":actual_home,"beat":beat,"choices":chosen.duplicate(true),"receipt":receipt}}

func _initialize()->void:
	_check_story_continuity()
	call_deferred("_run")

func _check_story_continuity()->void:
	assert(CONT.dialogue_for("return",[])==CONT.BEATS["return"].dialogue)
	for beat in CONT.FOLLOWUPS:
		var follow:Dictionary=CONT.FOLLOWUPS[beat]
		var choices:Array=follow.lines.keys()
		assert(choices.size()==2)
		var a:Array=CONT.dialogue_for(beat,[{"beat":follow.previous,"choice":choices[0]}])
		var b:Array=CONT.dialogue_for(beat,[{"beat":follow.previous,"choice":choices[1]}])
		assert(a.size()==CONT.BEATS[beat].dialogue.size()+1 and b.size()==a.size())
		assert(a[1][2]!=b[1][2] and a[1][3]!=b[1][3])
		assert(a[1][2].length()>30 and a[1][3].length()>30 and a[1].size()==4)
		assert(CONT.dialogue_for(beat,[{"beat":"forged","choice":choices[0]}])==CONT.BEATS[beat].dialogue)
		assert(CONT.dialogue_for(beat,[{"beat":follow.previous,"choice":"forged"}])==CONT.BEATS[beat].dialogue)
		a[1][2]="not persistent"
		assert(CONT.dialogue_for(beat,[{"beat":follow.previous,"choice":choices[0]}])[1][2]!="not persistent")
	for beat in CONT.BEATS:
		for choice in CONT.BEATS[beat].choices:
			assert(not CONT.choice_caption(beat,choice,"ar").is_empty() and not CONT.choice_caption(beat,choice,"en").is_empty())
	print("PASS six bilingual follow-up variants, authoritative choice linkage, immutable text and choice recap")


func _receipt(tier:int)->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Household","homeTier":tier,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}

func _settle()->void:
	for i in 4:await process_frame

func _find_button(node:Node,caption:String)->Button:
	if node is Button and node.text==caption:return node
	for c in node.get_children():
		var child:=_find_button(c,caption)
		if child!=null:return child
	return null

func _has_label(node:Node,caption:String)->bool:
	if node is Label and node.text.contains(caption):return true
	for c in node.get_children():
		if _has_label(c,caption):return true
	return false

func _run()->void:
	if "--panel-only" in OS.get_cmdline_user_args():
		await _standalone()
		return
	var scene:Node=load("res://scenes/strategy/live_village.tscn").instantiate()
	var fake:=FakeSession.new()
	scene.session=fake
	scene.add_child(fake)
	scene.boot_snapshot=_receipt(0)
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view and scene.own_seat==44)
	var court:Control=scene.private_court
	var missions:Button=court.buttons.tasks
	assert(missions.is_visible_in_tree())
	assert(not is_instance_valid(court.story_panel))
	# Use the actual production HUD Button signal; no new debug menu or scene.
	missions.pressed.emit()
	await _settle()
	var panel:Control=court.story_panel
	assert(is_instance_valid(panel) and panel.visible)
	assert(PANEL.valid_snapshot(panel.story) and int(panel.story.revision)==0)
	assert(panel.heading.text.contains("عهد الوريث"))
	assert(_find_button(panel,"استمع للحوار")==null and _has_label(panel,CONT.BEATS["return"].dialogue[0][2]))
	var all:=_find_button(panel,"قراءة الحوار كاملًا")
	assert(all!=null)
	all.pressed.emit()
	await _settle()
	fake.reject_once=true
	var first:=_find_button(panel,"أستمع لوصية أبي")
	assert(first!=null)
	first.pressed.emit()
	await _settle()
	assert(int(panel.story.revision)==0 and not panel.pending.is_empty())
	var id:String=panel.pending.requestId
	var retry:=_find_button(panel,"إعادة المحاولة")
	assert(retry!=null)
	retry.pressed.emit()
	await _settle()
	assert(fake.attempted.requestId==id)
	assert(panel.story.revision==1 and panel.story.choices[0].choice=="listen")
	assert(not panel.story.beat.available)
	assert(_find_button(panel,"العودة للتطوير")!=null)
	assert(scene.snapshot.resources.gold==500 and scene.snapshot.ownRevision==1)
	panel.close()
	fake.actual_home=1
	scene._strategy_ready(_receipt(1))
	scene.language="en"
	scene._update_info()
	missions.pressed.emit()
	await _settle()
	assert(panel.story.beat.available and panel.heading.text.contains("Heir"))
	assert(_find_button(panel,"Listen to dialogue")==null)
	assert(panel.lang=="en")
	var one:=_find_button(panel,"Read full dialogue")
	assert(one!=null)
	one.pressed.emit()
	await _settle()
	var next:=_find_button(panel,"Put the dwelling first")
	assert(next!=null)
	next.pressed.emit()
	await _settle()
	assert(panel.story.revision==2)
	_find_button(panel,"Read full dialogue").pressed.emit()
	await _settle()
	_find_button(panel,"Begin with receipt and ledger").pressed.emit()
	await _settle()
	assert(panel.story.revision==3 and not panel.story.beat.available)
	panel.close()
	fake.actual_home=2
	scene._strategy_ready(_receipt(2))
	missions.pressed.emit()
	await _settle()
	assert(panel.story.beat.available)
	_find_button(panel,"Read full dialogue").pressed.emit()
	await _settle()
	_find_button(panel,"Prepare a joint petition to the council").pressed.emit()
	await _settle()
	assert(panel.story.complete and fake.progress==4 and panel.story.nextChapterPublished==false)
	assert(scene.snapshot.resources.gold==500)
	# Validate malformed/forged receipt handling.
	var bad:Dictionary=panel.story.duplicate(true)
	bad.choices[0].choice="forged"
	assert(not PANEL.valid_snapshot(bad))
	bad=panel.story.duplicate(true)
	bad.nextChapterEarliestMs=START
	assert(not PANEL.valid_snapshot(bad))
	# The overlay clears on leaving the private scene. Reopening in a later
	# session reads the server fixture, never a locally cached chapter.
	scene._show_village()
	await _settle()
	assert(not panel.visible and panel.story.is_empty() and panel.session==null)
	print("PASS actual private Missions HUD: bilingual dialogue, retry ID, home gates, four authoritative decisions, no resources mutation, complete/no daily unlock, logout/navigation clear")
	scene.queue_free()
	await _settle()
	quit(0)


func _standalone()->void:
	var fake:=FakeSession.new()
	root.add_child(fake)
	var panel:=PANEL.new()
	root.add_child(panel)
	panel.open_for(fake,"ar")
	panel.clear_session()
	await _settle()
	assert(not panel.visible and panel.story.is_empty() and panel.session==null)
	panel.open_for(fake,"ar")
	await _settle()
	assert(PANEL.valid_snapshot(panel.story) and panel.story.revision==0)
	assert(_find_button(panel,"استمع للحوار")==null and _has_label(panel,CONT.BEATS["return"].dialogue[0][2]))
	_find_button(panel,"قراءة الحوار كاملًا").pressed.emit()
	await _settle()
	fake.reject_once=true
	_find_button(panel,"أستمع لوصية أبي").pressed.emit()
	await _settle()
	assert(panel.story.revision==0 and not panel.pending.is_empty())
	var id:String=panel.pending.requestId
	_find_button(panel,"إعادة المحاولة").pressed.emit()
	await _settle()
	assert(fake.attempted.requestId==id and panel.story.revision==1 and not panel.story.beat.available)
	panel.close()
	fake.actual_home=1
	panel.open_for(fake,"en")
	await _settle()
	assert(panel.story.beat.available and panel.heading.text.contains("Heir"))
	assert(_find_button(panel,"Listen to dialogue")==null)
	_find_button(panel,"Read full dialogue").pressed.emit()
	await _settle()
	assert(_has_label(panel,CONT.FOLLOWUPS["first-home"].lines.listen[3]))
	assert(not _has_label(panel,CONT.FOLLOWUPS["first-home"].lines.ask[3]))
	_find_button(panel,"Put the dwelling first").pressed.emit()
	await _settle()
	assert(panel.story.revision==2)
	_find_button(panel,"Read full dialogue").pressed.emit()
	await _settle()
	_find_button(panel,"Begin with receipt and ledger").pressed.emit()
	await _settle()
	assert(panel.story.revision==3 and not panel.story.beat.available)
	fake.actual_home=2
	panel.open_for(fake,"en")
	await _settle()
	_find_button(panel,"Read full dialogue").pressed.emit()
	await _settle()
	_find_button(panel,"Prepare a joint petition to the council").pressed.emit()
	await _settle()
	assert(panel.story.complete and not panel.story.nextChapterPublished)
	assert(_has_label(panel,"Your saved chapter decisions"))
	for row in panel.story.choices:
		assert(_has_label(panel,CONT.local(CONT.BEATS[row.beat].title,"en")+" • "+CONT.choice_caption(row.beat,row.choice,"en")))
	panel.clear_session()
	assert(not panel.visible and panel.story.is_empty())
	print("PASS actual StoryPanel control: bilingual, gating, retry ID, server-only receipts, completion")
	panel.queue_free()
	fake.queue_free()
	await _settle()
	quit(0)
