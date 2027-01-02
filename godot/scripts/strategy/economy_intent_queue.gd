extends RefCounted
## Presentation-only queue. Never mutates a receipt, inventory or world.
## One active server transaction plus at most two distinct waiting intents.
## Waiting intents receive their actual revision only at dispatch.
const MARKET=preload("res://scripts/strategy/market_contract.gd")
const BUILD=["build","upgrade","expand","farm"]
const SITE=["assign_worker","unassign_worker","start_production","stop_production","collect_production"]
const SITES=["farm","marble","mine","wood","stone"]
const MAX_WAITING:=2
const RESOURCE_KEYS=["gold","wood","stone","marble","wheat"]
const UNCERTAIN=["NETWORK_ERROR","BAD_STRATEGY_RESPONSE","BAD_ADMISSION_RESPONSE","BAD_SERVER_RESPONSE","SERVER_ERROR","ACTION_BUSY","BAD_PRODUCTION_RECEIPT","LOGIN_REQUIRED"]
const NAMES={
	"build":["بناء القلعة","Build castle"],"upgrade":["ترقية القلعة","Upgrade castle"],
	"expand":["توسعة الأرض","Expand land"],"farm":["ترقية المزرعة","Upgrade farm"],
	"hire_worker":["توظيف عامل","Hire worker"],"assign_worker":["تعيين عامل","Assign worker"],
	"unassign_worker":["إلغاء التعيين","Unassign worker"],"start_production":["بدء الإنتاج","Start production"],
	"stop_production":["إيقاف الإنتاج","Stop production"],"collect_production":["جمع الموارد","Collect resources"],
	"market_buy":["شراء حزمة","Buy bundle"],"market_sell":["بيع حزمة","Sell bundle"]
}
const SCOPES={"gold":["ذهب","Gold"],"wheat":["قمح","Wheat"],"wood":["خشب","Wood"],"stone":["حجر","Stone"],"marble":["رخام","Marble"],"mine":["المنجم","Mine"],"farm":["المزرعة","Farm"]}
var waiting:Array[Dictionary]=[]
var active:Dictionary={}

static func supports(action:String)->bool:
	return action in BUILD or action in SITE or action=="hire_worker" or action in MARKET.ACTIONS

static func key(action:String,scope:String)->String:
	if action in ["build","upgrade"]:return "home"
	if action in SITE:return "site:"+scope
	if action in MARKET.ACTIONS:return "good:"+scope
	return action

static func body_scope(body:Dictionary)->String:
	return str(body.get("site",body.get("good","")))

static func own(data:Dictionary)->Dictionary:
	var plots:Variant=data.get("plots",[])
	var seat:=int(data.get("ownSeat",-1))
	if not plots is Array or seat<0 or seat>=plots.size() or not plots[seat] is Dictionary:return {}
	return plots[seat]

static func construction_allowed(data:Dictionary,action:String)->bool:
	var item:=own(data)
	if item.is_empty() or not data.get("catalog") is Dictionary:return false
	var c:Dictionary=data.catalog
	var tier:=int(item.get("homeTier",-1))
	var farm:=int(item.get("farmTier",-1))
	match action:
		"build":return tier==0 and c.get("home",[]) is Array and not c.home.is_empty()
		"upgrade":return tier>0 and c.get("home",[]) is Array and tier<c.home.size()
		"expand":return tier>0 and not bool(item.get("expanded",false))
		"farm":return tier>0 and bool(item.get("expanded",false)) and farm>=0 and c.get("farm",[]) is Array and farm<c.farm.size()
	return false

