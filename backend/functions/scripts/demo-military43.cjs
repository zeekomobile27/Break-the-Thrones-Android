// Firebase emulator only. Uses anonymous isolated profiles and legal game actions.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/'+name,{data},d.idToken)).result;}
(async()=>{
 const [a,b]=await Promise.all([account(),account()]);let s=await a('syncState');await b('syncState');
 const act=async action=>{s=await a('gameAction',{operationId:randomUUID(),expectedRevision:s.state.revision,action});return s;};
 await act({type:'CLAIM_SUPPLY'});
 const train={type:'TRAIN',troop:'INFANTRY',tier:1,amount:25};
 const q=await a('previewGameAction',{expectedRevision:s.state.revision,action:train});assert.equal(q.balanceDelta.wheat,-1000);
 const id=randomUUID(),req={operationId:id,expectedRevision:s.state.revision,action:train};
 s=await a('gameAction',req);assert.equal(s.derived.military.totals.training,25);assert((await a('gameAction',req)).replayed);
 assert.equal((await b('syncState')).derived.military.totals.training,0);
 await act({type:'SPEEDUP',jobId:id,item:'SPEED_5M'});assert.equal(s.derived.military.totals.available,25);
 await act({type:'SET_FORMATION_HERO',slot:1,hero:1});await act({type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:25});
 assert(s.derived.military.formations[0].operational);
 await act({type:'CRAFT_WEAPON',weapon:1});await act({type:'ASSIGN_WEAPON',hero:1,weapon:1});
 assert.equal(s.derived.heroDossiers['1'].stats.weaponId,1);
 assert.equal((await b('syncState')).derived.military.formations[0].count,0);
 await assert.rejects(a('previewGameAction',{expectedRevision:s.state.revision,action:{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1}}),e=>e.status==='FAILED_PRECONDITION');
 console.log('PASS BTT_MILITARY_EMULATOR: actual isolated profiles, training settlement, preset, equipment, locked journey');
})().catch(e=>{console.error(e);process.exitCode=1;});
