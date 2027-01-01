extends Control
## A navigational catalogue. Transactions remain in their authoritative panels.
## No local balance changes, invented prices or cash checkout.
signal route_requested(route:String)
const R=preload("res://scripts/strategy/royal_window.gd")
const PACK=preload("res://scripts/strategy/starter_pack_panel.gd")
const MARKET=preload("res://scripts/strategy/market_contract.gd")
const ASSETS=preload("res://scripts/strategy/overnight_assets.gd")
const ICONS={
	"castle":preload("res://assets/castle/icons/castle.png"),
	"wood":preload("res://assets/castle/icons/wood.png"),
	"market":preload("res://assets/castle/icons/market.png"),
	"bag":preload("res://assets/castle/icons/bag.png"),
	"crown":preload("res://assets/castle/icons/crown.png"),
	"heroes":preload("res://assets/castle/icons/heroes.png"),
	"gold":preload("res://assets/castle/icons/gold.png"),
	"wheat":preload("res://assets/castle/icons/wheat.png"),
	"stone":preload("res://assets/castle/icons/stone.png")}
var language:="ar"
var receipt:Dictionary={}
var busy:=false
var category:=0
var tabs:HBoxContainer
var cards:GridContainer
var heading:Label
var note:Label
var close_button:Button
var scroll:ScrollContainer

func _ready()->void:
	name="RoyalStore"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	R.background(self)
	var outer:=MarginContainer.new()
	for m in ["left","right","top","bottom"]:outer.add_theme_constant_override("margin_"+m,26 if m in ["left","right"] else 14)
	add_child(outer)
	outer.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var column:=VBoxContainer.new()
	column.add_theme_constant_override("separation",8)
	outer.add_child(column)
	var title:=R.title_bar(column)
	heading=R.label("",33,R.GOLD)
	heading.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	title.add_child(heading)
	tabs=HBoxContainer.new()
	tabs.name="StoreCategoryRail"
	tabs.add_theme_constant_override("separation",5)
	column.add_child(tabs)
	note=R.label("",21,R.MUTED)
	column.add_child(note)
	scroll=ScrollContainer.new()
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	R.apply_scroll_skin(scroll)
	scroll.size_flags_vertical=Control.SIZE_EXPAND_FILL
	column.add_child(scroll)
	cards=GridContainer.new()
	cards.columns=2
	cards.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	cards.add_theme_constant_override("h_separation",10)
	cards.add_theme_constant_override("v_separation",10)
	scroll.add_child(cards)
	close_button=R.button("",hide)
	column.add_child(close_button)
	hide()

func _t(ar:String,en:String)->String:return ar if language=="ar" else en

func present(data:Dictionary,lang:String,in_progress:bool)->void:
	receipt=data.duplicate(true)
	language="ar" if lang=="ar" else "en"
	busy=in_progress
	layout_direction=Control.LAYOUT_DIRECTION_RTL if language=="ar" else Control.LAYOUT_DIRECTION_LTR
	_render()

func clear()->void:
	receipt={}
	category=0
	hide()

func _clear_node(node:Node)->void:
	for n in node.get_children():
		node.remove_child(n)
		n.queue_free()

func _choose(i:int)->void:
	category=i
	_render()
	scroll.scroll_vertical=0

func _price(values:Dictionary)->String:
	var parts:Array[String]=[]
	for key in ["gold","wood","stone","marble","wheat"]:
		var count:Variant=values.get(key,0)
		if not count is int and not count is float:return _t("راجع التكلفة","Review cost")
		if int(count)>0:
			var labels={"gold":_t("ذهب","Gold"),"wood":_t("خشب","Wood"),"stone":_t("حجر","Stone"),"marble":_t("رخام","Marble"),"wheat":_t("قمح","Wheat")}
			parts.append("%s %d"%[labels[key],int(count)])
	return " • ".join(parts) if not parts.is_empty() else _t("راجع التفاصيل","See details")

func _card(icon:String,title:String,desc:String,price:String,action:String,route:String,enabled:bool)->void:
	# Archived BTT catalogue was compact: illustration, title, small value
	# line, then one full-width action. Long copy is retained in tooltip.
	var v:=R.card(cards)
	v.get_parent().add_theme_stylebox_override("panel",R.panel_style(10))
	v.add_theme_constant_override("separation",5)
	v.add_child(R.icon(R.marble_icon() if icon=="marble" else ICONS[icon],92))
	var name_label:=R.label(title,23,R.GOLD)
	name_label.custom_minimum_size.y=28
	name_label.tooltip_text=desc
	v.add_child(name_label)
	var quote:=R.label(price,19,R.LIGHT)
	quote.tooltip_text=desc
	v.add_child(quote)
	var space:=Control.new()
	space.size_flags_vertical=Control.SIZE_EXPAND_FILL
	v.add_child(space)
	var b:=R.button(action,_route.bind(route),20)
	b.tooltip_text=desc
	b.disabled=not enabled or busy
	v.add_child(b)

