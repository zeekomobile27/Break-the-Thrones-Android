// Local preview only. This is a simulated alliance, not multiplayer or a real alliance API.
import type {State} from './engine';
export type PracticeGuild={joined:boolean;contribution:number;claimed:boolean};
export type PracticeState=State & {practiceGuild?:PracticeGuild};
export const guild=(s:PracticeState):PracticeGuild=>s.practiceGuild??{joined:false,contribution:0,claimed:false};
export const isPractice=(raw:any)=>typeof raw?.type==='string'&&raw.type.startsWith('PRACTICE_GUILD_');
export function practice(state:PracticeState,raw:any):PracticeState{
 if(Object.keys(raw).sort().join(',')!=='type')throw Error('INVALID_ACTION_FIELDS');
 const s=structuredClone(state);const g=s.practiceGuild={...guild(s)};
 switch(raw.type){
 case 'PRACTICE_GUILD_JOIN':if(g.joined)throw Error('ALREADY_JOINED');g.joined=true;break;
 case 'PRACTICE_GUILD_DONATE':if(!g.joined)throw Error('JOIN_REQUIRED');if(g.contribution>=1000)throw Error('GOAL_COMPLETE');if(s.resources.wheat<500)throw Error('INSUFFICIENT_RESOURCES');s.resources.wheat-=500;g.contribution+=100;break;
 case 'PRACTICE_GUILD_REWARD':if(!g.joined||g.contribution<1000)throw Error('GOAL_LOCKED');if(g.claimed)throw Error('ALREADY_CLAIMED');if(s.resources.gold+1500>1e12)throw Error('BALANCE_LIMIT');g.claimed=true;s.resources.gold+=1500;s.inventory.SPEED_BUILD_15M+=2;break;
 default:throw Error('UNKNOWN_ACTION');}
 s.revision=state.revision+1;return s;
}
