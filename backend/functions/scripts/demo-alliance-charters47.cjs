// Firebase auth/functions/firestore emulators only. Two live isolated accounts.
const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/'+name,{data},d.idToken)).result;}
(async()=>{
 const [a,b,outsider]=await Promise.all([account(),account(),account()]);await Promise.all([a,b,outsider].map(x=>x('syncState')));
 await Promise.all([a,b].map(x=>x('joinWorld')));
 const tag='C'+randomBytes(3).toString('hex').toUpperCase(),route='BUILDERS_OATH_V1';
 await a('allianceAction',{operationId:randomUUID(),command:{type:'CREATE',tag,revision:0,target:null,mode:'OPEN'}});
 await b('allianceAction',{operationId:randomUUID(),command:{type:'JOIN',tag,revision:1,target:null,mode:null}});
 const board=x=>x('getAllianceCharters',{after:null});
 const before=await board(a),other=await board(b);assert.equal(before.current,null);assert.equal(before.templates.length,5);assert.equal(before.projectLevel,1);
 const open={type:'OPEN',tag,week:before.week,route,guildRevision:before.guildRevision};
 await assert.rejects(b('previewAllianceCharter',{expectedRevision:other.playerRevision,command:open}),e=>e.status==='FAILED_PRECONDITION');
 const q=await a('previewAllianceCharter',{expectedRevision:before.playerRevision,command:open});assert.equal(q.balanceDelta.gold,0);assert.equal((await board(a)).current,null);
 const request={operationId:randomUUID(),expectedRevision:before.playerRevision,command:open};
 await a('allianceCharterAction',request);assert((await a('allianceCharterAction',request)).replayed);
 for(const x of [a,b]){const v=await board(x);assert(v.canEnroll);await x('allianceCharterAction',{operationId:randomUUID(),expectedRevision:v.playerRevision,command:{type:'ENROLL',tag,week:v.week,route}});}
 assert.equal((await board(a)).current.participants,2);assert.equal((await board(b)).active.reported,0);assert.equal((await board(outsider)).current,null);
 await b('allianceAction',{operationId:randomUUID(),command:{type:'LEAVE',tag,revision:2,target:null,mode:null}});
 const departed=await board(b);assert.equal(departed.membership,null);assert.equal(departed.history.length,1);assert.equal(departed.active.membershipValid,false);
 await assert.rejects(b('previewAllianceCharter',{expectedRevision:departed.playerRevision,command:{type:'REPORT',week:departed.week}}),e=>e.status==='FAILED_PRECONDITION');
 console.log('PASS BTT_ALLIANCE_CHARTERS_EMULATOR: live multi-account opening, immutable preview, receipts, two enrollments, membership isolation and retained ticket');
})().catch(e=>{console.error(e);process.exitCode=1;});
