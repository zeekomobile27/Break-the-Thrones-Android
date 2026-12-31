extends RefCounted
## Server-owned NPC home request. Index maps to the existing 20 world homes.
const DAILY=preload("res://scripts/strategy/daily_life_contract.gd")
const ACTION="deliver_resident_request"
const GOODS=["wheat","wood","stone","marble"]
const HOME_COUNT=20
const DAY=86400000
const MAX_SAFE=9007199254740991.0
const QUOTE_KEYS=["version","contractId","ordinal","day","residentIndex","resource","quantity","reputation","expiresAtMs"]
static func _integer(value:Variant,low:float,high:float)->bool:
	if not (value is int or value is float):return false
	var n:=float(value)
	return is_finite(n) and n==floorf(n) and n>=low and n<=high

static func valid(data:Dictionary)->bool:
	var q:Variant=data.get("residentRequest")
	var r:Variant=data.get("resources")
	if not q is Dictionary or not r is Dictionary or not DAILY.valid(data):return false
	if not _integer(q.get("version"),1,1) or not _integer(q.get("ordinal"),1,999999) or not _integer(q.get("day"),0,floorf(MAX_SAFE/DAY)-1) or not _integer(q.get("residentIndex"),0,HOME_COUNT-1):return false
	if q.get("resource") not in GOODS or not _integer(q.get("quantity"),1,1000) or not _integer(q.get("reputation"),1,100):return false
	if not q.get("available") is bool or not q.get("completed") is bool or (q.available and q.completed):return false
	if q.get("contractId")!="resident-v1-%d-%d-%d"%[int(q.ordinal),int(q.day),int(q.residentIndex)]:return false
	if (int(q.day)+int(q.ordinal)-1)%HOME_COUNT!=int(q.residentIndex):return false
	if not _integer(q.get("expiresAtMs"),(int(q.day)+1)*DAY,(int(q.day)+1)*DAY):return false
	if q.available and data.get("villageId")!="village-%06d"%int(q.ordinal):return false
	return _integer(r.get(str(q.resource),0),0,MAX_SAFE)

static func allowed(data:Dictionary,home_index:int)->bool:
	if not valid(data):return false
	var q:Dictionary=data.residentRequest
	return bool(q.available) and not bool(q.completed) and int(q.residentIndex)==home_index and int(data.resources.get(str(q.resource),0))>=int(q.quantity)

static func matches(data:Dictionary,body:Dictionary,prior:Dictionary)->bool:
	if not valid(data) or not valid(prior):return false
	var receipt:Variant=data.get("receipt")
	if not receipt is Dictionary or receipt.get("action")!=ACTION or receipt.get("requestId")!=body.get("requestId") or not receipt.get("replayed") is bool:return false
	if not _integer(data.get("ownRevision"),int(body.get("expectedRevision",-1))+1,int(body.get("expectedRevision",-1))+1):return false
	var delivery:Variant=receipt.get("residentDelivery")
	if not delivery is Dictionary:return false
	if delivery.get("contractId")!=body.get("contractId") or delivery.get("residentIndex")!=body.get("residentIndex") or delivery.get("day")!=body.get("contractDay") or delivery.get("version")!=body.get("contractVersion"):return false
	var q:Dictionary=prior.residentRequest
	for key in QUOTE_KEYS:
		if delivery.get(key)!=q.get(key):return false
	if int(data.dailyLife.reputation)<int(delivery.reputation):return false
	if data.residentRequest.day==delivery.day:return bool(data.residentRequest.completed) and data.residentRequest.contractId==delivery.contractId
	return int(data.residentRequest.day)>int(delivery.day)

static func resolves_snapshot(data:Dictionary,body:Dictionary)->bool:
	if not valid(data):return false
	var q:Dictionary=data.residentRequest
	return int(data.ownRevision)!=int(body.expectedRevision) or int(q.day)!=int(body.contractDay) or bool(q.completed)
