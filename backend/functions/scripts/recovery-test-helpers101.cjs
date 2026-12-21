// The fixtures launch actual engine actions first; only disposable queue docs are then removed.
const assert=require('node:assert/strict');
const snapshot=docs=>[...docs].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,structuredClone(v)]);
async function exerciseRecovery(call,docs,uid,kind,paths,phase){
 const expected=paths.map(p=>[p,structuredClone(docs.get(p))]);assert(expected.every(([,v])=>v));
 const pristine=snapshot(docs);
 for(const p of paths)docs.delete(p);
 const missing=snapshot(docs),audit=await call(uid,'getRecoveryStatus');
 assert.deepEqual(snapshot(docs),missing,'audit must be read only');
 assert.equal(audit.rows.filter(r=>r.status==='MISSING'&&(r.kind===kind||kind==='LAND')&&(!phase||r.phase===phase)).length,paths.length,JSON.stringify(audit));
 const results=await Promise.all(Array.from({length:10},()=>call(uid,'recoverDeadlines')));
 assert.equal(results.reduce((sum,x)=>sum+x.documentsChanged,0),paths.length,JSON.stringify(results));
 assert.equal(results.reduce((sum,x)=>sum+x.repaired,0),paths.length);
 assert.deepEqual(snapshot(docs),pristine,'only the missing scheduling documents may change');
 // Incorrect deadline, canonical recovery must restore exactly.
 for(const [p,v] of expected)docs.set(p,{...v,dueAtMs:v.dueAtMs+1});
 const invalid=snapshot(docs),bad=await call(uid,'getRecoveryStatus');
 assert.equal(bad.rows.filter(r=>r.status==='MISMATCHED').length,paths.length,JSON.stringify(bad));
 assert.deepEqual(snapshot(docs),invalid);
 assert.equal((await call(uid,'recoverDeadlines')).documentsChanged,paths.length);
 assert.deepEqual(snapshot(docs),pristine);
 assert.equal((await call(uid,'recoverDeadlines')).documentsChanged,0);
}
module.exports={snapshot,exerciseRecovery};
