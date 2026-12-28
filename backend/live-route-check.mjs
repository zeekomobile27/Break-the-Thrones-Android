// Verify exactly the production WebSocket route. No user credential or write.
// A real application-layer rejection is required; TCP/HTTP upgrade alone is not enough.
import {readFile} from 'node:fs/promises';
import {WebSocket} from 'ws';
import {HttpsProxyAgent} from 'https-proxy-agent';
const {sceneRevision}=JSON.parse(await readFile(new URL('./world/village-001.json',import.meta.url),'utf8'));
const expected='wss://lotv-room-v1-695103021887.europe-west1.run.app/v1/room';
const url=process.argv[2]||expected;
if(url!==expected)throw Error('Unexpected production room identity');
function probe(){return new Promise((resolve,reject)=>{
 const agent=process.env.HTTPS_PROXY?new HttpsProxyAgent(process.env.HTTPS_PROXY):undefined;
 const ws=new WebSocket(url,{agent,handshakeTimeout:18000});
 let open=false;
 const done=(err)=>{clearTimeout(timer);if(ws.readyState!==WebSocket.CLOSED)ws.terminate();err?reject(err):resolve();};
 const timer=setTimeout(()=>done(Error('Application rejection timeout')),24000);
 ws.on('open',()=>{open=true;ws.send(JSON.stringify({type:'auth',sceneRevision,idToken:'invalid-acceptance-probe-credential-never-valid'}));});
 ws.on('message',()=>done(Error('Invalid token must never receive application data')));
 ws.on('error',error=>done(error));
 ws.on('close',(code,reason)=>{if(open&&code===1008&&reason.toString()==='Authentication or membership rejected')done();else done(Error('Unexpected socket close '+code));});
});}
for(let attempt=1;attempt<=3;attempt++){
 try{await probe();console.log('Production WSS route reached application; invalid token rejected by authentication (1008)');process.exit(0);}
 catch(e){console.log('Production route attempt '+attempt+' unsuccessful: '+e.message);}
}
process.exitCode=1;
