// A deterministic, zero-purchase construction-only benchmark, not a promised player timeline.
// Two sessions per day. No ads, free grants, time skips, hero boosts or manual balance changes.
const e=require('../lib/engine'),r=require('../lib/realm'),s=require('../lib/strategy'),{GOLD_SHOP}=require('../lib/catalog');
const DAY=86400000,START=Date.UTC(2026,0,1);let state=e.initialState(START),seq=0;
const action=(a,t)=>{try{state=e.applyAction(state,a,'sim29-'+(++seq),t);return true;}catch(err){if(!(err instanceof e.GameError))throw err;return false;}};
const points=[30,90,180,365,730];const resources=['FARM_1','MINE_1','GOLD_1'];
console.log('day,castle,hazm_castle,min_building,min_hazm,realm,wheat,iron,gold,completed_builds,completed_research');
for(let half=0;half<=2*points.at(-1);half++){
 const t=START+half*DAY/2;state=e.settle(state,t);action({type:'COLLECT'},t);
 if(!state.jobs.some(j=>j.kind==='RESEARCH'||j.kind==='ACADEMY')){
  const c=state.buildings.CASTLE,target=c<30?s.prerequisites('CASTLE',c+1).research:Math.min(20,16+Math.floor((state.hazm?.CASTLE??0)/2));
  const branches=c<30?['CONSTRUCTION','ECONOMY','TRAINING']:['CONSTRUCTION','ECONOMY','TRAINING'];
  // Construction prereqs first; otherwise modest economy research up to current castle.
  const branch=branches.find(b=>state.research[b]<Math.min(c,b==='CONSTRUCTION'?target:c<30?Math.floor(c/2):target));
  if(branch)action({type:'RESEARCH',branch},t);
 }
 if(!state.jobs.some(j=>j.kind==='BUILD'||j.kind==='HAZM')){
  const view=e.administrationView(state,t),castle=view.buildings.find(x=>x.building==='CASTLE');
  if(castle.blockers.includes('MEDAL_REQUIRED')&&state.resources.gold>=GOLD_SHOP.DEVELOPMENT_MEDAL)action({type:'BUY_ITEM',item:'DEVELOPMENT_MEDAL',amount:1},t);
  const fresh=e.administrationView(state,t).buildings,ordered=fresh.filter(x=>x.ready).sort((a,b)=> (a.building==='CASTLE'?-100:resources.includes(a.building)?-10:0)-(b.building==='CASTLE'?-100:resources.includes(b.building)?-10:0)||a.level-b.level);
  if(ordered.length)action({type:'UPGRADE_BUILDING',building:ordered[0].building},t);
  else if(Object.values(state.buildings).every(l=>l===30)){
   const options=r.realmView(state,t).hazm.filter(x=>x.next?.ready).sort((a,b)=>a.current-b.current||(a.building==='CASTLE'?-1:b.building==='CASTLE'?1:0));
   if(options.length)action({type:'UPGRADE_HAZM',building:options[0].building},t);
  }
 }
 if(half%2===0&&points.includes(half/2))console.log([half/2,state.buildings.CASTLE,state.hazm?.CASTLE??0,Math.min(...Object.values(state.buildings)),Math.min(...Object.keys(state.buildings).map(k=>state.hazm?.[k]??0)),r.realmLevel(r.contribution(state)),state.resources.wheat,state.resources.iron,state.resources.gold,state.activities.counts.build??0,state.activities.counts.research??0].join(','));
}
