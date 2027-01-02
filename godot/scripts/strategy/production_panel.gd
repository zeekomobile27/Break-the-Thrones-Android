extends Control
## Receipt-driven production and worker hiring. This panel is a presentation
## layer: estimates never modify balances or the received snapshot. Actions
## are emitted once to the authenticated host; only its receipt can confirm them.
signal action_requested(action: String, site: String)
signal closed
signal retry_requested

const ROYAL_WINDOW=preload("res://scripts/strategy/royal_window.gd")
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const MARKET=preload("res://scripts/strategy/market_contract.gd")
const WOOD=preload("res://assets/castle/wood-gold.svg")
const ICONS={
	"farm":preload("res://assets/castle/icons/wheat.png"),
	"marble":preload("res://assets/castle/icons/stone.png"),
	"mine":preload("res://assets/castle/icons/gold.png"),
	"wood":preload("res://assets/castle/icons/wood.png"),
	"stone":preload("res://assets/castle/icons/stone.png"),
	"market":preload("res://assets/castle/icons/market.png"),
	"worker":preload("res://assets/castle/icons/profile.png")
}
const SITES={
	"farm":["مزرعة القمح","Wheat farm"],
	"marble":["محجر الرخام","Marble quarry"],
	"mine":["منجم الذهب","Gold mine"],
	"wood":["موقع قطع الأخشاب","Lumber camp"],
	"stone":["محجر الحجر","Stone quarry"]
}
const RESOURCE_NAMES={
	"gold":["ذهب","Gold"], "wheat":["قمح","Wheat"], "marble":["رخام","Marble"],
	"wood":["خشب","Wood"], "stone":["حجر","Stone"]
}
const GOLD=ROYAL_WINDOW.GOLD
const LIGHT=ROYAL_WINDOW.LIGHT
const MUTED=ROYAL_WINDOW.MUTED
const GREY=Color("#73695e")
const RED=Color("#ffae97")
const GREEN=Color("#b9d99a")
var snapshot:Dictionary={}
var current_site:=""
var language:="ar"
var mode:=""
var pending:=false
var offer_checker:Callable
var queue_caption:=""
var error_message:=""
var _receipt_ticks:=0
var _display_tick:=0.0
var _ready_built:=false
var _outer:MarginContainer
var _panel:PanelContainer
var _header_icon:TextureRect
var _header:HBoxContainer
var _shade:ColorRect
var _resource_rail:HBoxContainer
var _stage:Control
var _stage_status:Label
var _site_footer:VBoxContainer
var _market_footer:HBoxContainer
var _scroll:ScrollContainer
var _heading:Label
var _subheading:Label
var _close_button:Button
var _content:VBoxContainer
var _notice:Label
var _retry_button:Button
var _retry_action:=""
var _stock_label:Label
var _progress:ProgressBar
var action_buttons:Dictionary={}

func _ready()->void:
	name="ProductionPanel"
	layer_setup()
	hide()
	set_process(false)

