// Firebase emulator integration, real anonymous accounts; no production deployment.
const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const project='demo-break-the-thrones';
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}
(async()=>{
 const [a,b,c]=await Promise.all([account(),account(),account()]);await Promise.all([a,b,c].map(x=>x.call('syncState')));
 const tag='D'+randomBytes(3).toString('hex').toUpperCase();
 const get=x=>x.call('getAllianceDashboard'),cmd=(x,type,revision,target=null,mode=null,operationId=randomUUID())=>x.call('allianceAction',{operationId,command:{type,tag,revision,target,mode}});
 const bid=(await get(b)).selfId,cid=(await get(c)).selfId,op=randomUUID();
 await cmd(a,'CREATE',0,null,'APPROVAL',op);await cmd(a,'CREATE',0,null,'APPROVAL',op);await cmd(b,'REQUEST',1);await cmd(a,'APPROVE',2,bid);
 await cmd(c,'REQUEST',3);await cmd(a,'REJECT',4,cid);
 const [l,m,o]=await Promise.all([get(a),get(b),get(c)]);assert.equal(l.history.length,5);assert.equal(m.cooperation.level,1);
 assert(!m.history.some(e=>e.actor===cid||e.target===cid));assert.equal(o.alliance,null);
 await cmd(a,'REMOVE',5,bid);assert.equal((await get(b)).membership,null);
 console.log('PASS BTT_DASHBOARD_EMULATOR: atomic governance history, replay, private admission, revocation, dashboard');
})().catch(e=>{console.error(e);process.exitCode=1;});
