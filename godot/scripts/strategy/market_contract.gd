extends RefCounted
## Receipt-driven NPC exchange. Nothing in this client can award resources.
const ACTIONS=["market_buy","market_sell"]
const GOODS=["wheat","wood","stone","marble"]
const MAX_SAFE=9007199254740991.0

static func _integer(value:Variant,low:float,high:float)->bool:
	if not (value is int or value is float):return false
	var n:=float(value)
	return is_finite(n) and n==floorf(n) and n>=low and n<=high

static func valid(data:Dictionary)->bool:
	var market:Variant=data.get("market")
	var balances:Variant=data.get("resources")
	if not market is Dictionary or not balances is Dictionary:return false
	if not _integer(market.get("version"),1,1000) or not market.get("unlocked") is bool:return false
	if not _integer(market.get("maxTradesPerDay"),1,1000) or not _integer(market.get("remaining"),0,float(market.maxTradesPerDay)):return false
	var goods:Variant=market.get("goods")
	if not goods is Dictionary or goods.size()!=GOODS.size():return false
	if not _integer(balances.get("gold"),0,MAX_SAFE):return false
	for good in GOODS:
		if not _integer(balances.get(good),0,MAX_SAFE):return false
		var row:Variant=goods.get(good)
		if not row is Dictionary:return false
		if not _integer(row.get("quantity"),1,1000) or not _integer(row.get("buyGold"),1,1000) or not _integer(row.get("sellGold"),1,999) or float(row.sellGold)>=float(row.buyGold):return false
	return true

static func allowed(data:Dictionary,action:String,good:String)->bool:
	if action not in ACTIONS or good not in GOODS or not valid(data):return false
	if not bool(data.market.unlocked) or int(data.market.remaining)<1:return false
	var quote:Dictionary=data.market.goods[good]
	var gold:=int(data.resources.gold)
	var material:=int(data.resources[good])
	return gold>=int(quote.buyGold) and material<=int(MAX_SAFE)-int(quote.quantity) if action=="market_buy" else material>=int(quote.quantity) and gold<=int(MAX_SAFE)-int(quote.sellGold)

static func matches(body:Dictionary,receipt:Dictionary,prior:Dictionary)->bool:
	if not valid(prior):return false
	var action:=str(body.get("action",""))
	var good:=str(body.get("good",""))
	if action not in ACTIONS or good not in GOODS:return false
	var trade:Variant=receipt.get("marketTrade")
	if not trade is Dictionary or trade.get("good")!=good or trade.get("version")!=body.get("marketVersion") or trade.get("version")!=prior.market.version:return false
	var quote:Dictionary=prior.market.goods[good]
	var expected_gold:int=int(quote.buyGold if action=="market_buy" else quote.sellGold)
	return _integer(trade.get("quantity"),float(quote.quantity),float(quote.quantity)) and _integer(trade.get("gold"),expected_gold,expected_gold)