func layer_setup()->void:
	if _ready_built:return
	_ready_built=true
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	var shade:=ColorRect.new()
	_shade=shade
	shade.color=Color(.035,.021,.012,.74)
	shade.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(shade)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_outer=MarginContainer.new()
	_outer.mouse_filter=Control.MOUSE_FILTER_STOP
	add_child(_outer)
	_outer.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var centering:=CenterContainer.new()
	centering.mouse_filter=Control.MOUSE_FILTER_STOP
	_outer.add_child(centering)
	_panel=PanelContainer.new()
	_panel.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(14))
	centering.add_child(_panel)
	var main:=VBoxContainer.new()
	main.add_theme_constant_override("separation",9)
	_panel.add_child(main)
	# Archived production focus: header, real resource rail, flexible live
	# building view, scrolling detail list, fixed primary action footer.
	_header=ROYAL_WINDOW.title_bar(main)
	_header.name="ProductionFocusHeader"
	_header.layout_direction=Control.LAYOUT_DIRECTION_LTR
	_close_button=_button("")
	_close_button.custom_minimum_size=Vector2(76,58)
	_close_button.size_flags_horizontal=Control.SIZE_SHRINK_BEGIN
	_close_button.pressed.connect(close)
	_header.add_child(_close_button)
	_header_icon=TextureRect.new()
	_header_icon.custom_minimum_size=Vector2(56,56)
	_header_icon.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	_header_icon.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_header.add_child(_header_icon)
	var words:=VBoxContainer.new()
	words.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	words.add_theme_constant_override("separation",1)
	_header.add_child(words)
	_heading=_label("",28,GOLD)
	words.add_child(_heading)
	_subheading=_label("",19,MUTED)
	words.add_child(_subheading)
	var rail_frame:=PanelContainer.new()
	rail_frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(7))
	main.add_child(rail_frame)
	_resource_rail=HBoxContainer.new()
	_resource_rail.name="ProductionResourceRail"
	_resource_rail.add_theme_constant_override("separation",6)
	rail_frame.add_child(_resource_rail)
	_stage=Control.new()
	_stage.name="ProductionLiveWorldStage"
	_stage.mouse_filter=Control.MOUSE_FILTER_STOP
	_stage.custom_minimum_size.y=180
	_stage.size_flags_vertical=Control.SIZE_EXPAND_FILL
	_stage.size_flags_stretch_ratio=1.1
	main.add_child(_stage)
	# Only this deliberately framed aperture shows the selected real world.
	# Header, resource rail, scroll details and pinned actions are opaque.
	var aperture:=Panel.new()
	aperture.name="ProductionStageAperture"
	aperture.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var aperture_skin:=ROYAL_WINDOW.frame(Color.TRANSPARENT,0,Color("#aa8959"))
	aperture_skin.set_border_width_all(2)
	aperture_skin.set_corner_radius_all(8)
	aperture.add_theme_stylebox_override("panel",aperture_skin)
	_stage.add_child(aperture)
	aperture.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	# No frozen world bitmap or extra 3D model. The actual selected scene
	# remains in view behind this transparent stage; the camera is untouched.
	var banner:=PanelContainer.new()
	banner.add_theme_stylebox_override("panel",ROYAL_WINDOW.heading_style(8))
	_stage.add_child(banner)
	banner.anchor_left=.12
	banner.anchor_right=.88
	banner.offset_top=6
	_stage_status=_label("",24,GOLD)
	banner.add_child(_stage_status)
	_scroll=ScrollContainer.new()
	_scroll.name="ProductionScrollableDetails"
	_scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	ROYAL_WINDOW.apply_scroll_skin(_scroll)
	_scroll.add_theme_stylebox_override("panel",ROYAL_WINDOW.content_surface(8))
	_scroll.vertical_scroll_mode=ScrollContainer.SCROLL_MODE_AUTO
	_scroll.size_flags_vertical=Control.SIZE_EXPAND_FILL
	main.add_child(_scroll)
	_content=VBoxContainer.new()
	_content.add_theme_constant_override("separation",8)
	_content.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	_scroll.add_child(_content)
	var footer_frame:=PanelContainer.new()
	footer_frame.name="ProductionPinnedActionFrame"
	footer_frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(8))
	main.add_child(footer_frame)
	_site_footer=VBoxContainer.new()
	_site_footer.name="ProductionPinnedActions"
	_site_footer.add_theme_constant_override("separation",6)
	footer_frame.add_child(_site_footer)
	_notice=_label("",20,RED)
	_notice.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	_notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	_notice.hide()
	main.add_child(_notice)
	_retry_button=_button("")
	_retry_button.name="RetryPendingProduction"
	_retry_button.pressed.connect(_retry_pending)
	_retry_button.hide()
	main.add_child(_retry_button)
	_market_footer=HBoxContainer.new()
	_market_footer.name="MarketFixedClose"
	_market_footer.alignment=BoxContainer.ALIGNMENT_CENTER
	main.add_child(_market_footer)
	resized.connect(_layout)
	_layout()

