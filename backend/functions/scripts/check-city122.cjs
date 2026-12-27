const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../../..')
const read=file=>fs.readFileSync(path.join(root,'app/src/main/java/com/zeekoltd/breakthethrones',file+'.kt'),'utf8')
const city=read('OfflineStrategyActivity'), table=read('TrainingEstimate')
function section(from,to){
 const start=city.indexOf('private fun '+from+'('), end=city.indexOf('private fun '+to+'(',start)
 assert(start>=0 && end>start,from)
 return city.slice(start,end)
}
const direct=section('sendCity','collectNow')
assert.equal((direct.match(/client\.execute\(/g)||[]).length,1)
assert(!/client\.(preview|sync)\(/.test(direct))
for(const token of ['client.hasPending()', 'client.snapshot()?.revision!=revision','cityRequestPending','accept(updated)','citySending=true','BuildConfig.BTT_LIVE_SERVER'])assert(direct.includes(token),token)
for(const [a,b] of [['showFocusedTraining','showFocusedHospital'],['showOriginalSpeedups','originalLedgerWindow'],['showFocusedCollection','showFocusedPromotion']]){
 const src=section(a,b)
 assert(src.includes('sendCity(')&&!src.includes('originalQuote('),a)
}
const E=require('../lib/engine'), S=require('../lib/strategy')
const now=Date.parse('2026-12-27T12:00:00Z')
let seq=0
const run=(s,a,time=now)=>E.applyAction(s,a,'order122-'+(++seq),time)
for(const troop of ['INFANTRY','CAVALRY','ARCHER']){
 const block=table.split('"'+troop+'" to arrayOf(')[1].split('\n            ),')[0]
 const rows=[...block.matchAll(/longArrayOf\(([\d, ]+)\)/g)].map(v=>v[1].split(',').map(Number))
 assert.equal(rows.length,10)
 rows.forEach(([wheat,iron,gold,durationMs],i)=>assert.deepEqual({cost:{wheat,iron,gold},durationMs},S.troopWorkTerms(troop,i+1,1,false)))
 const s=E.initialState(now)
 s.inventory.SPEED_5M=1
 const a={type:'TRAIN',troop,tier:1,amount:40}
 const trained=run(s,a),job=trained.jobs[0]
 assert.equal(job.endsAtMs,E.previewAction(s,a,now).job.endsAtMs)
 for(const k of ['wheat','iron','gold'])assert.equal(s.resources[k]-trained.resources[k],job.cost[k])
 assert.throws(()=>run(trained,a),/QUEUE_BUSY/)
 const speed={type:'SPEEDUP',jobId:job.id,item:'SPEED_5M'}
 const accelerated=run(trained,speed)
 assert.equal(accelerated.inventory.SPEED_5M,0)
 assert.equal(accelerated.jobs[0].endsAtMs,job.endsAtMs-300000)
 assert.throws(()=>run(accelerated,speed))
 assert.throws(()=>run(trained,speed,job.endsAtMs+1),/JOB_NOT_FOUND/)
 assert.equal(trained.inventory.SPEED_5M,1)
}
const s=E.initialState(now)
s.production.pending.wheat=45;s.production.pending.iron=36
const one={type:'COLLECT_RESOURCE',resource:'wheat'}
const collected=run(s,one)
assert.equal(collected.resources.wheat,s.resources.wheat+45)
assert.equal(collected.production.pending.iron,36)
assert.equal(run(collected,one).resources.wheat,collected.resources.wheat)
assert.equal(run(collected,{type:'COLLECT'}).resources.iron,s.resources.iron+36)
console.log('PASS 122 source dispatch, 30 unit prices and times, 3 training lines, occupied queue, spent/expired boosts and collection conservation.')