# Positive amounts are conservative debits, not an edited balance. Pending
# collection/sale rewards never fund a queued spend.
static func debit(data:Dictionary,action:String,scope:String)->Dictionary:
	var raw:Dictionary={}
	var item:=own(data)
	var c:Dictionary=data.get("catalog",{})
	if action in BUILD and construction_allowed(data,action):
		match action:
			"build","upgrade":raw=c.home[int(item.homeTier)]
			"expand":raw=c.expand
			"farm":raw=c.farm[int(item.farmTier)]
	elif action=="hire_worker" and c.get("production") is Dictionary:
		raw={"gold":int(c.production.get("hireGold",0))}
	elif action in MARKET.ACTIONS and MARKET.valid(data) and scope in MARKET.GOODS:
		var q:Dictionary=data.market.goods[scope]
		raw={"gold":int(q.buyGold)} if action=="market_buy" else {scope:int(q.quantity)}
	var amount:Dictionary={}
	for r in RESOURCE_KEYS:
		var n:=maxi(0,int(raw.get(r,0)))
		if n>0:amount[r]=n
	return amount

static func fingerprint(data:Dictionary,action:String,scope:String)->Dictionary:
	# Revalidation may neither silently buy a different quote nor silently
	# upgrade a different tier from the one the user tapped.
	var item:=own(data)
	var f:Dictionary={"debit":debit(data,action,scope)}
	if action in ["build","upgrade"]:f.target=int(item.get("homeTier",-1))+1
	elif action=="farm":f.target=int(item.get("farmTier",-1))+1
	elif action in MARKET.ACTIONS and MARKET.valid(data):
		f.marketVersion=int(data.market.version)
		f.quote=data.market.goods[scope].duplicate(true)
	return f

func projected_resources(data:Dictionary)->Dictionary:
	# Paint-only forecast. Never returned to eligibility, wire, persistence,
	# receipt validation, or the reservation checks below.
	var result:Dictionary=data.get("resources",{}).duplicate(true)
	var intents:=waiting.duplicate()
	if not active.is_empty():intents.push_front(active)
	for row:Dictionary in intents:
		for resource:String in row.fingerprint.debit:
			result[resource]=maxi(0,int(result.get(resource,0))-int(row.fingerprint.debit[resource]))
		match row.action:
			"collect_production":
				var preview:Dictionary=row.get("collect_preview",{})
				var resource:=str(preview.get("resource",""))
				if resource in RESOURCE_KEYS:result[resource]=int(result.get(resource,0))+maxi(0,int(preview.get("amount",0)))
			"market_buy":
				result[row.scope]=int(result.get(row.scope,0))+int(row.fingerprint.quote.quantity)
			"market_sell":
				result.gold=int(result.get("gold",0))+int(row.fingerprint.quote.sellGold)
	return result

func _all_reserved()->Dictionary:
	var result:Dictionary={}
	var intents:=waiting.duplicate()
	if not active.is_empty():intents.push_front(active)
	for row:Dictionary in intents:
		for k in row.fingerprint.debit:
			result[k]=int(result.get(k,0))+int(row.fingerprint.debit[k])
	return result

func can_enqueue(data:Dictionary,action:String,scope:String)->bool:
	if not supports(action) or waiting.size()>=MAX_WAITING:return false
	var id:=key(action,scope)
	if not active.is_empty() and active.key==id:return false
	for row:Dictionary in waiting:
		if row.key==id:return false
	var costs:=debit(data,action,scope)
	var reserved:=_all_reserved()
	for r in RESOURCE_KEYS:
		if int(costs.get(r,0))+int(reserved.get(r,0))>int(data.get("resources",{}).get(r,0)):return false
	# Reserve remaining trades and available worker slots too. Do not
	# predict or spend an unconfirmed future hire, collection or sale.
	if action in MARKET.ACTIONS:
		var count:=1
		if not active.is_empty() and active.action in MARKET.ACTIONS:count+=1
		for row:Dictionary in waiting:
			if row.action in MARKET.ACTIONS:count+=1
		if count>int(data.market.remaining):return false
	if action=="assign_worker":
		var count:=1
		if not active.is_empty() and active.action=="assign_worker":count+=1
		for row:Dictionary in waiting:
			if row.action=="assign_worker":count+=1
		if count>int(data.production.availableWorkers):return false
	return true