func open_site(site:String,data:Dictionary,lang:String,busy:bool=false)->void:
	if not SITES.has(site):return
	layer_setup()
	mode="site"
	current_site=site
	error_message=""
	refresh_snapshot(data,lang,busy)
	show()
	set_process(true)

func open_market(data:Dictionary,lang:String,busy:bool=false)->void:
	layer_setup()
	mode="market"
	current_site=""
	error_message=""
	refresh_snapshot(data,lang,busy)
	show()
	set_process(true)

func refresh_snapshot(data:Dictionary,lang:String,busy:bool=false)->void:
	# Always clone. The client is not allowed to mutate server truth.
	var old_time:=int(snapshot.get("serverTimeMs",0))
	var new_time:=int(data.get("serverTimeMs",0))
	if _receipt_ticks<=0 or old_time!=new_time:
		_receipt_ticks=Time.get_ticks_msec()
	snapshot=data.duplicate(true)
	language="en" if lang=="en" else "ar"
	pending=busy
	_display_tick=0.0
	error_message=""
	_retry_action=""
	if _ready_built and not mode.is_empty():_render()

func set_pending(busy:bool)->void:
	pending=busy
	if _ready_built and not mode.is_empty():
		_update_buttons()
		_refresh_notice()

func set_retryable(action:String,message:String)->void:
	# The host retains the exact outstanding transaction body. Only the
	# explicit retry affordance is enabled, not any other purchase/action.
	_retry_action=action
	error_message=message
	if _ready_built and not mode.is_empty():
		_update_buttons()
		_refresh_notice()

func _retry_pending()->void:
	if pending or _retry_action.is_empty():return
	set_pending(true)
	retry_requested.emit()

func set_error(message:String)->void:
	error_message=message
	if _ready_built:_refresh_notice()

func close()->void:
	hide()
	set_process(false)
	closed.emit()

func _t(ar:String,en:String)->String:
	return ar if language=="ar" else en

func _pair(a:Array)->String:
	return str(a[0 if language=="ar" else 1])

func _layout()->void:
	if not is_instance_valid(_panel): return
	var visible_rect:=get_viewport_rect()
	var view:=visible_rect.size
	if view.x<50 or view.y<50:return
	var safe_left:=18.0
	var safe_right:=18.0
	var safe_top:=26.0
	var safe_bottom:=26.0
	if OS.has_feature("android"):
		var safe:Rect2i=DisplayServer.get_display_safe_area()
		var window_size:Vector2i=DisplayServer.window_get_size()
		if window_size.x>0 and window_size.y>0 and safe.size.x>0 and safe.size.y>0:
			var scale:=view/Vector2(window_size)
			safe_left=maxf(safe_left,float(safe.position.x)*scale.x+12.0)
			safe_right=maxf(safe_right,float(maxi(0,window_size.x-safe.end.x))*scale.x+12.0)
			safe_top=maxf(safe_top,float(safe.position.y)*scale.y+12.0)
			safe_bottom=maxf(safe_bottom,float(maxi(0,window_size.y-safe.end.y))*scale.y+12.0)
	_outer.add_theme_constant_override("margin_left",roundi(safe_left))
	_outer.add_theme_constant_override("margin_right",roundi(safe_right))
	_outer.add_theme_constant_override("margin_top",roundi(safe_top))
	_outer.add_theme_constant_override("margin_bottom",roundi(safe_bottom))
	var available:=Vector2(view.x-safe_left-safe_right,view.y-safe_top-safe_bottom)
	var unit:=clampf(view.x/720.0,.75,1.0)
	_heading.add_theme_font_size_override("font_size",int(28*unit))
	_subheading.add_theme_font_size_override("font_size",int(19*unit))
	_header_icon.custom_minimum_size=Vector2.ONE*maxf(44,56*unit)
	_stage.custom_minimum_size.y=clampf(available.y*.18,120,180)
	_panel.custom_minimum_size=Vector2(minf(view.x*.9,available.x),minf(view.y*.85,available.y)) if mode=="market" else available

