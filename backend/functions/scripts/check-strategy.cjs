const assert=require('node:assert/strict');const {initialState,applyAction,settle,quote,migrate,previewAction}=require('../lib/engine');const {camp,derived,modifiers,heroStats,CASTLE_TIME_ANCHORS,castleSeconds}=require('../lib/strategy');const now=86400000;let id=0,count=0;const fresh=()=>initialState(now),rich=()=>({...fresh(),resources:{wheat:1e9,iron:1e9,gold:1e9}});const act=(s,a,t=now)=>applyAction(s,a,`strategy-${++id}`,t);const test=(n,f)=>{f();count++;console.log('PASS',n)};
test('all castle anchors and monotonic schedule',()=>{for(const [l,t] of CASTLE_TIME_ANCHORS)assert.equal(quote('CASTLE',l-1).durationMs,t*1000);for(let l=2;l<30;l++)assert.ok(castleSeconds(l+1)>castleSeconds(l));});
test('building prerequisites and material gating',()=>{let s=rich();s.buildings.CASTLE=3;assert.throws(()=>act(s,{type:'UPGRADE_BUILDING',building:'CASTLE'}),/BUILDING_REQUIREMENT/);for(const [key,l] of Object.entries(require('../lib/strategy').prerequisites('CASTLE',4).buildings))s.buildings[key]=l;assert.ok(act(s,{type:'UPGRADE_BUILDING',building:'CASTLE'}).jobs.length);});
test('camp training reservations and independent archers',()=>{let s=rich();s=act(s,{type:'TRAIN',troop:'INFANTRY',tier:1,amount:500});s=act(s,{type:'TRAIN',troop:'ARCHER',tier:1,amount:500});assert.equal(camp(s,now).reserved,1000);assert.throws(()=>act(s,{type:'TRAIN',troop:'CAVALRY',tier:1,amount:1}),/CAMP_CAPACITY/);s=settle(s,now+7000000);assert.equal(camp(s,now).occupied,1000);assert.equal(camp(s,now).reserved,0);});
test('archer tiers independent; siege not enabled',()=>{let s=rich();s.buildings.BARRACKS_1=4;assert.throws(()=>act(s,{type:'TRAIN',troop:'ARCHER',tier:2,amount:1}),/TIER_LOCKED/);assert.throws(()=>act(s,{type:'TRAIN',troop:'SIEGE',tier:1,amount:1}),/SIEGE_NOT_ENABLED/);s.buildings.ARCHERY_RANGE=4;assert.equal(act(s,{type:'TRAIN',troop:'ARCHER',tier:2,amount:1}).jobs.length,1);});
test('promotion reserves existing units and never doubles count',()=>{let s=rich();s.buildings.CASTLE=4;s.buildings.BARRACKS_1=4;s.troops['INFANTRY:1']={available:1000,wounded:0};let n=act(s,{type:'PROMOTE',troop:'INFANTRY',tier:1,amount:100});assert.equal(n.troops['INFANTRY:1'].available,900);assert.equal(camp(n,now).occupied,1000);assert.throws(()=>act(n,{type:'PROMOTE',troop:'INFANTRY',tier:1,amount:901}),/NOT_ENOUGH_AVAILABLE/);n=settle(n,n.jobs[0].endsAtMs);assert.equal(n.troops['INFANTRY:2'].available,100);assert.equal(camp(n,now).occupied,1000);assert.equal(n.completionLog.length,1);});
test('cancel promotion restores units once and refunds half',()=>{let s=rich();s.buildings.BARRACKS_1=4;s.troops['INFANTRY:1']={available:20,wounded:0};let n=act(s,{type:'PROMOTE',troop:'INFANTRY',tier:1,amount:20});const j=n.jobs[0];n=act(n,{type:'CANCEL_JOB',jobId:j.id});assert.equal(n.troops['INFANTRY:1'].available,20);assert.equal(n.resources.wheat,s.resources.wheat-Math.ceil(j.cost.wheat/2));assert.throws(()=>act(n,{type:'CANCEL_JOB',jobId:j.id}),/JOB_NOT_FOUND/);});
test('VIP extends once per accepted request and production splits at expiry',()=>{let s=fresh();s.inventory.VIP_1H=2;s.vip.points=300;s=act(s,{type:'VIP_ACTIVATE',item:'VIP_1H'});s=act(s,{type:'VIP_ACTIVATE',item:'VIP_1H'});assert.equal(s.vip.activeUntilMs,now+7200000);assert.equal(s.inventory.VIP_1H,0);assert.equal(modifiers(s,now).totals.WHEAT,6);assert.equal(modifiers(s,now+7200000).totals.WHEAT,0);s=settle(s,now+10800000);assert.equal(s.production.pending.wheat,936);});
test('hero experience, equipment refinement, equip and remove modifiers',()=>{let s=rich();s.inventory.HERO_XP_BOOK=1;s.inventory.FORGE_MATERIAL=1;s.inventory.REFINE_MATERIAL=1;s=act(s,{type:'EQUIP_HERO',hero:1});const before=heroStats(s,1);s=act(s,{type:'HERO_XP',hero:1});assert.ok(heroStats(s,1).health>before.health);s=act(s,{type:'CRAFT_WEAPON',weapon:1});s=act(s,{type:'REFINE_WEAPON',weapon:1});s=act(s,{type:'EQUIP_WEAPON',weapon:1});assert.ok(modifiers(s,now).totals.INFANTRY>0);s=act(s,{type:'EQUIP_WEAPON',weapon:0});assert.equal(modifiers(s,now).totals.INFANTRY,0);});
test('daily supply fixed amounts, no client grant, no penalty for missed day',()=>{let s=act(fresh(),{type:'CLAIM_SUPPLY'});assert.equal(s.inventory.HERO_XP_BOOK,2);assert.throws(()=>act(s,{type:'CLAIM_SUPPLY'}),/ALREADY_CLAIMED/);assert.throws(()=>act(s,{type:'CLAIM_SUPPLY',amount:999}));s=act(s,{type:'CLAIM_SUPPLY'},now+3*86400000);assert.equal(s.inventory.HERO_XP_BOOK,4);});
test('specialized speedups reject wrong queue and preserve inventory',()=>{let s=rich();s.inventory.SPEED_TRAIN_15M=1;s=act(s,{type:'UPGRADE_BUILDING',building:'CASTLE'});assert.throws(()=>act(s,{type:'SPEEDUP',jobId:s.jobs[0].id,item:'SPEED_TRAIN_15M'}),/SPEEDUP_KIND_MISMATCH/);assert.equal(s.inventory.SPEED_TRAIN_15M,1);});
test('old demo migration preserves deadlines and balances',()=>{let s=fresh();s.ruleset='gdd-0.1-economy-demo';delete s.buildings.ROYAL_CAMP;delete s.buildings.ARCHERY_RANGE;delete s.vip;delete s.completionLog;s.jobs=[{id:'old',kind:'BUILD',target:'CASTLE',amount:1,startsAtMs:now,endsAtMs:now+180000,ruleset:s.ruleset,cost:{wheat:2500,iron:2000,gold:800}}];const n=migrate(s,now);assert.equal(n.jobs[0].endsAtMs,now+180000);assert.deepEqual(n.resources,s.resources);assert.equal(n.buildings.ARCHERY_RANGE,1);assert.equal(settle(n,now+180000).buildings.CASTLE,2);assert.equal(migrate(n,now),n);});
test('preview is read only and derived power reconciles',()=>{let s=rich();const before=JSON.stringify(s);const p=previewAction(s,{type:'UPGRADE_BUILDING',building:'CASTLE'},now);assert.equal(p.job.endsAtMs,now+600000);assert.equal(JSON.stringify(s),before);const d=derived(s,now);assert.equal(d.power,Object.values(d.components).reduce((a,v)=>a+v,0));});
test('virtual gold shop charges exact catalog price and previews item delta',()=>{let s=rich();const a={type:'BUY_ITEM',item:'VIP_7D',amount:2};const q=previewAction(s,a,now);assert.equal(q.balanceDelta.gold,-200000);assert.equal(q.itemDelta.VIP_7D,2);let n=act(s,a);assert.equal(n.inventory.VIP_7D,2);assert.equal(n.resources.gold,s.resources.gold-200000);assert.throws(()=>act(s,{...a,price:0}));assert.throws(()=>act(fresh(),a),/INSUFFICIENT_RESOURCES/);});
console.log(`${count} deep strategy suites passed.`);
// v0.5.4 acceptance, including chronological settlement across a week boundary.
test('weekly rewards survive rollover and cannot be claimed twice',()=>{
 const {weekId,WEEK_MS}=require('../lib/activities');const start=4*86400000;let s=rich();s.production.atMs=start;
 let t=start;for(const b of ['CASTLE','FARM_1','MINE_1']){s=act(s,{type:'UPGRADE_BUILDING',building:b},t);t=s.jobs[0].endsAtMs;s=settle(s,t);}
 let w=derived(s,t).weekly;assert.equal(w.goals.find(g=>g.id==='BUILD_3').available,1);assert.equal(weekId(t),weekId(start));
 t+=WEEK_MS;s=settle(s,t);w=derived(s,t).weekly;assert.equal(w.goals.find(g=>g.id==='BUILD_3').progress,0);assert.equal(w.goals.find(g=>g.id==='BUILD_3').available,1);
 const gold=s.resources.gold;s=act(s,{type:'CLAIM_WEEKLY',goal:'BUILD_3'},t);assert.equal(s.resources.gold,gold+150);assert.throws(()=>act(s,{type:'CLAIM_WEEKLY',goal:'BUILD_3'},t),/GOAL_LOCKED/);
});
test('weekly completion counted in actual completion week, not sync week',()=>{
 const {WEEK_MS,weekId}=require('../lib/activities');const boundary=4*86400000;let s=rich();s.production.atMs=boundary-120000;
 s=act(s,{type:'TRAIN',troop:'INFANTRY',tier:1,amount:100},boundary-120000);const end=s.jobs[0].endsAtMs;assert.equal(weekId(end),weekId(boundary));s=settle(s,end+WEEK_MS);
 const weekly=derived(s,end+WEEK_MS).weekly.goals.find(g=>g.id==='TRAIN_100');assert.equal(weekly.progress,0);assert.equal(weekly.available,1);
});
test('independent hero equipment persists and transfers uniquely',()=>{
 let s=rich();s.heroes['2'].unlocked=true;s.heroes['2'].stars=1;s.weapons['1'].owned=true;s.weapons['2'].owned=true;
 s=act(s,{type:'EQUIP_HERO',hero:1});s=act(s,{type:'EQUIP_WEAPON',weapon:1});s=act(s,{type:'EQUIP_HERO',hero:2});assert.equal(s.equippedWeapon,0);
 s=act(s,{type:'EQUIP_WEAPON',weapon:2});assert.equal(heroStats(s,1).weaponId,1);assert.equal(heroStats(s,2).weaponId,2);s=act(s,{type:'EQUIP_HERO',hero:1});assert.equal(s.equippedWeapon,1);
 s=act(s,{type:'EQUIP_WEAPON',weapon:2});assert.equal(heroStats(s,2).weaponId,0);assert.equal(heroStats(s,1).weaponId,2);assert.equal(Object.values(s.heroLoadouts).filter(v=>v===2).length,1);
});
test('formation presets validate available units and capacity without duplication',()=>{
 let s=rich();s.troops['INFANTRY:1']={available:400,wounded:0};const initial=s.troops['INFANTRY:1'].available;
 assert.throws(()=>act(s,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:401}),/NOT_ENOUGH_AVAILABLE/);
 assert.throws(()=>act(s,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:400}),/FORMATION_CAPACITY/);
 s=act(s,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:200});s=act(s,{type:'SET_FORMATION_HERO',slot:1,hero:1});assert.equal(s.troops['INFANTRY:1'].available,initial);assert.equal(derived(s,now).formations[0].ready,true);
 s.troops['INFANTRY:1'].available=50;assert.equal(derived(s,now).formations[0].ready,false);s=act(s,{type:'CLEAR_FORMATION',slot:1});assert.equal(derived(s,now).formations[0].count,0);
});
console.log('4 additional v0.5.4 suites passed.');
// v0.5.5: permanent royal chapters and resource-route cancellation.
test('royal chapters use actual counters, prerequisites, fixed rewards and single claims',()=>{
 let s=rich(),t=now;const a={type:'CLAIM_ROYAL_CHAPTER',chapter:'FOUNDATION'};
 assert.throws(()=>act(s,a,t),/CHAPTER_LOCKED/);
 for(const building of ['CASTLE','FARM_1','MINE_1']){s=act(s,{type:'UPGRADE_BUILDING',building},t);t=s.jobs[0].endsAtMs;s=settle(s,t);}
 t+=5*3600000;s=act(s,{type:'COLLECT'},t);assert(derived(s,t).royalChapters[0].ready);
 const before=JSON.stringify(s);const p=previewAction(s,a,t);assert.equal(p.balanceDelta.gold,500);assert.equal(p.itemDelta.HERO_XP_BOOK,2);assert.equal(JSON.stringify(s),before);
 const n=act(s,a,t);assert.equal(n.heroes['1'].shards,s.heroes['1'].shards+5);assert.equal(n.resources.gold,s.resources.gold+500);assert.deepEqual(n.royalChapters,['FOUNDATION']);assert(!derived(n,t).royalChapters[0].ready);assert.throws(()=>act(n,a,t),/ALREADY_CLAIMED/);
 assert.throws(()=>act(n,{type:'CLAIM_ROYAL_CHAPTER',chapter:'ROYAL_LEGACY'},t),/CHAPTER_LOCKED/);
 assert.throws(()=>act(n,{...a,amount:100},t),/INVALID_ACTION_FIELDS/);assert.throws(()=>act(n,{...a,chapter:'__proto__'},t),/INVALID_CHAPTER/);
});
test('expedition cancellation removes only matching job and gives no resources or progress',()=>{
 const {REALM,nodes}=require('../lib/world');let s=rich();s.home={realm:REALM,x:500,y:500};const n=nodes(15,15)[0];s=act(s,{type:'EXPLORE',nodeId:n.id});const end=s.expedition.endsAtMs;const before=JSON.stringify(s);const q=previewAction(s,{type:'CANCEL_EXPEDITION'},now+1);assert.equal(q.balanceDelta.wheat,0);assert.equal(JSON.stringify(s),before);
 const stopped=act(s,{type:'CANCEL_EXPEDITION'},now+1);assert(!stopped.expedition);assert.equal(stopped.expeditionHistory[0].status,'CANCELLED');assert.equal(stopped.expeditionHistory[0].amount,0);assert(!stopped.jobs.some(j=>j.kind==='EXPLORE'));assert.deepEqual(stopped.resources,s.resources);const later=settle(stopped,end+1);assert.deepEqual(later.resources,s.resources);assert.equal(later.activities.counts.explore??0,0);assert.throws(()=>act(stopped,{type:'CANCEL_EXPEDITION'},now+1),/EXPEDITION_NOT_FOUND/);
 const completed=settle(s,end);assert.equal(completed.expeditionHistory[0].status,'COMPLETE');assert.equal(completed.expeditionHistory[0].amount,n.amount);assert.equal(settle(completed,end+1).expeditionHistory.length,1);assert.equal(completed.resources[n.resource],s.resources[n.resource]+n.amount);assert.throws(()=>act(completed,{type:'CANCEL_EXPEDITION'},end),/EXPEDITION_NOT_FOUND/);
});
console.log('2 additional v0.5.5 core suites passed.');
// v0.5.6: fantasy journeys reserve units, award fixed mail and preserve old saves.
const {SITES}=require('../lib/adventures');
const prepared=()=>{let s=rich();s.buildings.CASTLE=8;s.buildings.ROYAL_CAMP=8;s.troops['INFANTRY:1']={available:100,wounded:0};s.heroes['2'].unlocked=true;s.heroes['2'].stars=1;s=act(s,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:50});s=act(s,{type:'SET_FORMATION_HERO',slot:1,hero:1});return s;};
test('journey prerequisites, pure preview, reservations and frozen score',()=>{
 let s=prepared();const a={type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1};const before=JSON.stringify(s),pow=derived(s,now).power;const q=previewAction(s,a,now);assert.equal(JSON.stringify(s),before);assert.equal(q.job.endsAtMs,now+180000);assert.equal(q.projected.adventures.away,50);
 const n=act(s,a);assert.equal(n.troops['INFANTRY:1'].available,50);assert.equal(camp(n,now).occupied,100);assert.equal(derived(n,now).power,pow);assert.equal(n.adventures.active[0].score,derived(s,now).adventures.sites[0].formations[0].score);assert.equal(derived(n,now).adventures.mail.length,0);
 assert.throws(()=>act(n,a),/SITE_ACTIVE/);assert.throws(()=>act(s,{...a,site:'ETERNAL_ATLAS'}),/SITE_LOCKED/);assert.throws(()=>act(s,{...a,slot:2}),/FORMATION_NOT_READY/);assert.throws(()=>act(s,{...a,amount:999}),/INVALID_ACTION_FIELDS/);
});
test('journey serialization and completion return units exactly once and mail is claimed separately',()=>{
 let s=prepared();s=act(s,{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1});const end=s.jobs[0].endsAtMs;const old=JSON.stringify(s.resources);const before=s.heroes['1'].shards;
 s=settle(JSON.parse(JSON.stringify(s)),end-1);assert.equal(s.adventures.active.length,1);s=settle(s,end);assert.equal(s.troops['INFANTRY:1'].available,100);assert.equal(s.adventures.active.length,0);assert.equal(JSON.stringify(s.resources),old);assert.equal(s.adventures.mail.length,1);assert.equal(s.activities.counts.explore,1);
 s=settle(s,end+1);assert.equal(s.adventures.mail.length,1);assert.equal(s.troops['INFANTRY:1'].available,100);const a={type:'CLAIM_ROYAL_LETTER',site:'MOON_GARDEN'};assert.equal(previewAction(s,a,end+1).balanceDelta.gold,200);assert.equal(JSON.stringify(s.resources),old);s=act(s,a,end+1);assert.equal(s.resources.gold,JSON.parse(old).gold+200);assert.equal(s.heroes['1'].shards,before+3);assert.throws(()=>act(s,a,end+2),/MAIL_NOT_AVAILABLE/);assert.throws(()=>act(s,{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1},end+2),/SITE_COMPLETE/);
});
test('parallel journeys prohibit reused heroes and reserve independent units; cancellation restores exactly once',()=>{
 let s=prepared();s=act(s,{type:'SET_FORMATION_UNIT',slot:2,troop:'INFANTRY',tier:1,amount:100});s=act(s,{type:'SET_FORMATION_HERO',slot:2,hero:1});s=act(s,{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1});assert.throws(()=>act(s,{type:'START_ROYAL_JOURNEY',site:'CRYSTAL_CAVE',slot:2}),/FORMATION_NOT_READY/);
 s.troops['INFANTRY:1'].available+=100;s=act(s,{type:'SET_FORMATION_UNIT',slot:2,troop:'INFANTRY',tier:1,amount:100});assert.throws(()=>act(s,{type:'START_ROYAL_JOURNEY',site:'CRYSTAL_CAVE',slot:2}),/FORMATION_OR_HERO_AWAY/);s=act(s,{type:'SET_FORMATION_HERO',slot:2,hero:2});s=act(s,{type:'START_ROYAL_JOURNEY',site:'CRYSTAL_CAVE',slot:2});assert.equal(s.adventures.active.length,2);assert.equal(camp(s,now).occupied,200);assert.equal(s.troops['INFANTRY:1'].available,50);
 const j=s.adventures.active[0];assert.throws(()=>act(s,{type:'CANCEL_JOB',jobId:j.id}),/JOB_NOT_FOUND/);assert.throws(()=>act(s,{type:'SPEEDUP',jobId:j.id,item:'SPEED_5M'}),/EXPEDITION_SPEEDUP_UNSUPPORTED/);
 s=act(s,{type:'CANCEL_ROYAL_JOURNEY',jobId:j.id});assert.equal(s.troops['INFANTRY:1'].available,100);assert.equal(s.adventures.active.length,1);assert.throws(()=>act(s,{type:'CANCEL_ROYAL_JOURNEY',jobId:j.id}),/JOURNEY_NOT_FOUND/);s=settle(s,j.endsAtMs+1);assert.equal(s.adventures.mail.length,0);assert.equal(s.troops['INFANTRY:1'].available,100);
});
test('decoration mastery preserves old prices and activates only equipped bonuses',()=>{
 let s=rich();s.buildings.CASTLE=20;s.inventory.FORGE_MATERIAL=30;const a={type:'UPGRADE_SKIN',skin:'AMETHYST'};assert.throws(()=>act(s,a),/SKIN_NOT_OWNED/);s=act(s,{type:'BUY_SKIN',skin:'AMETHYST'});assert.equal(s.resources.gold,1e9-2000000);assert.equal(modifiers(s,now).totals.BUILD,5);const q=previewAction(s,a,now);assert.equal(q.balanceDelta.gold,-40000);assert.equal(q.itemDelta.FORGE_MATERIAL,-2);s=act(s,a);assert.equal(s.skinLevels.AMETHYST,2);assert.equal(modifiers(s,now).totals.BUILD,6);s=act(s,{type:'EQUIP_SKIN',skin:'DEFAULT'});assert.equal(modifiers(s,now).totals.BUILD,0);s=act(s,{type:'EQUIP_SKIN',skin:'AMETHYST'});assert.equal(modifiers(s,now).totals.BUILD,6);for(let i=2;i<5;i++)s=act(s,a);assert.equal(s.skinLevels.AMETHYST,5);assert.throws(()=>act(s,a),/LEVEL_LIMIT/);assert.throws(()=>act(s,{type:'UPGRADE_SKIN',skin:'DEFAULT'}),/INVALID_SKIN/);assert.equal(modifiers(s,now).totals.BUILD,9);
});
console.log('4 additional v0.5.6 core suites passed.');
test('advanced academy requires castle and basic research, shares queue and applies only after completion',()=>{
 let s=rich();s.buildings.CASTLE=4;const a={type:'STUDY_ACADEMY',study:'AGRICULTURE'};assert.throws(()=>act(s,a),/RESEARCH_REQUIREMENTS/);s.research.ECONOMY=2;s.inventory.SPEED_RESEARCH_15M=1;const before=modifiers(s,now).totals.WHEAT;const q=previewAction(s,a,now);assert.equal(q.balanceDelta.wheat,-600);assert.equal(q.job.endsAtMs,now+300000);s=act(s,a);assert.equal(modifiers(s,now).totals.WHEAT,before);assert.throws(()=>act(s,{type:'RESEARCH',branch:'ECONOMY'}),/QUEUE_BUSY/);assert.throws(()=>act(s,a),/QUEUE_BUSY/);s=act(s,{type:'SPEEDUP',jobId:s.jobs[0].id,item:'SPEED_RESEARCH_15M'});assert.equal(s.academy.AGRICULTURE,1);assert.equal(modifiers(s,now).totals.WHEAT,before+2);assert.equal(s.activities.counts.research,1);assert.throws(()=>act(s,a),/RESEARCH_REQUIREMENTS/);
});
test('academy completion splits production at actual deadline and cancelled study grants no bonus',()=>{
 let s=rich();s.buildings.CASTLE=4;s.research.ECONOMY=2;s=act(s,{type:'STUDY_ACADEMY',study:'AGRICULTURE'});const end=s.jobs[0].endsAtMs;let done=settle(s,end+3600000);assert.equal(done.production.pending.wheat,Math.floor(300*1.04*5/60+300*1.06));assert.equal(done.academy.AGRICULTURE,1);assert.equal(settle(done,end+3600001).academy.AGRICULTURE,1);let cancelled=act(s,{type:'CANCEL_JOB',jobId:s.jobs[0].id});cancelled=settle(cancelled,end+3600000);assert.equal(cancelled.academy?.AGRICULTURE,undefined);assert.equal(cancelled.activities.counts.research??0,0);assert.equal(modifiers(cancelled,end).totals.WHEAT,4);
});
console.log('2 additional academy suites passed (v0.5.6).');
// v0.5.7: civic contracts, permanent opt-in campaigns, isolated queues.
test('trade prerequisites, immutable quote and deadline, refund and no duplicate claim',()=>{
 let s=rich();s.buildings.CASTLE=6;const a={type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'};
 assert.throws(()=>act(s,{type:'ACCEPT_DELIVERY',offer:'IRON_GUILD'}),/OFFER_PREVIOUS_REQUIRED/);
 assert.throws(()=>act(fresh(),a),/OFFER_LOCKED/);assert.throws(()=>act(s,{...a,cost:0}),/INVALID_ACTION_FIELDS/);
 const original=JSON.stringify(s),q=previewAction(s,a,now);assert.equal(q.balanceDelta.wheat,-600);assert.equal(q.job.endsAtMs-now,180000);assert.equal(JSON.stringify(s),original);
 let n=act(s,a);assert.equal(n.resources.wheat,s.resources.wheat-600);assert.throws(()=>act(n,a),/OFFER_ALREADY_ACCEPTED/);assert.throws(()=>act(n,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'}),/DELIVERY_NOT_READY/);
 assert.throws(()=>act(n,{type:'CANCEL_JOB',jobId:n.jobs[0].id}),/JOB_NOT_FOUND/);
 n=act(n,{type:'CANCEL_DELIVERY',offer:'GRAIN_ROAD'});assert.equal(n.resources.wheat,s.resources.wheat);assert.equal(n.jobs.length,0);assert.throws(()=>act(n,{type:'CANCEL_DELIVERY',offer:'GRAIN_ROAD'}),/DELIVERY_NOT_ACTIVE/);
 n=act(n,a);const end=n.jobs[0].endsAtMs;n=settle(JSON.parse(JSON.stringify(n)),end);assert.equal(n.civic.deliveries.GRAIN_ROAD.status,'READY');assert.equal(n.resources.gold,s.resources.gold);
 const before=n.resources.gold;n=act(n,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'},end);assert.equal(n.resources.gold,before+200);assert.throws(()=>act(n,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'},end),/DELIVERY_NOT_READY/);assert.equal(derived(n,end).civic.offers.find(o=>o.id==='IRON_GUILD').eligible,true);
});
test('independent delivery branches respect capacity and no generic acceleration',()=>{
 let s=rich();s.buildings.CASTLE=14;s.inventory.SPEED_5M=1;s=act(s,{type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'});let t=s.jobs[0].endsAtMs;s=act(s,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'},t);
 s=act(s,{type:'ACCEPT_DELIVERY',offer:'IRON_GUILD'},t);s=act(s,{type:'ACCEPT_DELIVERY',offer:'ARTISAN_FAIR'},t);assert.equal(derived(s,t).civic.activeDeliveries,2);
 assert.throws(()=>act(s,{type:'SPEEDUP',jobId:s.jobs[0].id,item:'SPEED_5M'},t),/EXPEDITION_SPEEDUP_UNSUPPORTED/);assert.equal(s.inventory.SPEED_5M,1);
 t=Math.max(...s.jobs.map(j=>j.endsAtMs));s=settle(s,t);assert.equal(derived(s,t).civic.activeDeliveries,0);assert.equal(s.civic.deliveries.IRON_GUILD.status,'READY');assert.equal(s.civic.deliveries.ARTISAN_FAIR.status,'READY');
});
test('campaign baseline, chronological completions and sequential rewards',()=>{
 let s=rich();s.buildings.CASTLE=3;s.activities.counts.build=20;
 assert.throws(()=>act(s,{type:'CLAIM_CAMPAIGN',campaign:'BUILDERS',tier:1}),/CAMPAIGN_NOT_STARTED/);s=act(s,{type:'START_CAMPAIGN',campaign:'BUILDERS'});assert.equal(derived(s,now).civic.campaigns[0].progress,0);assert.throws(()=>act(s,{type:'START_CAMPAIGN',campaign:'BUILDERS'}),/CAMPAIGN_ALREADY_STARTED/);
 let t=now;for(const b of ['FARM_1','MINE_1','GOLD_1']){s=act(s,{type:'UPGRADE_BUILDING',building:b},t);t=s.jobs[0].endsAtMs;s=settle(s,t);}
 assert.equal(derived(s,t).civic.campaigns[0].progress,3);assert.throws(()=>act(s,{type:'CLAIM_CAMPAIGN',campaign:'BUILDERS',tier:2},t),/CAMPAIGN_PREVIOUS_REQUIRED/);
 const gold=s.resources.gold;s=act(s,{type:'CLAIM_CAMPAIGN',campaign:'BUILDERS',tier:1},t);assert.equal(s.resources.gold,gold+200);assert.throws(()=>act(s,{type:'CLAIM_CAMPAIGN',campaign:'BUILDERS',tier:1},t),/ALREADY_CLAIMED/);
 s=settle(JSON.parse(JSON.stringify(s)),t+365*86400000);assert.equal(s.civic.enrollments.BUILDERS.baseline,20);assert.equal(derived(s,t+365*86400000).civic.campaigns[0].milestones[0].claimed,true);
});
test('overflow rejects reward atomically and preserves entitlement',()=>{
 let s=rich();s.buildings.CASTLE=2;s=act(s,{type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'});const t=s.jobs[0].endsAtMs;s=settle(s,t);s.resources.gold=1e12;
 assert.throws(()=>act(s,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'},t),/BALANCE_LIMIT/);assert.equal(s.civic.deliveries.GRAIN_ROAD.status,'READY');s.resources.gold-=200;s=act(s,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'},t);assert.equal(s.resources.gold,1e12);
});
console.log('4 additional civic suites passed (v0.5.7).');
test('accepted version remains claimable after catalog retirement',()=>{
 const {OFFERS,CAMPAIGNS}=require('../lib/civic');let s=rich();s.buildings.CASTLE=2;s=act(s,{type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'});s=act(s,{type:'START_CAMPAIGN',campaign:'BUILDERS'});
 const oldOffer=OFFERS.shift(),oldCampaign=CAMPAIGNS.shift();try{const t=s.jobs[0].endsAtMs;s=settle(s,t);assert(derived(s,t).civic.offers.some(o=>o.id==='GRAIN_ROAD'));s=act(s,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'},t);s.activities.counts.build=3;assert(derived(s,t).civic.campaigns.some(o=>o.id==='BUILDERS'));s=act(s,{type:'CLAIM_CAMPAIGN',campaign:'BUILDERS',tier:1},t);assert.equal(s.civic.deliveries.GRAIN_ROAD.offer.version,1);assert.deepEqual(s.civic.enrollments.BUILDERS.claimed,[1]);}finally{OFFERS.unshift(oldOffer);CAMPAIGNS.unshift(oldCampaign);}
});
// v0.5.8: recurring trade, claim cooldown and cancel restoration.
test('repeatable delivery cooldown, cancel restoration, replay and save compatibility',()=>{
 let s=rich();s.buildings.CASTLE=3;let t=now;
 s=act(s,{type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'},t);t=s.jobs[0].endsAtMs;s=act(s,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'},t);
 // Legacy completed permanent offers do not acquire repeatability.
 delete s.civic.deliveries.GRAIN_ROAD.completed;delete s.civic.deliveries.GRAIN_ROAD.lastClaimMs;
 assert.throws(()=>act(s,{type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'},t),/OFFER_ALREADY_ACCEPTED/);
 const accept={type:'ACCEPT_DELIVERY',offer:'HARVEST_CARAVAN'},claim={type:'CLAIM_DELIVERY',offer:'HARVEST_CARAVAN'};
 assert.equal(derived(s,t).civic.offers.find(o=>o.id===accept.offer).eligible,true);
 s=act(s,accept,t);t=s.jobs[0].endsAtMs;s=act(s,claim,t);const first=t;
 assert.equal(s.civic.deliveries[accept.offer].completed,1);assert.equal(derived(s,t).civic.offers.find(o=>o.id===accept.offer).status,'COOLDOWN');
 assert.throws(()=>act(s,claim,t),/DELIVERY_NOT_READY/);assert.throws(()=>act(s,accept,t+21600000-1),/DELIVERY_COOLDOWN/);
 t+=21600000;s=settle(JSON.parse(JSON.stringify(s)),t);const before=JSON.stringify(s.resources);assert.equal(derived(s,t).civic.offers.find(o=>o.id===accept.offer).status,'OPEN');
 s=act(s,accept,t);s=act(s,{type:'CANCEL_DELIVERY',offer:accept.offer},t);assert.equal(JSON.stringify(s.resources),before);assert.equal(s.civic.deliveries[accept.offer].completed,1);assert.equal(s.civic.deliveries[accept.offer].lastClaimMs,first);
 s=act(s,accept,t);t=s.jobs[0].endsAtMs;s=act(s,claim,t);assert.equal(s.civic.deliveries[accept.offer].completed,2);assert.equal(s.civic.deliveries[accept.offer].lastClaimMs,t);assert.throws(()=>act(s,claim,t),/DELIVERY_NOT_READY/);
});
test('recurring contracts are gated by prior founding offers and use fixed prices',()=>{
 let s=rich();s.buildings.CASTLE=30;
 for(const offer of ['HARVEST_CARAVAN','FOUNDRY_ORDER','SCHOLAR_ORDER','ROYAL_EXPORT'])assert.throws(()=>act(s,{type:'ACCEPT_DELIVERY',offer}),/OFFER_PREVIOUS_REQUIRED/);
 const {OFFERS}=require('../lib/civic');for(const o of OFFERS.filter(o=>o.repeatMs)){assert(o.repeatMs>=21600000&&o.durationMs>0);assert(Object.values(o.cost).some(n=>n>0));}
});
// v0.5.9: civic works use the same authoritative reducer and settle exactly once.
test('heritage projects require castle, research and prior works; preview is read-only',()=>{
 let s=rich();const a={type:'BUILD_HERITAGE',project:'QANAT'};assert.throws(()=>act(s,a),/HERITAGE_REQUIREMENTS/);s.buildings.CASTLE=5;s.research.ECONOMY=2;
 assert.throws(()=>act(s,{type:'BUILD_HERITAGE',project:'GRANARY'}),/HERITAGE_REQUIREMENTS/);
 const before=JSON.stringify(s);const p=previewAction(s,a,now);assert.equal(p.balanceDelta.wheat,-900);assert.equal(p.job.kind,'HERITAGE');assert.equal(JSON.stringify(s),before);
 s=act(s,a);assert.equal(derived(s,now).heritage[0].level,0);assert.throws(()=>act(s,{type:'BUILD_HERITAGE',project:'FOUNDRY'}),/QUEUE_BUSY/);assert.throws(()=>act(s,{...a,price:1}),/INVALID_ACTION_FIELDS/);
});
test('heritage completion settles production at the actual boundary and survives save',()=>{
 let s=rich();s.buildings.CASTLE=3;s.research.ECONOMY=1;s=act(s,{type:'BUILD_HERITAGE',project:'QANAT'});const deadline=s.jobs[0].endsAtMs;
 assert.equal(modifiers(s,now).totals.WHEAT,2);s=settle(JSON.parse(JSON.stringify(s)),deadline);assert.equal(s.heritage.QANAT,1);assert.equal(modifiers(s,deadline).totals.WHEAT,5);
 const final=settle(s,deadline+3600000);assert.equal(final.production.pending.wheat,366);assert.equal(final.completionLog.filter(x=>x.kind==='HERITAGE').length,1);assert.deepEqual(settle(final,deadline+3600000),final);
});
test('granaries increase actual collection storage without changing existing resource balance',()=>{
 let s=rich();s.buildings.CASTLE=4;s.research.ECONOMY=2;s.heritage={QANAT:1};s=act(s,{type:'BUILD_HERITAGE',project:'GRANARY'});const t=s.jobs[0].endsAtMs;s=settle(s,t);assert.equal(derived(s,t).storage.wheat,5500);assert.equal(derived(s,t).heritageStorageBonus,10);
 s=settle(s,t+30*3600000);assert.equal(s.production.pending.wheat,5500);const old=s.resources.wheat;s=act(s,{type:'COLLECT'},t+30*3600000);assert.equal(s.resources.wheat,old+5500);
});
test('civic work cancellation refunds half, general speedup completes once, max level enforced',()=>{
 let s=rich();s.buildings.CASTLE=30;s.research.ECONOMY=20;s.inventory.SPEED_15M=1;s.inventory.SPEED_BUILD_15M=1;const a={type:'BUILD_HERITAGE',project:'QANAT'};const old=s.resources.wheat;s=act(s,a);const id=s.jobs[0].id;assert.throws(()=>act(s,{type:'SPEEDUP',jobId:id,item:'SPEED_BUILD_15M'}),/SPEEDUP_KIND_MISMATCH/);s=act(s,{type:'CANCEL_JOB',jobId:id});assert.equal(s.resources.wheat,old-450);assert.equal(s.heritage,undefined);s=act(s,a);s=act(s,{type:'SPEEDUP',jobId:s.jobs[0].id,item:'SPEED_15M'});assert.equal(s.heritage.QANAT,1);assert.equal(s.jobs.length,0);s.heritage.QANAT=4;assert.throws(()=>act(s,a),/LEVEL_LIMIT/);
});
test('caravanserai shortens only newly accepted trade deliveries and persists older deadlines',()=>{
 let s=rich();s.buildings.CASTLE=7;s.research.CONSTRUCTION=3;s.heritage={QANAT:1,GRANARY:1};s=act(s,{type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'});const old=s.jobs[0].endsAtMs;s=act(s,{type:'BUILD_HERITAGE',project:'CARAVANSERAI'});const t=s.jobs.find(j=>j.kind==='HERITAGE').endsAtMs;assert.equal(old,now+180000);s=settle(s,t);assert.equal(s.heritage.CARAVANSERAI,1);assert.equal(s.civic.deliveries.GRAIN_ROAD.status,'READY');s=act(s,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'},t);s=act(s,{type:'ACCEPT_DELIVERY',offer:'HARVEST_CARAVAN'},t);assert.equal(s.jobs[0].endsAtMs-t,577000);assert.equal(derived(s,t).civic.offers.find(o=>o.id==='HARVEST_CARAVAN').effectiveDurationMs,577000);
});
console.log('5 additional civic heritage suites passed (v0.5.9).');
test('all 28 heritage levels can be completed with correct gates and bounded effects',()=>{
 const {BASIC_HERITAGE,heritageBonus}=require('../lib/heritage');let s=rich(),t=now;s.buildings.CASTLE=30;for(const k of Object.keys(s.research))s.research[k]=20;
 for(const project of Object.keys(BASIC_HERITAGE)){for(let level=1;level<=4;level++){const v=derived(s,t).heritage.find(x=>x.id===project);assert.equal(v.eligible,true,`${project} level ${level}: ${JSON.stringify(v.blockers)}`);s=act(s,{type:'BUILD_HERITAGE',project},t);t=s.jobs.find(j=>j.kind==='HERITAGE').endsAtMs;s=settle(s,t);assert.equal(s.heritage[project],level);}}
 assert.equal(Object.values(s.heritage).reduce((a,b)=>a+b,0),28);assert.equal(heritageBonus(s,'STORAGE'),40);assert.equal(heritageBonus(s,'TRADE'),16);assert.equal(derived(s,t).components.heritage,5600);assert(derived(s,t).heritage.filter(x=>Object.hasOwn(BASIC_HERITAGE,x.id)).every(x=>!x.eligible&&x.next===null));
});
// v0.5.10: the new chapters rely on existing persistent systems, not a second progression store.
test('late royal chapters use completed civic levels, research, delivered contracts and prior chapter',()=>{
 let s=rich();s.buildings.CASTLE=22;s.royalChapters=['FOUNDATION','CRAFT','EXPLORATION','ACADEMY','PROSPERITY','ROYAL_LEGACY'];
 s.heritage={QANAT:4,GRANARY:4,FOUNDRY:4};s.academy={AGRICULTURE:5,METALLURGY:5,TREASURY:5};
 const a={type:'CLAIM_ROYAL_CHAPTER',chapter:'CIVILIZATION'};assert.throws(()=>act(s,a),/CHAPTER_LOCKED/);
 const {OFFERS}=require('../lib/civic');s.civic={deliveries:{HARVEST_CARAVAN:{offer:OFFERS.find(o=>o.id==='HARVEST_CARAVAN'),jobId:'test-history',status:'CLAIMED',completed:12,lastClaimMs:now}},enrollments:{}};
 assert.equal(derived(s,now).royalChapters.find(c=>c.id==='CIVILIZATION').ready,true);
 const before=JSON.stringify(s);assert.equal(previewAction(s,a,now).balanceDelta.gold,45000);assert.equal(JSON.stringify(s),before);
 const n=act(s,a);assert.equal(n.resources.gold,s.resources.gold+45000);assert.equal(n.royalChapters.length,7);assert.throws(()=>act(n,a),/ALREADY_CLAIMED/);
 assert.throws(()=>act(n,{type:'CLAIM_ROYAL_CHAPTER',chapter:'GOLDEN_AGE'}),/CHAPTER_LOCKED/);
 assert.equal(derived(JSON.parse(JSON.stringify(n)),now).royalChapters.length,9);
});
test('trade exposes missing requirements and affordability without altering price or balance',()=>{
 let s=fresh();s.resources.wheat=0;const before=JSON.stringify(s);let o=derived(s,now).civic.offers.find(o=>o.id==='GRAIN_ROAD');assert(o.blockers.includes('CASTLE'));assert(o.blockers.includes('wheat'));assert.equal(o.affordable,false);assert.equal(JSON.stringify(s),before);
 s.buildings.CASTLE=2;s.resources.wheat=600;o=derived(s,now).civic.offers.find(o=>o.id==='GRAIN_ROAD');assert.deepEqual(o.blockers,[]);assert(o.affordable&&o.eligible);s=act(s,{type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'});assert.equal(s.resources.wheat,0);assert.equal(derived(s,now).civic.offers.find(o=>o.id==='GRAIN_ROAD').status,'ACTIVE');
});
// v0.5.11: complete existing-tool catalog, no client-side cash/ad entitlement.
test('store catalog covers each existing item exactly once, skins and resources with fixed contents',()=>{
 const {COMMERCE}=require('../lib/commerce'),{ITEMS,SKINS,GOLD_SHOP}=require('../lib/catalog');const rows=COMMERCE.products;
 assert.equal(new Set(rows.map(x=>x.id)).size,rows.length);assert.equal(COMMERCE.purchasesEnabled,false);assert.equal(COMMERCE.adsEnabled,false);
 const tools=rows.filter(x=>x.id.startsWith('btt_item_'));assert.equal(tools.length,Object.keys(ITEMS).length);
 for(const k of Object.keys(ITEMS)){assert.equal(tools.filter(x=>x.items?.[k]===1).length,1);assert.ok(Number.isSafeInteger(GOLD_SHOP[k])&&GOLD_SHOP[k]>0);}
 assert.equal(rows.filter(x=>x.category==='skins').length,Object.keys(SKINS).length-1);
 for(const p of rows){assert.match(p.id,/^[a-z0-9_]+$/);assert.ok(Number.isSafeInteger(p.priceCents)&&p.priceCents>0);for(const [k,n] of Object.entries(p.items??{}))assert.ok(Object.hasOwn(ITEMS,k)&&Number.isSafeInteger(n)&&n>0);if(p.resources)for(const n of Object.values(p.resources))assert.ok(Number.isSafeInteger(n)&&n>=0);}
 assert.deepEqual(COMMERCE.resourceAdOffers.map(x=>x.resource).sort(),['gold','iron','wheat']);for(const a of COMMERCE.resourceAdOffers)assert.deepEqual(Object.keys(a).sort(),['amount','id','resource']);
});
test('every tool remains obtainable for earned gold with authoritative price and read-only quote',()=>{
 const {GOLD_SHOP,ITEMS}=require('../lib/catalog');for(const key of Object.keys(ITEMS)){const s=rich(),before=JSON.stringify(s),a={type:'BUY_ITEM',item:key,amount:1};const q=previewAction(s,a,now);assert.equal(JSON.stringify(s),before);assert.equal(q.balanceDelta.gold,-GOLD_SHOP[key]);assert.equal(q.itemDelta[key],1);const n=act(s,a);assert.equal(n.inventory[key],s.inventory[key]+1);assert.equal(n.resources.gold,s.resources.gold-GOLD_SHOP[key]);}
});
test('cash and ad catalog IDs never grant rewards through engine actions',()=>{
 for(const a of [{type:'BUY_PRODUCT',product:'btt_pack_royal'},{type:'CLAIM_AD_REWARD',offer:'ad_gold'},{type:'BUY_ITEM',item:'btt_supply_gold',amount:1}])assert.throws(()=>act(rich(),a),/UNKNOWN_ACTION|INVALID_SHOP_ITEM/);
});
// v0.5.12: common reward inbox and permanent cosmetic titles.
test('court rewards enumerate existing entitlements without duplicate grants or state writes',()=>{
 let s=rich();s.buildings.CASTLE=5;s.activities.counts={build:3,collect:1000};s.activities.weekly={week:require('../lib/activities').weekId(now),counts:{},earned:{BUILD_3:2},claimed:{}};
 const {OFFERS,CAMPAIGNS}=require('../lib/civic');const o=OFFERS.find(x=>x.id==='GRAIN_ROAD'),c=CAMPAIGNS.find(x=>x.id==='BUILDERS');
 s.civic={deliveries:{GRAIN_ROAD:{offer:o,jobId:'ready-delivery',status:'READY'}},enrollments:{BUILDERS:{campaign:c,baseline:0,claimed:[]}}};
 const site=require('../lib/adventures').SITES[0];s.adventures={active:[],completed:[site.id],mail:[{id:site.id,site:site.id,atMs:now,reward:site.reward,claimed:false,score:100}]};
 const before=JSON.stringify(s),r=derived(s,now).courtRewards;assert.equal(JSON.stringify(s),before);assert.equal(new Set(r.entries.map(x=>x.id)).size,r.entries.length);assert.deepEqual(new Set(r.entries.map(x=>x.group)),new Set(['GOAL','WEEKLY','CASTLE','CHAPTER','TRADE','CAMPAIGN','LETTER']));assert.equal(r.count,r.entries.reduce((n,e)=>n+e.available,0));
 for(const e of r.entries){const b=JSON.stringify(s),q=previewAction(s,e.action,now);assert.equal(JSON.stringify(s),b);for(const k of ['wheat','iron','gold'])assert.equal(q.balanceDelta[k],e.reward.resources[k]);for(const [k,n] of Object.entries(e.reward.items))assert.equal(q.itemDelta[k],n);if(e.reward.hero!==undefined)assert.equal(q.heroShardDelta[String(e.reward.hero)],e.reward.shards);const next=act(s,e.action);if(e.group==='WEEKLY'){assert.equal(derived(next,now).courtRewards.entries.find(x=>x.id===e.id).available,1);}else{assert(!derived(next,now).courtRewards.entries.some(x=>x.id===e.id));assert.throws(()=>act(next,e.action));}}
});
test('111 heterogeneous reward plan matches original reducers, one revision, no new entitlement cascade',()=>{
 let s=rich();s.buildings.CASTLE=5;s.activities.counts={build:3,collect:1000};s.activities.weekly={week:require('../lib/activities').weekId(now),counts:{},earned:{BUILD_3:2},claimed:{}};
 const {OFFERS,CAMPAIGNS}=require('../lib/civic');const o=OFFERS.find(x=>x.id==='GRAIN_ROAD'),c=CAMPAIGNS.find(x=>x.id==='BUILDERS');
 s.civic={deliveries:{GRAIN_ROAD:{offer:o,jobId:'ready-delivery',status:'READY'}},enrollments:{BUILDERS:{campaign:c,baseline:0,claimed:[]}}};
 const site=require('../lib/adventures').SITES[0];s.adventures={active:[],completed:[site.id],mail:[{id:site.id,site:site.id,atMs:now,reward:site.reward,claimed:false,score:100}]};
 const rows=derived(s,now).courtRewards.entries,claims=rows.map(r=>({id:r.id,count:r.available})),action={type:'CLAIM_REWARD_PLAN',claims};
 const original=JSON.stringify(s),q=previewAction(s,action,now),id='parent-'+'x'.repeat(73);assert.equal(q.rewardPlan.totalClaims,claims.reduce((n,r)=>n+r.count,0));assert.deepEqual(q.rewardPlan.rows.map(({id,count})=>({id,count})),claims);
 assert.equal(JSON.stringify(s),original);
 let serial=s,i=0;for(const c of claims)for(let n=0;n<c.count;n++){const row=derived(serial,now).courtRewards.entries.find(r=>r.id===c.id);serial=applyAction(serial,row.action,id+':Q'+i++,now);}
 const next=applyAction(s,action,id,now);assert.deepEqual(next,{...serial,revision:s.revision+1});assert.equal(JSON.stringify(s),original);
 for(const c of claims)assert(!derived(next,now).courtRewards.entries.some(r=>r.id===c.id));
 assert.equal(next.revision,s.revision+1);assert.throws(()=>applyAction(next,action,'again',now),/REWARD_PLAN_CHANGED/);
 for(const bad of [{claims:[]},{claims:[claims[0],claims[0]]},{claims:[{id:claims[0].id,count:0}]},{claims:[{id:claims[0].id,count:1.5}]},{claims:[{id:claims[0].id,count:25}]},{claims:[{id:claims[0].id,count:1,amount:100}]},{claims:[{id:claims[0].id,count:24},{id:claims[1].id,count:1}]},{claims:[{id:'castle:CASTLE_30',count:1}]},{claims:[{id:'cash:PAID',count:1}]}]){
  assert.throws(()=>applyAction(s,{type:'CLAIM_REWARD_PLAN',...bad},'bad',now),/INVALID_REWARD_PLAN|REWARD_PLAN_CHANGED/);assert.equal(JSON.stringify(s),original);
 }
 const g=rows.find(r=>r.group==='GOAL'),w=rows.find(r=>r.group==='WEEKLY');
 const cap=structuredClone(s);cap.resources.gold=1e12-g.reward.resources.gold;
 const capOriginal=JSON.stringify(cap);assert.throws(()=>applyAction(cap,{type:'CLAIM_REWARD_PLAN',claims:[{id:g.id,count:1},{id:w.id,count:1}]},'overflow',now),/BALANCE_LIMIT/);assert.equal(JSON.stringify(cap),capOriginal);
 const milestone=rows.find(r=>r.group==='CASTLE'),over=structuredClone(s);over.heroes[String(milestone.reward.hero)].shards=Number.MAX_SAFE_INTEGER;
 assert.throws(()=>applyAction(over,milestone.action,'overflow-shards',now),/INVENTORY_LIMIT/);
 const overSupply=structuredClone(s);overSupply.inventory.HERO_XP_BOOK=Number.MAX_SAFE_INTEGER;delete overSupply.lastSupplyDay;
 assert.throws(()=>applyAction(overSupply,{type:'CLAIM_SUPPLY'},'supply-overflow',now),/INVENTORY_LIMIT/);
});
test('court weekly backlog remains available after rollover and claims one at a time',()=>{
 let s=rich();const week=require('../lib/activities').weekId(now);s.activities.weekly={week,counts:{},earned:{BUILD_3:2},claimed:{}};let t=now+604800000;
 for(let i=2;i>0;i--){const e=derived(s,t).courtRewards.entries.find(x=>x.id==='weekly:BUILD_3');assert.equal(e.available,i);s=act(s,e.action,t);}
 assert(!derived(s,t).courtRewards.entries.some(x=>x.id==='weekly:BUILD_3'));assert.throws(()=>act(s,{type:'CLAIM_WEEKLY',goal:'BUILD_3'},t));
});
test('all 12 royal titles gated by permanent earned progress, cosmetic and persisted',()=>{
 let s=rich();assert.equal(derived(s,now).royalTitles.entries.length,18);assert.equal(derived(s,now).royalTitles.selected,'NONE');assert.throws(()=>act(s,{type:'SET_ROYAL_TITLE',title:'FOUNDER'}),/TITLE_LOCKED/);assert.throws(()=>act(s,{type:'SET_ROYAL_TITLE',title:'UNKNOWN'}),/INVALID_TITLE/);
 s=act(s,{type:'UPGRADE_BUILDING',building:'CASTLE'});const t=s.jobs[0].endsAtMs;s=settle(s,t);const old=derived(s,t),before=JSON.stringify(s),a={type:'SET_ROYAL_TITLE',title:'FOUNDER'};const p=previewAction(s,a,t);assert.equal(p.projected.royalTitles.selected,'FOUNDER');assert.equal(JSON.stringify(s),before);assert.deepEqual(p.balanceDelta,{wheat:0,iron:0,gold:0});
 s=act(s,a,t);s=JSON.parse(JSON.stringify(s));const d=derived(s,t);assert.equal(d.royalTitles.selected,'FOUNDER');assert.equal(d.power,old.power);assert.deepEqual(d.modifiers,old.modifiers);assert.equal(derived(act(s,{type:'SET_ROYAL_TITLE',title:'NONE'},t),t).royalTitles.selected,'NONE');assert.throws(()=>act(s,{...a,price:0},t),/INVALID_ACTION_FIELDS/);
});
test('titles read real historical metrics across all progression branches',()=>{
 let s=rich();s.buildings.CASTLE=30;s.activities.counts={build:25,research:20,explore:20,hero:20};s.heritage={QANAT:4,GRANARY:4,FOUNDRY:4,CARAVANSERAI:2};s.academy={AGRICULTURE:5,METALLURGY:5,TREASURY:5,ENGINEERING:5,MEDICINE:5};s.skins=Object.keys(require('../lib/catalog').SKINS).slice(0,4);s.royalChapters=require('../lib/royal').CHAPTERS.map(c=>c.id);s.civic={deliveries:{GRAIN_ROAD:{offer:require('../lib/civic').OFFERS[0],jobId:'test',status:'CLAIMED',completed:10}},enrollments:{}};assert.equal(derived(s,now).royalTitles.unlocked,12);for(const e of derived(s,now).royalTitles.entries){if(e.unlocked)assert.equal(derived(act(s,{type:'SET_ROYAL_TITLE',title:e.id}),now).royalTitles.selected,e.id);else assert.throws(()=>act(s,{type:'SET_ROYAL_TITLE',title:e.id}),/TITLE_LOCKED/);}
});
test('all 24 permanent goals use actual counters and preserve the original seven rewards',()=>{
 const {GOALS}=require('../lib/activities');assert.equal(Object.keys(GOALS).length,24);assert.deepEqual(GOALS.BUILD_3,{counter:'build',target:3,resources:{wheat:1000,iron:750,gold:300},item:'SPEED_BUILD_15M',count:1});
 for(const [id,g] of Object.entries(GOALS)){
  let s=fresh();s.activities.counts[g.counter]=g.target-1;const a={type:'CLAIM_GOAL',goal:id};assert.throws(()=>act(s,a),/GOAL_LOCKED/);
  s.activities.counts[g.counter]=g.target;const b=JSON.stringify(s),p=previewAction(s,a,now);assert.equal(JSON.stringify(s),b);assert.deepEqual(p.balanceDelta,g.resources);assert.equal(p.itemDelta[g.item],g.count);assert(derived(s,now).courtRewards.entries.some(x=>x.id==='goal:'+id));
  s=act(s,a);s=JSON.parse(JSON.stringify(s));assert(s.activities.claimed.includes(id));assert(!derived(s,now).courtRewards.entries.some(x=>x.id==='goal:'+id));assert.throws(()=>act(s,a),/ALREADY_CLAIMED/);
 }
});
test('new permanent tiers preserve old claims and weekly rewards without resets',()=>{
 let s=fresh();s.activities.counts.build=50;s.activities.claimed=['BUILD_3'];s=JSON.parse(JSON.stringify(s));const d=derived(s,now);assert(d.goals.find(g=>g.id==='BUILD_3').claimed);assert(d.goals.find(g=>g.id==='BUILD_15').progress===50);assert(d.courtRewards.entries.some(x=>x.id==='goal:BUILD_50'));assert(!d.courtRewards.entries.some(x=>x.id==='goal:BUILD_3'));assert.equal(d.weekly.goals.length,4);s=act(s,{type:'CLAIM_GOAL',goal:'BUILD_15'});s=act(s,{type:'CLAIM_GOAL',goal:'BUILD_50'});assert(s.activities.claimed.includes('BUILD_3'));
});
test('new collection milestone is credited only after collecting actual produced resources',()=>{
 let s=fresh();const goal='COLLECT_20000';s.activities.counts.collect=19999;s.production.pending.wheat=1;assert.throws(()=>act(s,{type:'CLAIM_GOAL',goal}),/GOAL_LOCKED/);s=act(s,{type:'COLLECT'});assert.equal(s.activities.counts.collect,20000);s=act(s,{type:'CLAIM_GOAL',goal});assert(s.activities.claimed.includes(goal));
});
// v0.5.14: read-only progression and exact tool eligibility shared by UI and reducer.
test('VIP presentation matches authoritative benefits and all 15 thresholds',()=>{
 const {VIP_THRESHOLDS,vipBenefits}=require('../lib/strategy');
 for(let i=0;i<VIP_THRESHOLDS.length;i++){
  let s=fresh();s.vip.points=VIP_THRESHOLDS[i];s.vip.activeUntilMs=now+1000;
  const before=JSON.stringify(s),d=derived(s,now);assert.equal(d.vipStatus.level,i+1);assert.equal(d.vipStatus.threshold,VIP_THRESHOLDS[i]);assert.equal(d.vipStatus.nextThreshold,VIP_THRESHOLDS[i+1]??null);assert.equal(d.vipStatus.remainingPoints,i===14?0:VIP_THRESHOLDS[i+1]-VIP_THRESHOLDS[i]);assert.equal(d.vipStatus.active,true);assert.deepEqual(d.vipStatus.benefits,vipBenefits(i+1));
  const actual=Object.fromEntries(d.modifiers.sources.filter(x=>x.source==='VIP').map(x=>[x.property,x.value]));assert.deepEqual(actual,vipBenefits(i+1));
  const end=derived(s,now+1000);assert.equal(end.vipStatus.active,false);assert(!end.modifiers.sources.some(x=>x.source==='VIP'));assert.equal(JSON.stringify(s),before);
 }
});
test('supply status follows UTC day, no duplicate or missed-day penalty',()=>{let s=fresh();assert(derived(s,now).vipStatus.supplyAvailable);s=act(s,{type:'CLAIM_SUPPLY'});assert.equal(derived(s,now).vipStatus.supplyAvailable,false);assert(derived(s,now+86400000).vipStatus.supplyAvailable);assert.throws(()=>act(s,{type:'CLAIM_SUPPLY'}),/ALREADY_CLAIMED/);});
test('speedup listing matches all queue scopes and effective duration, no mutation',()=>{
 const {ITEMS}=require('../lib/catalog');let s=fresh();for(const k of Object.keys(ITEMS).filter(k=>k.startsWith('SPEED_')))s.inventory[k]=2;
 const kinds=['BUILD','TRAIN','HEAL','PROMOTE','RESEARCH','ACADEMY','HERO','WEAPON','HERITAGE','EXPLORE','ROYAL_JOURNEY','CIVIC_DELIVERY'];
 const base={target:'example',amount:1,startsAtMs:now,endsAtMs:now+1000,ruleset:s.ruleset,cost:{wheat:0,iron:0,gold:0}};
 s.jobs=kinds.map(kind=>({...base,kind,id:kind}));const {speedupOptions}=require('../lib/strategy');const before=JSON.stringify(s),o=speedupOptions(s,now);assert.equal(JSON.stringify(s),before);
 for(const kind of kinds){if(['EXPLORE','ROYAL_JOURNEY','CIVIC_DELIVERY'].includes(kind)){assert(!Object.hasOwn(o,kind));continue;}const expected=Object.keys(ITEMS).filter(k=>k.startsWith('SPEED_')&&(!/^SPEED_(BUILD|TRAIN|HEAL|RESEARCH|PROMOTE)_/.test(k)||k.startsWith('SPEED_'+kind+'_')||(kind==='ACADEMY'&&k.startsWith('SPEED_RESEARCH_'))));assert.deepEqual(o[kind].map(x=>x.item),expected);for(const x of o[kind]){assert.equal(x.count,2);assert.equal(x.effectiveMs,1000);}}
 assert.deepEqual(speedupOptions(s,now+1000),{});
});
test('selected speedup consumes exactly one owned compatible item and finishes once',()=>{let s=rich();s.inventory.SPEED_BUILD_15M=2;s.inventory.SPEED_TRAIN_15M=1;s=act(s,{type:'UPGRADE_BUILDING',building:'CASTLE'});const j=s.jobs[0];const o=derived(s,now).speedupOptions[j.id];assert(o.some(x=>x.item==='SPEED_BUILD_15M'));assert(!o.some(x=>x.item==='SPEED_TRAIN_15M'));assert.equal(o.find(x=>x.item==='SPEED_BUILD_15M').effectiveMs,600000);s=act(s,{type:'SPEEDUP',jobId:j.id,item:'SPEED_BUILD_15M'});assert.equal(s.inventory.SPEED_BUILD_15M,1);assert.equal(s.buildings.CASTLE,2);assert.equal(s.jobs.length,0);assert.throws(()=>act(s,{type:'SPEEDUP',jobId:j.id,item:'SPEED_BUILD_15M'}),/JOB_NOT_FOUND/);});
// v0.5.15: read-only dossiers, exact reducer prices, explicit per-hero gear.
test('hero dossiers preserve state and expose accurate costs, XP and next stats',()=>{
 let s=rich();const d=require('../lib/strategy');const before=JSON.stringify(s);const rows=d.heroDossiers(s);assert.equal(Object.keys(rows).length,10);assert.equal(rows['1'].xpRequired,80);assert(rows['1'].nextStats.health>rows['1'].stats.health);assert.equal(rows['2'].shardsRequired,20);assert(!rows['2'].canRecruit);assert.equal(JSON.stringify(s),before);
 s.heroes['2'].shards=20;assert(d.heroDossiers(s)['2'].canRecruit);s=act(s,{type:'RECRUIT_HERO',hero:2});const h=d.heroDossiers(s)['2'];const q=previewAction(s,{type:'UPGRADE_HERO',hero:2},now);assert.equal(q.balanceDelta.gold,-h.upgrade.gold);assert.equal(q.job.endsAtMs-now,h.upgrade.durationMs);s=act(s,{type:'UPGRADE_HERO',hero:2});assert(!d.heroDossiers(s)['2'].canUpgrade);assert(d.heroDossiers(s)['2'].job);s=settle(s,s.jobs[0].endsAtMs);assert.equal(d.heroDossiers(s)['2'].level,2);
});
test('equipment dossier exposes matching upgrade and refinement requirements',()=>{
 let s=rich();const d=require('../lib/strategy');assert(!d.weaponDossiers(s)['1'].canCraft);s.inventory.FORGE_MATERIAL=1;s.inventory.REFINE_MATERIAL=1;assert(d.weaponDossiers(s)['1'].canCraft);s=act(s,{type:'CRAFT_WEAPON',weapon:1});const w=d.weaponDossiers(s)['1'];const q=previewAction(s,{type:'UPGRADE_WEAPON',weapon:1},now);assert.equal(-q.balanceDelta.iron,w.upgrade.iron);assert.equal(-q.balanceDelta.gold,w.upgrade.gold);assert.equal(q.job.endsAtMs-now,w.upgrade.durationMs);assert(w.canRefine);s=act(s,{type:'REFINE_WEAPON',weapon:1});assert.equal(d.weaponDossiers(s)['1'].refineRequirement,6);assert(!d.weaponDossiers(s)['1'].canRefine);
});
test('direct equipment assignment does not switch active hero or duplicate ownership',()=>{
 let s=rich();const d=require('../lib/strategy');s.heroes['2'].unlocked=true;s.heroes['2'].stars=1;s.weapons['1'].owned=true;s.weapons['2'].owned=true;s=act(s,{type:'EQUIP_HERO',hero:1});s=act(s,{type:'EQUIP_WEAPON',weapon:1});s=act(s,{type:'ASSIGN_WEAPON',hero:2,weapon:2});assert.equal(s.equippedHero,1);assert.equal(s.equippedWeapon,1);assert.equal(d.weaponDossiers(s)['2'].assignedHero,2);s=act(s,{type:'ASSIGN_WEAPON',hero:2,weapon:1});assert.equal(s.equippedWeapon,0);assert.equal(d.weaponDossiers(s)['1'].assignedHero,2);assert.equal(d.weaponDossiers(s)['2'].assignedHero,0);assert.throws(()=>act(s,{type:'ASSIGN_WEAPON',hero:3,weapon:1}),/HERO_REQUIREMENTS/);assert.throws(()=>act(s,{type:'ASSIGN_WEAPON',hero:2,weapon:4}),/WEAPON_REQUIREMENTS/);assert.throws(()=>act(s,{type:'ASSIGN_WEAPON',hero:2,weapon:1,price:0}),/INVALID_ACTION_FIELDS/);s=act(JSON.parse(JSON.stringify(s)),{type:'ASSIGN_WEAPON',hero:2,weapon:0});assert.equal(d.weaponDossiers(s)['1'].assignedHero,0);
});
test('max hero and equipment levels expose no invalid upgrade',()=>{let s=rich();s.heroes['1'].level=100;s.heroes['1'].stars=6;s.heroes['1'].skill=10;s.weapons['1']={owned:true,level:100,refine:10};const d=derived(s,now);assert.equal(d.heroDossiers['1'].upgrade,null);assert.equal(d.heroDossiers['1'].xpRequired,0);assert.equal(d.heroDossiers['1'].shardsRequired,0);assert.equal(d.heroDossiers['1'].skillRequirement,null);assert.equal(d.weaponDossiers['1'].upgrade,null);assert(!d.weaponDossiers['1'].canRefine);});
// v0.5.16: civilian caravan profiles, read-only quotes, snapshot settlement and legacy compatibility.
test('caravan options require both castle and caravanserai; no client supplied price or cargo',()=>{
 const w=require('../lib/world');let s=rich();s.home={realm:w.REALM,x:500,y:500};const node=w.nodes(15,15)[1],a={type:'EXPLORE_CARAVAN',nodeId:node.id,mode:'MERCHANT'};
 assert.deepEqual(derived(s,now).caravans.map(x=>x.unlocked),[true,false,false]);assert.throws(()=>act(s,a),/CARAVAN_REQUIREMENTS/);
 s.buildings.CASTLE=7;assert.throws(()=>act(s,a),/CARAVAN_REQUIREMENTS/);s.heritage={CARAVANSERAI:1};assert.deepEqual(derived(s,now).caravans.map(x=>x.unlocked),[true,true,false]);
 assert.throws(()=>act(s,{...a,amount:999}),/INVALID_ACTION_FIELDS/);assert.throws(()=>act(s,{...a,mode:'UNKNOWN'}),/INVALID_CARAVAN/);assert.throws(()=>act(s,{...a,nodeId:'31_31_1'}),/NODE_UNAVAILABLE/);
 const before=JSON.stringify(s),site=w.resourceSite(s.home,node,7,1),p=previewAction(s,a,now);const q=site.caravans.find(x=>x.mode==='MERCHANT');assert.equal(JSON.stringify(s),before);assert.equal(p.balanceDelta.wheat,-80);assert.equal(p.balanceDelta.iron,-20);assert.equal(p.expedition.amount,1200);assert.equal(p.job.endsAtMs-now,q.roundTripMs);assert.equal(p.expedition.gatherEndsAtMs-p.expedition.arrivesAtMs,240000);
});
test('merchant cargo is granted at return, once only; cancellation refunds supplies without cargo',()=>{
 const w=require('../lib/world');let s=rich();s.home={realm:w.REALM,x:500,y:500};s.buildings.CASTLE=7;s.heritage={CARAVANSERAI:1};const node=w.nodes(15,15)[1],a={type:'EXPLORE_CARAVAN',nodeId:node.id,mode:'MERCHANT'};
 let n=act(s,a);assert.equal(n.resources.wheat,s.resources.wheat-80);assert.equal(n.resources.iron,s.resources.iron-20);assert.throws(()=>act(n,a),/EXPEDITION_ACTIVE/);
 const end=n.expedition.endsAtMs;assert.equal(settle(n,end-1).resources.iron,n.resources.iron);
 let stop=act(n,{type:'CANCEL_EXPEDITION'},now+1);assert.deepEqual(stop.resources,s.resources);assert.equal(stop.expeditionHistory[0].status,'CANCELLED');assert.equal(settle(stop,end+1).resources.iron,s.resources.iron);assert.throws(()=>act(stop,{type:'CANCEL_EXPEDITION'},now+2),/EXPEDITION_NOT_FOUND/);
 n=settle(JSON.parse(JSON.stringify(n)),end);assert.equal(n.resources.iron,s.resources.iron-20+1200);assert.equal(n.lastExpedition.amount,1200);assert.equal(n.activities.counts.explore,1);assert.equal(settle(n,end+1000).resources.iron,n.resources.iron);assert.equal(n.expeditionHistory.length,1);assert.equal(n.expeditionHistory[0].mode,'MERCHANT');
});
test('old expedition snapshots remain valid and royal mode uses frozen cargo and time',()=>{
 const w=require('../lib/world');let s=rich();s.home={realm:w.REALM,x:500,y:500};const node=w.nodes(15,15)[2];const old=act(s,{type:'EXPLORE',nodeId:node.id});delete old.expedition.mode;delete old.expedition.gatherEndsAtMs;const end=old.expedition.endsAtMs;assert.equal(end-now,w.expeditionQuote(s.home,node.id).roundTripMs);assert.equal(settle(old,end).resources.gold,s.resources.gold+100);
 s.buildings.CASTLE=15;s.heritage={CARAVANSERAI:3};const a={type:'EXPLORE_CARAVAN',nodeId:node.id,mode:'ROYAL'};let r=act(s,a);assert.equal(r.expedition.amount,1200);assert.equal(r.expedition.gatherEndsAtMs-r.expedition.arrivesAtMs,720000);const deadline=r.expedition.endsAtMs;r.heritage.CARAVANSERAI=4;assert.equal(settle(r,deadline).resources.gold,s.resources.gold+1200);assert.throws(()=>act({...s,resources:{wheat:0,iron:0,gold:0}},a),/INSUFFICIENT_RESOURCES/);
});
console.log(`${count} total deep strategy suites passed.`);
// v0.5.23 fleet: only distinct nodes, explicit cancellation, independent frozen jobs.
{
 const w=require('../lib/world');const setup=()=>{let s=rich();s.home={realm:w.REALM,x:500,y:500};s.buildings.CASTLE=22;s.heritage={CARAVANSERAI:4};return s};const nodes=w.nodes(15,15);const launch=(s,i,mode='MERCHANT',t=now)=>act(s,{type:'EXPLORE_CARAVAN',nodeId:nodes[i].id,mode},t);
 test('caravan fleet capacity follows both unlock prerequisites',()=>{let s=setup();for(const [c,i,n] of [[1,0,1],[12,1,1],[11,2,1],[12,2,2],[22,3,2],[21,4,2],[22,4,3]]){s.buildings.CASTLE=c;s.heritage.CARAVANSERAI=i;assert.equal(w.caravanCapacity(s),n);assert.equal(derived(s,now).caravanFleet.capacity,n);}});
 test('fleet launches three distinct sites, rejects duplicates and capacity overflow',()=>{let s=setup();s=launch(s,0);const p=previewAction(s,{type:'EXPLORE_CARAVAN',nodeId:nodes[1].id,mode:'MERCHANT'},now);assert.equal(p.expedition.nodeId,nodes[1].id);assert.equal(p.projected.caravanFleet.active,2);assert.throws(()=>launch(s,0),/EXPEDITION_SITE_BUSY/);s=launch(s,1);s=launch(s,2,'ROYAL');assert.equal(w.activeExpeditions(s).length,3);assert.equal(s.jobs.filter(j=>j.kind==='EXPLORE').length,3);assert.throws(()=>act(s,{type:'EXPLORE',nodeId:w.nodes(16,15)[0].id}),/EXPEDITION_ACTIVE/);assert.throws(()=>act(s,{type:'CANCEL_EXPEDITION'}),/EXPEDITION_ID_REQUIRED/);});
 test('targeted cancellation refunds only selected cost and preserves other trips',()=>{let s=setup();s=launch(s,0);s=launch(s,1,'ROYAL');s=launch(s,2);const fleet=w.activeExpeditions(s);const id=fleet[1].id;const old=JSON.stringify(s);let cancelled=act(s,{type:'CANCEL_EXPEDITION',jobId:id},now+1);assert.equal(JSON.stringify(s),old);assert.deepEqual(w.activeExpeditions(cancelled).map(e=>e.id),[fleet[0].id,fleet[2].id]);assert.equal(cancelled.resources.wheat,s.resources.wheat+240);assert.equal(cancelled.resources.iron,s.resources.iron+60);assert.throws(()=>act(cancelled,{type:'CANCEL_EXPEDITION',jobId:id},now+1),/EXPEDITION_NOT_FOUND/);cancelled=act(cancelled,{type:'CANCEL_EXPEDITION',jobId:fleet[0].id},now+1);assert.equal(cancelled.expedition.id,fleet[2].id);assert(!cancelled.extraExpeditions);});
 test('serialized fleet settles in deadline order and pays each cargo exactly once',()=>{let s=setup();s=launch(s,0,'ROYAL');s=launch(s,1,'MERCHANT');s=launch(s,2,'SMALL');const trips=w.activeExpeditions(s),balances={...s.resources};let restored=JSON.parse(JSON.stringify(s));for(const e of [...trips].sort((a,b)=>a.endsAtMs-b.endsAtMs)){restored=settle(restored,e.endsAtMs);balances[e.resource]+=e.amount;assert.equal(restored.resources[e.resource],balances[e.resource]);assert(!w.activeExpeditions(restored).some(t=>t.id===e.id));}assert.deepEqual(restored.resources,balances);assert.equal(restored.activities.counts.explore,3);assert.equal(restored.expeditionHistory.length,3);assert.equal(w.activeExpeditions(restored).length,0);assert.deepEqual(settle(restored,Math.max(...trips.map(e=>e.endsAtMs))+1).resources,balances);});
 test('legacy single trip can be joined by new trip and returns without altered deadline',()=>{let s=setup();s=launch(s,0,'SMALL');delete s.expedition.mode;delete s.expedition.gatherEndsAtMs;const old={...s.expedition};s=launch(s,1,'ROYAL');assert.deepEqual(s.expedition,old);const n=settle(s,old.endsAtMs);assert.equal(n.expedition.nodeId,nodes[1].id);assert.equal(n.expeditionHistory[0].id,old.id);assert.equal(n.expeditionHistory[0].amount,old.amount);});
}
console.log(`${count} total deep strategy suites passed (fleet included).`);
