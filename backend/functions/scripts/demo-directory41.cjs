// Real isolated emulator integration; no production access.
const assert=require('node:assert/strict'),{randomBytes,randomUUID}=require('node:crypto');
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||d.error)throw Error(JSON.stringify(d));return d;}
async function account(){const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/'+name,{data},d.idToken)).result;}
(async()=>{
 const [a,b]=await Promise.all([account(),account()]);await Promise.all([a('syncState'),b('syncState')]);
 const tag='J'+randomBytes(3).toString('hex').toUpperCase(),dir=()=>b('getAllianceDirectory',{prefix:tag,after:null}),cmd=(who,type,revision,mode=null,target=null)=>who('allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target,mode}});
 await cmd(a,'CREATE',0,'APPROVAL');assert.equal((await dir()).entries[0].tag,tag);
 const member=(await b('getAlliance',{tag:null})).selfId;await cmd(b,'REQUEST',1);
 assert.equal((await dir()).entries[0].revision,2);assert(!JSON.stringify(await dir()).includes(member));
 await cmd(a,'APPROVE',2,null,member);assert.equal((await dir()).entries[0].memberCount,2);
 await cmd(a,'REMOVE',3,null,member);await cmd(a,'CLOSE',4);assert.deepEqual((await dir()).entries,[]);
 console.log('PASS BTT_DIRECTORY_EMULATOR: bounded real Firestore query, admission and close');
})().catch(e=>{console.error(e);process.exitCode=1;});
