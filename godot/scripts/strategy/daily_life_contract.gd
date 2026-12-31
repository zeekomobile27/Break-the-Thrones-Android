extends RefCounted
## Optional server receipt, never a local quest counter or resource grant.
const ACTION="claim_daily_task"
const TASKS=["grain","materials","surplus"]
const MAX_SAFE=9007199254740991.0
static func _integer(value:Variant,low:float,high:float)->bool:
	if not (value is int or value is float):return false
	var n:=float(value)
	return is_finite(n) and n==floorf(n) and n>=low and n<=high

static func valid(data:Dictionary)->bool:
	var d:Variant=data.get("dailyLife")
	if not d is Dictionary or not _integer(d.get("version"),1,1000) or not _integer(d.get("day"),0,MAX_SAFE) or not d.get("available") is bool or not _integer(d.get("reputation"),0,MAX_SAFE):return false
	var tasks:Variant=d.get("tasks")
	if not tasks is Dictionary or tasks.size()!=TASKS.size():return false
	var earned:=0
	for key in TASKS:
		var row:Variant=tasks.get(key)
		if not row is Dictionary:return false
		if not _integer(row.get("goal"),1,1000) or not _integer(row.get("rewardReputation"),1,100) or not _integer(row.get("progress"),0,float(row.goal)) or not row.get("claimed") is bool:return false
		if row.claimed:
			if row.progress!=row.goal:return false
			earned+=int(row.rewardReputation)
	return earned<=int(d.reputation)

static func allowed(data:Dictionary,key:String)->bool:
	if key not in TASKS or not valid(data) or not bool(data.dailyLife.available):return false
	var row:Dictionary=data.dailyLife.tasks[key]
	return not bool(row.claimed) and int(row.progress)>=int(row.goal)

static func matches(data:Dictionary,body:Dictionary,prior:Dictionary)->bool:
	if not valid(data) or not valid(prior):return false
	var receipt:Variant=data.get("receipt")
	if not receipt is Dictionary or receipt.get("action")!=ACTION or receipt.get("requestId")!=body.get("requestId") or not receipt.get("replayed") is bool:return false
	if not _integer(data.get("ownRevision"),int(body.get("expectedRevision",-1))+1,int(body.get("expectedRevision",-1))+1):return false
	var claim:Variant=receipt.get("dailyClaim")
	var key:=str(body.get("task",""))
	if key not in TASKS or not claim is Dictionary or claim.get("task")!=key or claim.get("day")!=body.get("dailyDay") or claim.get("version")!=body.get("dailyVersion") or claim.get("version")!=prior.dailyLife.version:return false
	var reward:int=int(prior.dailyLife.tasks[key].rewardReputation)
	if not _integer(claim.get("reputation"),reward,reward) or int(data.dailyLife.reputation)<reward:return false
	if data.dailyLife.day==claim.day:return bool(data.dailyLife.tasks[key].claimed)
	return int(data.dailyLife.day)>int(claim.day)

static func resolves_snapshot(data:Dictionary,body:Dictionary)->bool:
	if not valid(data):return false
	var key:=str(body.get("task",""))
	return key in TASKS and (int(data.ownRevision)!=int(body.expectedRevision) or int(data.dailyLife.day)!=int(body.dailyDay) or bool(data.dailyLife.tasks[key].claimed))
