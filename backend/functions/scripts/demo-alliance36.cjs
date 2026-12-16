// Firebase emulator integration, real anonymous accounts; no production deployment.
const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const project='demo-break-the-thrones';
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/us-central1/${name}`,{data},a.idToken)).result};}
(async()=>{
 const [a,b,c]=await Promise.all([account(),account(),account()]);await Promise.all([a,b,c].map(x=>x.call('syncState')));
 const tag='A'+randomBytes(3).toString('hex').toUpperCase(),tag2='B'+randomBytes(3).toString('hex').toUpperCase();
 const get=(x,tag=null)=>x.call('getAlliance',{tag});const cmd=(x,type,tag,revision,target=null,mode=null,operationId=randomUUID())=>x.call('allianceAction',{operationId,command:{type,tag,revision,target,mode}});
 const op=randomUUID();await cmd(a,'CREATE',tag,0,null,'OPEN',op);assert.equal((await cmd(a,'CREATE',tag,0,null,'OPEN',op)).replayed,true);
 await cmd(b,'CREATE',tag2,0,null,'OPEN');const race=await Promise.allSettled([cmd(c,'JOIN',tag,1),cmd(c,'JOIN',tag2,1)]);assert.equal(race.filter(x=>x.status==='fulfilled').length,1);assert.equal(race.filter(x=>x.status==='rejected').length,1);
 const cv=await get(c);assert([tag,tag2].includes(cv.membership));assert.equal(cv.alliance.memberCount,2);const owner=cv.membership===tag?a:b,outsider=owner===a?b:a;
 assert.equal((await get(outsider,cv.membership)).alliance.members.length,0);await assert.rejects(cmd(c,'TRANSFER',cv.membership,cv.alliance.revision,(await get(owner)).selfId),e=>e.status==='FAILED_PRECONDITION');
 await cmd(owner,'TRANSFER',cv.membership,cv.alliance.revision,cv.selfId);assert.equal((await get(c)).alliance.role,'LEADER');
 const base=`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/demoRealms/demo-realm-1`;
 for(const path of [`alliances/${cv.membership}`,`allianceMemberships/${cv.selfId}`])assert.equal((await fetch(`${base}/${path}`,{headers:{Authorization:`Bearer ${c.token}`}})).status,403);
 console.log('PASS BTT_ALLIANCE_EMULATOR: account race, receipts, authority, private roster and direct read denial');
})().catch(e=>{console.error(e);process.exitCode=1;});