func enqueue(data:Dictionary,action:String,scope:String,local_stock_estimate:int=-1)->bool:
	if not can_enqueue(data,action,scope):return false
	var intent:Dictionary={"action":action,"scope":scope,"key":key(action,scope),"requestId":Crypto.new().generate_random_bytes(16).hex_encode(),"fingerprint":fingerprint(data,action,scope)}
	if action=="collect_production":
		# Forecast only. Tick timing and other devices may change the
		# eventual quantity; it is never a debit reservation or wire field.
		var row:Dictionary=data.production.sites[scope]
		intent.collect_preview={"resource":str(row.resource),"amount":clampi(maxi(int(row.stock),local_stock_estimate),0,int(row.capacity))}
	waiting.append(intent)
	return true

func next_intent()->Dictionary:
	if waiting.is_empty():return {}
	return waiting.pop_front()

func dispatch(data:Dictionary,intent:Dictionary)->Dictionary:
	if fingerprint(data,intent.action,intent.scope)!=intent.fingerprint:return {}
	active=intent.duplicate(true)
	var body:Dictionary={"action":intent.action,"requestId":intent.requestId,"expectedRevision":int(data.ownRevision)}
	if intent.action in SITE:body.site=intent.scope
	elif intent.action in MARKET.ACTIONS:
		body.good=intent.scope
		body.marketVersion=int(intent.fingerprint.marketVersion)
	return body

func clear()->void:
	waiting.clear()
	active={}

static func title(action:String,scope:String,lang:String)->String:
	var locale:=0 if lang=="ar" else 1
	var labels:Array=NAMES.get(action,[action,action])
	var result:String=labels[locale]
	if not scope.is_empty() and SCOPES.has(scope):result+=" • "+str(SCOPES[scope][locale])
	return result

static func forecast(intent:Dictionary,lang:String)->String:
	if intent.is_empty():return ""
	var ar:=lang=="ar"
	var result:=title(intent.action,intent.scope,lang)
	var f:Dictionary=intent.fingerprint
	if f.has("target"):result+=(" • المستوى المتوقع %d" if ar else " • Expected level %d")%int(f.target)
	if intent.action=="market_buy":
		result+=(" • كمية متوقعة +%d" if ar else " • Expected quantity +%d")%int(f.quote.quantity)
	elif intent.action=="market_sell":
		result+=(" • ذهب متوقع +%d" if ar else " • Expected gold +%d")%int(f.quote.sellGold)
	elif intent.action=="assign_worker":result+=(" • المتوقع عامل واحد" if ar else " • Expected one assigned worker")
	elif intent.action=="unassign_worker":result+=(" • المتوقع إخلاء الموقع" if ar else " • Expected unassigned site")
	elif intent.action=="start_production":result+=(" • سيبدأ بعد التأكيد" if ar else " • Starts on confirmation")
	elif intent.action=="stop_production":result+=(" • سيتوقف بعد التأكيد" if ar else " • Stops on confirmation")
	var costs:Array[String]=[]
	for r in RESOURCE_KEYS:
		if not f.debit.has(r):continue
		costs.append("−%d %s"%[int(f.debit[r]),SCOPES[r][0 if ar else 1]])
	if not costs.is_empty():result+=" • "+("خصم متوقع: " if ar else "Expected debit: ")+", ".join(costs)
	if intent.action=="collect_production":
		var preview:Dictionary=intent.get("collect_preview",{})
		var resource:=str(preview.get("resource",""))
		var amount:=int(preview.get("amount",0))
		if amount>0 and SCOPES.has(resource):
			result+=(" • متوقع +%d %s (غير مؤكد)" if ar else " • Provisional +%d %s")%[amount,SCOPES[resource][0 if ar else 1]]
		else:result+=(" • الكمية يحددها السيرفر" if ar else " • Amount confirmed by server")
	return result