func _route(route:String)->void:
	if busy or route.is_empty() or not visible:return
	hide()
	route_requested.emit(route)

func _render()->void:
	if not is_instance_valid(cards):return
	heading.text=_t("متجر الوادي","Valley store")
	close_button.text=_t("إغلاق","Close")
	note.text=_t("المعاملات بموارد القرية فقط","Village resources only")
	_clear_node(tabs)
	_clear_node(cards)
	var labels:=[_t("البناء","Build"),_t("الموارد","Resources"),_t("الزينات","Skins"),_t("الفرسان","Riders")]
	for i in labels.size():
		var b:=R.button(labels[i],_choose.bind(i),20)
		R.select_button(b,category==i)
		tabs.add_child(b)
	var own:Variant=null
	var plots:Variant=receipt.get("plots",[])
	var seat:=int(receipt.get("ownSeat",-1))
	if plots is Array and seat>=0 and seat<plots.size():own=plots[seat]
	var ready:=own is Dictionary
	var later:=_t("غير متاح حاليًا","Not available yet")
	var view:=_t("عرض التفاصيل","View details")
	match category:
		0:
			var levels:Variant=receipt.get("catalog",{}).get("home",[])
			var tier:=int(own.get("homeTier",0)) if ready else -1
			var upgrade:bool=ready and levels is Array and tier>=0 and tier<levels.size() and levels[tier] is Dictionary
			_card("castle",_t("تطوير المسكن","Home upgrade"),_t("يتغير شكل المسكن حسب مرحلته.","The home's appearance changes as it develops."),_price(levels[tier]) if upgrade else _t("راجع مستوى المسكن","Review home tier"),view,"castle",ready)
			_card("wood",_t("التوسعة والمزرعة","Expansion and farm"),_t("إدارة الأرض والترقية من القلعة.","Manage land and upgrades at your castle."),_t("التكلفة من السيرفر","Server-confirmed costs"),view,"farm",ready)
		1:
			var valid_market:=MARKET.valid(receipt)
			_card("market",_t("تبادل الموارد","Resource exchange"),_t("تبادل بالذهب في سوق القرية، حسب العروض الحالية.","Trade with village gold using the current market offers."),_t("أسعار السوق الحالية","Current market prices"),_t("فتح السوق","Open market"),"market",valid_market)
			var pack:=PACK.valid_pack(receipt)
			var state:=_t("تم الاستلام","Claimed") if pack and receipt.starterPack.claimed else _t("مجانًا مرة واحدة","Free once") if pack else later
			_card("bag",_t("زاد الوريث","Heir's provisions"),_t("موارد البداية المخصصة لحسابك.","Starter provisions assigned to your account."),state,_t("فتح الحقيبة","Open bag"),"bag",pack)
			if valid_market:
				var names={"wheat":_t("قمح","Wheat"),"wood":_t("خشب","Timber"),"stone":_t("حجر","Stone"),"marble":_t("رخام","Marble")}
				for good in ["wheat","wood","stone","marble"]:
					var quote:Dictionary=receipt.market.goods[good]
					var amount:=_t("كمية الصفقة: %d","Lot quantity: %d")%int(quote.quantity)
					var prices:=_t("شراء %d • بيع %d ذهب","Buy %d • Sell %d gold")%[int(quote.buyGold),int(quote.sellGold)]
					_card(good,names[good],amount,prices,_t("عرض في السوق","View in market"),"market",bool(receipt.market.unlocked))
		2:
			_card("castle",_t("المسكن التاريخي","Historical home"),_t("المظهر الأساسي يتطور تلقائيًا مع مستوى المسكن.","The original appearance develops with your home level."),_t("المظهر الأساسي","Default appearance"),view,"castle",ready)
			var available:=ASSETS.lion_available()
			_card("crown",_t("زينة الأسد العائمة","Floating Lion"),_t("معاينة ثلاثية الأبعاد وتجربة مجانية مؤقتة فقط.","3D preview and temporary free visual test only."),_t("مجانية للتجربة","Free to test") if available else later,_t("معاينة الزينة","Preview decoration") if available else later,"lion_preview",ready and available)
		3:
			_card("heroes",_t("رفيق الدرب","Road companion"),_t("يفتح بالقصة والتأهيل؛ لا يتطلب دفعًا.","Unlocked through story and readiness; no payment required."),_t("مجاني","Free"),_t("فتح الأبطال","Open heroes"),"heroes",ready)
			_card("gold",_t("تجهيزات الفرسان","Rider equipment"),_t("تتاح بعد اكتمال مراحل الرفاق.","Available after the companion stages are complete."),later,later,"",false)
