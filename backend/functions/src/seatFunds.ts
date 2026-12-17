// Voluntary, exactly conserved in-game civic escrow. Only the live regional steward's
// alliance leader may sponsor it. Any local eligible castle may receive one grant.
import type {State,Resources} from './engine';
import {validId,validTag} from './alliance';
import {provinceAt,validProvince} from './provinces';
import {seatStart,seatWeek,seatLandEligible,type SeatMembership} from './regionalSeats';
export const FUND_RULES={slots:20,castle:3,grant:{wheat:1500,iron:750,gold:150},deposit:{wheat:30000,iron:15000,gold:3000}} as const;
export const FUND_ACTIONS=['OPEN_SEAT_FUND','CLAIM_SEAT_FUND','CLOSE_SEAT_FUND'] as const;
export const fundAction=(x:unknown)=>FUND_ACTIONS.includes(x as typeof FUND_ACTIONS[number]);
export type SeatFund={region:number;week:number;tag:string;sponsor:string;createdAtMs:number;revision:number;claims:Record<string,number>;closedAtMs:number|null;refundUnits:number};
const fail=(why:string):never=>{throw Error('SEAT_FUND_'+why);};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const plain=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=['region','week','tag','sponsor','createdAtMs','revision','claims','closedAtMs','refundUnits'];
export function checkFund(raw:unknown,region:number,week:number):SeatFund|null{
 if(!validProvince(region)||!int(week,1))return fail('INTEGRITY');if(raw===undefined)return null;
 const f=raw as SeatFund;
 if(!plain(f)||Object.keys(f).length!==keys.length||!keys.every(k=>Object.hasOwn(f,k))||f.region!==region||f.week!==week||!validTag(f.tag)||!validId(f.sponsor)||!int(f.createdAtMs,seatStart(week),seatStart(week+1)-1)||!plain(f.claims)||Object.keys(f.claims).length>FUND_RULES.slots||Object.entries(f.claims).some(([id,at])=>!validId(id)||!int(at,f.createdAtMs,seatStart(week+1)-1)))return fail('INTEGRITY');
 const count=Object.keys(f.claims).length;
 if(!int(f.revision,1,FUND_RULES.slots+2)||f.revision!==1+count+Number(f.closedAtMs!==null)||!(f.closedAtMs===null?f.refundUnits===0:int(f.closedAtMs,seatStart(week+1))&&f.refundUnits===FUND_RULES.slots-count))return fail('INTEGRITY');
 return f;
}
const amounts=(units:number):Resources=>({wheat:FUND_RULES.grant.wheat*units,iron:FUND_RULES.grant.iron*units,gold:FUND_RULES.grant.gold*units});
export function fundView(s:State,m:SeatMembership,f:SeatFund|null,winner:string|null,region:number,week:number,id:string,now:number){
 const count=f?Object.keys(f.claims).length:0,open:string[]=[],claim:string[]=[],close:string[]=[];
 if(seatWeek(now)!==week)open.push('SEAT_FUND_TERM_CHANGED');
 if(f)open.push('SEAT_FUND_EXISTS');
 if(!s.home||s.buildings.CASTLE<8)open.push('SEAT_FUND_SPONSOR_CASTLE_REQUIRED');
 if(!winner||!m||m.tag!==winner||m.member.role!=='LEADER'||!seatLandEligible(m.land,region))open.push('SEAT_FUND_STEWARD_REQUIRED');
 if((Object.keys(FUND_RULES.deposit) as (keyof Resources)[]).some(k=>s.resources[k]<FUND_RULES.deposit[k]))open.push('INSUFFICIENT_RESOURCES');
 if(!f)claim.push('SEAT_FUND_NOT_OPEN');
 if(seatWeek(now)!==week||f?.closedAtMs!=null)claim.push('SEAT_FUND_TERM_CHANGED');
 if(!s.home||provinceAt(s.home.x,s.home.y)!==region||s.buildings.CASTLE<FUND_RULES.castle)claim.push('SEAT_FUND_RESIDENT_REQUIRED');
 if(f&&Object.hasOwn(f.claims,id))claim.push('SEAT_FUND_ALREADY_RECEIVED');
 if(count>=FUND_RULES.slots)claim.push('SEAT_FUND_EMPTY');
 if((['wheat','iron','gold'] as const).some(k=>s.resources[k]+FUND_RULES.grant[k]>1_000_000_000_000))claim.push('BALANCE_LIMIT');
 if(!f||f.sponsor!==id)close.push('SEAT_FUND_SPONSOR_REQUIRED');
 if(seatWeek(now)<=week)close.push('SEAT_FUND_TERM_ACTIVE');
 if(f?.closedAtMs!=null)close.push('SEAT_FUND_CLOSED');
 if(f&&f.closedAtMs===null&&(['wheat','iron','gold'] as const).some(k=>s.resources[k]+amounts(FUND_RULES.slots-count)[k]>1_000_000_000_000))close.push('BALANCE_LIMIT');
 return {region,week,revision:f?.revision??0,tag:f?.tag??null,slots:FUND_RULES.slots,distributed:count,remaining:f&&f.closedAtMs===null?FUND_RULES.slots-count:0,closed:!!f&&f.closedAtMs!==null,endsAtMs:seatStart(week+1),
  open:{eligible:!open.length,blockers:open,cost:FUND_RULES.deposit},claim:{eligible:!claim.length,blockers:claim,reward:FUND_RULES.grant},close:{eligible:!close.length,blockers:close,refund:f&&f.closedAtMs===null?amounts(FUND_RULES.slots-count):amounts(0)}};
}
export function transitionFund(s:State,m:SeatMembership,f:SeatFund|null,winner:string|null,region:number,week:number,id:string,now:number,type:typeof FUND_ACTIONS[number]){
 const q=fundView(s,m,f,winner,region,week,id,now);
 if(type==='OPEN_SEAT_FUND'){
  if(!q.open.eligible||!winner)throw Error(q.open.blockers[0]??'SEAT_FUND_STEWARD_REQUIRED');
  for(const k of ['wheat','iron','gold'] as const)s.resources[k]-=q.open.cost[k];
  const fund:SeatFund={region,week,tag:winner,sponsor:id,createdAtMs:now,revision:1,claims:{},closedAtMs:null,refundUnits:0};
  return {fund,grant:null};
 }
 const part=type==='CLAIM_SEAT_FUND'?q.claim:q.close;
 if(!part.eligible||!f)throw Error(part.blockers[0]??'SEAT_FUND_NOT_OPEN');
 const next=structuredClone(f);next.revision++;
 let grant:Resources;
 if(type==='CLAIM_SEAT_FUND'){next.claims[id]=now;grant={...q.claim.reward};}
 else{next.closedAtMs=now;next.refundUnits=FUND_RULES.slots-Object.keys(next.claims).length;grant=q.close.refund;}
 checkFund(next,region,week);return {fund:next,grant};
}
