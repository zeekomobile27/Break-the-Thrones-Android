const fs=require('node:fs'),path=require('node:path');
const names=['defenseReadiness','cityOperations','corpsCommand','militaryReports','worldFieldMissions','caravanPlan','cityDevelopment','commandPlanner','workOrders','modernization','palaceRecovery','hospital','warLoot','matchup','garrison','combatDoctrine','reinforcements','marchBoosts','rallies','warProperties','cityMarch','diplomacy','catalog','regionalSeats','seatFunds','landContests','kingdoms','wildlifeMap','wildlife','worldLand','alliance','exchange','palaceCampaign','palace','palaceSiege','commerce','frontier','logistics','world','rewards','activities','allianceCharters','occasions','daily','provinces','season','practice','formations','royal','adventures','trials','decoration','academy','civic','heritage','court','realm','characterProgress','characterCommand','personnelPlan','charters','strategy','engine','protocol'];
const modules=names.map(n=>`${JSON.stringify('./'+n)}:function(module,exports,require){\n${fs.readFileSync(path.join(__dirname,'../lib',n+'.js'),'utf8')}\n}`).join(',\n');
const code=`(function(g){'use strict';
if(!g.structuredClone)g.structuredClone=x=>JSON.parse(JSON.stringify(x));
if(!Object.fromEntries)Object.fromEntries=xs=>{const o={};for(const [k,v] of xs)o[k]=v;return o;};
const mods={${modules}}, cache={};
function req(k){if(cache[k])return cache[k].exports;if(!mods[k])throw Error('MODULE_NOT_ALLOWED');const m={exports:{}};cache[k]=m;mods[k](m,m.exports,req);return m.exports;}
const e=req('./engine'), s=req('./strategy'), c=req('./catalog'), w=req('./world'), p=req('./practice');
g.bttOffline=function(raw){try{const q=JSON.parse(raw), now=q.now; if(!Number.isSafeInteger(now)||now<0)throw Error('INVALID_TIME');
if(q.method==='catalog')return {ok:true,result:req('./protocol').strategyCatalog()};
let state=q.state===null?e.initialState(now):e.migrate(q.state,now);delete state.sharedRealmPoints;if(!state.home)state={...state,home:{realm:w.REALM,x:500,y:500}};const t=Math.max(now,state.production.atMs);
if((q.method==='preview'||q.method==='execute')&&['EXPLORE','EXPLORE_CARAVAN'].includes(q.action?.type)&&!w.visibleResource(q.action.nodeId))throw Error('WORLD_RESOURCE_RETIRED');
if(q.method==='preview'){if(p.isPractice(q.action)){const base=e.settle(state,t), next=p.practice(base,q.action);const balanceDelta=Object.fromEntries(['wheat','iron','gold'].map(k=>[k,next.resources[k]-base.resources[k]]));const itemDelta=Object.fromEntries(Object.keys(next.inventory).map(k=>[k,next.inventory[k]-base.inventory[k]]).filter(([,v])=>v!==0));return {ok:true,result:{balanceDelta,itemDelta,projected:s.derived(next,t),job:null}};}return {ok:true,result:e.previewAction(state,q.action,t)};}
if(q.method==='execute'){if(state.revision!==q.revision)throw Error('REVISION_CONFLICT');state=p.isPractice(q.action)?p.practice(e.settle(state,t),q.action,q.id,t):e.applyAction(state,q.action,q.id,t);}
else if(q.method==='sync')state=e.settle(state,t);else throw Error('INVALID_METHOD');
const command=req('./corpsCommand').corpsCommandView(state,t);
return {ok:true,result:{state,serverTimeMs:t,derived:{...s.derived(state,t),military:{command,defense:req('./defenseReadiness').defenseReadiness(state,t)},cityOperations:req('./cityOperations').cityOperations(state,t,command),hospital:req('./hospital').hospitalView(state,t),administration:e.administrationView(state,t),practiceGuild:p.guildView(state),localNodes:(()=>{const list=[],radius=Math.ceil(req('./logistics').routeRange(req('./logistics').homeLevel(state))/32);for(let y=Math.max(0,Math.floor(state.home.y/32)-radius);y<=Math.min(31,Math.floor(state.home.y/32)+radius);y++)for(let x=Math.max(0,Math.floor(state.home.x/32)-radius);x<=Math.min(31,Math.floor(state.home.x/32)+radius);x++)for(const n of w.visibleNodes(x,y)){const q=w.playerResourceSite(state,n);if(q.roundTripMs!==null)list.push(q);}return list.sort((a,b)=>a.roundTripMs-b.roundTripMs);})()}}};
}catch(err){return {ok:false,error:String(err.reason||err.message||err)};}};
})(typeof globalThis==='undefined'?window:globalThis);`;
const out=path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,code);

// Keep the read-only directory in sync with the exact compiled world generator.
require("./export-world-atlas.cjs");
