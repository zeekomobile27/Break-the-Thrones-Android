// Foundation ruleset, GDD v0.1. Original provisional figures; not a release balance.
export const RULESET = 'gdd-0.1';
export const BUILDINGS = {
  CASTLE: [2500,2000,800,180], FARM_1:[800,500,100,90],
  MINE_1:[900,600,150,120], GOLD_1:[1100,850,200,150],
  BARRACKS_1:[1400,1000,250,150], BARRACKS_2:[1600,1200,300,180], HOSPITAL:[1000,800,200,120]
} as const;
export type Building = keyof typeof BUILDINGS;
export type Resources = {wheat:number; iron:number; gold:number};
export type Job = {id:string; building:Building; fromLevel:number; toLevel:number; startsAtMs:number; endsAtMs:number; ruleset:string; cost:Resources};
export type State = {schemaVersion:1; ruleset:string; revision:number; resources:Resources; buildings:Record<Building,number>; job:Job|null};
export class GameError extends Error { constructor(public readonly reason:string){super(reason);} }
export function isBuilding(v:unknown):v is Building {return typeof v==='string' && Object.prototype.hasOwnProperty.call(BUILDINGS,v);}
export function initialState():State {return {schemaVersion:1,ruleset:RULESET,revision:0,resources:{wheat:10000,iron:10000,gold:5000},buildings:{CASTLE:1,FARM_1:1,MINE_1:1,GOLD_1:1,BARRACKS_1:1,BARRACKS_2:1,HOSPITAL:1},job:null};}
export function quote(building:Building, level:number) {if(!Number.isInteger(level)||level<1||level>=30)throw new GameError('LEVEL_LIMIT'); const [w,i,g,t]=BUILDINGS[building]; const n=level-1; return {cost:{wheat:Math.round(w*1.30**n),iron:Math.round(i*1.30**n),gold:Math.round(g*1.28**n)},durationMs:Math.ceil(t*1.43**n)*1000};}
export function settle(state:State, now:number):State {const j=state.job;if(!j||now<j.endsAtMs)return state; if(state.buildings[j.building]!==j.fromLevel)throw new GameError('STATE_INCONSISTENT'); return {...state,revision:state.revision+1,buildings:{...state.buildings,[j.building]:j.toLevel},job:null};}
export function startUpgrade(state:State, building:Building, id:string, now:number):State {
  const s=settle(state,now); if(s.job)throw new GameError('BUILD_QUEUE_BUSY');
  const level=s.buildings[building]; const q=quote(building,level);
  if(building!=='CASTLE'&&level>=s.buildings.CASTLE)throw new GameError('CASTLE_LEVEL_REQUIRED');
  if(s.resources.wheat<q.cost.wheat||s.resources.iron<q.cost.iron||s.resources.gold<q.cost.gold)throw new GameError('INSUFFICIENT_RESOURCES');
  return {...s,revision:state.revision+1,resources:{wheat:s.resources.wheat-q.cost.wheat,iron:s.resources.iron-q.cost.iron,gold:s.resources.gold-q.cost.gold},job:{id,building,fromLevel:level,toLevel:level+1,startsAtMs:now,endsAtMs:now+q.durationMs,ruleset:RULESET,cost:q.cost}};
}
