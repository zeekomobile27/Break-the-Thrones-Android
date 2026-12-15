// Deterministic resource and serial queue audit, not a prediction of player behavior or purchases.
const e=require('../lib/engine'),r=require('../lib/realm'),c=require('../lib/catalog');
const s=e.initialState(0);for(const k of Object.keys(c.BUILDINGS))s.buildings[k]=30;
const blank=()=>({wheat:0,iron:0,gold:0,days:0});const rows=[];let normal=blank(),hazm=blank();const add=(a,q)=>{for(const k of ['wheat','iron','gold'])a[k]+=q.cost[k];a.days+=q.durationMs/86400000;};
for(let l=1;l<30;l++){const row=blank();for(const b of Object.keys(c.BUILDINGS)){const q=e.quote(b,l);add(row,q);add(normal,q);}if([2,5,10,15,20,25,30].includes(l+1))rows.push({phase:`L${l+1}`, ...row});}
for(let h=1;h<=10;h++){const row=blank();for(const b of Object.keys(c.BUILDINGS)){(s.hazm??={})[b]=h-1;const q=r.hazmQuote(s,b,100);add(row,q);add(hazm,q);}rows.push({phase:`H${h}`, ...row});}
console.log('BASE QUEUE AUDIT: nine buildings; resources only; before bonuses; no training, research, rewards or premium purchases.');console.log('phase,wheat,iron,gold,serial_days');for(const v of rows)console.log(`${v.phase},${v.wheat},${v.iron},${v.gold},${v.days.toFixed(2)}`);for(const [phase,v] of [['ALL_L2_L30',normal],['ALL_H1_H10',hazm]])console.log(`${phase},${v.wheat},${v.iron},${v.gold},${v.days.toFixed(2)}`);
console.log('Not a natural-play simulation. Normal-level resource costs are retained; normal durations and Hazm balance were revised in v0.5.29. Base queue and costs are provisional; design requires realistic free-play simulation before production.');
