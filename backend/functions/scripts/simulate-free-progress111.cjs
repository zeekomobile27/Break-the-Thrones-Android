// Deterministic free-play benchmark of the real reducer, not a predicted player timeline.
// All balances, inventory and completions originate from standard starting state and accepted actions.
// No purchases, ads, injected resources, artificial completions, paid speedups or multiplayer aid.
const assert=require('node:assert/strict');
const E=require('../lib/engine'),S=require('../lib/strategy'),C=require('../lib/court'),W=require('../lib/world'),R=require('../lib/realm'),I=require('../lib/integrity');
const DAY=86400000,HOUR=3600000,START=Date.UTC(2026,0,5),DAYS=180;
const keys=['wheat','iron','gold'],income=['FARM_1','MINE_1','GOLD_1'];
const schedules=[{name:'limited',hours:[19]},{name:'regular',hours:[8,20]},{name:'engaged',hours:[7,12,17,22]}];
const nearby=[];for(let y=13;y<=17;y++)for(let x=13;x<=17;x++)nearby.push(...W.visibleNodes(x,y));
const canPay=(s,c)=>keys.every(k=>s.resources[k]>=c[k]);
function choices(rows){const selected=new Map();let remaining=C.REWARD_CLAIM_LIMIT;
 for(let round=1;round<=C.REWARD_CLAIM_LIMIT;round++)for(const r of rows)if(r.available>=round){selected.set(r.id,round);if(--remaining===0)return Array.from(selected,([id,count])=>({id,count}));}
 return Array.from(selected,([id,count])=>({id,count}));
}
function simulate(profile){
 // Same canonical home as the single-player runtime; no fixture balances or progress.
 let state={...E.initialState(START),home:{realm:W.REALM,x:500,y:500}},seq=0;
 let actions=0,claims=0,blockedFunds=0,blockedGate=0,skippedTraining=0;
 const summary=[];
 function act(action,t){const next=E.applyAction(state,action,'sim111-'+profile.name+'-'+(++seq),t);assert.equal(next.revision,state.revision+1);state=next;actions++;}
 function eligible(b){
  const l=state.buildings[b];if(l>=30)return false;
  const req=S.prerequisites(b,l+1);
  return Object.entries(req.buildings).every(([k,v])=>state.buildings[k]>=v)&&state.research.CONSTRUCTION>=req.research&&state.inventory.DEVELOPMENT_MEDAL>=req.medals;
 }
 function requirements(b,target,needed){
  if(state.buildings[b]>=target)return;
  if(b!=='CASTLE')needed.add(b);
  const next=state.buildings[b]+1;
  if(next>30)return;
  for(const [k,v] of Object.entries(S.prerequisites(b,next).buildings))if(state.buildings[k]<v&&!(k==='CASTLE'&&b!=='CASTLE'))requirements(k,v,needed);
 }
 for(let day=0;day<DAYS;day++){
  for(const hour of profile.hours){
   const t=START+day*DAY+hour*HOUR;state=E.settle(state,t);
   act({type:'COLLECT'},t);
   if(state.lastSupplyDay!==Math.floor(t/DAY))act({type:'CLAIM_SUPPLY'},t);
   const earned=choices(C.courtRewards(state,t).entries);
   if(earned.length){act({type:'CLAIM_REWARD_PLAN',claims:earned},t);claims+=earned.reduce((n,r)=>n+r.count,0);}
   const castle=state.buildings.CASTLE;
   // Keep normal progression and exact required supporting levels; prioritize income only when useful.
   if(!state.jobs.some(j=>['BUILD','HAZM','FORTIFICATION','FORTIFICATION_REPAIR','HERITAGE','LOGISTICS'].includes(j.kind))){
    if(castle<30){
     const needed=new Set();requirements('CASTLE',castle+1,needed);
     const candidates=['CASTLE',...income.filter(b=>needed.has(b)),...Array.from(needed).filter(b=>!income.includes(b)),...income.filter(b=>!needed.has(b))];
     const ready=candidates.filter(eligible),affordable=ready.find(b=>canPay(state,E.quote(b,state.buildings[b]).cost));
     if(affordable)act({type:'UPGRADE_BUILDING',building:affordable},t);
     else if(ready.length)blockedFunds++;else blockedGate++;
    }else{
     const normal=Object.keys(state.buildings).filter(b=>eligible(b)).sort((a,b)=>state.buildings[a]-state.buildings[b]);
     const next=normal.find(b=>canPay(state,E.quote(b,state.buildings[b]).cost));
     if(next)act({type:'UPGRADE_BUILDING',building:next},t);
     else if(normal.length)blockedFunds++;
     else {const h=R.realmView(state,t).hazm.find(b=>b.next?.ready);if(h)act({type:'UPGRADE_HAZM',building:h.building},t);else blockedGate++;}
    }
   }
   if(!state.jobs.some(j=>j.kind==='RESEARCH'||j.kind==='ACADEMY')){
    const target=castle<30?S.prerequisites('CASTLE',castle+1).research:20;
    const branch=['CONSTRUCTION','ECONOMY','TRAINING'].find(b=>state.research[b]<Math.min(castle,b==='CONSTRUCTION'?target:b==='ECONOMY'?Math.floor(castle/2):Math.min(3,Math.floor(castle/5))));
    if(branch){
     const a={type:'RESEARCH',branch};
     try {act(a,t);}catch(e){if(!(e instanceof E.GameError)||e.reason!=='INSUFFICIENT_RESOURCES')throw e;}
    }
   }
   // At most one modest troop order per day, only with some resource slack.
   if(hour===profile.hours[0]&&castle>=3&&!state.jobs.some(j=>['TRAIN','PROMOTE'].includes(j.kind)&&j.target.startsWith('INFANTRY:'))&&S.camp(state,t).free>=25){
    if(keys.every(k=>state.resources[k]>2000)){
     try{act({type:'TRAIN',troop:'INFANTRY',tier:1,amount:25},t);}catch(e){if(!(e instanceof E.GameError)||e.reason!=='INSUFFICIENT_RESOURCES')throw e;}
    }else skippedTraining++;
   }
   // One actual free civilian caravan per login when its reserved slot is free.
   if(W.activeExpeditions(state).length<W.caravanCapacity(state)){
    const resource=keys.slice().sort((a,b)=>state.resources[a]/(a==='gold'?0.3:1)-state.resources[b]/(b==='gold'?0.3:1))[0];
    const candidate=nearby.filter(n=>n.resource===resource&&W.playerCaravanQuote(state,n.id,'SMALL')?.unlocked&&!W.activeExpeditions(state).some(e=>e.nodeId===n.id)).sort((a,b)=>W.distance(state.home,a)-W.distance(state.home,b)||a.id.localeCompare(b.id))[0];
    if(candidate)act({type:'EXPLORE_CARAVAN',nodeId:candidate.id,mode:'SMALL'},t);
   }
   I.assertPlayerIntegrity(state);
  }
  if([30,90,180].includes(day+1)){
   const output={profile:profile.name,logins:profile.hours.length,day:day+1,castle:state.buildings.CASTLE,hazm:state.hazm?.CASTLE??0,realm:R.realmLevel(R.contribution(state)),builds:state.activities.counts.build??0,research:state.activities.counts.research??0,trained:state.activities.counts.train??0,completedCaravans:state.activities.counts.explore??0,wheat:state.resources.wheat,iron:state.resources.iron,gold:state.resources.gold,claims,actions,blockedFunds,blockedGate,skippedTraining};
   assert(output.builds>0&&output.claims>0&&output.completedCaravans>0);summary.push(output);
  }
 }
 return summary;
}
console.log('FREE PLAY BENCHMARK: 180 UTC days, canonical starting balance, free supply, earned claims, production and civilian routes only. No artificial grants.');
const rows=schedules.flatMap(simulate),header=Object.keys(rows[0]);
console.log(header.join(','));for(const r of rows)console.log(header.map(k=>r[k]).join(','));
console.log('PASS 111 free-play progression: three deterministic login schedules, actual accepted actions and integrity checks at every session. Not a production economy or multiplayer load test.');
