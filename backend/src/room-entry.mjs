import {readFile} from 'node:fs/promises';
import {initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {authenticateRoom} from './membership.mjs';
import {compileLayout} from './layout.mjs';
import {createSocketServer} from './socket-server.mjs';

if(!process.env.LOTV_LAYOUT_FILE)throw new Error('Approved scene layout is mandatory');
if(process.env.LOTV_SINGLE_AUTHORITY!=='true')throw new Error('Room authority deployment not confirmed');
const layout=compileLayout(JSON.parse(await readFile(process.env.LOTV_LAYOUT_FILE,'utf8')));
const app=initializeApp({projectId:'break-the-thrones'});
const auth=getAuth(app),db=getFirestore(app);
const server=createSocketServer({layout,authenticate:token=>authenticateRoom(auth,db,token)});
server.http.listen(Number(process.env.PORT||8080),'0.0.0.0');
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.shutdown().then(()=>process.exit(0)));
