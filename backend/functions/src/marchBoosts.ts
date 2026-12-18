// A march uses an earned, existing inventory speedup. It is NOT an instant completion of a battle.
// Each boost reduces the remaining interval, preserving the current world position.
import type {State} from './engine';
export const MARCH_BOOST_RULES={items:{SPEED_5M:{percent:25,capMs:300000},SPEED_15M:{percent:50,capMs:900000}},maxPerLeg:5,minOutboundMs:15000,minReturnMs:5000,progressScale:1000000} as const;
export type MarchBoostItem=keyof typeof MARCH_BOOST_RULES.items;
export type TravelPhase='OUTBOUND'|'RETURN';
export type TravelBoost={atMs:number;item:MarchBoostItem;endsAtMs:number};
export const validMarchBoostItem=(v:unknown):v is MarchBoostItem=>typeof v==='string'&&Object.hasOwn(MARCH_BOOST_RULES.items,v);
export const validTravelPhase=(v:unknown):v is TravelPhase=>v==='OUTBOUND'||v==='RETURN';
const fail=(r:string):never=>{throw Error('MARCH_BOOST_'+r);};
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const scale=MARCH_BOOST_RULES.progressScale;
function shortened(end:number,now:number,item:MarchBoostItem,phase:TravelPhase){const remaining=end-now,c=MARCH_BOOST_RULES.items[item],min=phase==='OUTBOUND'?MARCH_BOOST_RULES.minOutboundMs:MARCH_BOOST_RULES.minReturnMs;return Math.max(0,Math.min(Math.floor(remaining*c.percent/100),c.capMs,remaining-min));}
function advance(start:number,end:number,done:number,now:number){if(now<=start)return done;if(now>=end)return scale;return done+Math.floor((scale-done)*(now-start)/(end-start));}
// Replay the exact bounded trail. Both records and participant mirrors use this validator.
export function travelTimeline(start:number,baseEnd:number,trail:TravelBoost[]|undefined,phase:TravelPhase){
 if(!integer(start)||!integer(baseEnd)||baseEnd<=start||trail!==undefined&&(!Array.isArray(trail)||trail.length<1||trail.length>MARCH_BOOST_RULES.maxPerLeg))return fail('INTEGRITY');
 let end=baseEnd,anchor=start,progress=0;
 for(const s of trail??[]){
  if(!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).length!==3||!Object.hasOwn(s,'atMs')||!Object.hasOwn(s,'item')||!Object.hasOwn(s,'endsAtMs')||!integer(s.atMs)||s.atMs<anchor||s.atMs>=end||!validMarchBoostItem(s.item)||!integer(s.endsAtMs))return fail('INTEGRITY');
  const saved=shortened(end,s.atMs,s.item,phase);if(saved<=0||s.endsAtMs!==end-saved)return fail('INTEGRITY');
  progress=advance(anchor,end,progress,s.atMs);anchor=s.atMs;end=s.endsAtMs;
 }
 return {end,anchor,progress,at:(now:number)=>advance(anchor,end,progress,now)};
}
export function sameBoosts(a:TravelBoost[]|undefined,b:TravelBoost[]|undefined){return (a?.length??0)===(b?.length??0)&&(a??[]).every((s,i)=>s.atMs===b![i].atMs&&s.item===b![i].item&&s.endsAtMs===b![i].endsAtMs);}
export function boostOptions(s:State,start:number,baseEnd:number,trail:TravelBoost[]|undefined,phase:TravelPhase,now:number){
 const t=travelTimeline(start,baseEnd,trail,phase);if(now<t.anchor||now>=t.end||(trail?.length??0)>=MARCH_BOOST_RULES.maxPerLeg)return [];
 return (Object.keys(MARCH_BOOST_RULES.items) as MarchBoostItem[]).map(item=>({item,count:s.inventory[item],percent:MARCH_BOOST_RULES.items[item].percent,savedMs:shortened(t.end,now,item,phase),beforeEndMs:t.end,endsAtMs:t.end-shortened(t.end,now,item,phase)})).filter(q=>q.count>0&&q.savedMs>0);
}
export function spendBoost(s:State,start:number,baseEnd:number,trail:TravelBoost[]|undefined,phase:TravelPhase,item:unknown,now:number){
 if(!validMarchBoostItem(item)||!validTravelPhase(phase))return fail('ITEM');
 const t=travelTimeline(start,baseEnd,trail,phase);if(now<t.anchor||now>=t.end) return fail('NOT_READY');
 if((trail?.length??0)>=MARCH_BOOST_RULES.maxPerLeg)return fail('LIMIT');
 if(s.inventory[item]<=0)return fail('ITEM_NOT_OWNED');
 const savedMs=shortened(t.end,now,item,phase);if(savedMs<=0)return fail('MINIMUM');
 const endsAtMs=t.end-savedMs,steps=[...(trail??[]),{atMs:now,item,endsAtMs}];
 s.inventory[item]--;return {phase,item,savedMs,beforeEndMs:t.end,endsAtMs,steps};
}
