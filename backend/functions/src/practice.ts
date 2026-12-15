// Local preview only. Simulated alliance, never a multiplayer API.
import {recordTreasury,type State,type Resources} from './engine';
import type {Item} from './catalog';
type Project={id:string;castle:number;resource:keyof Resources;unit:number;target:number;reward:Resources;item:Item;count:number};
export const PROJECTS:readonly Project[]=[
 {id:'GRANARY',castle:2,resource:'wheat',unit:500,target:5,reward:{wheat:1000,iron:1500,gold:500},item:'SPEED_BUILD_15M',count:1},
 {id:'WORKSHOP',castle:4,resource:'iron',unit:750,target:6,reward:{wheat:3000,iron:1500,gold:900},item:'FORGE_MATERIAL',count:2},
 {id:'LIBRARY',castle:6,resource:'wheat',unit:1000,target:8,reward:{wheat:3000,iron:3000,gold:1800},item:'HERO_XP_BOOK',count:4},
 {id:'ROYAL_HALL',castle:10,resource:'iron',unit:1500,target:10,reward:{wheat:8000,iron:4000,gold:4000},item:'DEVELOPMENT_MEDAL',count:2},
];
export type PracticeGuild={joined:boolean;contribution:number;claimed:boolean;projects?:Record<string,{donations:number;claimed:boolean}>};
export type PracticeState=State & {practiceGuild?:PracticeGuild};
export const guild=(s:PracticeState):PracticeGuild=>s.practiceGuild??{joined:false,contribution:0,claimed:false};
export const isPractice=(raw:any)=>typeof raw?.type==='string'&&raw.type.startsWith('PRACTICE_GUILD_');
export function guildView(s:PracticeState){const g=guild(s);const projects=PROJECTS.map((p,i)=>{const progress=g.projects?.[p.id]??{donations:0,claimed:false};const unlocked=g.joined&&s.buildings.CASTLE>=p.castle&&(i===0||g.projects?.[PROJECTS[i-1].id]?.claimed===true);return {...p,...progress,unlocked};});return {...g,level:1+projects.filter(p=>p.claimed).length,projectList:projects};}
export function practice(state:PracticeState,raw:any,id='practice-local',now=state.production.atMs):PracticeState{
 const projectAction=raw.type==='PRACTICE_GUILD_PROJECT_DONATE'||raw.type==='PRACTICE_GUILD_PROJECT_REWARD';
 if(Object.keys(raw).sort().join(',')!==(projectAction?'project,type':'type'))throw Error('INVALID_ACTION_FIELDS');
 const s=structuredClone(state);const g=s.practiceGuild={...guild(s)};
 switch(raw.type){
 case 'PRACTICE_GUILD_JOIN':if(g.joined)throw Error('ALREADY_JOINED');g.joined=true;break;
 case 'PRACTICE_GUILD_DONATE':if(!g.joined)throw Error('JOIN_REQUIRED');if(g.contribution>=1000)throw Error('GOAL_COMPLETE');if(s.resources.wheat<500)throw Error('INSUFFICIENT_RESOURCES');s.resources.wheat-=500;g.contribution+=100;break;
 case 'PRACTICE_GUILD_REWARD':if(!g.joined||g.contribution<1000)throw Error('GOAL_LOCKED');if(g.claimed)throw Error('ALREADY_CLAIMED');if(s.resources.gold+1500>1e12)throw Error('BALANCE_LIMIT');g.claimed=true;s.resources.gold+=1500;s.inventory.SPEED_BUILD_15M+=2;break;
 case 'PRACTICE_GUILD_PROJECT_DONATE':case 'PRACTICE_GUILD_PROJECT_REWARD':{
  const p=guildView(s).projectList.find(x=>x.id===raw.project);if(!p)throw Error('INVALID_PROJECT');if(!p.unlocked)throw Error('PROJECT_LOCKED');if(p.claimed)throw Error('ALREADY_CLAIMED');
  const record:{donations:number;claimed:boolean}={donations:p.donations,claimed:p.claimed};
  if(raw.type==='PRACTICE_GUILD_PROJECT_DONATE'){if(record.donations>=p.target)throw Error('GOAL_COMPLETE');if(s.resources[p.resource]<p.unit)throw Error('INSUFFICIENT_RESOURCES');s.resources[p.resource]-=p.unit;record.donations++;}
  else {if(record.donations!==p.target)throw Error('GOAL_LOCKED');for(const k of ['wheat','iron','gold'] as const){if(s.resources[k]+p.reward[k]>1e12)throw Error('BALANCE_LIMIT');s.resources[k]+=p.reward[k];}if(!Number.isSafeInteger(s.inventory[p.item]+p.count))throw Error('INVENTORY_LIMIT');s.inventory[p.item]+=p.count;record.claimed=true;}
  (g.projects??(g.projects={}))[p.id]=record;break;}
 default:throw Error('UNKNOWN_ACTION');}
 recordTreasury(s,state.resources,id,raw.type,typeof raw.project==='string'?raw.project:'',now);s.revision=state.revision+1;return s;
}