func _skin(fill:Color,border:Color=GOLD,radius:int=7,margin:int=5)->StyleBoxFlat:
	var skin:=StyleBoxFlat.new()
	skin.bg_color=fill
	skin.border_color=border
	skin.set_border_width_all(2)
	skin.set_corner_radius_all(radius)
	skin.content_margin_left=margin
	skin.content_margin_right=margin
	skin.content_margin_top=margin
	skin.content_margin_bottom=margin
	return skin

func _label(value:String,points:int=23,color:Color=LIGHT)->Label:
	var node:=Label.new()
	node.text=value
	node.add_theme_font_override("font",FONT)
	node.add_theme_font_size_override("font_size",points)
	node.add_theme_color_override("font_color",color)
	node.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	node.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	return node

func _button(value:String)->Button:
	var node:=Button.new()
	node.text=value
	node.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	node.custom_minimum_size=Vector2(0,58)
	node.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	node.add_theme_font_override("font",FONT)
	node.add_theme_font_size_override("font_size",22)
	node.add_theme_color_override("font_color",LIGHT)
	node.add_theme_color_override("font_hover_color",Color.WHITE)
	node.add_theme_color_override("font_disabled_color",MUTED)
	ROYAL_WINDOW.apply_button_skin(node,7)
	return node

func _card()->VBoxContainer:
	var frame:=PanelContainer.new()
	frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(12))
	_content.add_child(frame)
	var content:=VBoxContainer.new()
	content.add_theme_constant_override("separation",7)
	frame.add_child(content)
	return content

func _production()->Dictionary:
	var value:Variant=snapshot.get("production",{})
	return value if value is Dictionary else {}

func _catalog()->Dictionary:
	var v:Variant=snapshot.get("catalog",{})
	if not v is Dictionary:return {}
	var value:Variant=v.get("production",{})
	return value if value is Dictionary else {}

func _site_data(site:String)->Dictionary:
	var sites:Variant=_production().get("sites",{})
	if not sites is Dictionary:return {}
	var v:Variant=sites.get(site,{})
	return v if v is Dictionary else {}

func _has_production()->bool:
	var p:=_production()
	var c:=_catalog()
	if not (p.has("hiredWorkers") and p.has("availableWorkers") and p.get("sites") is Dictionary and c.has("hireGold") and c.has("maxWorkers")):
		return false
	for key in SITES:
		var site:=_site_data(key)
		if not (site.has("resource") and RESOURCE_NAMES.has(str(site.resource)) and site.has("workers") and site.has("active") and site.has("stock") and site.has("capacity") and site.has("unitsPerMinute") and site.has("unlocked")):return false
	return true

func _resource_name(id:String)->String:
	return _pair(RESOURCE_NAMES[id]) if RESOURCE_NAMES.has(id) else id

func _balance_gold()->int:
	var v:Variant=snapshot.get("resources",{})
	return maxi(0,int(v.get("gold",0))) if v is Dictionary else 0

func _estimated_stock(site:String)->int:
	# Monotonic elapsed time since receiving serverTimeMs, so Android wall-clock
	# edits cannot mint resources. The server transaction alone confirms rates.
	var v:=_site_data(site)
	var capacity:=maxi(0,int(v.get("capacity",0)))
	var stock:=clampi(int(v.get("stock",0)),0,capacity)
	if bool(v.get("active",false)) and int(v.get("workers",0))>0 and int(snapshot.get("serverTimeMs",0))>0:
		var elapsed:=float(maxi(0,Time.get_ticks_msec()-_receipt_ticks))
		# Production is credited on WHOLE server minutes, not seconds.
		# Use the projected nextTickAtMs to preserve the server's partial minute.
		var minutes:=floori(elapsed/60000.0)
		var tick:Variant=v.get("nextTickAtMs")
		if tick is int or tick is float:
			var wait:=maxf(0.0,float(tick)-float(snapshot.serverTimeMs))
			minutes=0 if elapsed<wait else 1+floori((elapsed-wait)/60000.0)
		stock=mini(capacity,stock+minutes*maxi(0,int(v.get("unitsPerMinute",0))))
	return stock

