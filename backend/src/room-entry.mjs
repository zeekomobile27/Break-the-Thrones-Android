import {readFile} from 'node:fs/promises';
import {initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {authenticateRoom} from './membership.mjs';
import {compileLayout} from './layout.mjs';
import {createSocketServer} from './socket-server.mjs';
import {AuthorityLease} from './authority.mjs';

if(!process.env.LOTV_LAYOUT_FILE)throw new Error('Approved scene layout is mandatory');
if(process.env.LOTV_SINGLE_AUTHORITY!=='true')throw new Error('Room authority deployment not confirmed');
const layout=compileLayout(JSON.parse(await readFile(process.env.LOTV_LAYOUT_FILE,'utf8')));
const app=initializeApp({projectId:'break-the-thrones'});
const auth=getAuth(app),db=getFirestore(app);
const lease=new AuthorityLease(db);
// Renew only while a client is connected; Cloud Run can suspend CPU on idle.
let leasePending;
const renew=()=>{
  if(!leasePending)leasePending=lease.acquire().catch(()=>{
    console.warn('Room authority unavailable');return false;
  }).finally(()=>{leasePending=null;});
  return leasePending;
};
const server=createSocketServer({layout,authority:()=>lease.active,ensureAuthority:renew,authenticate:token=>authenticateRoom(auth,db,token)});
const renewal=setInterval(()=>{if(server.ws.clients.size>0)void renew();},15000);
server.http.listen(Number(process.env.PORT||8080),'0.0.0.0');
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,async()=>{clearInterval(renewal);await server.shutdown();await lease.release().catch(()=>{});process.exit(0);});
