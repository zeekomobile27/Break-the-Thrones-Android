import {WebSocketServer,WebSocket} from 'ws';
import {createServer} from 'node:http';
import {VillageRoom} from './room.mjs';

// Authenticated real WebSocket transport. A single authority owns each room.
// Do not horizontally scale this process until room routing/ownership is implemented.
export function createSocketServer({authenticate,layout,maxConnections=128}){
  const rooms=new Map(),clients=new Map();
  const http=createServer((req,res)=>{
    if(req.url==='/healthz'&&req.method==='GET'){res.writeHead(200);res.end('ok');}
    else {res.writeHead(404);res.end();}
  });
  const ws=new WebSocketServer({noServer:true,maxPayload:12288,perMessageDeflate:false});
  http.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/v1/room'||ws.clients.size>=maxConnections){socket.destroy();return;}
    ws.handleUpgrade(req,socket,head,s=>ws.emit('connection',s,req));
  });
  const send=(s,value)=>{
    if(s.readyState===WebSocket.OPEN){
      if(s.bufferedAmount>65536){s.close(1013,'Slow connection');return;}
      s.send(JSON.stringify(value));
    }
  };
  const close=(s,code=1008,message='Connection rejected')=>{if(s.readyState===WebSocket.OPEN)s.close(code,message);};
  ws.on('connection',s=>{
    let state=null,authPending=false,alive=true,closed=false,lastPacket=Date.now(),count=0,windowStart=Date.now();
    const timer=setTimeout(()=>{if(!state)close(s,1008,'Authentication timeout');},8000);
    s.on('error',()=>s.terminate());
    s.on('pong',()=>{alive=true;});
    s.on('close',()=>{
      closed=true;clearTimeout(timer);
      if(!state)return;
      const {room,key,uid,session}=state;
      if(clients.get(uid)===s)clients.delete(uid);
      try{room.leave(uid,session);}catch{}
      if(room.occupancy===0&&rooms.get(key)===room)rooms.delete(key);
    });
    s.on('message',async(raw,binary)=>{
      if(closed||s.readyState!==WebSocket.OPEN)return;
      if(binary)return close(s,1003,'JSON required');
      const now=Date.now();if(now-windowStart>=1000){windowStart=now;count=0;}
      if(++count>48)return close(s,1008,'Rate exceeded');
      let msg;
      try{msg=JSON.parse(raw.toString());}catch{return close(s,1007,'Invalid JSON');}
      if(!state){
        if(authPending||msg?.type!=='auth')return close(s);
        if(msg.sceneRevision!==layout.sceneRevision)return close(s,1008,'Scene version mismatch');
        authPending=true;
        try{
          const member=await authenticate(msg.idToken);
          if(closed||s.readyState!==WebSocket.OPEN)return;
          if(!member||member.expiresAt<=Date.now())return close(s);
          const key=member.roomKey;
          let room=rooms.get(key);
          if(!room){room=new VillageRoom(member.villageId,layout);rooms.set(key,room);}
          const join=room.join(member);
          const previous=clients.get(member.uid);
          state={key,room,uid:member.uid,session:join.session,expiresAt:member.expiresAt};
          clients.set(member.uid,s);
          if(previous&&previous!==s)close(previous,1008,'Session replaced');
          clearTimeout(timer);lastPacket=Date.now();
          send(s,{type:'joined',seat:join.seat,villageId:join.villageId,position:join.position});
        }catch{return close(s,1008,'Authentication or membership rejected');}
        return;
      }
      if(now>=state.expiresAt)return close(s,1008,'Token expired');
      if(msg?.type!=='input')return close(s,1008,'Invalid command');
      try{state.room.input(state.uid,state.session,msg);lastPacket=now;}
      catch(e){if(e.code!=='resource-exhausted')close(s,1008,'Invalid movement');}
    });
    s.roomPulse=()=>{
      if(!alive)return s.terminate();
      alive=false;s.ping();
      if(state&&(Date.now()>=state.expiresAt||Date.now()-lastPacket>30000))close(s,1008,'Session expired');
    };
    s.roomSnapshot=()=>{
      if(!state)return;
      try{send(s,{type:'snapshot',...state.room.snapshot(state.uid,state.session)});}
      catch{return close(s,1008,'Session replaced');}
    };
  });
  // 20Hz fixed authoritative simulation, 10Hz state publication.
  let ticks=0;
  const ticker=setInterval(()=>{
    for(const room of rooms.values())room.tick(.05);
    if(++ticks%2===0)for(const s of ws.clients)s.roomSnapshot?.();
    if(ticks%200===0)for(const s of ws.clients)s.roomPulse?.();
  },50);
  const shutdown=async()=>{
    clearInterval(ticker);
    for(const s of ws.clients)s.terminate();
    await new Promise(resolve=>ws.close(resolve));
    await new Promise(resolve=>http.close(resolve));
  };
  return {http,ws,shutdown};
}
