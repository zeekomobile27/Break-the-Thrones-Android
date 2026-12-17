import type {State} from './engine';
import {contribution,contributionDelta,realmLevel,realmThreshold,palaceWindow,REALM_GATES} from './realm';
/** Only authenticated server-side state can contribute. No request accepts a score. */
export type RealmLedger={points:number;revision:number;contributors:number};
export type RealmMember={points:number;baseline?:number};
export const emptyRealm=():RealmLedger=>({points:0,revision:0,contributors:0});
function valid(n:number){return Number.isSafeInteger(n)&&n>=0;}
export function cleanPlayer(s:State):State {
 const {sharedRealmPoints:discard,...player}=s;return player;
}
export function withRealm(s:State,points:number):State {
 if(!valid(points))throw Error('INVALID_REALM_POINTS');
 return {...cleanPlayer(s),sharedRealmPoints:points};
}
export function reconcileRealm(ledger:RealmLedger,member:RealmMember|undefined,state:State){
 if(![ledger.points,ledger.revision,ledger.contributors].every(valid))throw Error('INVALID_REALM_LEDGER');
 const previous=member?.points??0,baseline=member?.baseline??0;
 if(!valid(previous)||!valid(baseline)||baseline>previous||previous-baseline>ledger.points||(member&&ledger.contributors===0))throw Error('INVALID_REALM_MEMBER');
 const {accepted,delta}=contributionDelta(previous,contribution(cleanPlayer(state)));
 const first=member===undefined;
 const changed=first||delta>0;
 const next={points:ledger.points+delta,revision:ledger.revision+(changed?1:0),contributors:ledger.contributors+(first?1:0)};
 if(!Object.values(next).every(valid))throw Error('REALM_LEDGER_LIMIT');
 return {ledger:next,member:{points:accepted,...(member?.baseline!==undefined?{baseline}:{})},changed,delta};
}
export function sharedRealmView(ledger:RealmLedger,member:RealmMember,now:number){
 const level=realmLevel(ledger.points);
 return {mode:'SHARED_EMULATOR',...ledger,level,personalPoints:member.points,threshold:realmThreshold(level),nextThreshold:level===100?null:realmThreshold(level+1),gates:REALM_GATES.map(g=>({...g,unlocked:level>=g.level})),palace:palaceWindow(now,level)};
}