func _site_icon(key:String)->Texture2D:
	return ROYAL_WINDOW.marble_icon() if key=="marble" else ICONS[key]

func _render()->void:
	layout_direction=Control.LAYOUT_DIRECTION_RTL if language=="ar" else Control.LAYOUT_DIRECTION_LTR
	for host in [_content,_resource_rail,_site_footer]:
		for child in host.get_children():
			host.remove_child(child)
			child.queue_free()
	action_buttons={}
	_stock_label=null
	_progress=null
	_close_button.text=_t("إغلاق","Close")
	_header_icon.texture=_site_icon("market" if mode=="market" else current_site)
	_heading.text=(_t("سوق القرية","Village market") if MARKET.valid(snapshot) else _t("سوق توظيف العمال","Worker hiring market")) if mode=="market" else _pair(SITES[current_site])
	_subheading.text=(_t("توظيف وبيع وشراء موارد بالذهب داخل اللعبة","Hire and exchange resources using in-game gold") if MARKET.valid(snapshot) else _t("توظيف دائم بالذهب داخل اللعبة","Permanent hire with in-game gold")) if mode=="market" else _t("إدارة العمال والإنتاج","Manage worker and production")
	var is_site:=mode=="site"
	_stage.visible=is_site
	_stage_status.text=""
	_site_footer.get_parent().visible=is_site and _has_production()
	_market_footer.visible=not is_site
	var parent:=_header if is_site else _market_footer
	if _close_button.get_parent()!=parent:
		_close_button.reparent(parent,false)
	if is_site:
		_header.move_child(_close_button,0)
		_close_button.custom_minimum_size.x=76
	else:
		_close_button.custom_minimum_size.x=280
	_close_button.size_flags_horizontal=Control.SIZE_SHRINK_CENTER
	_shade.color=Color(.025,.035,.027,.48 if is_site else .84)
	# Root frame remains open only at the dedicated live preview. The
	# surrounding content itself uses fully opaque surfaces.
	_panel.add_theme_stylebox_override("panel",ROYAL_WINDOW.frame(Color(.05,.07,.06,.24),8,Color("#92805c")) if is_site else ROYAL_WINDOW.panel_style(14))
	var balances:Variant=snapshot.get("resources",{})
	var res_icons={"gold":"mine","wheat":"farm","wood":"wood","stone":"stone","marble":"marble"}
	for k in ["gold","wheat","wood","stone","marble"]:
		var cell:=VBoxContainer.new()
		cell.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		cell.add_theme_constant_override("separation",2)
		_resource_rail.add_child(cell)
		cell.add_child(ROYAL_WINDOW.icon(_site_icon(res_icons[k]),34))
		var qty:=str(balances[k]) if balances is Dictionary and balances.has(k) else "—"
		var value:=_label(qty,18,GOLD)
		value.tooltip_text=_resource_name(k)
		cell.add_child(value)
	_layout()
	if not _has_production():
		var unavailable:=_card()
		unavailable.add_child(_label(_t("الإنتاج غير متاح الآن","Production is currently unavailable"),27,GOLD))
		unavailable.add_child(_label(_t("لا تتوفر بيانات الإنتاج المؤكدة. حدّث بيانات القرية بعد تحديث السيرفر.","Confirmed production data is unavailable. Refresh village data after the server update."),23,MUTED))
		_refresh_notice()
		return
	if mode=="market":
		_render_market()
	else:
		_render_site()
	_update_buttons()
	_refresh_notice()

