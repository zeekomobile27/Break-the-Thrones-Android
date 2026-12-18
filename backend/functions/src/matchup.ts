// Abstract game-only class interaction. New adaptive doctrine trades static bonuses for a signed matchup modifier.
// No opponent's profile appears in dispatch quotations.
export const MATCHUP_RULES={version:1,maxBasisPoints:1200} as const;
export type Profile={infantry:number;cavalry:number;archer:number;troopScore:number;adaptive:boolean};
export type Side={score:number;profile?:Profile};
export type MatchResult={version:1;attackers:Side[];defenders:Side[];attackRaw:number;defenseRaw:number;attackDelta:number;defenseDelta:number;attackEffective:number;defenseEffective:number;attackerWon:boolean};
const int=(n:unknown,max=Number.MAX_SAFE_INTEGER):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=max;
const sum=(p:Profile)=>p.infantry+p.cavalry+p.archer;
const fields=(x:unknown,names:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===names.length&&names.every(k=>Object.hasOwn(x,k));
export function profileFor(terms:{doctrine:{doctrine:string;counts:{INFANTRY:number;CAVALRY:number;ARCHER:number}};attack:number;defense:number},mode:'ATTACK'|'CITY_DEFENSE'|'RALLY_DEFENSE'|'SUPPORT'):Profile{
 const c=terms.doctrine.counts,scale=mode==='RALLY_DEFENSE'?160:mode==='SUPPORT'?80:100;
 return {infantry:c.INFANTRY,cavalry:c.CAVALRY,archer:c.ARCHER,troopScore:Math.floor((mode==='ATTACK'?terms.attack:terms.defense)*scale/100),adaptive:terms.doctrine.doctrine==='ADAPTIVE'};
}
export function checkProfile(p:unknown,score:number,count?:number,units?:Record<string,number>,doctrine?:string,troopBound=score):Profile{
 const x=p as Profile;
 if(!fields(x,['infantry','cavalry','archer','troopScore','adaptive'])||!int(x.infantry,10000)||!int(x.cavalry,10000)||!int(x.archer,10000)||sum(x)>10000||!int(x.troopScore,Math.min(score,troopBound))||typeof x.adaptive!=='boolean'||sum(x)===0&&x.troopScore!==0||count!==undefined&&sum(x)!==count||doctrine!==undefined&&x.adaptive!==(doctrine==='ADAPTIVE'))throw Error('MATCHUP_PROFILE_INTEGRITY');
 if(units){let i=0,c=0,a=0;for(const [k,n] of Object.entries(units)){if(k.startsWith('INFANTRY:'))i+=n;else if(k.startsWith('CAVALRY:'))c+=n;else if(k.startsWith('ARCHER:'))a+=n;}
  if(i!==x.infantry||c!==x.cavalry||a!==x.archer)throw Error('MATCHUP_PROFILE_INTEGRITY');
 }
 return x;
}
export function sameProfile(a?:Profile,b?:Profile){return !a||!b?a===b:a.infantry===b.infantry&&a.cavalry===b.cavalry&&a.archer===b.archer&&a.troopScore===b.troopScore&&a.adaptive===b.adaptive;}
const normalize=(s:Side):Side=>({score:s.score,profile:{infantry:s.profile!.infantry,cavalry:s.profile!.cavalry,archer:s.profile!.archer,troopScore:s.profile!.troopScore,adaptive:s.profile!.adaptive}});
const sorted=(xs:Side[])=>xs.map(normalize).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
const aggregate=(xs:Side[])=>xs.reduce((p,s)=>({infantry:p.infantry+s.profile!.infantry,cavalry:p.cavalry+s.profile!.cavalry,archer:p.archer+s.profile!.archer,troopScore:0,adaptive:false}),{infantry:0,cavalry:0,archer:0,troopScore:0,adaptive:false});
export function matchupBasisPoints(own:Profile,other:Profile){
 const den=sum(own)*sum(other);if(!own.adaptive||!den)return 0;
 // Original rock-paper-scissors interaction among fictional game classes.
 const wins=own.infantry*other.cavalry+own.cavalry*other.archer+own.archer*other.infantry;
 const losses=own.infantry*other.archer+own.cavalry*other.infantry+own.archer*other.cavalry;
 return Math.trunc((wins-losses)*MATCHUP_RULES.maxBasisPoints/den);
}
const delta=(p:Profile,other:Profile)=>{
 const bp=matchupBasisPoints(p,other),q=Math.floor(p.troopScore/10000),r=p.troopScore%10000;
 return q*bp+Math.trunc(r*bp/10000);
};
export function resolveMatch(attackers:Side[],defenders:Side[]):MatchResult|undefined{
 if(!attackers.length||attackers.length>5||!defenders.length||defenders.length>3)throw Error('MATCHUP_SIDE_INTEGRITY');
 const all=[...attackers,...defenders];for(const x of all){if(!x||!int(x.score))throw Error('MATCHUP_SIDE_INTEGRITY');if(x.profile!==undefined)checkProfile(x.profile,x.score);}
 // A battle dispatched by an older revision preserves the original exact rules.
 if(all.some(x=>x.profile===undefined)||!all.some(x=>x.profile!.adaptive))return undefined;
 const a=sorted(attackers),d=sorted(defenders),ap=aggregate(a),dp=aggregate(d);
 const attackRaw=a.reduce((n,x)=>n+x.score,0),defenseRaw=d.reduce((n,x)=>n+x.score,0);
 const attackDelta=a.reduce((n,x)=>n+delta(x.profile!,dp),0),defenseDelta=d.reduce((n,x)=>n+delta(x.profile!,ap),0);
 const attackEffective=attackRaw+attackDelta,defenseEffective=defenseRaw+defenseDelta;
 if(!int(attackRaw)||!int(defenseRaw)||!int(attackEffective)||!int(defenseEffective))throw Error('MATCHUP_SCORE_INTEGRITY');
 return {version:1,attackers:a,defenders:d,attackRaw,defenseRaw,attackDelta,defenseDelta,attackEffective,defenseEffective,attackerWon:attackEffective>defenseEffective};
}
export function checkMatch(raw:unknown,attack:number,defense:number,attackerWon?:boolean):MatchResult{
 const m=raw as MatchResult;
 if(!fields(m,['version','attackers','defenders','attackRaw','defenseRaw','attackDelta','defenseDelta','attackEffective','defenseEffective','attackerWon'])||!Array.isArray(m.attackers)||!Array.isArray(m.defenders)||[...m.attackers,...m.defenders].some(x=>!fields(x,['score','profile'])))throw Error('MATCHUP_RESULT_INTEGRITY');
 const r=resolveMatch(m.attackers,m.defenders);
 if(!r||m.version!==1||m.attackRaw!==attack||m.defenseRaw!==defense||m.attackRaw!==r.attackRaw||m.defenseRaw!==r.defenseRaw||m.attackDelta!==r.attackDelta||m.defenseDelta!==r.defenseDelta||m.attackEffective!==r.attackEffective||m.defenseEffective!==r.defenseEffective||m.attackerWon!==r.attackerWon||attackerWon!==undefined&&r.attackerWon!==attackerWon)throw Error('MATCHUP_RESULT_INTEGRITY');
 return r;
}
export function includesSide(xs:Side[],score:number,profile?:Profile){return xs.some(x=>x.score===score&&sameProfile(x.profile,profile));}
export function matchingSides(a:Side[],b:Side[]){if(a.length!==b.length||a.some(x=>!x.profile)||b.some(x=>!x.profile))return false;return JSON.stringify(sorted(a))===JSON.stringify(sorted(b));}
