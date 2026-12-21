// Deterministic hourly free-play construction benchmark, not a player-time promise.
// Only normal game actions: collection, daily supply, research and building.
const assert = require('node:assert/strict');
const {initialState,applyAction,settle,administrationView}=require('../lib/engine.js');
let state=initialState(0),id=0;
const checkpoints=[];
const expected=/^(INSUFFICIENT_RESOURCES|QUEUE_BUSY|CASTLE_LEVEL_REQUIRED|LEVEL_LIMIT|BUILDING_REQUIREMENT|RESEARCH_REQUIREMENTS|MEDAL_REQUIRED|ALREADY_CLAIMED)(:|$)/;
function attempt(action,now){
  try {state=applyAction(state,action,`simulation-${++id}`,now);return true;}
  catch(e){if(!expected.test(e.reason))throw e;return false;}
}
for(let hour=1;hour<=180*24;hour++){
  const now=hour*3600000;
  state=settle(state,now);
  attempt({type:'COLLECT'},now);
  if(hour%24===1)attempt({type:'CLAIM_SUPPLY'},now);
  // Follow the same recursive prerequisite graph shown by the actual city.
  // Ready steps may run in parallel across the two independent queues.
  let view=administrationView(state,now);
  if(!view.castleRoadmap.researchBusy){
    const step=view.castleRoadmap.steps.find(s=>s.kind==='RESEARCH'&&s.readyNow);
    if(step&&attempt(step.action,now))view=administrationView(state,now);
  }
  if(!view.castleRoadmap.constructionBusy){
    const step=view.castleRoadmap.steps.find(s=>s.kind==='BUILD'&&s.readyNow);
    if(step)attempt(step.action,now);
    else {
      // A blocked future castle order need not leave the production base idle.
      const resources=['FARM_1','MINE_1','GOLD_1'];
      const choice=view.buildings.filter(b=>resources.includes(b.building)&&b.ready)
        .sort((a,b)=>a.level-b.level||resources.indexOf(a.building)-resources.indexOf(b.building))[0];
      if(choice)attempt({type:'UPGRADE_BUILDING',building:choice.building},now);
    }
  }
  if(hour%24===0&&[1,7,30,90,180].includes(hour/24)){
    const b=state.buildings;
    checkpoints.push({day:hour/24,castle:b.CASTLE,wheatFarm:b.FARM_1,ironMine:b.MINE_1,
      goldMine:b.GOLD_1,camp:b.ROYAL_CAMP,archers:b.ARCHERY_RANGE,
      construction:state.research.CONSTRUCTION,...state.resources,commander:state.commander.level});
  }
}
console.table(checkpoints);
assert(state.buildings.CASTLE>6,'Free-play construction scenario failed to progress beyond the old level-six stall');
console.log('PASS recursive construction benchmark progressed beyond level six without purchased resources');