func _render_market()->void:
	var p:=_production()
	var c:=_catalog()
	var hire_gold:=maxi(0,int(c.hireGold))
	var max_workers:=maxi(0,int(c.maxWorkers))
	var card:=_card()
	card.add_child(ROYAL_WINDOW.icon(ICONS.worker,84))
	card.add_child(_label(_t("توظيف العمال • الذهب المؤكد: %d","Hire workers • Confirmed gold: %d")%_balance_gold(),25,GOLD))
	card.add_child(_label(_t("العمال: %d من %d  •  المتاحون للتعيين: %d","Workers: %d / %d  •  Available: %d")%[int(p.hiredWorkers),max_workers,int(p.availableWorkers)],24))
	card.add_child(_label(_t("تكلفة العامل الواحد: %d ذهب","Cost per worker: %d gold")%hire_gold,25,GOLD))
	card.add_child(_label(_t("عامل دائم لموقع واحد • بذهب اللعبة فقط","Permanent worker, one site • In-game gold only"),19,MUTED))
	_add_action("hire_worker",_t("توظيف عامل (%d ذهب)","Hire worker (%d gold)")%hire_gold,card)
	if MARKET.valid(snapshot):_render_exchange()
	var roster:=_card()
	roster.add_child(_label(_t("مواقع العمل","Workplaces"),26,GOLD))
	for key in SITES:
		var v:=_site_data(key)
		var row:=HBoxContainer.new()
		row.add_theme_constant_override("separation",9)
		roster.add_child(row)
		var icon:=TextureRect.new()
		icon.texture=ICONS[key]
		icon.custom_minimum_size=Vector2(42,42)
		icon.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
		icon.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		row.add_child(icon)
		var label:=_label(_pair(SITES[key]),21)
		label.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		row.add_child(label)
		var state:=_t("مغلق","Locked") if not bool(v.unlocked) else (_t("عامل معيّن","Assigned") if int(v.workers)>0 else _t("شاغر","Vacant"))
		var note:=_label(state,21,GREEN if bool(v.unlocked) and int(v.workers)>0 else MUTED)
		note.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		row.add_child(note)

func _render_exchange()->void:
	var card:=_card()
	card.add_child(_label(_t("تجار القرية • تبادل الموارد","Village merchants • Resource exchange"),26,GOLD))
	card.add_child(_label(_t("المعاملات المتبقية اليوم: %d من %d","Trades left today: %d / %d")%[int(snapshot.market.remaining),int(snapshot.market.maxTradesPerDay)],24))
	card.add_child(_label(_t("الأسعار لكل حزمة معلنة. تتجدد الحصة يوميًا بتوقيت الخادم، ولا تُخصم أي أموال حقيقية.","Each bundle has a quoted price. The allowance renews daily on server time; no real money is charged."),20,MUTED))
	if not bool(snapshot.market.unlocked):
		card.add_child(_label(_t("يُفتح السوق بعد بناء المنزل الأول.","Exchange unlocks after building your first home."),22,MUTED))
	var grid:=GridContainer.new()
	grid.name="MarketTwoColumnQuotes"
	grid.columns=2
	grid.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	grid.add_theme_constant_override("h_separation",7)
	grid.add_theme_constant_override("v_separation",7)
	_content.add_child(grid)
	for good in MARKET.GOODS:
		var quote:Dictionary=snapshot.market.goods[good]
		var row:=ROYAL_WINDOW.card(grid)
		row.get_parent().add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(8))
		row.add_theme_constant_override("separation",4)
		row.add_child(ROYAL_WINDOW.icon(_site_icon("farm" if good=="wheat" else good),70))
		row.add_child(_label(_t("%s • رصيدك %d","%s • Your stock %d")%[_resource_name(good),int(snapshot.resources[good])],22,GOLD))
		row.add_child(_label(_t("كمية الحزمة: %d","Bundle quantity: %d")%int(quote.quantity),19))
		_add_market_action("market_buy",good,_t("شراء • %d ذهب","Buy • %d gold")%int(quote.buyGold),row)
		_add_market_action("market_sell",good,_t("بيع • %d ذهب","Sell • %d gold")%int(quote.sellGold),row)

func _add_market_action(action:String,good:String,caption:String,parent:Control)->void:
	var key:=action+"_"+good
	var button:=_button(caption)
	button.name="Production_"+key
	parent.add_child(button)
	button.pressed.connect(_request_trade.bind(action,good,key))
	action_buttons[key]=button

func _request_trade(action:String,good:String,key:String)->void:
	if (pending and not offer_checker.is_valid()) or not _retry_action.is_empty() or mode!="market" or not action_buttons.has(key) or action_buttons[key].disabled or not MARKET.allowed(snapshot,action,good):return
	error_message=""
	set_pending(true)
	action_requested.emit(action,good)

func _render_site()->void:
	var v:=_site_data(current_site)
	var p:=_production()
	var capacity:=maxi(0,int(v.capacity))
	var resource:=_resource_name(str(v.resource))
	var active:=bool(v.active)
	var unlocked:=bool(v.unlocked)
	var status:=_t("مغلق • ابنِ القلعة أولاً","Locked • Build your castle first") if not unlocked else (_t("الإنتاج يعمل","Production running") if active else _t("الإنتاج متوقف","Production stopped"))
	_stage_status.text=status
	var card:=_card()
	card.name="ProductionSiteMetrics"
	card.add_child(_label(_t("تفاصيل الموقع","Site details"),25,GOLD))
	_metric(card,_site_icon(current_site),_t("المورد","Resource"),resource)
	_metric(card,ICONS.worker,_t("العمال في الموقع","Site workers"),"%d / 1"%int(v.workers))
	_metric(card,ICONS.worker,_t("عمال متاحون للتعيين","Unassigned workers"),str(p.availableWorkers))
	_metric(card,_site_icon(current_site),_t("آخر كمية مؤكدة","Last confirmed stock"),str(v.stock))
	_metric(card,_site_icon(current_site),_t("المعدل في الدقيقة","Rate per minute"),str(v.unitsPerMinute))
	card.add_child(_label(_t("التقدير محلي؛ الرصيد لا يتغير إلا بعد تأكيد الجمع من الخادم.","Local estimate; balance changes only after server-confirmed collection."),19,MUTED))
	if int(p.availableWorkers)<=0 and int(v.workers)==0:
		card.add_child(_label(_t("يمكن توظيف عامل من سوق القرية.","You can hire a worker at the village market."),20,MUTED))
	_stock_label=_label("",22,GOLD)
	_site_footer.add_child(_stock_label)
	_progress=ProgressBar.new()
	_progress.custom_minimum_size=Vector2(0,16)
	_progress.min_value=0
	_progress.max_value=maxi(1,capacity)
	_progress.show_percentage=false
	_progress.add_theme_stylebox_override("background",_skin(Color("#1d120c"),Color("#896e43"),5,0))
	_progress.add_theme_stylebox_override("fill",_skin(Color("#b9934d"),GOLD,5,0))
	_site_footer.add_child(_progress)
	var assignment:=HBoxContainer.new()
	assignment.add_theme_constant_override("separation",7)
	_site_footer.add_child(assignment)
	_add_action("assign_worker",_t("تعيين عامل","Assign worker"),assignment)
	_add_action("unassign_worker",_t("إلغاء التعيين","Unassign worker"),assignment)
	var toggle:=HBoxContainer.new()
	toggle.add_theme_constant_override("separation",7)
	_site_footer.add_child(toggle)
	_add_action("start_production",_t("بدء الإنتاج","Start production"),toggle)
	_add_action("stop_production",_t("إيقاف الإنتاج","Stop production"),toggle)
	_add_action("collect_production",_t("جمع الموارد","Collect resources"),_site_footer)
	_update_estimate()

func _metric(parent:VBoxContainer,texture:Texture2D,title:String,value:String)->void:
	var row:=HBoxContainer.new()
	row.add_theme_constant_override("separation",8)
	parent.add_child(row)
	var icon:=ROYAL_WINDOW.icon(texture,42)
	icon.custom_minimum_size.x=42
	row.add_child(icon)
	var label:=_label(title,20,LIGHT)
	label.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	row.add_child(label)
	var amount:=_label(value,21,GOLD)
	amount.custom_minimum_size.x=92
	row.add_child(amount)

func _add_action(action:String,caption:String,container:Control)->void:
	var button:=_button(caption)
	button.name="Production_"+action
	container.add_child(button)
	button.pressed.connect(_request.bind(action))
	action_buttons[action]=button

func _offer(action:String,scope:String)->bool:
	return not offer_checker.is_valid() or bool(offer_checker.call(action,scope))

func _update_buttons()->void:
	if not _has_production():return
	var p:=_production()
	var c:=_catalog()
	var blocked:=(pending and not offer_checker.is_valid()) or not _retry_action.is_empty()
	if mode=="market" and action_buttons.has("hire_worker"):
		action_buttons.hire_worker.disabled=blocked or int(p.hiredWorkers)>=int(c.maxWorkers) or _balance_gold()<int(c.hireGold) or not _offer("hire_worker","")
		for action in MARKET.ACTIONS:
			for good in MARKET.GOODS:
				var key:String=action+"_"+good
				if action_buttons.has(key):action_buttons[key].disabled=blocked or not MARKET.allowed(snapshot,action,good) or not _offer(action,good)
		return
	if mode!="site" or action_buttons.is_empty():return
	var v:=_site_data(current_site)
	var active:=bool(v.active)
	var worker:=int(v.workers)>0
	var unlocked:=bool(v.unlocked)
	action_buttons.assign_worker.disabled=blocked or not unlocked or worker or int(p.availableWorkers)<=0 or not _offer("assign_worker",current_site)
	action_buttons.unassign_worker.disabled=blocked or not unlocked or not worker or not _offer("unassign_worker",current_site)
	action_buttons.start_production.disabled=blocked or not unlocked or not worker or active or not _offer("start_production",current_site)
	action_buttons.stop_production.disabled=blocked or not unlocked or not active or not _offer("stop_production",current_site)
	action_buttons.collect_production.disabled=blocked or not unlocked or _estimated_stock(current_site)<=0 or not _offer("collect_production",current_site)

func _update_estimate()->void:
	if not is_instance_valid(_stock_label) or not is_instance_valid(_progress):return
	var v:=_site_data(current_site)
	var amount:=_estimated_stock(current_site)
	var capacity:=maxi(0,int(v.get("capacity",0)))
	_stock_label.text=(_t("المخزون التقديري: %d من %d","Estimated stock: %d / %d") if bool(v.get("active",false)) else _t("المخزون: %d من %d","Stock: %d / %d"))%[amount,capacity]
	_progress.set_value_no_signal(amount)
	_update_buttons()

func _refresh_notice()->void:
	if not is_instance_valid(_notice):return
	_notice.text=("" if offer_checker.is_valid() and not queue_caption.is_empty() else _t("جارٍ انتظار تأكيد الخادم…","Waiting for server confirmation…")) if pending else error_message
	_notice.modulate=GOLD if pending else Color.WHITE
	_notice.visible=not _notice.text.is_empty()
	if is_instance_valid(_retry_button):
		_retry_button.text=_t("إعادة محاولة العملية السابقة","Retry previous action")
		_retry_button.visible=not pending and not _retry_action.is_empty()

func _request(action:String)->void:
	if (pending and not offer_checker.is_valid()) or not _retry_action.is_empty() or not _has_production() or not action_buttons.has(action) or action_buttons[action].disabled:return
	# Disable before emitting, so repeated taps cannot send duplicate requests.
	error_message=""
	set_pending(true)
	action_requested.emit(action,current_site if mode=="site" else "")

func _process(delta:float)->void:
	if mode!="site" or not _has_production():return
	_display_tick+=delta
	if _display_tick>=.25:
		_display_tick=0.0
		_update_estimate()
