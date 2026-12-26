(function(g){'use strict';
if(!g.structuredClone)g.structuredClone=x=>JSON.parse(JSON.stringify(x));
if(!Object.fromEntries)Object.fromEntries=xs=>{const o={};for(const [k,v] of xs)o[k]=v;return o;};
const mods={"./defenseReadiness":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defenseReadiness = defenseReadiness;
const cityMarch_1 = require("./cityMarch");
const rallies_1 = require("./rallies");
const garrison_1 = require("./garrison");
const reinforcements_1 = require("./reinforcements");
const warProperties_1 = require("./warProperties");
const count = (units) => Object.values(units).reduce((n, v) => n + v, 0);
function defenseReadiness(s, now) {
    const city = (0, cityMarch_1.cityDuties)(s).find(t => t.role === 'DEFENDER' && t.returnAtMs === null);
    const rally = s.rallyDuty?.role === 'DEFENDER' ? s.rallyDuty : undefined;
    const duty = city ?? rally;
    const cutoff = duty?.arriveAtMs ?? null;
    const kind = city ? 'CITY' : rally ? 'RALLY' : null;
    if ((city && rally) || (duty && cutoff === null))
        throw Error('DEFENSE_VIEW_INTEGRITY');
    const guard = duty ?? (0, garrison_1.defenseSelection)(s);
    const terms = duty ? null : (0, warProperties_1.corpsTerms)(s, guard.slot, now, guard.units, guard.hero);
    const mode = duty ? 'COMMITTED' : s.standingGarrison ? 'STANDING' : guard.slot > 0 ? 'PRESET' : 'WALLS';
    const cityScore = terms?.defenseScore ?? (city?.score ?? null);
    const rallyScore = terms ? Math.floor(terms.defenseScore * rallies_1.RALLY_RULES.defensePercent / 100) : (rally?.score ?? null);
    const reserves = (0, reinforcements_1.supportLinks)(s).map(link => {
        const at = cutoff ?? now;
        const eligible = (0, reinforcements_1.supportEligibleAt)(link, at) && (link.kind === 'STANDING' || duty !== undefined && link.kind === kind && link.battleId === duty.id);
        const status = link.kind === 'STANDING' && link.stationUntilMs <= now ? 'EXPIRY_DUE' : link.arriveAtMs > now ? 'TRAVELING' : 'ARRIVED';
        const cutoffStatus = cutoff === null ? 'NO_BATTLE' : link.kind !== 'STANDING' && (link.kind !== kind || link.battleId !== duty.id) ? 'OTHER_BATTLE' : link.kind === 'STANDING' && link.stationUntilMs <= cutoff ? 'EXPIRES' : link.arriveAtMs > cutoff ? 'LATE' : 'ELIGIBLE';
        // No identity, target token, enemy strength, route, or unsupported prediction.
        return { id: link.id, kind: link.kind, count: link.count, score: link.score, arriveAtMs: link.arriveAtMs, stationUntilMs: link.stationUntilMs ?? null, status, cutoffStatus, eligible };
    }).sort((a, b) => a.arriveAtMs - b.arriveAtMs || a.id.localeCompare(b.id));
    const eligible = reserves.filter(r => r.eligible);
    const supportScore = eligible.reduce((n, r) => n + r.score, 0);
    const supportUnits = eligible.reduce((n, r) => n + r.count, 0);
    const base = duty?.score ?? null;
    const future = [cutoff, s.shieldUntilMs, ...reserves.flatMap(r => [r.arriveAtMs, r.stationUntilMs])].filter((v) => v !== null && v > now);
    return { schema: 1, playerRevision: s.revision, observedAtMs: now, realm: s.home?.realm ?? null, mode, configuredSlot: s.cityGarrison ?? 1, slot: guard.slot, hero: guard.hero, ownUnits: count(guard.units),
        cityScore, rallyScore, breakdown: duty?.breakdown ?? (terms ? (0, warProperties_1.scoreBreakdown)(terms, 'CITY_DEFENSE') : null),
        shieldUntilMs: s.shieldUntilMs > now ? s.shieldUntilMs : null,
        threat: duty ? { kind, cutoffMs: cutoff, settlementDue: now >= cutoff, frozenBaseScore: base, eligibleAlliedScore: supportScore, eligibleAlliedUnits: supportUnits, combinedUnadjustedScore: base + supportScore } : null,
        reserves, stationedAlliedUnits: reserves.filter(r => r.status === 'ARRIVED' && (r.kind !== 'STANDING' || r.stationUntilMs > now)).reduce((n, r) => n + r.count, 0),
        nextAtMs: future.length ? Math.min(...future) : null };
}

},
"./cityOperations":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cityOperations = cityOperations;
const world_1 = require("./world");
const point = (p) => ({ x: p.x, y: p.y });
const fail = () => { throw Error('CITY_OPERATION_VIEW_INTEGRITY'); };
const linkedKinds = { FRONTIER: 'FRONTIER', TRIAL: 'BANNER_TRIAL', JOURNEY: 'ROYAL_JOURNEY' };
function cityOperations(s, now, command) {
    if (command.observedAtMs !== now)
        return fail();
    const rows = [], consumed = new Set(), jobs = new Map(s.jobs.map(j => [j.id, j]));
    function link(id, kind) {
        const job = id === null ? undefined : jobs.get(id);
        if (!job || job.kind !== kind || consumed.has(job.id))
            return fail();
        consumed.add(job.id);
        return job;
    }
    for (const d of command.duties) {
        const linked = linkedKinds[d.kind], job = linked ? link(d.id, linked) : null;
        rows.push({ key: JSON.stringify(['ARMY', d.kind, d.id, d.slot, d.role]), group: 'ARMY', kind: d.kind, id: d.id, jobId: job?.id ?? null, subject: job?.target ?? null,
            phase: d.phase, nextAtMs: d.deadlineMs, finishAtMs: job?.endsAtMs ?? (d.phase === 'RETURNING' ? d.deadlineMs : null),
            target: d.target ? point(d.target) : null, slot: d.slot, unitCount: d.unitCount, defender: d.role === 'DEFENDER', region: d.region });
    }
    for (const e of (0, world_1.activeExpeditions)(s)) {
        const job = link(e.id, 'EXPLORE'), gather = e.gatherEndsAtMs ?? e.arrivesAtMs + 60000;
        const phase = now >= e.endsAtMs ? 'AWAITING' : now >= gather ? 'RETURNING' : now >= e.arrivesAtMs ? 'GATHERING' : 'OUTBOUND';
        const next = phase === 'OUTBOUND' ? e.arrivesAtMs : phase === 'GATHERING' ? gather : e.endsAtMs;
        rows.push({ key: JSON.stringify(['CARAVAN', e.id]), group: 'CARAVAN', kind: e.mode ?? 'SMALL', id: e.id, jobId: job.id, subject: e.resource, phase,
            nextAtMs: next, finishAtMs: job.endsAtMs, target: { x: e.x, y: e.y }, slot: null, unitCount: null, defender: false, region: null });
    }
    for (const j of s.jobs)
        if (!consumed.has(j.id)) {
            if (['FRONTIER', 'ROYAL_JOURNEY', 'BANNER_TRIAL', 'EXPLORE'].includes(j.kind))
                return fail();
            consumed.add(j.id);
            rows.push({ key: JSON.stringify(['WORK', j.id]), group: 'WORK', kind: j.kind, id: j.id, jobId: j.id, subject: j.target, phase: now >= j.endsAtMs ? 'AWAITING' : 'RUNNING',
                nextAtMs: j.endsAtMs, finishAtMs: j.endsAtMs, target: null, slot: null, unitCount: null, defender: false, region: null });
        }
    for (const [kind, end] of [['VIP', s.vip.activeUntilMs], ['SHIELD', s.shieldUntilMs]])
        if (end > now) {
            rows.push({ key: JSON.stringify(['PROTECTION', kind]), group: 'PROTECTION', kind, id: null, jobId: null, subject: null, phase: 'ACTIVE',
                nextAtMs: end, finishAtMs: end, target: null, slot: null, unitCount: null, defender: false, region: null });
        }
    if (consumed.size !== jobs.size || new Set(rows.map(r => r.key)).size !== rows.length)
        return fail();
    if (rows.some(r => r.nextAtMs !== null && (!Number.isSafeInteger(r.nextAtMs) || r.nextAtMs < 0) || r.finishAtMs !== null && (!Number.isSafeInteger(r.finishAtMs) || r.finishAtMs < 0)))
        return fail();
    const timed = rows.filter(r => r.nextAtMs !== null);
    return { schema: 1, observedAtMs: now, playerRevision: s.revision, realm: s.home?.realm ?? null, home: s.home ? point(s.home) : null,
        counts: { jobs: s.jobs.length, army: command.duties.length, caravans: rows.filter(r => r.group === 'CARAVAN').length, protection: rows.filter(r => r.group === 'PROTECTION').length,
            incoming: command.duties.filter(d => d.role === 'DEFENDER').length, away: command.away, stationed: command.stationed },
        nextAtMs: timed.length ? Math.min(...timed.map(r => r.nextAtMs)) : null,
        rows: rows.sort((a, b) => (a.nextAtMs ?? Number.MAX_SAFE_INTEGER) - (b.nextAtMs ?? Number.MAX_SAFE_INTEGER) || a.key.localeCompare(b.key)) };
}

},
"./corpsCommand":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.commandReports = commandReports;
exports.corpsCommandView = corpsCommandView;
const formations_1 = require("./formations");
const cityMarch_1 = require("./cityMarch");
const rallies_1 = require("./rallies");
const reinforcements_1 = require("./reinforcements");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const worldFieldMissions_1 = require("./worldFieldMissions");
const militaryReports_1 = require("./militaryReports");
const count = (u) => Object.values(u).reduce((n, v) => n + v, 0);
const point = (p) => ({ x: p.x, y: p.y });
function position(a, b, ppm) {
    const f = Math.max(0, Math.min(1000000, ppm)) / 1000000;
    return { x: Math.round((a.x + (b.x - a.x) * f) * 1000) / 1000, y: Math.round((a.y + (b.y - a.y) * f) * 1000) / 1000 };
}
const fraction = (now, start, end) => Math.floor(Math.max(0, Math.min(1, (now - start) / Math.max(1, end - start))) * 1000000);
function phase(now, deadline, p) { return now >= deadline ? 'AWAITING' : p; }
function entry(base, wounded = {}) {
    const units = { ...base.units }, unitCount = count(units), pendingWounded = count(wounded);
    if (!Number.isSafeInteger(unitCount) || !Number.isSafeInteger(pendingWounded) || pendingWounded < 0 || pendingWounded > unitCount ||
        Object.entries(units).some(([k, n]) => !Number.isSafeInteger(n) || n <= 0 || !(/^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/).test(k)) ||
        Object.entries(wounded).some(([k, n]) => !Number.isSafeInteger(n) || n < 0 || n > (units[k] ?? 0)))
        throw Error('MILITARY_LEDGER_INTEGRITY');
    if (base.slot === 0 && (base.role !== 'DEFENDER' || base.hero !== 0 || unitCount !== 0) || base.slot !== 0 && (!Number.isInteger(base.slot) || base.slot < 1 || base.slot > 3 || base.hero < 1 || unitCount < 1))
        throw Error('MILITARY_LEDGER_INTEGRITY');
    return { ...base, units, unitCount, pendingWounded };
}
function commandReports(s) {
    return (0, militaryReports_1.militaryReportRows)(s).slice(0, 24);
}
function corpsCommandView(s, now) {
    const duties = [];
    for (const m of (0, cityMarch_1.marchView)(s, now).activeMarches) {
        const defender = m.role === 'DEFENDER', deadline = m.returnAtMs ?? m.arriveAtMs;
        duties.push(entry({ id: m.id, kind: 'CITY', role: defender ? 'DEFENDER' : 'OWN', slot: m.slot, hero: m.hero, units: m.units,
            startedAtMs: m.departAtMs, deadlineMs: deadline, phase: phase(now, deadline, defender ? 'DEFENDING' : m.returnAtMs !== null ? 'RETURNING' : 'OUTBOUND'),
            target: point(m.to), position: defender ? point(m.to) : position(m.from, m.to, m.movement.progressPpm), region: null }, m.wounded));
    }
    const r = (0, rallies_1.rallyPersonalView)(s, now).active;
    if (r) {
        const defender = r.role === 'DEFENDER', deadline = r.returnAtMs ?? r.arriveAtMs, move = r.movement;
        duties.push(entry({ id: r.id, kind: 'RALLY', role: defender ? 'DEFENDER' : 'OWN', slot: r.slot, hero: r.hero, units: r.units, startedAtMs: r.joinedAtMs,
            deadlineMs: deadline, phase: deadline === null ? 'ASSEMBLY' : phase(now, deadline, defender ? 'DEFENDING' : r.returnAtMs !== null ? 'RETURNING' : 'OUTBOUND'),
            target: point(r.target), position: defender ? point(r.target) : move ? position(r.home, r.target, move.progressPpm) : point(r.home), region: null }, r.wounded));
    }
    const support = (0, reinforcements_1.supportView)(s, now).active;
    if (support) {
        const returning = support.returnAtMs !== null, arrived = now >= support.arriveAtMs;
        const deadline = returning ? support.returnAtMs : arrived ? support.stationUntilMs ?? null : support.arriveAtMs;
        duties.push(entry({ id: support.id, kind: 'SUPPORT', role: 'OWN', slot: support.slot, hero: support.hero, units: support.units,
            startedAtMs: support.departAtMs, deadlineMs: deadline, phase: deadline !== null && now >= deadline ? 'AWAITING' : returning ? 'RETURNING' : arrived ? 'STATIONED' : 'OUTBOUND',
            target: point(support.to), position: position(support.from, support.to, support.movement.progressPpm), region: null }, support.wounded));
    }
    const g = s.standingGarrison;
    if (g)
        duties.push(entry({ id: null, kind: 'GARRISON', role: 'OWN', slot: g.slot, hero: g.hero, units: g.units, startedAtMs: g.assignedAtMs,
            deadlineMs: null, phase: 'STATIONED', target: s.home ? point(s.home) : null, position: s.home ? point(s.home) : null, region: null }));
    for (const f of (0, worldFieldMissions_1.fieldMissionView)(s)) {
        const source = f.kind === 'FRONTIER' ? s.frontier.active : f.kind === 'WILDLIFE' ? s.wildlife.active : f.kind === 'PALACE' ? s.palaceDuty : s.landDuty;
        const p = (0, worldFieldMissions_1.fieldMissionPhase)(f, now);
        const motion = f.motion, advance = (anchor, end, done) => now <= anchor ? done : now >= end ? 1000000 : done + Math.floor((1000000 - done) * (now - anchor) / (end - anchor));
        const turn = f.workEndsAtMs < f.arrivesAtMs ? position(f.from, f.target, motion?.turnPpm ?? fraction(f.workEndsAtMs, f.startsAtMs, f.arrivesAtMs)) : f.target;
        const actual = p === 'OUTBOUND' ? position(f.from, f.target, motion ? advance(motion.outboundAnchorMs, f.arrivesAtMs, motion.outboundProgressPpm) : fraction(now, f.startsAtMs, f.arrivesAtMs)) :
            p === 'RETURNING' ? position(turn, f.from, motion ? advance(motion.returnAnchorMs, f.returnAtMs, motion.returnProgressPpm) : fraction(now, f.workEndsAtMs, f.returnAtMs)) : p === 'EXPIRED' && f.returnAtMs !== null ? point(f.from) : point(f.target);
        const deadline = p === 'OUTBOUND' ? f.arrivesAtMs : p === 'WORKING' || p === 'RESERVED' ? f.workEndsAtMs : p === 'RETURNING' ? f.returnAtMs : f.visibleUntilMs;
        duties.push(entry({ id: f.id, kind: f.kind, role: 'OWN', slot: f.slot, hero: source.hero, units: source.units, startedAtMs: f.startsAtMs,
            phase: p === 'EXPIRED' ? 'AWAITING' : p, deadlineMs: deadline, target: point(f.target), position: actual, region: f.kind === 'FRONTIER' ? s.frontier.active.region : null }));
    }
    for (const j of (0, adventures_1.adventureState)(s).active)
        duties.push(entry({ id: j.id, kind: 'JOURNEY', role: 'OWN', slot: j.slot, hero: j.hero, units: j.units,
            startedAtMs: j.startsAtMs, deadlineMs: j.endsAtMs, phase: phase(now, j.endsAtMs, 'WORKING'), target: null, position: null, region: null }));
    const trial = (0, trials_1.trials)(s).active;
    if (trial)
        duties.push(entry({ id: trial.id, kind: 'TRIAL', role: 'OWN', slot: trial.slot, hero: trial.hero, units: trial.units, startedAtMs: trial.startsAtMs,
            deadlineMs: trial.endsAtMs, phase: phase(now, trial.endsAtMs, 'WORKING'), target: null, position: null, region: null }));
    const active = duties.filter(d => d.slot !== 0), slots = new Set(), heroes = new Set();
    for (const d of active) {
        if (slots.has(d.slot) || heroes.has(d.hero))
            throw Error('MILITARY_LEDGER_INTEGRITY');
        slots.add(d.slot);
        heroes.add(d.hero);
    }
    const slotsView = [1, 2, 3].map(slot => {
        const template = (0, formations_1.getFormation)(s, slot), own = active.find(d => d.slot === slot), heroDuty = active.find(d => d.hero === template.hero);
        return { slot, editLocked: !!own, kind: own?.kind ?? null, heroCommittedSlot: heroDuty?.slot ?? null };
    });
    const away = duties.filter(d => d.kind !== 'GARRISON').reduce((n, d) => n + d.unitCount, 0), stationed = duties.filter(d => d.kind === 'GARRISON').reduce((n, d) => n + d.unitCount, 0);
    return { schema: 1, observedAtMs: now, duties: duties.sort((a, b) => a.slot - b.slot || a.kind.localeCompare(b.kind)), slots: slotsView, away, stationed, reports: commandReports(s) };
}

},
"./militaryReports":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.militaryReportRef = militaryReportRef;
exports.militaryReportRows = militaryReportRows;
const frontier_1 = require("./frontier");
const trials_1 = require("./trials");
const adventures_1 = require("./adventures");
function militaryReportRef(kind, id, atMs, role = 'OWN') {
    return JSON.stringify(['military-report-v1', kind, id, atMs, role]);
}
const point = (p) => ({ x: p.x, y: p.y });
const resources = (r, loss = false) => ({ wheat: loss ? -r.wheat || 0 : r.wheat, iron: loss ? -r.iron || 0 : r.iron, gold: loss ? -r.gold || 0 : r.gold });
function aggregate(m) {
    // Intentionally exclude attackers/defenders arrays and profiles from this correspondence surface.
    return m ? { attackRaw: m.attackRaw, defenseRaw: m.defenseRaw, attackDelta: m.attackDelta, defenseDelta: m.defenseDelta, attackEffective: m.attackEffective, defenseEffective: m.defenseEffective, attackerWon: m.attackerWon } : null;
}
function breakdown(b) {
    if (!b)
        return null;
    return { mode: b.mode, doctrine: b.doctrine, base: b.base, doctrineBonus: b.doctrineBonus, walls: b.walls, fortificationLevel: b.fortificationLevel,
        fortificationBonus: b.fortificationBonus, scalePercent: b.scalePercent, score: b.score,
        ...(b.fortificationCondition === undefined ? {} : { fortificationCondition: b.fortificationCondition }) };
}
function wear(w) {
    return w ? { snapshotCondition: w.snapshotCondition, damage: w.damage, before: w.before, after: w.after } : null;
}
function combat(r, loss = false) {
    return { resourceDelta: r.loot ? resources(r.loot.resources, loss) : null, cargoCapacity: r.loot?.capacity ?? null,
        breakdown: breakdown(r.breakdown), fortWear: wear(r.fortWear), match: aggregate(r.match), ...(r.troopReceipt ? { troopReceipt: structuredClone(r.troopReceipt) } : {}) };
}
function report(id, kind, atMs, status, opts = {}) {
    const role = opts.role ?? 'OWN';
    return { ref: militaryReportRef(kind, id, atMs, role), id, kind, atMs, status, role, realm: null, from: null, target: null,
        unitCount: null, wounded: null, region: null, detail: null, ownScore: null, opponentScore: null, groupScore: null, resourceDelta: null, overflow: null, cargoCapacity: null,
        breakdown: null, fortWear: null, match: null, ...opts };
}
/** The complete bounded canonical source history; consumers retain their own limits. */
function militaryReportRows(s) {
    const rows = [
        ...(s.cityReports ?? []).map(r => report(r.id, 'CITY', r.atMs, r.outcome, { role: r.role === 'DEFENDER' ? 'DEFENDER' : 'OWN', realm: r.realm, from: point(r.from),
            target: point(r.to), unitCount: r.units, wounded: r.wounded, ownScore: r.ownScore, opponentScore: r.otherScore, ...combat(r, r.role === 'DEFENDER') })),
        ...(s.rallyReports ?? []).map(r => report(r.id, 'RALLY', r.atMs, r.outcome, { role: r.role === 'DEFENDER' ? 'DEFENDER' : 'OWN', realm: r.realm,
            target: point(r.target), unitCount: r.units, wounded: r.wounded, ownScore: r.ownScore, groupScore: r.groupScore, opponentScore: r.opponentScore, ...combat(r, r.role === 'DEFENDER') })),
        ...(s.supportReports ?? []).map(r => report(r.id, 'SUPPORT', r.atMs, r.outcome, { realm: r.realm, target: point(r.to), unitCount: r.count, wounded: r.wounded,
            detail: r.kind, ownScore: r.score, ...combat(r) })),
        ...(s.wildlife?.history ?? []).map(r => report(r.id, 'WILDLIFE', r.atMs, r.status, { realm: r.realm, target: point(r), detail: String(r.level),
            resourceDelta: r.reward ? resources(r.reward) : null, overflow: r.overflow ? resources(r.overflow) : null,
            ...(r.journey ? { from: point(r.journey.from), unitCount: r.journey.unitCount, wounded: 0, ownScore: r.journey.score, wildJourney: structuredClone(r.journey) } : {}) })),
        ...(0, frontier_1.frontier)(s).history.map(r => report(r.id, 'FRONTIER', r.atMs, r.status, { wounded: r.wounded, region: r.region, detail: String(r.tier), ownScore: r.score })),
        ...(0, trials_1.trials)(s).history.map(r => report(r.id, 'TRIAL', r.atMs, r.status, { wounded: r.wounded, detail: r.stage, ownScore: r.score })),
        ...(0, adventures_1.adventureState)(s).mail.map(r => report(r.id, 'JOURNEY', r.atMs, r.claimed ? 'CLAIMED' : 'UNCLAIMED', { detail: r.site, ownScore: r.score }))
    ];
    const seen = new Set();
    return rows.sort((a, b) => b.atMs - a.atMs || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id)).filter(r => { if (seen.has(r.ref))
        return false; seen.add(r.ref); return true; });
}

},
"./worldFieldMissions":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fieldMissionPhase = fieldMissionPhase;
exports.fieldMissionView = fieldMissionView;
// Private presentation of the requesting player's existing duties. No new reservations,
// settlement, movement authority, storage, or publication to other players.
const palaceSiege_1 = require("./palaceSiege");
const wildlife_1 = require("./wildlife");
const wildlifeMap_1 = require("./wildlifeMap");
const kinds = new Set(['INFANTRY', 'CAVALRY', 'ARCHER', 'SIEGE']);
function composition(units) {
    const ranks = { INFANTRY: 0, CAVALRY: 0, ARCHER: 0, SIEGE: 0 };
    let unitCount = 0;
    const types = new Set();
    for (const [key, count] of Object.entries(units)) {
        const type = key.split(':')[0];
        if (!kinds.has(type) || !Number.isSafeInteger(count) || count < 0)
            throw new Error('Invalid field mission units');
        if (count > 0) {
            types.add(type);
            unitCount += count;
            ranks[type] += count;
        }
    }
    if (!Number.isSafeInteger(unitCount) || unitCount <= 0)
        throw new Error('Invalid field mission count');
    return { unitCount, ranks, troopKind: (types.size === 1 ? [...types][0] : 'MIXED') };
}
function fieldMissionPhase(m, now) {
    if (now >= m.visibleUntilMs)
        return 'EXPIRED';
    if (m.kind === 'CONTEST')
        return 'RESERVED';
    if (now < Math.min(m.arrivesAtMs ?? m.workEndsAtMs, m.workEndsAtMs))
        return 'OUTBOUND';
    if (now < m.workEndsAtMs)
        return 'WORKING';
    return m.returnAtMs !== null ? 'RETURNING' : 'AWAITING';
}
function fieldMissionView(s) {
    const home = s.home;
    if (!home)
        return [];
    const from = { x: home.x, y: home.y }, rows = [];
    const f = s.frontier?.active;
    if (f)
        rows.push({ id: f.id, kind: 'FRONTIER', from, target: { x: f.x, y: f.y }, slot: f.slot, ...composition(f.units),
            startsAtMs: f.startsAtMs, arrivesAtMs: f.arrivesAtMs, workEndsAtMs: f.workEndsAtMs, returnAtMs: f.endsAtMs, visibleUntilMs: f.endsAtMs });
    const w = s.wildlife?.active;
    if (w && w.realm === home.realm) {
        const tier = wildlifeMap_1.WILD_LEVELS[w.level - 1];
        if (!tier)
            throw Error("Invalid wildlife tier");
        const time = w.autoVersion === 2 ? (0, wildlife_1.wildTimeline)(w, home) : { arrival: w.readyAtMs - tier.workMs, workEnd: w.readyAtMs, returnAt: null };
        // V2 retains the formation for a real return leg; legacy tasks retain their original deadline.
        const motion = w.autoVersion === 2 ? (0, wildlife_1.wildMotion)(w, home) : undefined;
        rows.push({ id: w.id, kind: 'WILDLIFE', from, target: { x: w.x, y: w.y }, slot: w.slot, ...composition(w.units),
            startsAtMs: w.startedAtMs, arrivesAtMs: time.arrival, workEndsAtMs: time.workEnd, returnAtMs: time.returnAt,
            visibleUntilMs: (0, wildlife_1.automaticWild)(w.autoVersion) ? w.readyAtMs : w.expiresAtMs, ...(motion ? { motion } : {}) });
    }
    const p = s.palaceDuty;
    if (p && p.realm === home.realm)
        rows.push({ id: p.id, kind: 'PALACE', from, target: palaceSiege_1.SIEGE_POINT, slot: p.slot, ...composition(p.units), startsAtMs: p.startedAtMs, arrivesAtMs: p.arrivesAtMs, workEndsAtMs: p.recallAtMs ?? p.endsAtMs, returnAtMs: p.returnAtMs, visibleUntilMs: p.returnAtMs, ...(p.baseTravelMs !== undefined || p.recallAtMs !== undefined ? { motion: (0, palaceSiege_1.siegeMotion)(p) } : {}) });
    const l = s.landDuty;
    if (l && l.realm === home.realm)
        rows.push({ id: l.id, kind: 'CONTEST', from, target: { x: l.x, y: l.y }, slot: l.slot, ...composition(l.units),
            startsAtMs: l.startedAtMs, arrivesAtMs: null, workEndsAtMs: l.endsAtMs, returnAtMs: null, visibleUntilMs: l.endsAtMs });
    return rows;
}

},
"./caravanPlan":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.caravanChildId = exports.CARAVAN_SITE_PER_RESOURCE = exports.CARAVAN_PLAN_LIMIT = void 0;
exports.validCaravanPlan = validCaravanPlan;
exports.caravanPlanView = caravanPlanView;
exports.caravanPlanPreview = caravanPlanPreview;
const world_1 = require("./world");
const logistics_1 = require("./logistics");
exports.CARAVAN_PLAN_LIMIT = 3;
exports.CARAVAN_SITE_PER_RESOURCE = 4;
const KEYS = ['wheat', 'iron', 'gold'];
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function validCaravanPlan(raw) {
    return Array.isArray(raw) && raw.length >= 1 && raw.length <= exports.CARAVAN_PLAN_LIMIT && raw.every(o => map(o) && Object.keys(o).length === 2 && Object.hasOwn(o, 'nodeId') && Object.hasOwn(o, 'mode') &&
        typeof o.nodeId === 'string' && /^\d{1,2}_\d{1,2}_[0-2]$/.test(o.nodeId) && (0, world_1.caravanMode)(o.mode)) && new Set(raw.map(o => o.nodeId)).size === raw.length;
}
// A colon cannot appear in a callable operation ID. Children retain independent deadlines and cancellation.
const caravanChildId = (id, index) => id + ':V' + (index + 1);
exports.caravanChildId = caravanChildId;
function caravanPlanView(s) {
    const fleet = (0, world_1.activeExpeditions)(s), capacity = (0, world_1.caravanCapacity)(s), occupied = new Set(fleet.map(e => e.nodeId));
    const base = { joined: !!s.home, revision: s.revision, capacity, active: fleet.length, free: capacity - fleet.length };
    if (!s.home)
        return { ...base, sites: [] };
    const h = s.home, range = (0, logistics_1.routeRange)((0, logistics_1.homeLevel)(s));
    const min = (v) => Math.max(0, Math.floor((v - range) / world_1.CHUNK_SIZE));
    const max = (v) => Math.min(world_1.CHUNK_COUNT - 1, Math.floor((v + range) / world_1.CHUNK_SIZE));
    const nodes = [];
    for (let cy = min(h.y); cy <= max(h.y); cy++)
        for (let cx = min(h.x); cx <= max(h.x); cx++)
            for (const n of (0, world_1.visibleNodes)(cx, cy))
                if (!occupied.has(n.id) && (0, world_1.distance)(h, n) <= range)
                    nodes.push(n);
    // Bounded, deterministic nearest-first suggestions per resource. All other visible sites remain
    // accessible from the ordinary world map and the same batch reducer.
    nodes.sort((a, b) => (0, world_1.distance)(h, a) - (0, world_1.distance)(h, b) || a.y - b.y || a.x - b.x);
    const sites = KEYS.flatMap(k => nodes.filter(n => n.resource === k).slice(0, exports.CARAVAN_SITE_PER_RESOURCE)).map(n => (0, world_1.playerResourceSite)(s, n));
    return { ...base, sites };
}
function caravanPlanPreview(s, id, orders) {
    const cost = zero(), cargo = zero();
    const trips = orders.map((o, i) => {
        const e = (0, world_1.activeExpeditions)(s).find(e => e.id === (0, exports.caravanChildId)(id, i)), j = s.jobs.find(j => j.id === (0, exports.caravanChildId)(id, i));
        if (!e || !j || e.nodeId !== o.nodeId || e.mode !== o.mode || !(0, world_1.visibleResource)(e.nodeId))
            throw Error('CARAVAN_PLAN_INTEGRITY');
        for (const k of KEYS)
            cost[k] += j.cost[k];
        cargo[e.resource] += e.amount;
        return { ...e, cost: j.cost };
    });
    return { trips, cost, cargo, balanceAfter: { ...s.resources }, latestReturnAtMs: Math.max(...trips.map(t => t.endsAtMs)), fleet: (0, world_1.caravanCapacity)(s), active: (0, world_1.activeExpeditions)(s).length };
}

},
"./cityDevelopment":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.developmentChildId = exports.DEVELOPMENT_GROUPS = void 0;
exports.developmentGroup = developmentGroup;
exports.validDevelopmentPlan = validDevelopmentPlan;
exports.developmentJobs = developmentJobs;
exports.castleRoadmap = castleRoadmap;
const strategy_1 = require("./strategy");
exports.DEVELOPMENT_GROUPS = ['CONSTRUCTION', 'RESEARCH', 'HERITAGE', 'LOGISTICS', 'INFANTRY', 'CAVALRY', 'ARCHER', 'HOSPITAL', 'HERO', 'WEAPON'];
function developmentGroup(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a))
        return null;
    const o = a;
    switch (o.type) {
        case 'UPGRADE_BUILDING':
        case 'UPGRADE_HAZM':
        case 'UPGRADE_FORTIFICATION':
        case 'REPAIR_FORTIFICATION': return 'CONSTRUCTION';
        case 'RESEARCH':
        case 'STUDY_ACADEMY': return 'RESEARCH';
        case 'BUILD_HERITAGE': return 'HERITAGE';
        case 'UPGRADE_LOGISTICS_STATION': return 'LOGISTICS';
        case 'TRAIN':
        case 'PROMOTE': return ['INFANTRY', 'CAVALRY', 'ARCHER'].includes(o.troop) ? o.troop : null;
        case 'HEAL':
        case 'HEAL_GROUP': return 'HOSPITAL';
        case 'UPGRADE_HERO': return 'HERO';
        case 'UPGRADE_WEAPON': return 'WEAPON';
        default: return null;
    }
}
function validDevelopmentPlan(raw) {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > exports.DEVELOPMENT_GROUPS.length)
        return false;
    const groups = raw.map(developmentGroup);
    return groups.every(g => g !== null) && new Set(groups).size === groups.length;
}
const developmentChildId = (id, i) => id + ':D' + i;
exports.developmentChildId = developmentChildId;
function developmentJobs(s, id, orders) {
    return orders.map((_, i) => s.jobs.find(j => j.id === (0, exports.developmentChildId)(id, i))).filter((j) => !!j);
}
const keys = ['wheat', 'iron', 'gold'];
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
// Expands the actual prerequisite graph for the next normal castle level, not
// a hard-coded upgrade list. Planned levels are a disposable graph cursor.
function castleRoadmap(s, researchTerms) {
    const current = s.buildings.CASTLE, target = current < 30 ? current + 1 : null, steps = [], levels = { ...s.buildings };
    let research = s.research.CONSTRUCTION;
    const baseCost = zero();
    let medals = 0, baseWorkMs = 0;
    function append(step) {
        steps.push(step);
        if (step.status === 'REQUIRED') {
            for (const k of keys)
                baseCost[k] += step.cost[k];
            medals += step.medals;
            baseWorkMs += step.baseDurationMs;
        }
    }
    const buildingOrder = new Set();
    function requireBuilding(b, needed) {
        while (levels[b] < needed) {
            const from = levels[b], to = from + 1, tag = b + ':' + to;
            if (buildingOrder.has(tag) || steps.length > 300)
                throw Error('DEVELOPMENT_GRAPH_INTEGRITY');
            buildingOrder.add(tag);
            const req = (0, strategy_1.prerequisites)(b, to);
            for (const [dep, n] of Object.entries(req.buildings))
                requireBuilding(dep, n);
            requireResearch(req.research);
            const running = from === s.buildings[b] ? s.jobs.find(j => j.kind === 'BUILD' && j.target === b) : undefined;
            const q = (0, strategy_1.normalBuildingTerms)(b, from);
            append({ kind: 'BUILD', target: b, from, to, status: running ? 'RUNNING' : 'REQUIRED', endsAtMs: running?.endsAtMs ?? null,
                cost: running ? zero() : q.cost, medals: running ? 0 : req.medals, baseDurationMs: running ? 0 : q.durationMs, action: { type: 'UPGRADE_BUILDING', building: b } });
            levels[b] = to;
            buildingOrder.delete(tag);
        }
    }
    function requireResearch(needed) {
        while (research < needed) {
            const from = research, to = from + 1, tag = 'RESEARCH:' + to;
            if (buildingOrder.has(tag))
                throw Error('DEVELOPMENT_GRAPH_INTEGRITY');
            buildingOrder.add(tag);
            requireBuilding('CASTLE', to);
            const running = from === s.research.CONSTRUCTION ? s.jobs.find(j => j.kind === 'RESEARCH' && j.target === 'CONSTRUCTION') : undefined, q = researchTerms(from);
            append({ kind: 'RESEARCH', target: 'CONSTRUCTION', from, to, status: running ? 'RUNNING' : 'REQUIRED', endsAtMs: running?.endsAtMs ?? null,
                cost: running ? zero() : q.cost, medals: 0, baseDurationMs: running ? 0 : q.durationMs, action: { type: 'RESEARCH', branch: 'CONSTRUCTION' } });
            research = to;
            buildingOrder.delete(tag);
        }
    }
    if (target !== null)
        requireBuilding('CASTLE', target);
    const direct = target === null ? [] : Object.entries((0, strategy_1.prerequisites)('CASTLE', target).buildings).map(([building, required]) => ({ building, required, current: s.buildings[building] }));
    const missing = Object.fromEntries(keys.map(k => [k, Math.max(0, baseCost[k] - s.resources[k])]));
    return { current, target, steps, direct, remainingCost: baseCost, missing, medals, missingMedals: Math.max(0, medals - s.inventory.DEVELOPMENT_MEDAL), baseWorkMs,
        requiredResearch: target === null ? 0 : (0, strategy_1.prerequisites)('CASTLE', target).research, currentResearch: s.research.CONSTRUCTION,
        constructionBusy: !!s.jobs.find(j => ['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR'].includes(j.kind)),
        researchBusy: !!s.jobs.find(j => ['RESEARCH', 'ACADEMY'].includes(j.kind)) };
}

},
"./commandPlanner":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RESERVE_OPTIONS = void 0;
exports.validCommandPlan = validCommandPlan;
exports.groupReadiness = groupReadiness;
exports.commandPlanError = commandPlanError;
exports.commitCommandPlan = commitCommandPlan;
exports.commandPlanPreview = commandPlanPreview;
exports.commandPlannerView = commandPlannerView;
const formations_1 = require("./formations");
const adventures_1 = require("./adventures");
const cityMarch_1 = require("./cityMarch");
const characterCommand_1 = require("./characterCommand");
const combatDoctrine_1 = require("./combatDoctrine");
const warProperties_1 = require("./warProperties");
const strategy_1 = require("./strategy");
exports.RESERVE_OPTIONS = [0, 10, 25, 50];
const SLOTS = [1, 2, 3];
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const keyValid = (k) => /^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k);
const total = (r) => Object.values(r).reduce((n, v) => n + v, 0);
const usableCount = (n, reserve) => Math.floor(n / 100) * (100 - reserve) + Math.floor((n % 100) * (100 - reserve) / 100);
const countStock = (s) => Object.fromEntries(Object.entries(s.troops).filter(([k, v]) => keyValid(k) && v.available > 0).map(([k, v]) => [k, v.available]));
const slotPlan = (s, slot) => ({ ...(0, formations_1.getFormation)(s, slot), doctrine: (0, combatDoctrine_1.doctrineOf)(s, slot) });
function validCommandPlan(slots, loadouts, reserve) {
    if (!map(slots) || !(0, characterCommand_1.validEquipmentPlan)(loadouts) || !exports.RESERVE_OPTIONS.includes(reserve))
        return false;
    const rows = Object.entries(slots);
    return rows.length > 0 && rows.length <= 3 && rows.every(([k, row]) => {
        if (!/^[123]$/.test(k) || !map(row) || Object.keys(row).length !== 3 || !int(row.hero, 1, 10) || !(0, combatDoctrine_1.validDoctrine)(row.doctrine) || !map(row.units))
            return false;
        const u = Object.entries(row.units);
        return u.length > 0 && u.length <= 30 && u.every(([key, n]) => keyValid(key) && int(n, 1, 10000)) && u.reduce((a, [, n]) => a + Number(n), 0) <= 10000;
    });
}
/** Canonical group availability. Individual templates may share troops, but a
 * claimed simultaneous-ready subset must not over-allocate any exact grade. */
function groupReadiness(s, slots, reserve = 0) {
    const cap = (0, formations_1.formationCapacity)(s), stock = countStock(s), requested = {}, leaders = new Map(), blockers = [];
    const rows = Object.entries(slots).sort(([a], [b]) => Number(a) - Number(b)).map(([k, p]) => {
        const slot = Number(k), n = total(p.units), reasons = [];
        if (!n)
            reasons.push('EMPTY_FORMATION');
        if (n > cap)
            reasons.push('FORMATION_CAPACITY');
        if (!p.hero || !s.heroes[String(p.hero)]?.unlocked)
            reasons.push('HERO_REQUIRED');
        if ((0, cityMarch_1.marchSlotBusy)(s, slot, 0) || (0, characterCommand_1.heroCommitted)(s, p.hero))
            reasons.push('FORMATION_OR_HERO_AWAY');
        if (p.hero)
            leaders.set(p.hero, (leaders.get(p.hero) ?? 0) + 1);
        for (const [key, count] of Object.entries(p.units))
            requested[key] = (requested[key] ?? 0) + count;
        return { slot, hero: p.hero, count: n, capacity: cap, reasons };
    });
    for (const row of rows) {
        if (row.hero && (leaders.get(row.hero) ?? 0) > 1)
            row.reasons.push('DUPLICATE_COMMANDER');
        for (const reason of row.reasons)
            blockers.push({ slot: row.slot, reason });
    }
    const tiers = [...new Set([...Object.keys(stock), ...Object.keys(requested)])].sort().map(key => {
        const available = stock[key] ?? 0, used = requested[key] ?? 0, usable = usableCount(available, reserve);
        return { key, available, requested: used, remaining: Math.max(0, available - used), requiredReserve: available - usable, deficit: Math.max(0, used - usable) };
    });
    return { slots: rows, ready: rows.length > 0 && !blockers.length && !tiers.some(r => r.deficit > 0), count: total(requested), available: total(stock), remaining: tiers.reduce((n, r) => n + r.remaining, 0), reserve, blockers, tiers: tiers.filter(r => r.available > 0 || r.requested > 0) };
}
function commandPlanError(s, slots, loadouts, reserve) {
    const eq = (0, characterCommand_1.equipmentPlanError)(s, loadouts);
    if (eq)
        return eq;
    const selected = new Set(Object.values(slots).map(p => String(p.hero))), current = (0, characterCommand_1.equipmentAssignments)(s);
    if (Object.keys(current).some(k => !selected.has(k) && loadouts[k] !== current[k]))
        return 'COMMAND_UNSELECTED_LOADOUT';
    if (s.equippedHero === 0 && s.equippedWeapon > 0 && Object.values(loadouts).includes(s.equippedWeapon))
        return 'COMMAND_LOOSE_WEAPON';
    const group = groupReadiness(s, slots, reserve);
    if (group.blockers.length)
        return group.blockers[0].reason;
    if (group.tiers.some(r => r.requested > r.available))
        return 'NOT_ENOUGH_AVAILABLE';
    if (group.tiers.some(r => r.deficit > 0))
        return 'RESERVE_TOO_LOW';
    return null;
}
function commitCommandPlan(s, slots, loadouts) {
    const formations = { ...s.formations }, doctrines = { ...s.warDoctrines };
    for (const [k, p] of Object.entries(slots)) {
        formations[k] = { hero: p.hero, units: { ...p.units } };
        doctrines[k] = p.doctrine;
    }
    s.formations = formations;
    s.warDoctrines = doctrines;
    (0, characterCommand_1.commitEquipmentPlan)(s, loadouts);
}
const objective = (v) => v.attackScore + v.fieldDefenseScore;
const sortPower = (a, b) => {
    const stat = (k) => { const [t, n] = k.split(':'); return (0, strategy_1.troopStats)(t, Number(n)).power; };
    return stat(b) - stat(a) || a.localeCompare(b);
};
/** Deterministic bulk allocation, not a per-unit loop. Equalize the count
 * across selected slots; balanced retains proportional original type mix,
 * high-tier uses the strongest game grades first. */
function distribute(stock, slots, cap, reserve, profile) {
    const usable = Object.fromEntries(Object.entries(stock).map(([k, n]) => [k, usableCount(n, reserve)]).filter(([, n]) => Number(n) > 0));
    const max = Math.min(slots.length * cap, total(usable)), keys = Object.keys(usable).sort(sortPower), selected = {};
    let left = max;
    if (profile === 'BALANCED' && total(usable) > 0) {
        const sum = total(usable);
        for (const k of keys) {
            const n = Number.isSafeInteger(usable[k] * max) ? Math.floor(usable[k] * max / sum) : Number(BigInt(usable[k]) * BigInt(max) / BigInt(sum));
            if (n > 0)
                selected[k] = n;
            left -= n;
        }
        for (const k of keys) {
            if (left <= 0)
                break;
            const room = usable[k] - (selected[k] ?? 0), n = Math.min(room, 1, left);
            if (n > 0)
                selected[k] = (selected[k] ?? 0) + n;
            left -= n;
        }
    }
    else
        for (const k of keys) {
            const n = Math.min(left, usable[k]);
            if (n > 0)
                selected[k] = n;
            left -= n;
            if (!left)
                break;
        }
    const plans = Object.fromEntries(slots.map(slot => [String(slot), {}])), counts = Object.fromEntries(slots.map(slot => [String(slot), 0]));
    for (const k of keys) {
        const n = selected[k] ?? 0;
        if (!n)
            continue;
        const even = Math.floor(n / slots.length);
        for (const slot of slots) {
            const id = String(slot);
            if (even) {
                plans[id][k] = even;
                counts[id] += even;
            }
        }
        for (let r = 0; r < n % slots.length; r++) {
            const id = String([...slots].sort((a, b) => counts[String(a)] - counts[String(b)] || a - b)[0]);
            plans[id][k] = (plans[id][k] ?? 0) + 1;
            counts[id]++;
        }
    }
    if (Object.values(counts).some(n => n > cap) || Object.values(counts).reduce((a, b) => a + b, 0) !== max)
        throw Error('COMMAND_PLAN_INTEGRITY');
    return plans;
}
function bestDoctrine(s, slot, units, hero, now) {
    const rows = (0, warProperties_1.corpsTerms)(s, slot, now, units, hero).rows, original = (0, combatDoctrine_1.doctrineOf)(s, slot);
    // ADAPTIVE depends on opponents; do not invent target-dependent benefits.
    const candidates = combatDoctrine_1.DOCTRINES.filter(d => d !== 'ADAPTIVE').map(d => ({ d, q: (0, combatDoctrine_1.doctrineTerms)(d, rows) }));
    return candidates.sort((a, b) => (b.q.attackBonus + b.q.defenseBonus) - (a.q.attackBonus + a.q.defenseBonus) || Number(b.d === original) - Number(a.d === original) || a.d.localeCompare(b.d))[0].d;
}
function proposal(s, now, reserve, profile) {
    const stock = countStock(s), free = SLOTS.filter(slot => !(0, cityMarch_1.marchSlotBusy)(s, slot, 0)), heroes = Object.keys((0, characterCommand_1.equipmentAssignments)(s)).map(Number).filter(id => !(0, characterCommand_1.heroCommitted)(s, id)).sort((a, b) => a - b);
    const slots = free.slice(0, Math.min(free.length, heroes.length, Object.values(stock).reduce((n, v) => n + usableCount(v, reserve), 0)));
    if (!slots.length)
        return null;
    const units = distribute(stock, slots, (0, formations_1.formationCapacity)(s), reserve, profile), plans = {}, remaining = [...heroes];
    // Choose the highest actual current-template evaluation for each apportioned slot.
    for (const slot of slots) {
        const key = String(slot), u = units[key];
        if (!total(u))
            continue;
        const choices = remaining.map(h => ({ h, score: objective((0, warProperties_1.corpsTerms)(s, slot, now, u, h)) })).sort((a, b) => b.score - a.score || a.h - b.h);
        const hero = choices[0].h;
        remaining.splice(remaining.indexOf(hero), 1);
        plans[key] = { hero, units: u, doctrine: bestDoctrine(s, slot, u, hero, now) };
    }
    const old = (0, characterCommand_1.equipmentAssignments)(s), loadouts = { ...old }, selected = new Set(Object.values(plans).map(p => String(p.hero)));
    const retained = new Set(Object.entries(old).filter(([k, v]) => !selected.has(k) && v > 0).map(([, v]) => v));
    if (s.equippedHero === 0 && s.equippedWeapon > 0)
        retained.add(s.equippedWeapon);
    const pool = [1, 2, 3, 4].filter(id => s.weapons[String(id)]?.owned && !retained.has(id));
    // Only equipment that is unassigned or owned by selected/busy-free leaders can be moved.
    for (const k of selected)
        loadouts[k] = 0;
    const projected = { ...s, heroLoadouts: { ...loadouts }, equippedWeapon: s.equippedHero ? loadouts[String(s.equippedHero)] ?? 0 : s.equippedWeapon,
        formations: { ...s.formations }, warDoctrines: { ...s.warDoctrines } };
    for (const [k, p] of Object.entries(plans)) {
        const slot = Number(k), id = String(p.hero);
        projected.warDoctrines[k] = p.doctrine;
        const candidates = [0, ...pool].map(w => {
            const context = { ...projected, heroLoadouts: { ...projected.heroLoadouts, [id]: w }, equippedWeapon: p.hero === projected.equippedHero ? w : projected.equippedWeapon };
            return { w, score: objective((0, warProperties_1.corpsTerms)(context, slot, now, p.units, p.hero)) };
        }).sort((a, b) => b.score - a.score || Number(b.w === old[id]) - Number(a.w === old[id]) || a.w - b.w);
        const w = candidates[0].w;
        loadouts[id] = w;
        if (w)
            pool.splice(pool.indexOf(w), 1);
        projected.heroLoadouts[id] = w;
        if (p.hero === projected.equippedHero)
            projected.equippedWeapon = w;
        p.doctrine = bestDoctrine(projected, slot, p.units, p.hero, now);
    }
    const error = commandPlanError(s, plans, loadouts, reserve);
    if (error)
        throw Error('COMMAND_PLAN_INTEGRITY:' + error);
    const copy = { ...s, formations: { ...s.formations }, warDoctrines: { ...s.warDoctrines } };
    commitCommandPlan(copy, plans, loadouts);
    return { profile, reserve, slots: plans, loadouts, ...commandPlanPreview(s, copy, plans, now, reserve) };
}
function commandPlanPreview(before, after, slots, now, reserve) {
    const rows = Object.keys(slots).sort().map(key => {
        const slot = Number(key), t = (0, warProperties_1.corpsTerms)(after, slot, now);
        return { ...(0, characterCommand_1.formationComparison)(before, after, slot, now), heroBefore: (0, formations_1.getFormation)(before, slot).hero, hero: t.hero, weapon: t.weapon,
            doctrine: t.doctrine.doctrine, journeyBefore: (0, adventures_1.journeyScore)(before, slot), journeyAfter: (0, adventures_1.journeyScore)(after, slot), units: (0, formations_1.getFormation)(after, slot).units, propertyTotals: t.propertyTotals, propertySources: t.propertySources };
    });
    const a = (0, strategy_1.modifiers)(before, now).totals, b = (0, strategy_1.modifiers)(after, now).totals;
    const equipment = (0, characterCommand_1.equipmentPlanPreview)(before, after, now).changes;
    const otherCorps = SLOTS.filter(slot => !Object.hasOwn(slots, String(slot)) && equipment.some(e => e.hero === (0, formations_1.getFormation)(before, slot).hero))
        .map(slot => (0, characterCommand_1.formationComparison)(before, after, slot, now));
    return { rows, readiness: groupReadiness(after, slots, reserve), equipment, otherCorps,
        cityProperties: Object.keys(b).filter(k => a[k] !== b[k]).map(k => ({ key: k, before: a[k], after: b[k] })),
        campBefore: (0, strategy_1.camp)(before, now), campAfter: (0, strategy_1.camp)(after, now), untouched: SLOTS.filter(slot => !Object.hasOwn(slots, String(slot))) };
}
function commandPlannerView(s, now) {
    const groups = [[1], [2], [3], [1, 2], [1, 3], [2, 3], [1, 2, 3]];
    const current = groups.map(slots => { const g = groupReadiness(s, Object.fromEntries(slots.map(slot => [String(slot), slotPlan(s, slot)]))); return { group: slots, ...g, tiers: g.tiers.filter(r => r.deficit > 0) }; });
    const availableHeroes = Object.keys((0, characterCommand_1.equipmentAssignments)(s)).map(Number).filter(id => !(0, characterCommand_1.heroCommitted)(s, id));
    const availableSlots = SLOTS.filter(slot => !(0, cityMarch_1.marchSlotBusy)(s, slot, 0));
    const options = [proposal(s, now, 0, 'HIGH_TIER'), proposal(s, now, 10, 'BALANCED'), proposal(s, now, 25, 'HIGH_TIER'), proposal(s, now, 50, 'BALANCED')].filter(p => p !== null);
    return { current, availableHeroes, availableSlots, options };
}

},
"./workOrders":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_SPEED_ITEMS = exports.MAX_SPEED_ORDERS = void 0;
exports.validSpeedPlan = validSpeedPlan;
exports.validCancelPlan = validCancelPlan;
exports.canCancel = canCancel;
exports.refundFor = refundFor;
exports.speedPlanQuote = speedPlanQuote;
exports.recordWork = recordWork;
exports.validWorkHistory = validWorkHistory;
exports.workOrdersView = workOrdersView;
const catalog_1 = require("./catalog");
const strategy_1 = require("./strategy");
const personnelPlan_1 = require("./personnelPlan");
const modernization_1 = require("./modernization");
const keys = ['wheat', 'iron', 'gold'];
const SPEED_ITEMS = Object.keys(catalog_1.ITEMS).filter(k => k.startsWith('SPEED_'));
const specific = (k) => /^SPEED_(BUILD|TRAIN|PROMOTE|HEAL|RESEARCH)_/.test(k);
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
exports.MAX_SPEED_ORDERS = 16;
exports.MAX_SPEED_ITEMS = 1000;
function validSpeedPlan(raw) {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > exports.MAX_SPEED_ORDERS)
        return false;
    const seen = new Set();
    return raw.every(r => {
        if (!map(r) || Object.keys(r).length !== 3 || !(0, personnelPlan_1.validWorkJobId)(r.jobId) || seen.has(r.jobId) || !int(r.endsAtMs) || !map(r.items))
            return false;
        seen.add(r.jobId);
        const items = Object.entries(r.items);
        return items.length >= 1 && items.length <= SPEED_ITEMS.length && items.every(([k, n]) => SPEED_ITEMS.includes(k) && int(n, 1, exports.MAX_SPEED_ITEMS)) && items.reduce((a, [, n]) => a + Number(n), 0) <= exports.MAX_SPEED_ITEMS;
    });
}
function validCancelPlan(raw) {
    return Array.isArray(raw) && raw.length >= 1 && raw.length <= exports.MAX_SPEED_ORDERS && new Set(raw.map(r => r?.jobId)).size === raw.length && raw.every(r => map(r) && Object.keys(r).length === 2 && (0, personnelPlan_1.validWorkJobId)(r.jobId) && int(r.endsAtMs));
}
function canCancel(kind) { return (0, strategy_1.supportsSpeedup)(kind); }
function refundFor(j) { return { wheat: Math.floor(j.cost.wheat / 2), iron: Math.floor(j.cost.iron / 2), gold: Math.floor(j.cost.gold / 2) }; }
function orderMs(r) { return Object.entries(r.items).reduce((n, [k, v]) => n + catalog_1.ITEMS[k] * v, 0); }
function speedPlanQuote(s, orders, now) {
    const used = {};
    const rows = orders.map(r => {
        const j = s.jobs.find(j => j.id === r.jobId);
        if (!j || j.endsAtMs <= now || j.endsAtMs !== r.endsAtMs)
            throw Error('WORK_ORDER_CHANGED');
        if (!(0, strategy_1.supportsSpeedup)(j.kind))
            throw Error('EXPEDITION_SPEEDUP_UNSUPPORTED');
        for (const [key, n] of Object.entries(r.items)) {
            const k = key;
            if (!(0, strategy_1.speedupMatches)(j.kind, k))
                throw Error('SPEEDUP_KIND_MISMATCH');
            used[k] = (used[k] ?? 0) + n;
            if (used[k] > s.inventory[k])
                throw Error('ITEM_NOT_OWNED');
        }
        const remaining = j.endsAtMs - now, allocated = orderMs(r), effectiveMs = Math.min(remaining, allocated), wastedMs = allocated - effectiveMs;
        // At most one final rounding item. Never consume a redundant whole item.
        if (wastedMs >= Math.min(...Object.keys(r.items).map(k => catalog_1.ITEMS[k])))
            throw Error('SPEEDUP_EXCESS');
        return { jobId: j.id, kind: j.kind, target: j.target, amount: j.amount, items: r.items, endsAtMs: j.endsAtMs, newEndsAtMs: j.endsAtMs - effectiveMs, effectiveMs, wastedMs, finishes: effectiveMs === remaining };
    });
    return { rows, used, effectiveMs: rows.reduce((a, r) => a + r.effectiveMs, 0), wastedMs: rows.reduce((a, r) => a + r.wastedMs, 0), completed: rows.filter(r => r.finishes).length };
}
// Greedy bounded suggestion. Specialized tools first to preserve flexible tools.
// A shared no-rounding plan cannot waste a unit of time; user may choose a
// single-job finish proposal that explicitly quotes possible final rounding.
function suggest(j, stock, now, finish) {
    if (!(0, strategy_1.supportsSpeedup)(j.kind) || j.endsAtMs <= now)
        return null;
    const order = { jobId: j.id, endsAtMs: j.endsAtMs, items: {} };
    const candidates = SPEED_ITEMS.filter(k => (0, strategy_1.speedupMatches)(j.kind, k)).sort((a, b) => Number(specific(b)) - Number(specific(a)) || catalog_1.ITEMS[b] - catalog_1.ITEMS[a] || a.localeCompare(b));
    let left = j.endsAtMs - now, budget = exports.MAX_SPEED_ITEMS;
    for (const k of candidates) {
        const n = Math.min(stock[k], Math.floor(left / catalog_1.ITEMS[k]), budget);
        if (n > 0) {
            order.items[k] = n;
            stock[k] -= n;
            budget -= n;
            left -= n * catalog_1.ITEMS[k];
        }
    }
    if (finish && left > 0 && budget > 0) {
        const smallest = candidates.filter(k => stock[k] > 0 && catalog_1.ITEMS[k] >= left).sort((a, b) => catalog_1.ITEMS[a] - catalog_1.ITEMS[b] || Number(specific(b)) - Number(specific(a)) || a.localeCompare(b))[0];
        if (smallest) {
            // If this item would make a previously chosen whole item redundant,
            // leave the finish suggestion unavailable instead of hiding the waste.
            const waste = catalog_1.ITEMS[smallest] - left;
            if (Object.keys(order.items).every(k => catalog_1.ITEMS[k] > waste)) {
                order.items[smallest] = (order.items[smallest] ?? 0) + 1;
                stock[smallest]--;
                left = 0;
            }
        }
    }
    if (finish && left > 0)
        return null;
    return Object.keys(order.items).length ? order : null;
}
const personnel = (kind) => ['TRAIN', 'PROMOTE', 'HEAL', 'HEAL_GROUP'].includes(kind);
function unitsFor(j) {
    if (j.kind === 'PROMOTE')
        return (0, modernization_1.promotionSources)(j);
    if (j.kind === 'HEAL_GROUP')
        return j.treatment;
    if (j.kind === 'TRAIN' || j.kind === 'HEAL')
        return { [j.target]: j.amount };
    return undefined;
}
function recordWork(s, j, atMs, status) {
    if (!(0, strategy_1.supportsSpeedup)(j.kind))
        return;
    const units = unitsFor(j), receipt = { id: j.id, kind: j.kind, target: j.target, amount: j.amount, startsAtMs: j.startsAtMs, atMs, status, cost: { ...j.cost }, refund: status === 'CANCELLED' ? refundFor(j) : { wheat: 0, iron: 0, gold: 0 }, ...(units ? { units: { ...units } } : {}) };
    s.workHistory = [...(s.workHistory ?? []).filter(r => r.id !== j.id), receipt].slice(-48);
}
const unitKey = (k) => /^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/.test(k);
function validWorkHistory(s) {
    if (s.workHistory === undefined)
        return true;
    if (!Array.isArray(s.workHistory) || s.workHistory.length > 48)
        return false;
    const seen = new Set(), kinds = ['FORTIFICATION_REPAIR', 'FORTIFICATION', 'HAZM', 'BUILD', 'TRAIN', 'PROMOTE', 'HEAL', 'HEAL_GROUP', 'HERO', 'WEAPON', 'RESEARCH', 'ACADEMY', 'HERITAGE', 'LOGISTICS'];
    return s.workHistory.every(r => {
        if (!map(r) || !(0, personnelPlan_1.validWorkJobId)(r.id) || seen.has(r.id) || !kinds.includes(r.kind) || typeof r.target !== 'string' || r.target.length < 1 || r.target.length > 96 || !int(r.amount, 1) || !int(r.startsAtMs) || !int(r.atMs, r.startsAtMs, s.production.atMs) || !['COMPLETE', 'CANCELLED'].includes(r.status))
            return false;
        seen.add(r.id);
        if (!map(r.cost) || !map(r.refund) || Object.keys(r.cost).length !== 3 || Object.keys(r.refund).length !== 3 || !keys.every(k => int(r.cost[k], 0, 1e12) && r.refund[k] === (r.status === 'COMPLETE' ? 0 : Math.floor(r.cost[k] / 2))))
            return false;
        if (Object.keys(r).length !== (personnel(r.kind) ? 10 : 9))
            return false;
        if (!personnel(r.kind))
            return r.units === undefined;
        if (!int(r.amount, 1, 10000) || !map(r.units) || Object.keys(r.units).length < 1 || Object.keys(r.units).length > 40 || !Object.entries(r.units).every(([k, n]) => unitKey(k) && int(n, 1, 10000)) || Object.values(r.units).reduce((n, v) => n + v, 0) !== r.amount)
            return false;
        if (r.kind === 'PROMOTE') {
            const [type, tier] = r.target.split(':');
            return unitKey(r.target) && (0, modernization_1.validPromotionSources)(type, Number(tier), r.units);
        }
        if (r.kind === 'HEAL_GROUP')
            return r.target === 'HOSPITAL';
        return unitKey(r.target) && Object.keys(r.units).length === 1 && r.units[r.target] === r.amount;
    });
}
function workOrdersView(s, now) {
    const time = Math.max(now, s.production.atMs), jobs = s.jobs.filter(j => j.endsAtMs > time).sort((a, b) => a.endsAtMs - b.endsAtMs || a.id.localeCompare(b.id)), stock = { ...s.inventory };
    const orders = [];
    // Earliest deadline first, shared inventory, no tool rounded past deadline.
    for (const j of jobs) {
        if (orders.length === exports.MAX_SPEED_ORDERS)
            break;
        const p = suggest(j, stock, time, false);
        if (p)
            orders.push(p);
    }
    const rows = jobs.map(j => {
        const one = suggest(j, { ...s.inventory }, time, false), finish = suggest(j, { ...s.inventory }, time, true);
        return { id: j.id, kind: j.kind, target: j.target, amount: j.amount, startsAtMs: j.startsAtMs, endsAtMs: j.endsAtMs, remainingMs: j.endsAtMs - time,
            cost: j.cost, refundable: canCancel(j.kind) ? refundFor(j) : null, units: unitsFor(j) ?? null,
            noWaste: one ? { orders: [one], ...speedPlanQuote(s, [one], time) } : null,
            finish: finish ? { orders: [finish], ...speedPlanQuote(s, [finish], time) } : null };
    });
    const horizons = [1, 6, 24].map(hours => {
        const until = time + hours * 3600000, due = jobs.filter(j => j.endsAtMs <= until);
        return { hours, atMs: until, orders: due.length, trained: due.filter(j => j.kind === 'TRAIN').reduce((n, j) => n + j.amount, 0), promoted: due.filter(j => j.kind === 'PROMOTE').reduce((n, j) => n + j.amount, 0), healed: due.filter(j => j.kind === 'HEAL' || j.kind === 'HEAL_GROUP').reduce((n, j) => n + j.amount, 0) };
    });
    return { atMs: time, rows, horizons, shared: orders.length ? { orders, ...speedPlanQuote(s, orders, time) } : null, history: [...(s.workHistory ?? [])].reverse() };
}

},
"./modernization":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validReadinessPlan = validReadinessPlan;
exports.validPromotionSources = validPromotionSources;
exports.validModernizationPlan = validModernizationPlan;
exports.promotionSources = promotionSources;
exports.groupTerms = groupTerms;
exports.checkModernizationJob = checkModernizationJob;
exports.normalDevelopmentRoute = normalDevelopmentRoute;
exports.modernizationView = modernizationView;
const personnelPlan_1 = require("./personnelPlan");
const hospital_1 = require("./hospital");
const realm_1 = require("./realm");
const strategy_1 = require("./strategy");
function validReadinessPlan(groups, training, treatment) {
    if (!map(groups) || !map(training) || !map(treatment))
        return false;
    if (Object.keys(groups).length && !validModernizationPlan(groups))
        return false;
    if (Object.keys(treatment).length && !(0, personnelPlan_1.validPersonnelPlan)({}, treatment))
        return false;
    if (!Object.entries(training).every(([t, r]) => personnelPlan_1.PLAN_TROOPS.includes(t) && !Object.hasOwn(groups, t) && map(r) && Object.keys(r).length === 2 && Object.hasOwn(r, 'tier') && Object.hasOwn(r, 'amount') && int(r.tier, 1, 10) && int(r.amount, 1, 10000)))
        return false;
    return Object.keys(groups).length + Object.keys(training).length + Object.keys(treatment).length > 0;
}
const resources = ['wheat', 'iron', 'gold'];
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
const int = (v, min, max) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const sum = (u) => Object.values(u).reduce((a, n) => a + n, 0);
function validPromotionSources(t, target, raw) {
    if (!map(raw) || !int(target, 2, 10) || !personnelPlan_1.PLAN_TROOPS.includes(t))
        return false;
    const entries = Object.entries(raw);
    return entries.length >= 1 && entries.length <= 9 && entries.every(([key, n]) => {
        const [type, tier, ...rest] = key.split(':');
        return !rest.length && type === t && /^[1-9]$/.test(tier ?? '') && Number(tier) < target && int(n, 1, 10000);
    }) && entries.reduce((a, [, n]) => a + Number(n), 0) <= 10000;
}
function validModernizationPlan(raw) {
    if (!map(raw))
        return false;
    const rows = Object.entries(raw);
    return rows.length >= 1 && rows.length <= 3 && rows.every(([t, g]) => personnelPlan_1.PLAN_TROOPS.includes(t) && map(g) && Object.keys(g).length === 2 && Object.hasOwn(g, 'targetTier') && Object.hasOwn(g, 'units') && int(g.targetTier, 2, 10) && validPromotionSources(t, g.targetTier, g.units));
}
function promotionSources(job) {
    return job.promotionSources ?? (job.source ? { [job.source]: job.amount } : {});
}
function groupTerms(t, target, units) {
    const cost = zero(), dest = (0, strategy_1.troopStats)(t, target);
    let durationMs = 0, powerGain = 0, attackGain = 0, defenseGain = 0, healthGain = 0, loadGain = 0;
    for (const [key, n] of Object.entries(units)) {
        const tier = Number(key.split(':')[1]), q = (0, realm_1.promotionTerms)(t, tier, target, n), src = (0, strategy_1.troopStats)(t, tier);
        for (const k of resources)
            cost[k] += q.cost[k];
        durationMs += q.durationMs;
        powerGain += (dest.power - src.power) * n;
        attackGain += (dest.attack - src.attack) * n;
        defenseGain += (dest.defense - src.defense) * n;
        healthGain += (dest.health - src.health) * n;
        loadGain += (dest.load - src.load) * n;
    }
    return { count: sum(units), cost, durationMs, powerGain, attackGain, defenseGain, healthGain, loadGain };
}
function checkModernizationJob(s, j) {
    if (!Object.hasOwn(j, 'promotionSources'))
        return;
    const [type, tier] = j.target.split(':'), t = type, target = Number(tier), u = j.promotionSources;
    if (j.kind !== 'PROMOTE' || j.source !== undefined || !validPromotionSources(t, target, u) || Object.entries(u).some(([key]) => !s.troops[key]) ||
        sum(u) !== j.amount || j.amount > (0, strategy_1.troopBatchLimit)(s, t, 'PROMOTE') || !(0, realm_1.troopTierView)(s, t, target).unlocked)
        throw Error('PROMOTION_INTEGRITY');
    const q = groupTerms(t, target, u);
    if (resources.some(k => q.cost[k] !== j.cost[k]) || j.endsAtMs - j.startsAtMs > q.durationMs)
        throw Error('PROMOTION_INTEGRITY');
}
const affordable = (budget, c) => Math.min(10000, ...resources.map(k => c[k] > 0 ? Math.floor(budget[k] / c[k]) : 10000));
function proposal(s, t, target, budget, limit) {
    if (target <= 1 || (0, strategy_1.jobQueueBusy)(s, 'PROMOTE', t + ':' + target))
        return null;
    const units = {};
    let remaining = limit;
    // Start with the nearest lower tiers; fixed deterministic order and shared virtual budget.
    for (let tier = target - 1; tier >= 1 && remaining > 0; tier--) {
        const key = t + ':' + tier, c = (0, realm_1.promotionTerms)(t, tier, target, 1).cost, n = Math.min(remaining, s.troops[key]?.available ?? 0, affordable(budget, c));
        if (n <= 0)
            continue;
        units[key] = n;
        remaining -= n;
        for (const k of resources)
            budget[k] -= n * c[k];
    }
    return Object.keys(units).length ? { targetTier: target, units } : null;
}
/** Read-only ordered dependency route for a normal-building gate. Never reserves
 * construction, research, medals or resources, and never advances the live state.
 * Return a short visible prefix plus full counts/costs to bound response size.
 */
function normalDevelopmentRoute(s, building, target) {
    const levels = { ...s.buildings }, cost = zero(), steps = [];
    let durationMs = 0, medals = 0, research = 0;
    const active = s.jobs.find(j => j.kind === 'BUILD' || j.kind === 'HAZM' || j.kind === 'FORTIFICATION' || j.kind === 'FORTIFICATION_REPAIR');
    if (active?.kind === 'BUILD') {
        const key = active.target;
        levels[key] = Math.min(30, levels[key] + 1);
    }
    const add = (b, level) => {
        while (levels[b] < level) {
            const next = levels[b] + 1, req = (0, strategy_1.prerequisites)(b, next);
            // Every prerequisite goes to an earlier level, or the same-level castle.
            for (const [key, n] of Object.entries(req.buildings))
                add(key, n);
            const q = (0, strategy_1.normalBuildingTerms)(b, levels[b]);
            levels[b] = next;
            for (const k of resources)
                cost[k] += q.cost[k];
            durationMs += q.durationMs;
            medals += req.medals;
            research = Math.max(research, req.research);
            steps.push({ building: b, level: next, ...q, research: req.research, medals: req.medals });
        }
    };
    add(building, target);
    return { building, target, stepCount: steps.length, steps: steps.slice(0, 5), cost, durationMs, constructionResearch: research,
        researchMissing: Math.max(0, research - s.research.CONSTRUCTION), medals, medalsMissing: Math.max(0, medals - s.inventory.DEVELOPMENT_MEDAL),
        active: active ? { kind: active.kind, target: active.target, endsAtMs: active.endsAtMs } : null };
}
function modernizationView(s, now) {
    const budget = { ...s.resources }, groups = {}, space = (0, strategy_1.camp)(s, now).free, properties = (0, strategy_1.modifiers)(s, now).totals;
    const rows = personnelPlan_1.PLAN_TROOPS.map(t => {
        const building = strategy_1.TROOP_BUILDING[t], targetTier = (0, realm_1.trainingTier)(s, t), limit = (0, strategy_1.troopBatchLimit)(s, t, 'PROMOTE'), trainLimit = (0, strategy_1.troopBatchLimit)(s, t, 'TRAIN');
        const busy = (0, strategy_1.jobQueueBusy)(s, 'PROMOTE', t + ':' + targetTier);
        const available = Array.from({ length: targetTier - 1 }, (_, i) => ({ tier: i + 1, count: s.troops[t + ':' + (i + 1)]?.available ?? 0, wounded: s.troops[t + ':' + (i + 1)]?.wounded ?? 0 }));
        const independently = proposal(s, t, targetTier, { ...s.resources }, limit), shared = proposal(s, t, targetTier, budget, limit);
        if (shared)
            groups[t] = shared;
        const stats = (0, strategy_1.troopStats)(t, targetTier), train = (0, strategy_1.troopWorkTerms)(t, targetTier, 1, false);
        const trainSpeed = properties.TRAIN + (t === 'CAVALRY' ? Math.min(100 - properties.TRAIN, properties.CAVALRY) : 0);
        const trainMax = busy ? 0 : Math.min(space, trainLimit, affordable(s.resources, train.cost));
        const training = { limit: trainLimit, available: trainMax, unit: train, trainSpeed, effectiveMs: Math.ceil(train.durationMs * trainMax * 100 / (100 + trainSpeed) / 1000) * 1000 };
        const quote = independently ? groupTerms(t, targetTier, independently.units) : null;
        const nextTier = targetTier < 10 ? (0, realm_1.troopTierView)(s, t, targetTier + 1) : null;
        const development = nextTier ? { normal: normalDevelopmentRoute(s, building, nextTier.requiredNormal), hazmRemaining: Math.max(0, nextTier.requiredHazm - (0, realm_1.hazmLevel)(s, building)), nextHazm: nextTier.requiredHazm > 0 && s.buildings[building] === 30 ? (0, realm_1.hazmQuote)(s, building) : null } : null;
        return { troop: t, building, level: s.buildings[building], hazm: (0, realm_1.hazmLevel)(s, building), targetTier, stats, busy, limit, available,
            totalAvailable: available.reduce((n, r) => n + r.count, 0), totalWounded: available.reduce((n, r) => n + r.wounded, 0),
            nextTier, development, training, proposal: independently, quote,
            effectiveMs: quote ? Math.ceil(quote.durationMs * 100 / (100 + properties.TRAIN) / 1000) * 1000 : 0 };
    });
    const cost = zero();
    let count = 0, powerGain = 0, attackGain = 0, defenseGain = 0, healthGain = 0, loadGain = 0, durationMs = 0;
    for (const t of personnelPlan_1.PLAN_TROOPS) {
        const g = groups[t];
        if (!g)
            continue;
        const q = groupTerms(t, g.targetTier, g.units);
        for (const k of resources)
            cost[k] += q.cost[k];
        count += q.count;
        powerGain += q.powerGain;
        attackGain += q.attackGain;
        defenseGain += q.defenseGain;
        healthGain += q.healthGain;
        loadGain += q.loadGain;
        durationMs = Math.max(durationMs, Math.ceil(q.durationMs * 100 / (100 + properties.TRAIN) / 1000) * 1000);
    }
    // A second, explicit optional plan prioritizes existing wounded, then modernization,
    // then training in unused barracks; it never exceeds the shared virtual budget/camp.
    const remaining = { ...s.resources }, readinessGroups = {}, training = {};
    const waiting = Object.values(s.troops).reduce((n, v) => n + v.wounded, 0);
    let treatment = {}, totalWork = 0, readyCount = 0, promoteCount = 0, trainCount = 0, treatCount = 0, finishMs = 0, free = space;
    const charge = (cost) => { for (const k of resources)
        remaining[k] -= cost[k]; };
    const request = Math.min(waiting, (0, hospital_1.hospitalCapacity)(s), (0, strategy_1.troopBatchLimit)(s, 'INFANTRY', 'HEAL'));
    if (request > 0 && !(0, strategy_1.jobQueueBusy)(s, 'HEAL_GROUP', 'HOSPITAL')) {
        const q = (0, hospital_1.treatmentQuote)({ ...s, resources: remaining }, 'BALANCED', request, now);
        if (q.max > 0) {
            treatment = q.units;
            treatCount = q.max;
            charge(q.cost);
            totalWork += q.max;
            readyCount += q.max;
            finishMs = Math.max(finishMs, q.effectiveMs);
        }
    }
    for (const row of rows) {
        const t = row.troop, g = proposal(s, t, row.targetTier, remaining, row.limit);
        if (g) {
            readinessGroups[t] = g;
            const q = groupTerms(t, g.targetTier, g.units);
            promoteCount += q.count;
            totalWork += q.count;
            finishMs = Math.max(finishMs, Math.ceil(q.durationMs * 100 / (100 + properties.TRAIN) / 1000) * 1000);
        }
    }
    for (const row of rows) {
        const t = row.troop;
        if (row.busy || readinessGroups[t] || row.totalAvailable > 0)
            continue;
        const q = row.training.unit, n = Math.min(free, row.training.limit, affordable(remaining, q.cost));
        if (n > 0) {
            training[t] = { tier: row.targetTier, amount: n };
            charge(Object.fromEntries(resources.map(k => [k, q.cost[k] * n])));
            free -= n;
            trainCount += n;
            totalWork += n;
            readyCount += n;
            finishMs = Math.max(finishMs, Math.ceil(q.durationMs * n * 100 / (100 + row.training.trainSpeed) / 1000) * 1000);
        }
    }
    return { rows, combined: { groups, count, cost, powerGain, attackGain, defenseGain, healthGain, loadGain, durationMs }, readiness: { groups: readinessGroups, training, treatment, totalWork, readyCount, promoteCount, trainCount, treatCount, cost: Object.fromEntries(resources.map(k => [k, s.resources[k] - remaining[k]])), durationMs: finishMs, campAfter: free } };
}

},
"./palaceRecovery":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PALACE_RECOVERY_RULES = exports.PALACE_RECOVERY_BASIS = void 0;
exports.palaceRecovery = palaceRecovery;
exports.palaceRecoveryView = palaceRecoveryView;
// Server-owned virtual recovery rules. No fatalities or discarded units.
// Freeze the ruleset at dispatch: old rounds retain their original full-ready return.
exports.PALACE_RECOVERY_BASIS = 'FIELD_RECOVERY_V1';
exports.PALACE_RECOVERY_RULES = { basis: exports.PALACE_RECOVERY_BASIS, stepMs: 15 * 60 * 1000, stepBps: 100, maxBps: 1200 };
const sum = (units) => Object.values(units).reduce((a, b) => a + b, 0);
const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;
/** Allocate the exact whole-army treatment count proportionally by tier.
 * Largest remainder, then stable key order: insertion order cannot change the result.
 */
function palaceRecovery(units, presenceMs, basis) {
    const total = sum(units), duration = Math.max(0, presenceMs);
    const rateBps = basis === exports.PALACE_RECOVERY_BASIS ? Math.min(exports.PALACE_RECOVERY_RULES.maxBps, Math.floor(duration / exports.PALACE_RECOVERY_RULES.stepMs) * exports.PALACE_RECOVERY_RULES.stepBps) : 0;
    const wounded = Math.floor(total * rateBps / 10000), woundedUnits = {}, readyUnits = {};
    const rows = Object.entries(units).map(([key, count]) => ({ key, count, base: total ? Math.floor(wounded * count / total) : 0, remainder: total ? wounded * count % total : 0 }));
    rows.sort((a, b) => b.remainder - a.remainder || order(a.key, b.key));
    let residual = wounded - rows.reduce((n, r) => n + r.base, 0);
    for (const row of rows) {
        const n = row.base + (residual > 0 ? 1 : 0);
        if (residual > 0)
            residual--;
        if (n)
            woundedUnits[row.key] = n;
        if (row.count - n)
            readyUnits[row.key] = row.count - n;
    }
    return { basis: basis ?? 'LEGACY_FULL_READY', presenceMs: duration, rateBps, total, ready: total - wounded, wounded, woundedUnits, readyUnits };
}
function palaceRecoveryView(d, units, cutoff, now) {
    const leaveAtMs = d.recallAtMs ?? cutoff;
    return { ...palaceRecovery(units, Math.max(0, leaveAtMs - d.arrivesAtMs), d.recoveryBasis), leaveAtMs, returnAtMs: d.returnAtMs,
        phase: now >= d.returnAtMs ? 'RETURN_DUE' : now >= leaveAtMs ? 'CONFIRMED' : 'FORECAST' };
}

},
"./hospital":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.healingJob = exports.hospitalCapacity = exports.validHospitalPriority = exports.HOSPITAL_PRIORITIES = void 0;
exports.treatmentTerms = treatmentTerms;
exports.treatmentQuote = treatmentQuote;
exports.hospitalView = hospitalView;
exports.checkTreatmentJob = checkTreatmentJob;
// All units are fictional counters. One hospital queue; no unit is discarded by overflow.
const palaceRecovery_1 = require("./palaceRecovery");
const strategy_1 = require("./strategy");
exports.HOSPITAL_PRIORITIES = ['FAST', 'ELITE', 'BALANCED'];
const keys = ['wheat', 'iron', 'gold'];
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
const count = (u) => Object.values(u).reduce((a, b) => a + b, 0);
const validKey = (v) => /^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/.test(v);
const integer = (n, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
const validHospitalPriority = (v) => exports.HOSPITAL_PRIORITIES.includes(v);
exports.validHospitalPriority = validHospitalPriority;
const hospitalCapacity = (s) => 500 * s.buildings.HOSPITAL + 75 * s.buildings.HOSPITAL ** 2 + 5000 * (s.hazm?.HOSPITAL ?? 0);
exports.hospitalCapacity = hospitalCapacity;
const healingJob = (j) => j.kind === 'HEAL' || j.kind === 'HEAL_GROUP';
exports.healingJob = healingJob;
function treatmentTerms(units) {
    const cost = zero();
    let durationMs = 0;
    for (const [key, n] of Object.entries(units)) {
        const [type, tier] = key.split(':'), q = (0, strategy_1.troopWorkTerms)(type, Number(tier), n, true);
        for (const k of keys)
            cost[k] += q.cost[k];
        durationMs += q.durationMs;
    }
    return { cost, durationMs };
}
function treatmentQuote(s, priority, requested, now) {
    if (!(0, exports.validHospitalPriority)(priority) || !integer(requested, 1, 10000))
        throw Error('INVALID_TREATMENT');
    const rows = Object.entries(s.troops).filter(([k, v]) => validKey(k) && v.wounded > 0).map(([key, v]) => {
        const [t, l] = key.split(':'), tier = Number(l), q = (0, strategy_1.troopWorkTerms)(t, tier, 1, true);
        return { key, tier, count: v.wounded, unit: q.cost, ms: q.durationMs, power: (0, strategy_1.troopStats)(t, tier).power };
    });
    // FAST minimizes treatment time; ELITE recovers highest power per unit; BALANCED rotates equally through stacks.
    rows.sort((a, b) => (priority === 'FAST' ? a.ms - b.ms : priority === 'ELITE' ? b.power - a.power : 0) || a.key.localeCompare(b.key));
    const limit = Math.min((0, exports.hospitalCapacity)(s), (0, strategy_1.troopBatchLimit)(s, 'INFANTRY', 'HEAL')), stock = rows.reduce((n, r) => n + r.count, 0);
    const cap = Math.min(requested, limit, stock), budget = { ...s.resources }, units = {};
    let n = 0;
    const take = (r, maximum) => {
        const affordable = Math.min(...keys.map(k => r.unit[k] ? Math.floor(budget[k] / r.unit[k]) : 10000));
        const amount = Math.min(maximum, r.count - (units[r.key] ?? 0), affordable, cap - n);
        if (amount <= 0)
            return 0;
        units[r.key] = (units[r.key] ?? 0) + amount;
        n += amount;
        for (const k of keys)
            budget[k] -= amount * r.unit[k];
        return amount;
    };
    if (priority === 'BALANCED') {
        // Bounded by requested <=10k; no unbounded work on malformed/legacy long queues.
        while (n < cap) {
            let moved = 0;
            for (const r of rows) {
                moved += take(r, 1);
                if (n === cap)
                    break;
            }
            if (!moved)
                break;
        }
    }
    else
        for (const r of rows) {
            take(r, cap - n);
            if (n === cap)
                break;
        }
    const terms = treatmentTerms(units), blockers = [];
    if ((0, strategy_1.jobQueueBusy)(s, 'HEAL_GROUP', 'HOSPITAL'))
        blockers.push('QUEUE_BUSY');
    if (!stock)
        blockers.push('NOT_ENOUGH_WOUNDED');
    if (requested > limit)
        blockers.push('CAPACITY');
    if (n < requested && stock >= requested && requested <= limit)
        blockers.push('INSUFFICIENT_RESOURCES');
    if (n < requested && stock < requested)
        blockers.push('NOT_ENOUGH_WOUNDED');
    return { priority, requested, limit, stock, max: n, units, ...terms, effectiveMs: Math.max(1000, Math.ceil(terms.durationMs * 100 / (100 + (0, strategy_1.modifiers)(s, now).totals.HEAL) / 1000) * 1000), eligible: n === requested && !blockers.length, blockers };
}
function hospitalView(s, now) {
    const waiting = Object.values(s.troops).reduce((n, t) => n + t.wounded, 0), active = s.jobs.find(exports.healingJob) ?? null, healing = active?.amount ?? 0, capacity = (0, exports.hospitalCapacity)(s);
    const admitted = Math.min(waiting, Math.max(0, capacity - healing)), limit = Math.min(waiting, (0, strategy_1.troopBatchLimit)(s, 'INFANTRY', 'HEAL'), capacity);
    const options = limit > 0 ? exports.HOSPITAL_PRIORITIES.map(p => {
        const q = treatmentQuote(s, p, limit, now);
        return q.max > 0 && q.max !== limit ? treatmentQuote(s, p, q.max, now) : q;
    }) : [];
    const duty = s.palaceDuty, care = duty ? (0, palaceRecovery_1.palaceRecoveryView)(duty, duty.units, duty.endsAtMs, now) : null;
    const palaceIncoming = care && care.phase === 'CONFIRMED' ? care.wounded : 0;
    const incoming = palaceIncoming + [...([s.cityMarch, ...(s.extraCityMarches ?? []), s.rallyDuty, s.supportDuty].filter(t => t?.returnAtMs != null))].reduce((n, t) => n + count(t.wounded), 0);
    const palaceArrival = care && care.phase === 'CONFIRMED' && care.wounded > 0 ? { returnAtMs: care.returnAtMs, units: care.woundedUnits, count: care.wounded, ...treatmentTerms(care.woundedUnits) } : null;
    // Snapshot pressure only: future treatment/upgrade orders may change available space.
    const overflowIfArrivedNow = Math.max(0, waiting + healing + incoming - capacity);
    return { capacity, admitted, overflow: waiting - admitted, waiting, healing, incoming, palaceIncoming, palaceArrival, overflowIfArrivedNow, active, limit: (0, strategy_1.troopBatchLimit)(s, 'INFANTRY', 'HEAL'), options };
}
function checkTreatmentJob(s, j) {
    if (j.kind !== 'HEAL_GROUP') {
        if (j.treatment !== undefined)
            throw Error('TREATMENT_INTEGRITY');
        return;
    }
    const u = j.treatment;
    if (!u || typeof u !== 'object' || Array.isArray(u) || Object.keys(u).length < 1 || Object.keys(u).length > 40 || Object.entries(u).some(([k, n]) => !validKey(k) || !s.troops[k] || !integer(n, 1, 10000)) || count(u) !== j.amount || j.amount > (0, strategy_1.troopBatchLimit)(s, 'INFANTRY', 'HEAL') || j.amount > (0, exports.hospitalCapacity)(s) || j.target !== 'HOSPITAL' || j.source !== undefined)
        throw Error('TREATMENT_INTEGRITY');
    const q = treatmentTerms(u);
    if (keys.some(k => q.cost[k] !== j.cost[k]) || j.endsAtMs - j.startsAtMs > q.durationMs)
        throw Error('TREATMENT_INTEGRITY');
}

},
"./warLoot":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WAR_LOOT_RULES = void 0;
exports.treasuryProtection = treasuryProtection;
exports.protectionView = protectionView;
exports.lootCapacity = lootCapacity;
exports.checkLootResources = checkLootResources;
exports.checkLootReceipt = checkLootReceipt;
exports.checkLootDuty = checkLootDuty;
exports.emptyLoot = emptyLoot;
exports.settleLoot = settleLoot;
const engine_1 = require("./engine");
const heritage_1 = require("./heritage");
const strategy_1 = require("./strategy");
exports.WAR_LOOT_RULES = { version: 1, exposedPercent: 10, maxBalance: 1_000_000_000_000, maxCargo: 5_000_000 };
const keys = ['wheat', 'iron', 'gold'];
const buildings = ['FARM_1', 'MINE_1', 'GOLD_1'];
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
const sum = (r) => keys.reduce((n, k) => n + r[k], 0);
const int = (n, min, max) => typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
function treasuryProtection(s) {
    return Object.fromEntries(keys.map((k, i) => [k, (0, heritage_1.storageCapacity)(s, s.buildings[buildings[i]], buildings[i])]));
}
function protectionView(s) {
    const limits = treasuryProtection(s), protectedBalance = zero(), exposed = zero();
    for (const k of keys) {
        protectedBalance[k] = Math.min(s.resources[k], limits[k]);
        exposed[k] = s.resources[k] - protectedBalance[k];
    }
    return { limits, protected: protectedBalance, exposed, exposedPercent: exports.WAR_LOOT_RULES.exposedPercent };
}
function lootCapacity(units, wounded) {
    const n = Object.entries(units).reduce((a, [key, n]) => { const [t, l] = key.split(':'); return a + (n - (wounded[key] ?? 0)) * (0, strategy_1.troopStats)(t, Number(l)).load; }, 0);
    if (!int(n, 0, exports.WAR_LOOT_RULES.maxCargo))
        throw Error('WAR_LOOT_INTEGRITY');
    return n;
}
function checkLootResources(r) {
    const x = r;
    if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).length !== 3 || keys.some(k => !int(x[k], 0, exports.WAR_LOOT_RULES.maxBalance)))
        throw Error('WAR_LOOT_INTEGRITY');
    return x;
}
function checkLootReceipt(r, canTransfer, expectedCapacity) {
    const x = r;
    if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).length !== 2 || !int(x.capacity, 0, exports.WAR_LOOT_RULES.maxCargo) || !canTransfer && x.capacity !== 0 || expectedCapacity !== undefined && x.capacity !== expectedCapacity)
        throw Error('WAR_LOOT_INTEGRITY');
    const res = checkLootResources(x.resources);
    if (sum(res) > x.capacity || !canTransfer && sum(res) !== 0)
        throw Error('WAR_LOOT_INTEGRITY');
}
function checkLootDuty(d) {
    if (d.lootVersion === undefined) {
        if (d.lootProtection !== undefined)
            throw Error('WAR_LOOT_INTEGRITY');
        return;
    }
    if (d.lootVersion !== 1)
        throw Error('WAR_LOOT_INTEGRITY');
    if (d.role === 'DEFENDER') {
        checkLootResources(d.lootProtection);
        if (keys.some(k => d.lootProtection[k] > 1_000_000))
            throw Error('WAR_LOOT_INTEGRITY');
    }
    else if (d.lootProtection !== undefined)
        throw Error('WAR_LOOT_INTEGRITY');
}
function emptyLoot() { return { capacity: 0, resources: zero() }; }
// Integer largest-remainder apportioning with recipient caps; products bounded by 5e6².
function apportion(total, caps) {
    const cap = caps.reduce((a, b) => a + b, 0), n = Math.min(total, cap);
    if (!cap)
        return caps.map(() => 0);
    const out = caps.map(x => Math.floor(n * x / cap));
    let left = n - out.reduce((a, b) => a + b, 0);
    const order = caps.map((c, i) => ({ i, rem: (n * c) % cap })).sort((a, b) => b.rem - a.rem || a.i - b.i);
    for (const { i } of order)
        if (left && out[i] < caps[i]) {
            out[i]++;
            left--;
        }
    if (left)
        throw Error('WAR_LOOT_INTEGRITY');
    return out;
}
/** Commit in same trusted transaction as battle. No client or pending production is used.
 * Limit by unprotected resources, surviving fictional cargo and receiving balance headroom.
 * Resource and member distributions deterministic; transfer at confirmed settlement (not on phone/return). */
function settleLoot(defender, protection, participants, battleId, now, win) {
    checkLootResources(protection);
    const ordered = [...participants].sort((a, b) => a.id.localeCompare(b.id)), receipts = new Map();
    if (!ordered.length || ordered.length > 5 || new Set(ordered.map(p => p.id)).size !== ordered.length || ordered.some(p => p.state === defender) || new Set(ordered.map(p => p.state)).size !== ordered.length)
        throw Error('WAR_LOOT_INTEGRITY');
    for (const p of ordered)
        receipts.set(p.id, { capacity: win ? lootCapacity(p.units, p.wounded) : 0, resources: zero() });
    const capacity = ordered.reduce((n, p) => n + receipts.get(p.id).capacity, 0), loss = { capacity, resources: zero() };
    if (!win)
        return { receipts, loss };
    if (capacity > exports.WAR_LOOT_RULES.maxCargo)
        throw Error('WAR_LOOT_INTEGRITY');
    const before = { ...defender.resources }, balances = ordered.map(p => ({ ...p.state.resources })), remaining = ordered.map(p => receipts.get(p.id).capacity);
    const exposure = keys.map(k => Math.min(capacity, Math.floor(Math.max(0, before[k] - protection[k]) * exports.WAR_LOOT_RULES.exposedPercent / 100)));
    const budgets = apportion(capacity, exposure);
    for (const [idx, k] of keys.entries()) {
        const allocations = apportion(budgets[idx], ordered.map((p, i) => Math.min(remaining[i], exports.WAR_LOOT_RULES.maxBalance - p.state.resources[k])));
        for (const [i, p] of ordered.entries()) {
            const n = allocations[i];
            p.state.resources[k] += n;
            remaining[i] -= n;
            receipts.get(p.id).resources[k] = n;
            loss.resources[k] += n;
        }
        defender.resources[k] -= loss.resources[k];
    }
    for (const [i, p] of ordered.entries()) {
        checkLootReceipt(receipts.get(p.id), true);
        (0, engine_1.recordTreasury)(p.state, balances[i], 'war:' + battleId, 'WAR_LOOT_GAIN', battleId, Math.max(now, p.state.production.atMs));
    }
    checkLootReceipt(loss, true);
    (0, engine_1.recordTreasury)(defender, before, 'war:' + battleId, 'WAR_LOOT_LOSS', battleId, Math.max(now, defender.production.atMs));
    return { receipts, loss };
}

},
"./matchup":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MATCHUP_RULES = void 0;
exports.profileFor = profileFor;
exports.checkProfile = checkProfile;
exports.sameProfile = sameProfile;
exports.matchupBasisPoints = matchupBasisPoints;
exports.resolveMatch = resolveMatch;
exports.checkMatch = checkMatch;
exports.includesSide = includesSide;
exports.matchingSides = matchingSides;
// Abstract game-only class interaction. New adaptive doctrine trades static bonuses for a signed matchup modifier.
// No opponent's profile appears in dispatch quotations.
exports.MATCHUP_RULES = { version: 1, maxBasisPoints: 1200 };
const int = (n, max = Number.MAX_SAFE_INTEGER) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
const sum = (p) => p.infantry + p.cavalry + p.archer;
const fields = (x, names) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === names.length && names.every(k => Object.hasOwn(x, k));
function profileFor(terms, mode) {
    const c = terms.doctrine.counts, scale = mode === 'RALLY_DEFENSE' ? 160 : mode === 'SUPPORT' ? 80 : 100;
    return { infantry: c.INFANTRY, cavalry: c.CAVALRY, archer: c.ARCHER, troopScore: Math.floor((mode === 'ATTACK' ? terms.attack : terms.defense) * scale / 100), adaptive: terms.doctrine.doctrine === 'ADAPTIVE' };
}
function checkProfile(p, score, count, units, doctrine, troopBound = score) {
    const x = p;
    if (!fields(x, ['infantry', 'cavalry', 'archer', 'troopScore', 'adaptive']) || !int(x.infantry, 10000) || !int(x.cavalry, 10000) || !int(x.archer, 10000) || sum(x) > 10000 || !int(x.troopScore, Math.min(score, troopBound)) || typeof x.adaptive !== 'boolean' || sum(x) === 0 && x.troopScore !== 0 || count !== undefined && sum(x) !== count || doctrine !== undefined && x.adaptive !== (doctrine === 'ADAPTIVE'))
        throw Error('MATCHUP_PROFILE_INTEGRITY');
    if (units) {
        let i = 0, c = 0, a = 0;
        for (const [k, n] of Object.entries(units)) {
            if (k.startsWith('INFANTRY:'))
                i += n;
            else if (k.startsWith('CAVALRY:'))
                c += n;
            else if (k.startsWith('ARCHER:'))
                a += n;
        }
        if (i !== x.infantry || c !== x.cavalry || a !== x.archer)
            throw Error('MATCHUP_PROFILE_INTEGRITY');
    }
    return x;
}
function sameProfile(a, b) { return !a || !b ? a === b : a.infantry === b.infantry && a.cavalry === b.cavalry && a.archer === b.archer && a.troopScore === b.troopScore && a.adaptive === b.adaptive; }
const normalize = (s) => ({ score: s.score, profile: { infantry: s.profile.infantry, cavalry: s.profile.cavalry, archer: s.profile.archer, troopScore: s.profile.troopScore, adaptive: s.profile.adaptive } });
const sorted = (xs) => xs.map(normalize).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
const aggregate = (xs) => xs.reduce((p, s) => ({ infantry: p.infantry + s.profile.infantry, cavalry: p.cavalry + s.profile.cavalry, archer: p.archer + s.profile.archer, troopScore: 0, adaptive: false }), { infantry: 0, cavalry: 0, archer: 0, troopScore: 0, adaptive: false });
function matchupBasisPoints(own, other) {
    const den = sum(own) * sum(other);
    if (!own.adaptive || !den)
        return 0;
    // Original rock-paper-scissors interaction among fictional game classes.
    const wins = own.infantry * other.cavalry + own.cavalry * other.archer + own.archer * other.infantry;
    const losses = own.infantry * other.archer + own.cavalry * other.infantry + own.archer * other.cavalry;
    return Math.trunc((wins - losses) * exports.MATCHUP_RULES.maxBasisPoints / den);
}
const delta = (p, other) => {
    const bp = matchupBasisPoints(p, other), q = Math.floor(p.troopScore / 10000), r = p.troopScore % 10000;
    return q * bp + Math.trunc(r * bp / 10000);
};
function resolveMatch(attackers, defenders) {
    if (!attackers.length || attackers.length > 5 || !defenders.length || defenders.length > 3)
        throw Error('MATCHUP_SIDE_INTEGRITY');
    const all = [...attackers, ...defenders];
    for (const x of all) {
        if (!x || !int(x.score))
            throw Error('MATCHUP_SIDE_INTEGRITY');
        if (x.profile !== undefined)
            checkProfile(x.profile, x.score);
    }
    // A battle dispatched by an older revision preserves the original exact rules.
    if (all.some(x => x.profile === undefined) || !all.some(x => x.profile.adaptive))
        return undefined;
    const a = sorted(attackers), d = sorted(defenders), ap = aggregate(a), dp = aggregate(d);
    const attackRaw = a.reduce((n, x) => n + x.score, 0), defenseRaw = d.reduce((n, x) => n + x.score, 0);
    const attackDelta = a.reduce((n, x) => n + delta(x.profile, dp), 0), defenseDelta = d.reduce((n, x) => n + delta(x.profile, ap), 0);
    const attackEffective = attackRaw + attackDelta, defenseEffective = defenseRaw + defenseDelta;
    if (!int(attackRaw) || !int(defenseRaw) || !int(attackEffective) || !int(defenseEffective))
        throw Error('MATCHUP_SCORE_INTEGRITY');
    return { version: 1, attackers: a, defenders: d, attackRaw, defenseRaw, attackDelta, defenseDelta, attackEffective, defenseEffective, attackerWon: attackEffective > defenseEffective };
}
function checkMatch(raw, attack, defense, attackerWon) {
    const m = raw;
    if (!fields(m, ['version', 'attackers', 'defenders', 'attackRaw', 'defenseRaw', 'attackDelta', 'defenseDelta', 'attackEffective', 'defenseEffective', 'attackerWon']) || !Array.isArray(m.attackers) || !Array.isArray(m.defenders) || [...m.attackers, ...m.defenders].some(x => !fields(x, ['score', 'profile'])))
        throw Error('MATCHUP_RESULT_INTEGRITY');
    const r = resolveMatch(m.attackers, m.defenders);
    if (!r || m.version !== 1 || m.attackRaw !== attack || m.defenseRaw !== defense || m.attackRaw !== r.attackRaw || m.defenseRaw !== r.defenseRaw || m.attackDelta !== r.attackDelta || m.defenseDelta !== r.defenseDelta || m.attackEffective !== r.attackEffective || m.defenseEffective !== r.defenseEffective || m.attackerWon !== r.attackerWon || attackerWon !== undefined && r.attackerWon !== attackerWon)
        throw Error('MATCHUP_RESULT_INTEGRITY');
    return r;
}
function includesSide(xs, score, profile) { return xs.some(x => x.score === score && sameProfile(x.profile, profile)); }
function matchingSides(a, b) { if (a.length !== b.length || a.some(x => !x.profile) || b.some(x => !x.profile))
    return false; return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b)); }

},
"./garrison":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stationedBusy = exports.stationedCount = exports.GARRISON_ACTIONS = void 0;
exports.stationQuote = stationQuote;
exports.stationGarrison = stationGarrison;
exports.replenishQuote = replenishQuote;
exports.replenishGarrison = replenishGarrison;
exports.releaseGarrison = releaseGarrison;
exports.defenseSelection = defenseSelection;
exports.reserveDefense = reserveDefense;
exports.restoreStanding = restoreStanding;
exports.checkStandingDuty = checkStandingDuty;
exports.checkStandingGarrison = checkStandingGarrison;
exports.garrisonView = garrisonView;
exports.garrisonPlanning = garrisonPlanning;
exports.garrisonStrength = garrisonStrength;
exports.setGarrisonPlan = setGarrisonPlan;
const warProperties_1 = require("./warProperties");
const formations_1 = require("./formations");
const cityMarch_1 = require("./cityMarch");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const frontier_1 = require("./frontier");
exports.GARRISON_ACTIONS = ['SET_GARRISON_PLAN', 'STATION_CITY_GARRISON', 'REPLENISH_CITY_GARRISON', 'RELEASE_CITY_GARRISON'];
const count = (units) => Object.values(units).reduce((n, v) => n + v, 0);
const stationedCount = (s) => count(s.standingGarrison?.units ?? {});
exports.stationedCount = stationedCount;
const stationedBusy = (s, slot, hero) => !!s.standingGarrison && (slot > 0 && s.standingGarrison.slot === slot || hero > 0 && s.standingGarrison.hero === hero);
exports.stationedBusy = stationedBusy;
const fail = (code) => { throw Error(code); };
function reserve(s, units) {
    for (const [k, n] of Object.entries(units))
        if (!s.troops[k] || s.troops[k].available < n)
            fail('GARRISON_RESERVATION_INTEGRITY');
    for (const [k, n] of Object.entries(units))
        s.troops[k].available -= n;
}
function stationQuote(s, slot) {
    const f = (0, formations_1.formationSummary)(s, slot), blockers = [];
    if (!s.home || s.buildings.CASTLE < cityMarch_1.MARCH_RULES.castle)
        blockers.push('MARCH_CASTLE_REQUIRED');
    if (s.standingGarrison)
        blockers.push('GARRISON_ALREADY_STATIONED');
    if ((0, cityMarch_1.hasIncoming)(s) || s.rallyDuty?.role === 'DEFENDER')
        blockers.push('MARCH_PARTY_BUSY');
    if (!f.ready || f.count < cityMarch_1.MARCH_RULES.minUnits || !f.hero)
        blockers.push('FORMATION_NOT_READY');
    if ((0, cityMarch_1.marchSlotBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    return { slot, count: f.count, hero: f.hero, eligible: !blockers.length, blockers };
}
function stationGarrison(s, slot, now) {
    const q = stationQuote(s, slot);
    if (!q.eligible)
        fail(q.blockers[0]);
    const units = { ...(0, formations_1.getFormation)(s, slot).units };
    reserve(s, units);
    s.cityGarrison = slot;
    s.standingGarrison = { slot, hero: q.hero, units, assignedAtMs: now };
}
function replenishQuote(s) {
    const g = s.standingGarrison;
    if (!g)
        return { units: {}, count: 0, target: 0, missing: 0, eligible: false };
    const f = (0, formations_1.getFormation)(s, g.slot), units = {};
    let room = (0, formations_1.formationCapacity)(s) - (0, exports.stationedCount)(s);
    for (const [k, n] of Object.entries(f.units).sort(([a], [b]) => a.localeCompare(b))) {
        const amount = Math.min(room, Math.max(0, n - (g.units[k] ?? 0)), s.troops[k]?.available ?? 0);
        if (amount > 0) {
            units[k] = amount;
            room -= amount;
        }
    }
    return { units, count: count(units), target: count(f.units), missing: Math.max(0, count(f.units) - (0, exports.stationedCount)(s)), eligible: count(units) > 0 && !(0, cityMarch_1.hasIncoming)(s) && s.rallyDuty?.role !== 'DEFENDER' };
}
function replenishGarrison(s) {
    const g = s.standingGarrison, q = replenishQuote(s);
    if (!g || !q.eligible)
        return fail('GARRISON_REPLENISH_UNAVAILABLE');
    reserve(s, q.units);
    for (const [k, n] of Object.entries(q.units))
        g.units[k] = (g.units[k] ?? 0) + n;
    return q.count;
}
function releaseGarrison(s) {
    const g = s.standingGarrison;
    if (!g || (0, cityMarch_1.hasIncoming)(s) || s.rallyDuty?.role === 'DEFENDER')
        return fail('GARRISON_RELEASE_UNAVAILABLE');
    for (const [k, n] of Object.entries(g.units))
        s.troops[k].available += n;
    delete s.standingGarrison;
    // Deliberately leave the chosen ordinary garrison slot unchanged.
}
// A single canonical selection serves both an actual reservation and the read-only readiness view.
function defenseSelection(s) {
    const standing = s.standingGarrison;
    if (standing)
        return { slot: standing.slot, hero: standing.hero, units: { ...standing.units }, standingSince: standing.assignedAtMs };
    const slot = s.cityGarrison ?? 1, f = (0, formations_1.getFormation)(s, slot), ready = slot > 0 && (0, formations_1.formationSummary)(s, slot).ready && !!f.hero && !(0, cityMarch_1.marchSlotBusy)(s, slot, f.hero);
    return { slot: ready ? slot : 0, hero: ready ? f.hero : 0, units: ready ? { ...f.units } : {} };
}
function reserveDefense(s) {
    const guard = defenseSelection(s);
    if (s.standingGarrison)
        delete s.standingGarrison;
    else
        reserve(s, guard.units);
    return guard;
}
function restoreStanding(s, t) {
    if (t.standingSince === undefined)
        return false;
    if (t.role !== 'DEFENDER' || s.standingGarrison || s.cityGarrison !== t.slot)
        fail('GARRISON_PAIR_INTEGRITY');
    const units = {};
    for (const [k, n] of Object.entries(t.units)) {
        const w = t.wounded[k] ?? 0;
        s.troops[k].wounded += w;
        if (n > w)
            units[k] = n - w;
    }
    if (count(units))
        s.standingGarrison = { slot: t.slot, hero: t.hero, units, assignedAtMs: t.standingSince };
    return true;
}
function checkStandingDuty(s, t, at) {
    if (t.standingSince === undefined)
        return;
    if (t.role !== 'DEFENDER' || s.standingGarrison || s.cityGarrison !== t.slot || !Number.isSafeInteger(t.standingSince) || t.standingSince < 0 || t.standingSince > at || t.slot < 1 || t.hero < 1)
        fail('GARRISON_PAIR_INTEGRITY');
    const f = (0, formations_1.getFormation)(s, t.slot);
    if (f.hero !== t.hero || Object.entries(t.units).some(([k, n]) => n > (f.units[k] ?? 0)))
        fail('GARRISON_PAIR_INTEGRITY');
}
function checkStandingGarrison(s) {
    const g = s.standingGarrison;
    if (g === undefined)
        return;
    if (!g || Array.isArray(g) || typeof g !== 'object' || Object.keys(g).length !== 4 || !s.home || s.buildings.CASTLE < cityMarch_1.MARCH_RULES.castle || !Number.isSafeInteger(g.slot) || g.slot < 1 || g.slot > 3 || s.cityGarrison !== g.slot || !Number.isSafeInteger(g.hero) || g.hero < 1 || g.hero > 10 || !s.heroes[String(g.hero)]?.unlocked || !Number.isSafeInteger(g.assignedAtMs) || g.assignedAtMs < 0 || !g.units || typeof g.units !== 'object' || Array.isArray(g.units))
        fail('GARRISON_STATE_INTEGRITY');
    const f = (0, formations_1.getFormation)(s, g.slot);
    if (f.hero !== g.hero || count(g.units) < 1 || count(g.units) > (0, formations_1.formationCapacity)(s) || Object.entries(g.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !s.troops[k] || !Number.isSafeInteger(n) || n < 1 || n > (f.units[k] ?? 0)))
        fail('GARRISON_STATE_INTEGRITY');
    if ((0, cityMarch_1.hasIncoming)(s) || s.rallyDuty?.role === 'DEFENDER' || [...(0, cityMarch_1.cityDuties)(s), s.rallyDuty, s.supportDuty, s.landDuty, s.palaceDuty, s.wildlife?.active, (0, trials_1.trials)(s).active, (0, frontier_1.frontier)(s).active, ...(0, adventures_1.adventureState)(s).active].some(t => t && (t.slot === g.slot || t.hero === g.hero)))
        fail('GARRISON_STATE_INTEGRITY');
}
function garrisonView(s, now = s.production.atMs) {
    const g = s.standingGarrison;
    const defense = (0, cityMarch_1.cityDuties)(s).find(t => t.standingSince !== undefined) ?? (s.rallyDuty?.standingSince !== undefined ? s.rallyDuty : undefined);
    return { active: g ?? null, planning: garrisonPlanning(s), strength: garrisonStrength(s, now), committed: !!defense, stationed: (0, exports.stationedCount)(s), defenseScore: g ? (0, warProperties_1.corpsTerms)(s, g.slot, now, g.units, g.hero).defenseScore : null, replenish: replenishQuote(s), options: [1, 2, 3].map(slot => stationQuote(s, slot)), canRelease: !!g && !(0, cityMarch_1.hasIncoming)(s) && s.rallyDuty?.role !== 'DEFENDER' };
}
// The old standing reservation may be reused only in this private replacement plan.
function garrisonPlanning(s) {
    const locked = !s.home || s.buildings.CASTLE < cityMarch_1.MARCH_RULES.castle || (0, cityMarch_1.hasIncoming)(s) || s.rallyDuty?.role === 'DEFENDER';
    const open = { ...s, standingGarrison: undefined };
    const slots = locked ? [] : [1, 2, 3].filter(slot => !(0, cityMarch_1.marchSlotBusy)(open, slot, -1));
    const heroes = locked ? [] : Array.from({ length: 10 }, (_, i) => i + 1).filter(hero => s.heroes[String(hero)]?.unlocked && !(0, cityMarch_1.marchSlotBusy)(open, -1, hero));
    const supply = Object.fromEntries(Object.entries(s.troops)
        .filter(([key]) => /^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(key))
        .map(([key, t]) => [key, t.available + (s.standingGarrison?.units[key] ?? 0)]).filter(([, n]) => Number(n) > 0));
    return { slots, heroes, supply, capacity: (0, formations_1.formationCapacity)(s), minUnits: cityMarch_1.MARCH_RULES.minUnits };
}
function garrisonStrength(s, now) {
    const g = s.standingGarrison, { slot, hero, units } = defenseSelection(s);
    const terms = (0, warProperties_1.corpsTerms)(s, slot, now, units, hero);
    return { slot, hero, count: count(units), units, stationed: !!g,
        defense: terms.defenseScore, field: terms.fieldDefenseScore, walls: terms.walls,
        fortBonus: terms.fortification.garrisonBonus, health: terms.health, doctrine: terms.doctrine.doctrine };
}
function setGarrisonPlan(s, slot, hero, units, now) {
    if (!s.home || s.buildings.CASTLE < cityMarch_1.MARCH_RULES.castle)
        fail('MARCH_CASTLE_REQUIRED');
    if ((0, cityMarch_1.hasIncoming)(s) || s.rallyDuty?.role === 'DEFENDER')
        fail('MARCH_PARTY_BUSY');
    const planning = garrisonPlanning(s);
    if (!planning.slots.includes(slot))
        fail('FORMATION_OR_HERO_AWAY');
    if (!s.heroes[String(hero)]?.unlocked)
        fail('HERO_REQUIREMENTS');
    if (!planning.heroes.includes(hero))
        fail('FORMATION_OR_HERO_AWAY');
    const total = count(units);
    if (!Number.isSafeInteger(total) || total < planning.minUnits)
        fail('FORMATION_NOT_READY');
    if (total > planning.capacity)
        fail('FORMATION_CAPACITY');
    for (const [key, n] of Object.entries(units)) {
        if (!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(key) || !Number.isSafeInteger(n) || n < 1)
            fail('INVALID_GARRISON');
        if (n > (planning.supply[key] ?? 0))
            fail('NOT_ENOUGH_AVAILABLE');
    }
    const before = garrisonStrength(s, now);
    const old = s.standingGarrison?.units ?? {};
    const delta = Object.fromEntries([...new Set([...Object.keys(old), ...Object.keys(units)])].sort().map(key => [key, (old[key] ?? 0) - (units[key] ?? 0)]).filter(([, n]) => n !== 0));
    // All checks precede release. The chosen slot becomes the new replenish target.
    if (s.standingGarrison)
        releaseGarrison(s);
    (s.formations ?? (s.formations = {}))[String(slot)] = { hero, units: { ...units } };
    stationGarrison(s, slot, now);
    return { before, after: garrisonStrength(s, now), availableDelta: delta };
}

},
"./combatDoctrine":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fortificationCondition = exports.fortificationDamage = exports.fortificationLevel = exports.doctrineOf = exports.validDoctrine = exports.FORTIFICATION_RULES = exports.DOCTRINES = void 0;
exports.doctrineCatalog = doctrineCatalog;
exports.doctrineTerms = doctrineTerms;
exports.fortificationTerms = fortificationTerms;
exports.wearFortification = wearFortification;
exports.checkFortWear = checkFortWear;
exports.repairTerms = repairTerms;
exports.repairQuote = repairQuote;
exports.finishRepair = finishRepair;
exports.doctrineBusy = doctrineBusy;
exports.fortificationQuote = fortificationQuote;
exports.checkDoctrineState = checkDoctrineState;
exports.checkScoreBreakdown = checkScoreBreakdown;
exports.sameScoreBreakdown = sameScoreBreakdown;
exports.DOCTRINES = ['BALANCED', 'INFANTRY_GUARD', 'CAVALRY_WING', 'ARCHER_RANK', 'COMBINED_ARMS', 'ADAPTIVE'];
exports.FORTIFICATION_RULES = { max: 10, castleBase: 5, castleStep: 2, campBase: 2, campStep: 1, wallPercentPerLevel: 12, garrisonPercentPerLevel: 2, conditionMax: 10000, cityVictoryWear: 600, cityDefeatWear: 2000, rallyVictoryWear: 1000, rallyDefeatWear: 2800 };
const validDoctrine = (d) => exports.DOCTRINES.includes(d);
exports.validDoctrine = validDoctrine;
const doctrineOf = (s, slot) => s.warDoctrines?.[String(slot)] ?? 'BALANCED';
exports.doctrineOf = doctrineOf;
const fortificationLevel = (s) => s.fortificationLevel ?? 0;
exports.fortificationLevel = fortificationLevel;
const total = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const favored = {
    INFANTRY_GUARD: { type: 'INFANTRY', attack: 8, defense: 20 },
    CAVALRY_WING: { type: 'CAVALRY', attack: 20, defense: 6 },
    ARCHER_RANK: { type: 'ARCHER', attack: 16, defense: 12 }
};
function doctrineCatalog() { return exports.DOCTRINES.map(doctrine => ({ doctrine, focus: favored[doctrine]?.type ?? null, attackMax: favored[doctrine]?.attack ?? (doctrine === 'COMBINED_ARMS' ? 15 : 0), defenseMax: favored[doctrine]?.defense ?? (doctrine === 'COMBINED_ARMS' ? 18 : 0), matchup: doctrine === 'ADAPTIVE' })); }
function doctrineTerms(doctrine, rows) {
    const counts = { INFANTRY: 0, CAVALRY: 0, ARCHER: 0 };
    for (const r of rows)
        if (Object.hasOwn(counts, r.type))
            counts[r.type] += r.count;
    const count = Object.values(counts).reduce((a, b) => a + b, 0);
    // Combined arms requires real units of all three classes; token units give no meaningful bonus.
    const coverage = count ? Math.floor(100 * Math.min(...Object.values(counts)) / count) : 0;
    const focus = favored[doctrine];
    let attackBonus = 0, defenseBonus = 0, attackPercent = 0, defensePercent = 0;
    if (focus) {
        const selected = rows.filter(r => r.type === focus.type);
        attackPercent = focus.attack;
        defensePercent = focus.defense;
        attackBonus = Math.floor(total(selected, 'attack') * attackPercent / 100);
        defenseBonus = Math.floor(total(selected, 'defense') * defensePercent / 100);
    }
    else if (doctrine === 'COMBINED_ARMS') {
        attackPercent = Math.min(15, Math.floor(coverage * 15 / 30));
        defensePercent = Math.min(18, Math.floor(coverage * 18 / 30));
        attackBonus = Math.floor(total(rows, 'attack') * attackPercent / 100);
        defenseBonus = Math.floor(total(rows, 'defense') * defensePercent / 100);
    }
    return { doctrine, counts, coverage, attackPercent, defensePercent, attackBonus, defenseBonus };
}
const fortificationDamage = (s) => s.fortificationDamage ?? 0;
exports.fortificationDamage = fortificationDamage;
const fortificationCondition = (s) => exports.FORTIFICATION_RULES.conditionMax - (0, exports.fortificationDamage)(s);
exports.fortificationCondition = fortificationCondition;
function fortificationTerms(level, walls, fieldDefense, condition = 10000) {
    return { level, condition, wallBonus: Math.floor(walls * level * exports.FORTIFICATION_RULES.wallPercentPerLevel * condition / 1000000), garrisonBonus: Math.floor(fieldDefense * level * exports.FORTIFICATION_RULES.garrisonPercentPerLevel * condition / 1000000) };
}
function wearFortification(s, b, kind, defenderWon) {
    if (!b || b.fortificationLevel === 0 || b.fortificationCondition === undefined)
        return undefined; // legacy battles preserve pre-0.5.66 condition
    const expected = kind === 'CITY' ? (defenderWon ? exports.FORTIFICATION_RULES.cityVictoryWear : exports.FORTIFICATION_RULES.cityDefeatWear) : (defenderWon ? exports.FORTIFICATION_RULES.rallyVictoryWear : exports.FORTIFICATION_RULES.rallyDefeatWear);
    const damage = Math.min(b.fortificationCondition, expected), before = (0, exports.fortificationCondition)(s);
    // Repair projects subtract a reserved amount of damage; battle wear is additive and bounded by the original snapshot.
    if (before < b.fortificationCondition || damage > before)
        throw Error('FORTIFICATION_WEAR_INTEGRITY');
    if (damage > 0)
        s.fortificationDamage = (0, exports.fortificationDamage)(s) + damage;
    return { snapshotCondition: b.fortificationCondition, damage, before, after: before - damage };
}
function checkFortWear(w, b, kind, defenderWon) {
    const v = w, expected = kind === 'CITY' ? (defenderWon ? exports.FORTIFICATION_RULES.cityVictoryWear : exports.FORTIFICATION_RULES.cityDefeatWear) : (defenderWon ? exports.FORTIFICATION_RULES.rallyVictoryWear : exports.FORTIFICATION_RULES.rallyDefeatWear);
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== 4 || !b || b.fortificationLevel < 1 || v.snapshotCondition !== b.fortificationCondition || !Number.isSafeInteger(v.before) || v.before < v.snapshotCondition || v.before > 10000 || v.damage !== Math.min(v.snapshotCondition, expected) || v.after !== v.before - v.damage || v.after < 0)
        throw Error('FORTIFICATION_WEAR_INTEGRITY');
}
function repairTerms(level, damage) {
    return { resources: { wheat: Math.ceil(4000 * level ** 2 * damage / 10000), iron: Math.ceil(7000 * level ** 2 * damage / 10000), gold: Math.ceil(1500 * level ** 2 * damage / 10000) }, durationMs: Math.max(60000, Math.ceil(15 * 60000 * level * damage / 10000 / 1000) * 1000) };
}
function repairQuote(s) {
    const level = (0, exports.fortificationLevel)(s), damage = (0, exports.fortificationDamage)(s), q = repairTerms(level, damage), blockers = [];
    if (!level || !damage)
        blockers.push('FORTIFICATION_REPAIR_UNNEEDED');
    if (s.jobs.some(j => ['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR'].includes(j.kind)))
        blockers.push('QUEUE_BUSY');
    if (Object.keys(q.resources).some(k => s.resources[k] < q.resources[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { damage, condition: (0, exports.fortificationCondition)(s), ...q, active: s.jobs.find(j => j.kind === 'FORTIFICATION_REPAIR') ?? null, eligible: !blockers.length, blockers };
}
function finishRepair(s, j) {
    if (j.amount < 1 || j.amount > (0, exports.fortificationDamage)(s))
        throw Error('FORTIFICATION_REPAIR_INTEGRITY');
    s.fortificationDamage = (0, exports.fortificationDamage)(s) - j.amount;
}
function doctrineBusy(s, slot) {
    return [s.standingGarrison, s.cityMarch, ...(s.extraCityMarches ?? []), s.rallyDuty, s.supportDuty, s.landDuty, s.palaceDuty, s.wildlife?.active].some(d => d?.slot === slot);
}
function fortificationQuote(s) {
    const level = (0, exports.fortificationLevel)(s), next = level + 1, active = s.jobs.find(j => j.kind === 'FORTIFICATION') ?? null;
    const castle = exports.FORTIFICATION_RULES.castleBase + next * exports.FORTIFICATION_RULES.castleStep, camp = exports.FORTIFICATION_RULES.campBase + next * exports.FORTIFICATION_RULES.campStep;
    const resources = { wheat: 6000 * next ** 3, iron: 10000 * next ** 3, gold: 3500 * next ** 3 };
    const durationMs = next ** 2 * 30 * 60000;
    const blockers = [];
    if (level >= exports.FORTIFICATION_RULES.max)
        blockers.push('FORTIFICATION_MAX');
    if (s.buildings.CASTLE < castle || s.buildings.ROYAL_CAMP < camp)
        blockers.push('FORTIFICATION_REQUIREMENTS');
    if (s.jobs.some(j => ['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR'].includes(j.kind)))
        blockers.push('QUEUE_BUSY');
    if (Object.keys(resources).some(k => s.resources[k] < resources[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { level, next, castle, camp, resources, durationMs, condition: (0, exports.fortificationCondition)(s), repair: repairQuote(s), power: level ** 2 * 90, nextPower: Math.min(exports.FORTIFICATION_RULES.max, next) ** 2 * 90, active, eligible: !blockers.length, blockers };
}
function checkDoctrineState(s) {
    const level = (0, exports.fortificationLevel)(s), damage = (0, exports.fortificationDamage)(s);
    if (!Number.isSafeInteger(damage) || damage < 0 || damage > 10000 || s.fortificationDamage === null || level === 0 && damage !== 0)
        throw Error('FORTIFICATION_DAMAGE_INTEGRITY');
    if (s.fortificationLevel === null || !Number.isSafeInteger(level) || level < 0 || level > exports.FORTIFICATION_RULES.max || level > 0 && (s.buildings.CASTLE < exports.FORTIFICATION_RULES.castleBase + level * exports.FORTIFICATION_RULES.castleStep || s.buildings.ROYAL_CAMP < exports.FORTIFICATION_RULES.campBase + level * exports.FORTIFICATION_RULES.campStep))
        throw Error('FORTIFICATION_INTEGRITY');
    if (s.warDoctrines !== undefined && (!s.warDoctrines || typeof s.warDoctrines !== 'object' || Array.isArray(s.warDoctrines) || Object.entries(s.warDoctrines).some(([slot, d]) => !['1', '2', '3'].includes(slot) || !(0, exports.validDoctrine)(d))))
        throw Error('DOCTRINE_INTEGRITY');
    const jobs = s.jobs.filter(j => j.kind === 'FORTIFICATION' || j.kind === 'FORTIFICATION_REPAIR');
    if (jobs.length > 1 || jobs.length && s.jobs.some(j => j.kind === 'BUILD' || j.kind === 'HAZM'))
        throw Error('FORTIFICATION_QUEUE_INTEGRITY');
    if (jobs.length) {
        const j = jobs[0];
        if (j.kind === 'FORTIFICATION_REPAIR') {
            const q = repairTerms(level, j.amount);
            if (!level || j.target !== 'WALLS' || !Number.isSafeInteger(j.amount) || j.amount < 1 || j.amount > damage || j.source !== undefined || Object.entries(q.resources).some(([k, v]) => j.cost[k] !== v) || j.endsAtMs - j.startsAtMs > q.durationMs || j.endsAtMs < j.startsAtMs)
                throw Error('FORTIFICATION_REPAIR_INTEGRITY');
        }
        else {
            const q = fortificationQuote(s);
            if (j.target !== 'WALLS' || j.amount !== 1 || j.source !== undefined || level >= exports.FORTIFICATION_RULES.max || s.buildings.CASTLE < q.castle || s.buildings.ROYAL_CAMP < q.camp || Object.entries(q.resources).some(([k, v]) => j.cost[k] !== v) || j.endsAtMs - j.startsAtMs > q.durationMs || j.endsAtMs < j.startsAtMs)
                throw Error('FORTIFICATION_JOB_INTEGRITY');
        }
    }
}
function checkScoreBreakdown(b, score, mode, allowHostSupport = false) {
    const x = b;
    if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).length !== (x.fortificationCondition === undefined ? 9 : 10) || x.mode !== mode || !(0, exports.validDoctrine)(x.doctrine))
        throw Error('DOCTRINE_SCORE_INTEGRITY');
    for (const k of ['base', 'doctrineBonus', 'walls', 'fortificationLevel', 'fortificationBonus', 'scalePercent', 'score'])
        if (!Number.isSafeInteger(x[k]) || x[k] < 0)
            throw Error('DOCTRINE_SCORE_INTEGRITY');
    if (x.fortificationCondition !== undefined && (!Number.isSafeInteger(x.fortificationCondition) || x.fortificationCondition < 0 || x.fortificationCondition > 10000 || ['ATTACK', 'SUPPORT'].includes(mode)))
        throw Error('DOCTRINE_SCORE_INTEGRITY');
    if (x.fortificationLevel > 10 || ['BALANCED', 'ADAPTIVE'].includes(x.doctrine) && x.doctrineBonus !== 0 || x.doctrineBonus > Math.floor(x.base * 20 / 100) || x.scalePercent !== (mode === 'SUPPORT' ? 80 : mode === 'RALLY_DEFENSE' ? 160 : 100) || (['ATTACK', 'SUPPORT'].includes(mode) && (x.walls !== 0 || x.fortificationLevel !== 0 || x.fortificationBonus !== 0)) || x.fortificationLevel === 0 && x.fortificationBonus !== 0)
        throw Error('DOCTRINE_SCORE_INTEGRITY');
    if ((mode === 'CITY_DEFENSE' || mode === 'RALLY_DEFENSE') && x.fortificationBonus !== fortificationTerms(x.fortificationLevel, x.walls, x.base + x.doctrineBonus, x.fortificationCondition ?? 10000).wallBonus + fortificationTerms(x.fortificationLevel, x.walls, x.base + x.doctrineBonus, x.fortificationCondition ?? 10000).garrisonBonus)
        throw Error('DOCTRINE_SCORE_INTEGRITY');
    if (x.score !== Math.max(mode === 'SUPPORT' ? 1 : 0, Math.floor((x.base + x.doctrineBonus + x.walls + x.fortificationBonus) * x.scalePercent / 100)) || (allowHostSupport ? x.score > score : x.score !== score))
        throw Error('DOCTRINE_SCORE_INTEGRITY');
}
function sameScoreBreakdown(a, b) {
    if (!a || !b)
        return a === b;
    return Object.keys(a).every(k => a[k] === b[k]) && Object.keys(a).length === Object.keys(b).length;
}

},
"./reinforcements":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.supportLinks = exports.supportBusy = exports.supportAway = exports.supportCount = exports.supportAction = exports.SUPPORT_ACTIONS = exports.SUPPORT_RULES = void 0;
exports.supportEligibleAt = supportEligibleAt;
exports.threatened = threatened;
exports.supportQuote = supportQuote;
exports.supportLink = supportLink;
exports.dispatchSupport = dispatchSupport;
exports.supportReturnTiming = supportReturnTiming;
exports.verifySupportPair = verifySupportPair;
exports.boostSupportOutbound = boostSupportOutbound;
exports.extensionQuote = extensionQuote;
exports.extendStation = extendStation;
exports.verifySupportReturn = verifySupportReturn;
exports.boostSupportReturn = boostSupportReturn;
exports.beginSupportReturn = beginSupportReturn;
exports.returnSupport = returnSupport;
exports.checkSupportRecord = checkSupportRecord;
exports.checkSupportIndex = checkSupportIndex;
exports.checkSupportState = checkSupportState;
exports.supportView = supportView;
const matchup_1 = require("./matchup");
const combatDoctrine_1 = require("./combatDoctrine");
const world_1 = require("./world");
const alliance_1 = require("./alliance");
const kingdoms_1 = require("./kingdoms");
const formations_1 = require("./formations");
const warProperties_1 = require("./warProperties");
const cityMarch_1 = require("./cityMarch");
const marchBoosts_1 = require("./marchBoosts");
exports.SUPPORT_RULES = { castle: 8, maxCorps: 2, scorePercent: 80, historyLimit: 24, range: 120, stationMs: 24 * 3600000, maxStationMs: 7 * 24 * 3600000 };
exports.SUPPORT_ACTIONS = ['SEND_REINFORCEMENT', 'STATION_REINFORCEMENT', 'EXTEND_REINFORCEMENT', 'RECALL_REINFORCEMENT', 'DISMISS_REINFORCEMENT', 'BOOST_REINFORCEMENT'];
const supportAction = (v) => exports.SUPPORT_ACTIONS.includes(v);
exports.supportAction = supportAction;
const fail = (x) => { throw Error('SUPPORT_' + x); };
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (a) => !!a && typeof a === 'object' && !Array.isArray(a);
const exact = (a, keys) => map(a) && Object.keys(a).length === keys.length && keys.every(k => Object.hasOwn(a, k));
const point = (p) => exact(p, ['x', 'y']) && (0, world_1.validCoord)(p.x) && (0, world_1.validCoord)(p.y);
const same = (a, b) => a.x === b.x && a.y === b.y;
const xy = (p) => ({ x: p.x, y: p.y });
const supportCount = (u) => Object.values(u).reduce((a, b) => a + b, 0);
exports.supportCount = supportCount;
const supportAway = (s) => (0, exports.supportCount)(s.supportDuty?.units ?? {});
exports.supportAway = supportAway;
const supportBusy = (s, slot, hero) => !!s.supportDuty && (slot > 0 && s.supportDuty.slot === slot || hero > 0 && s.supportDuty.hero === hero);
exports.supportBusy = supportBusy;
const supportLinks = (s) => s.incomingSupports ?? [];
exports.supportLinks = supportLinks;
// Arrival is inclusive, station expiry is exclusive, in both projection and settlement.
function supportEligibleAt(link, at) {
    return link.arriveAtMs <= at && (link.kind !== 'STANDING' || link.stationUntilMs > at);
}
function threatened(s) {
    const c = (0, cityMarch_1.cityDuties)(s).find(t => t.role === 'DEFENDER' && t.returnAtMs === null);
    if (c)
        return { id: c.id, kind: 'CITY', endsAtMs: c.arriveAtMs };
    const r = s.rallyDuty;
    if (r?.role === 'DEFENDER' && r.arriveAtMs !== null)
        return { id: r.id, kind: 'RALLY', endsAtMs: r.arriveAtMs };
    return null;
}
function supportQuote(source, host, slot, now, allied, standing = false) {
    const f = (0, formations_1.formationSummary)(source, slot), t = (0, warProperties_1.corpsTerms)(source, slot, now);
    const dist = source.home && host?.home ? (0, world_1.distance)(source.home, host.home) : 0, speed = t.speed || 8, durationMs = source.home && host?.home ? (0, cityMarch_1.marchDuration)(source.home, host.home, speed) : 0;
    const cost = { wheat: 80 + f.count + dist * 4 + (standing ? 2 * f.count : 0), iron: 40 + Math.ceil(f.count / 5) + (standing ? Math.ceil(f.count / 4) : 0), gold: 20 + (standing ? 30 : 0) };
    const b = [], battle = host ? threatened(host) : null, links = host ? (0, exports.supportLinks)(host) : [];
    if (!source.home || !host?.home || source.home.realm !== host.home.realm || same(source.home, host.home))
        b.push('SUPPORT_TARGET');
    if (!allied)
        b.push('SUPPORT_ALLIANCE_REQUIRED');
    if (source.buildings.CASTLE < exports.SUPPORT_RULES.castle || !host || host.buildings.CASTLE < exports.SUPPORT_RULES.castle)
        b.push('SUPPORT_CASTLE_REQUIRED');
    if (source.cityMarch || source.rallyDuty || source.supportDuty || (0, exports.supportLinks)(source).length || host?.supportDuty)
        b.push('SUPPORT_BUSY');
    if (source.shieldUntilMs > now)
        b.push('MARCH_SHIELDED');
    if (dist > exports.SUPPORT_RULES.range)
        b.push('SUPPORT_RANGE');
    if (standing) {
        if (battle)
            b.push('SUPPORT_STATION_THREAT');
    }
    else if (!battle || battle.endsAtMs <= now)
        b.push('SUPPORT_NO_THREAT');
    else if (now + durationMs > battle.endsAtMs)
        b.push('SUPPORT_TOO_LATE');
    if (links.length >= exports.SUPPORT_RULES.maxCorps || host && links.reduce((n, x) => n + x.count, 0) + f.count > (0, formations_1.formationCapacity)(host))
        b.push('SUPPORT_CAPACITY');
    if (!f.ready || !f.hero || f.count < cityMarch_1.MARCH_RULES.minUnits)
        b.push('FORMATION_NOT_READY');
    if ((0, cityMarch_1.marchSlotBusy)(source, slot, f.hero))
        b.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => source.resources[k] < cost[k]))
        b.push('INSUFFICIENT_RESOURCES');
    return { slot, hero: f.hero, count: f.count, score: Math.max(1, Math.floor(t.fieldDefenseScore * exports.SUPPORT_RULES.scorePercent / 100)), speed, durationMs, cost, battle, ...(standing ? { stationUntilMs: now + exports.SUPPORT_RULES.stationMs } : {}), eligible: !b.length, blockers: b };
}
function supportLink(r) {
    const t = r.duty;
    return { ...(t.stationUntilMs !== undefined ? { stationUntilMs: t.stationUntilMs } : {}), id: t.id, battleId: t.battleId, kind: t.kind, identity: r.senderIdentity, from: t.from, count: (0, exports.supportCount)(t.units), score: t.score, arriveAtMs: t.arriveAtMs };
}
function dispatchSupport(source, host, record, id, tag, slot, now, standing = false) {
    const q = supportQuote(source, host, slot, now, true, standing);
    if (!q.eligible || !standing && !q.battle)
        throw Error(q.blockers[0] ?? 'SUPPORT_NO_THREAT');
    const units = { ...(0, formations_1.getFormation)(source, slot).units };
    for (const [k, n] of Object.entries(units)) {
        if (source.troops[k].available < n)
            fail('RESERVATION_INTEGRITY');
        source.troops[k].available -= n;
    }
    for (const k of ['wheat', 'iron', 'gold'])
        source.resources[k] -= q.cost[k];
    const duty = { id, realm: source.home.realm, tag, from: xy(source.home), to: xy(host.home), battleId: standing ? id : q.battle.id, kind: standing ? 'STANDING' : q.battle.kind, ...(standing ? { stationUntilMs: now + exports.SUPPORT_RULES.stationMs } : {}), slot, hero: q.hero, units, score: q.score, profile: (0, matchup_1.profileFor)((0, warProperties_1.corpsTerms)(source, slot, now, units, q.hero), 'SUPPORT'), breakdown: (0, warProperties_1.scoreBreakdown)((0, warProperties_1.corpsTerms)(source, slot, now, units, q.hero), 'SUPPORT'), speed: q.speed, departAtMs: now, arriveAtMs: now + q.durationMs, returnStartedAtMs: null, returnAtMs: null, wounded: {}, outcome: null };
    const r = { ...record, duty };
    source.supportDuty = structuredClone(duty);
    host.incomingSupports = [...(0, exports.supportLinks)(host), supportLink(r)];
    return r;
}
const outbound = (t) => (0, marchBoosts_1.travelTimeline)(t.departAtMs, t.departAtMs + (0, cityMarch_1.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND');
function supportReturnTiming(t) {
    if (t.returnStartedAtMs === null)
        return fail('STATE_INTEGRITY');
    const start = t.returnStartedAtMs, fraction = outbound(t).at(start);
    return { start, fraction, baseEnd: start + Math.max(cityMarch_1.MARCH_RULES.baseMs, Math.ceil((0, cityMarch_1.marchDuration)(t.from, t.to, t.speed) * fraction / 1000000)) };
}
const canonical = (v) => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']' : map(v) ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}' : JSON.stringify(v);
function verifySupportPair(r, source, host) {
    if (!source.supportDuty || canonical(source.supportDuty) !== canonical(r.duty) || r.duty.returnAtMs !== null || !source.home || !host.home || !same(source.home, r.duty.from) || !same(host.home, r.duty.to) || source.home.realm !== r.duty.realm || host.home.realm !== r.duty.realm || !(0, exports.supportLinks)(host).some(x => canonical(x) === canonical(supportLink(r))))
        fail('PAIR_INTEGRITY');
    const battle = threatened(host);
    if (r.duty.kind !== 'STANDING' && (!battle || battle.id !== r.duty.battleId || battle.kind !== r.duty.kind))
        fail('PAIR_INTEGRITY');
}
function boostSupportOutbound(r, source, host, item, now) {
    verifySupportPair(r, source, host);
    const threat = threatened(host);
    if (r.duty.kind === 'STANDING' ? now >= r.duty.stationUntilMs : !threat || now >= threat.endsAtMs)
        fail('NO_THREAT');
    const t = r.duty, q = (0, marchBoosts_1.spendBoost)(source, t.departAtMs, t.departAtMs + (0, cityMarch_1.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND', item, now);
    t.outboundBoosts = q.steps;
    t.arriveAtMs = q.endsAtMs;
    source.supportDuty = structuredClone(t);
    host.incomingSupports = (0, exports.supportLinks)(host).map(x => x.id === t.id ? supportLink(r) : x);
    return q;
}
function extensionQuote(t, source, host, now) {
    const count = (0, exports.supportCount)(t.units), cost = { wheat: 2 * count, iron: Math.ceil(count / 4), gold: 30 };
    const until = (t.stationUntilMs ?? 0) + exports.SUPPORT_RULES.stationMs, eligible = t.kind === 'STANDING' && t.returnAtMs === null && now < t.stationUntilMs && now >= t.arriveAtMs && !threatened(host) && until <= t.departAtMs + exports.SUPPORT_RULES.maxStationMs && ['wheat', 'iron', 'gold'].every(k => source.resources[k] >= cost[k]);
    return { cost, until, eligible };
}
function extendStation(r, source, host, now) {
    verifySupportPair(r, source, host);
    const q = extensionQuote(r.duty, source, host, now);
    if (!q.eligible)
        return fail('STATION_EXTEND_UNAVAILABLE');
    for (const k of ['wheat', 'iron', 'gold'])
        source.resources[k] -= q.cost[k];
    r.duty.stationUntilMs = q.until;
    source.supportDuty = structuredClone(r.duty);
    host.incomingSupports = (0, exports.supportLinks)(host).map(x => x.id === r.duty.id ? supportLink(r) : x);
    return q;
}
function verifySupportReturn(r, source) {
    if (!source.supportDuty || canonical(source.supportDuty) !== canonical(r.duty) || r.duty.returnAtMs === null || !source.home || source.home.realm !== r.duty.realm || !same(source.home, r.duty.from))
        fail('PAIR_INTEGRITY');
}
function boostSupportReturn(r, source, item, now) {
    verifySupportReturn(r, source);
    const t = r.duty, timing = supportReturnTiming(t), q = (0, marchBoosts_1.spendBoost)(source, timing.start, timing.baseEnd, t.returnBoosts, 'RETURN', item, now);
    t.returnBoosts = q.steps;
    t.returnAtMs = q.endsAtMs;
    source.supportDuty = structuredClone(t);
    return q;
}
function beginSupportReturn(r, source, host, at, outcome, now, match, engagement) {
    verifySupportPair(r, source, host);
    const t = r.duty;
    if (at < t.departAtMs || at > now || t.outboundBoosts?.some(b => b.atMs > at))
        fail('PAIR_INTEGRITY');
    const combat = ['VICTORY', 'DEFEAT'].includes(outcome);
    if (combat && t.arriveAtMs > at || outcome === 'LATE' && t.arriveAtMs <= at)
        fail('PAIR_INTEGRITY');
    if (t.kind === 'STANDING') {
        if (outcome === 'EXPIRED' ? at !== t.stationUntilMs : at >= t.stationUntilMs)
            fail('PAIR_INTEGRITY');
        if (combat) {
            const b = threatened(host);
            if (!engagement || b?.id !== engagement.battleId || b.kind !== engagement.kind || b.endsAtMs !== at)
                fail('PAIR_INTEGRITY');
            t.engagement = engagement;
        }
        else if (engagement || outcome === 'LATE' || outcome === 'CANCELLED')
            fail('PAIR_INTEGRITY');
    }
    else if (engagement || outcome === 'EXPIRED')
        fail('PAIR_INTEGRITY');
    const rate = outcome === 'VICTORY' ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : outcome === 'DEFEAT' ? cityMarch_1.MARCH_RULES.loserWoundedPercent : 0;
    t.wounded = Object.fromEntries(Object.entries(t.units).map(([k, n]) => [k, Math.floor(n * rate / 100)]).filter(([, n]) => Number(n) > 0));
    t.returnStartedAtMs = at;
    t.outcome = outcome;
    t.returnAtMs = supportReturnTiming(t).baseEnd;
    source.supportDuty = structuredClone(t);
    source.supportReports = [...(source.supportReports ?? []), { troopReceipt: (0, warProperties_1.troopReceipt)(t.units, t.wounded), ...(t.engagement ? { engagement: t.engagement } : {}), ...(match ? { match } : {}), ...(t.breakdown ? { breakdown: t.breakdown } : {}), id: t.id, realm: t.realm, tag: t.tag, to: t.to, battleId: t.battleId, kind: t.kind, outcome, atMs: at, count: (0, exports.supportCount)(t.units), wounded: (0, exports.supportCount)(t.wounded), score: t.score }].slice(-exports.SUPPORT_RULES.historyLimit);
    const rest = (0, exports.supportLinks)(host).filter(x => x.id !== t.id);
    if (rest.length)
        host.incomingSupports = rest;
    else
        delete host.incomingSupports;
    returnSupport(source, now);
}
function returnSupport(s, now) {
    const t = s.supportDuty;
    if (!t || t.returnAtMs === null || now < t.returnAtMs)
        return false;
    for (const [k, n] of Object.entries(t.units)) {
        const w = t.wounded[k] ?? 0;
        s.troops[k].available += n - w;
        s.troops[k].wounded += w;
    }
    delete s.supportDuty;
    return true;
}
const outcomes = ['VICTORY', 'DEFEAT', 'LATE', 'RECALLED', 'DISMISSED', 'CANCELLED', 'EXPIRED'];
const kinds = ['CITY', 'RALLY', 'STANDING'];
const validEngagement = (e) => exact(e, ['kind', 'battleId']) && ['CITY', 'RALLY'].includes(e.kind) && (0, alliance_1.validId)(e.battleId);
function validStation(kind, battleId, id, until, depart, arrive) { return kind === 'STANDING' ? id === battleId && int(until, depart + exports.SUPPORT_RULES.stationMs, depart + exports.SUPPORT_RULES.maxStationMs) && (until - depart) % exports.SUPPORT_RULES.stationMs === 0 && until > arrive : until === undefined; }
function validClosure(kind, outcome, engagement) { return kind === 'STANDING' ? ['VICTORY', 'DEFEAT'].includes(outcome ?? '') ? validEngagement(engagement) : engagement === undefined && outcome !== 'LATE' && outcome !== 'CANCELLED' : engagement === undefined && outcome !== 'EXPIRED'; }
const validUnits = (u, limit = 10000) => map(u) && Object.entries(u).every(([k, n]) => /^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) && int(n, 1, limit));
function checkDuty(raw) {
    const t = raw;
    if (!exact(t, ['id', 'realm', 'tag', 'from', 'to', 'battleId', 'kind', 'slot', 'hero', 'units', 'score', 'speed', 'departAtMs', 'arriveAtMs', 'returnStartedAtMs', 'returnAtMs', 'wounded', 'outcome', ...(t?.stationUntilMs !== undefined ? ['stationUntilMs'] : []), ...(t?.engagement !== undefined ? ['engagement'] : []), ...(t?.breakdown !== undefined ? ['breakdown'] : []), ...(t?.profile !== undefined ? ['profile'] : []), ...(t?.outboundBoosts !== undefined ? ['outboundBoosts'] : []), ...(t?.returnBoosts !== undefined ? ['returnBoosts'] : [])]) || !(0, alliance_1.validId)(t.id) || !(0, alliance_1.validId)(t.battleId) || !(0, kingdoms_1.validKingdom)(t.realm) || !(0, alliance_1.validTag)(t.tag) || !point(t.from) || !point(t.to) || same(t.from, t.to) || (0, world_1.distance)(t.from, t.to) > exports.SUPPORT_RULES.range || !kinds.includes(t.kind) || !int(t.slot, 1, 3) || !int(t.hero, 1, 10) || !validUnits(t.units) || !validUnits(t.wounded) || (0, exports.supportCount)(t.units) < cityMarch_1.MARCH_RULES.minUnits || (0, exports.supportCount)(t.units) > 10000 || !int(t.score, 1) || ![8, 10, 14].includes(t.speed) || !int(t.departAtMs) || outbound(t).end !== t.arriveAtMs || !validStation(t.kind, t.battleId, t.id, t.stationUntilMs, t.departAtMs, t.arriveAtMs) || !validClosure(t.kind, t.outcome, t.engagement))
        return fail('STATE_INTEGRITY');
    if (t.breakdown !== undefined)
        (0, combatDoctrine_1.checkScoreBreakdown)(t.breakdown, t.score, 'SUPPORT');
    if (t.profile !== undefined)
        (0, matchup_1.checkProfile)(t.profile, t.score, (0, exports.supportCount)(t.units), t.units, t.breakdown?.doctrine, t.breakdown ? Math.floor(t.breakdown.base * t.breakdown.scalePercent / 100) : t.score);
    if (t.returnAtMs === null) {
        if (t.returnStartedAtMs !== null || t.outcome !== null || Object.keys(t.wounded).length || t.returnBoosts !== undefined)
            return fail('STATE_INTEGRITY');
    }
    else {
        if (t.outcome === null || !outcomes.includes(t.outcome) || !int(t.returnStartedAtMs, t.departAtMs) || t.outboundBoosts?.some(b => b.atMs > t.returnStartedAtMs) || ['VICTORY', 'DEFEAT'].includes(t.outcome) && t.returnStartedAtMs < t.arriveAtMs || t.outcome === 'LATE' && t.returnStartedAtMs >= t.arriveAtMs || t.kind === 'STANDING' && (t.outcome === 'EXPIRED' ? t.returnStartedAtMs !== t.stationUntilMs : t.returnStartedAtMs >= t.stationUntilMs))
            return fail('STATE_INTEGRITY');
        const timing = supportReturnTiming(t), rate = t.outcome === 'VICTORY' ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : t.outcome === 'DEFEAT' ? cityMarch_1.MARCH_RULES.loserWoundedPercent : 0;
        if (t.returnAtMs !== (0, marchBoosts_1.travelTimeline)(timing.start, timing.baseEnd, t.returnBoosts, 'RETURN').end || Object.entries(t.units).some(([k, n]) => (t.wounded[k] ?? 0) !== Math.floor(n * rate / 100)) || Object.keys(t.wounded).some(k => !t.units[k]))
            return fail('STATE_INTEGRITY');
    }
    return t;
}
const uid = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');
function checkSupportRecord(raw, id, realm) {
    const r = raw;
    if (!exact(r, ['senderUid', 'hostUid', 'senderIdentity', 'hostIdentity', 'senderEpoch', 'hostEpoch', 'duty']) || !uid(r.senderUid) || !uid(r.hostUid) || r.senderUid === r.hostUid || !(0, alliance_1.validId)(r.senderIdentity) || !(0, alliance_1.validId)(r.hostIdentity) || r.senderIdentity === r.hostIdentity || !/^\d+:\d+$/.test(r.senderEpoch) || !/^\d+:\d+$/.test(r.hostEpoch))
        return fail('RECORD_INTEGRITY');
    const t = checkDuty(r.duty);
    if (t.id !== id || t.realm !== realm)
        return fail('RECORD_INTEGRITY');
    return r;
}
function checkSupportIndex(raw) {
    if (raw === undefined)
        return {};
    if (!map(raw) || Object.keys(raw).length > 100)
        return fail('INDEX_INTEGRITY');
    const senders = new Set(), hosts = new Map();
    for (const [id, value] of Object.entries(raw)) {
        const entry = value;
        if (!(0, alliance_1.validId)(id) || !exact(entry, ['sender', 'host']) || !(0, alliance_1.validId)(entry.sender) || !(0, alliance_1.validId)(entry.host) || entry.sender === entry.host || senders.has(entry.sender))
            return fail('INDEX_INTEGRITY');
        senders.add(entry.sender);
        hosts.set(entry.host, (hosts.get(entry.host) ?? 0) + 1);
    }
    if ([...hosts].some(([h, n]) => senders.has(h) || n > exports.SUPPORT_RULES.maxCorps))
        return fail('INDEX_INTEGRITY');
    return raw;
}
function checkSupportState(s) {
    const links = (0, exports.supportLinks)(s), threat = threatened(s), seen = new Set(), ids = new Set();
    if (s.incomingSupports !== undefined && (!Array.isArray(links) || !links.length || links.length > exports.SUPPORT_RULES.maxCorps || s.supportDuty))
        fail('STATE_INTEGRITY');
    for (const l of links) {
        if (!exact(l, ['id', 'battleId', 'kind', 'identity', 'from', 'count', 'score', 'arriveAtMs', ...(l?.stationUntilMs !== undefined ? ['stationUntilMs'] : [])]) || !(0, alliance_1.validId)(l.id) || seen.has(l.id) || (l.kind === 'STANDING' ? (l.battleId !== l.id || !int(l.stationUntilMs, l.arriveAtMs + 1)) : l.stationUntilMs !== undefined || l.battleId !== threat?.id || l.kind !== threat?.kind) || !(0, alliance_1.validId)(l.identity) || ids.has(l.identity) || !point(l.from) || !s.home || same(l.from, s.home) || !int(l.count, cityMarch_1.MARCH_RULES.minUnits, 10000) || !int(l.score, 1) || !int(l.arriveAtMs))
            fail('STATE_INTEGRITY');
        seen.add(l.id);
        ids.add(l.identity);
    }
    if (links.reduce((n, l) => n + l.count, 0) > (0, formations_1.formationCapacity)(s))
        fail('STATE_INTEGRITY');
    const reports = s.supportReports ?? [];
    if (s.supportReports === null || !Array.isArray(reports) || reports.length > exports.SUPPORT_RULES.historyLimit)
        fail('STATE_INTEGRITY');
    let last = 0;
    const history = new Set();
    for (const r of reports) {
        if (!exact(r, ['id', 'realm', 'tag', 'to', 'battleId', 'kind', 'outcome', 'atMs', 'count', 'wounded', 'score', ...(r?.engagement !== undefined ? ['engagement'] : []), ...(r?.troopReceipt !== undefined ? ['troopReceipt'] : []), ...(r?.breakdown !== undefined ? ['breakdown'] : []), ...(r?.match !== undefined ? ['match'] : [])]) || !(0, alliance_1.validId)(r.id) || history.has(r.id) || !(0, kingdoms_1.validKingdom)(r.realm) || !(0, alliance_1.validTag)(r.tag) || !point(r.to) || !(0, alliance_1.validId)(r.battleId) || !kinds.includes(r.kind) || !outcomes.includes(r.outcome) || !int(r.atMs, last) || !int(r.count, cityMarch_1.MARCH_RULES.minUnits, 10000) || !int(r.wounded, 0, r.count) || !['VICTORY', 'DEFEAT'].includes(r.outcome) && r.wounded !== 0 || !int(r.score, 1) || r.kind === 'STANDING' && r.battleId !== r.id || !validClosure(r.kind, r.outcome, r.engagement))
            fail('STATE_INTEGRITY');
        (0, warProperties_1.checkTroopReceipt)(r.troopReceipt, r.count, r.wounded, r.outcome === 'VICTORY' ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : r.outcome === 'DEFEAT' ? cityMarch_1.MARCH_RULES.loserWoundedPercent : 0);
        if (r.breakdown !== undefined)
            (0, combatDoctrine_1.checkScoreBreakdown)(r.breakdown, r.score, 'SUPPORT');
        if (r.match !== undefined) {
            if (!['VICTORY', 'DEFEAT'].includes(r.outcome))
                fail('STATE_INTEGRITY');
            (0, matchup_1.checkMatch)(r.match, r.match.attackRaw, r.match.defenseRaw, r.outcome === 'DEFEAT');
            if (!r.match.defenders.some(d => d.score === r.score))
                fail('STATE_INTEGRITY');
        }
        history.add(r.id);
        last = r.atMs;
    }
    const t = s.supportDuty;
    if (t === undefined)
        return;
    checkDuty(t);
    if (!s.home || s.home.realm !== t.realm || !same(s.home, t.from) || !s.heroes[String(t.hero)]?.unlocked || (0, exports.supportCount)(t.units) > (0, formations_1.formationCapacity)(s) || Object.keys(t.units).some(k => !s.troops[k]) || (0, warProperties_1.corpsTerms)(s, 0, 0, t.units, 0).speed !== t.speed || (0, cityMarch_1.marchSlotBusy)({ ...s, supportDuty: undefined }, t.slot, t.hero) || (0, cityMarch_1.cityDuties)(s).some(x => x.role === 'ATTACKER') || s.rallyDuty?.role === 'MEMBER')
        fail('STATE_INTEGRITY');
    if (t.returnAtMs === null ? history.has(t.id) : !reports.some(r => r.id === t.id && r.atMs === t.returnStartedAtMs && r.outcome === t.outcome && r.battleId === t.battleId && r.realm === t.realm && r.tag === t.tag && r.kind === t.kind && canonical(r.engagement ?? null) === canonical(t.engagement ?? null) && same(r.to, t.to) && r.count === (0, exports.supportCount)(t.units) && r.wounded === (0, exports.supportCount)(t.wounded) && r.score === t.score && (!r.match || (0, matchup_1.includesSide)(r.match.defenders, t.score, t.profile)) && (0, combatDoctrine_1.sameScoreBreakdown)(t.breakdown, r.breakdown)))
        fail('STATE_INTEGRITY');
    if (t.returnAtMs !== null) {
        const r = reports.find(r => r.id === t.id);
        (0, warProperties_1.checkTroopReceipt)(r.troopReceipt, r.count, r.wounded, r.outcome === 'VICTORY' ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : r.outcome === 'DEFEAT' ? cityMarch_1.MARCH_RULES.loserWoundedPercent : 0, t.units, t.wounded);
    }
}
function supportView(s, now) {
    const t = s.supportDuty, threat = threatened(s);
    if (!t)
        return { active: null, incoming: (0, exports.supportLinks)(s), threat, reports: s.supportReports ?? [] };
    const out = outbound(t), timing = t.returnAtMs !== null ? supportReturnTiming(t) : null;
    const back = timing ? (0, marchBoosts_1.travelTimeline)(timing.start, timing.baseEnd, t.returnBoosts, 'RETURN') : null;
    const progress = timing && back ? Math.floor(timing.fraction * (1000000 - back.at(now)) / 1000000) : out.at(now);
    const speedups = timing ? (0, marchBoosts_1.boostOptions)(s, timing.start, timing.baseEnd, t.returnBoosts, 'RETURN', now) : (0, marchBoosts_1.boostOptions)(s, t.departAtMs, t.departAtMs + (0, cityMarch_1.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND', now);
    return { active: { ...t, extension: t.kind === 'STANDING' && t.returnAtMs === null ? { cost: { wheat: 2 * (0, exports.supportCount)(t.units), iron: Math.ceil((0, exports.supportCount)(t.units) / 4), gold: 30 }, until: t.stationUntilMs + exports.SUPPORT_RULES.stationMs, eligible: now >= t.arriveAtMs && now < t.stationUntilMs && t.stationUntilMs + exports.SUPPORT_RULES.stationMs <= t.departAtMs + exports.SUPPORT_RULES.maxStationMs } : null, phase: timing ? 'RETURNING' : now >= t.arriveAtMs ? 'STATIONED' : 'MARCHING', movement: { atMs: now, progressPpm: progress }, speedups }, incoming: (0, exports.supportLinks)(s), threat, reports: s.supportReports ?? [] };
}

},
"./marchBoosts":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validTravelPhase = exports.validMarchBoostItem = exports.MARCH_BOOST_RULES = void 0;
exports.travelTimeline = travelTimeline;
exports.sameBoosts = sameBoosts;
exports.boostOptions = boostOptions;
exports.spendBoost = spendBoost;
exports.MARCH_BOOST_RULES = { items: { SPEED_5M: { percent: 25, capMs: 300000 }, SPEED_15M: { percent: 50, capMs: 900000 } }, maxPerLeg: 5, minOutboundMs: 15000, minReturnMs: 5000, progressScale: 1000000 };
const validMarchBoostItem = (v) => typeof v === 'string' && Object.hasOwn(exports.MARCH_BOOST_RULES.items, v);
exports.validMarchBoostItem = validMarchBoostItem;
const validTravelPhase = (v) => v === 'OUTBOUND' || v === 'RETURN';
exports.validTravelPhase = validTravelPhase;
const fail = (r) => { throw Error('MARCH_BOOST_' + r); };
const integer = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const scale = exports.MARCH_BOOST_RULES.progressScale;
function shortened(end, now, item, phase) { const remaining = end - now, c = exports.MARCH_BOOST_RULES.items[item], min = phase === 'OUTBOUND' ? exports.MARCH_BOOST_RULES.minOutboundMs : exports.MARCH_BOOST_RULES.minReturnMs; return Math.max(0, Math.min(Math.floor(remaining * c.percent / 100), c.capMs, remaining - min)); }
function advance(start, end, done, now) { if (now <= start)
    return done; if (now >= end)
    return scale; return done + Math.floor((scale - done) * (now - start) / (end - start)); }
// Replay the exact bounded trail. Both records and participant mirrors use this validator.
function travelTimeline(start, baseEnd, trail, phase) {
    if (!integer(start) || !integer(baseEnd) || baseEnd <= start || trail !== undefined && (!Array.isArray(trail) || trail.length < 1 || trail.length > exports.MARCH_BOOST_RULES.maxPerLeg))
        return fail('INTEGRITY');
    let end = baseEnd, anchor = start, progress = 0;
    for (const s of trail ?? []) {
        if (!s || typeof s !== 'object' || Array.isArray(s) || Object.keys(s).length !== 3 || !Object.hasOwn(s, 'atMs') || !Object.hasOwn(s, 'item') || !Object.hasOwn(s, 'endsAtMs') || !integer(s.atMs) || s.atMs < anchor || s.atMs >= end || !(0, exports.validMarchBoostItem)(s.item) || !integer(s.endsAtMs))
            return fail('INTEGRITY');
        const saved = shortened(end, s.atMs, s.item, phase);
        if (saved <= 0 || s.endsAtMs !== end - saved)
            return fail('INTEGRITY');
        progress = advance(anchor, end, progress, s.atMs);
        anchor = s.atMs;
        end = s.endsAtMs;
    }
    return { end, anchor, progress, at: (now) => advance(anchor, end, progress, now) };
}
function sameBoosts(a, b) { return (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((s, i) => s.atMs === b[i].atMs && s.item === b[i].item && s.endsAtMs === b[i].endsAtMs); }
function boostOptions(s, start, baseEnd, trail, phase, now) {
    const t = travelTimeline(start, baseEnd, trail, phase);
    if (now < t.anchor || now >= t.end || (trail?.length ?? 0) >= exports.MARCH_BOOST_RULES.maxPerLeg)
        return [];
    return Object.keys(exports.MARCH_BOOST_RULES.items).map(item => ({ item, count: s.inventory[item], percent: exports.MARCH_BOOST_RULES.items[item].percent, savedMs: shortened(t.end, now, item, phase), beforeEndMs: t.end, endsAtMs: t.end - shortened(t.end, now, item, phase) })).filter(q => q.count > 0 && q.savedMs > 0);
}
function spendBoost(s, start, baseEnd, trail, phase, item, now) {
    if (!(0, exports.validMarchBoostItem)(item) || !(0, exports.validTravelPhase)(phase))
        return fail('ITEM');
    const t = travelTimeline(start, baseEnd, trail, phase);
    if (now < t.anchor || now >= t.end)
        return fail('NOT_READY');
    if ((trail?.length ?? 0) >= exports.MARCH_BOOST_RULES.maxPerLeg)
        return fail('LIMIT');
    if (s.inventory[item] <= 0)
        return fail('ITEM_NOT_OWNED');
    const savedMs = shortened(t.end, now, item, phase);
    if (savedMs <= 0)
        return fail('MINIMUM');
    const endsAtMs = t.end - savedMs, steps = [...(trail ?? []), { atMs: now, item, endsAtMs }];
    s.inventory[item]--;
    return { phase, item, savedMs, beforeEndMs: t.end, endsAtMs, steps };
}

},
"./rallies":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rallyTotals = exports.rallyLimits = exports.rallyBusy = exports.rallyAway = exports.rallyTravel = exports.unitCount = exports.rallyAction = exports.RALLY_ACTIONS = exports.RALLY_RULES = void 0;
exports.rallyQuote = rallyQuote;
exports.targetBlockers = targetBlockers;
exports.enrollRally = enrollRally;
exports.openRally = openRally;
exports.verifyRallyMember = verifyRallyMember;
exports.departRally = departRally;
exports.leaveRally = leaveRally;
exports.closeAssembly = closeAssembly;
exports.verifyRallyDefender = verifyRallyDefender;
exports.boostRallyOutbound = boostRallyOutbound;
exports.rallyReturnTiming = rallyReturnTiming;
exports.recallRally = recallRally;
exports.boostRallyReturn = boostRallyReturn;
exports.settleRally = settleRally;
exports.returnRally = returnRally;
exports.checkRallyRecord = checkRallyRecord;
exports.checkRallyState = checkRallyState;
exports.rallyPersonalView = rallyPersonalView;
exports.rallyView = rallyView;
exports.assemblyPlan = assemblyPlan;
exports.swapRallyCorps = swapRallyCorps;
exports.swapRallyOptions = swapRallyOptions;
const warLoot_1 = require("./warLoot");
const matchup_1 = require("./matchup");
const garrison_1 = require("./garrison");
const combatDoctrine_1 = require("./combatDoctrine");
const marchBoosts_1 = require("./marchBoosts");
const world_1 = require("./world");
const kingdoms_1 = require("./kingdoms");
const alliance_1 = require("./alliance");
const formations_1 = require("./formations");
const cityMarch_1 = require("./cityMarch");
const warProperties_1 = require("./warProperties");
exports.RALLY_RULES = { castle: 8, minMembers: 2, assemblyMs: 10 * 60000, minAssemblyMs: 2 * 60000, maxMembers: 5, defensePercent: 160, maxCapacity: 30000, historyLimit: 24 };
exports.RALLY_ACTIONS = ['OPEN_RALLY', 'SWAP_RALLY_CORPS', 'JOIN_RALLY', 'LEAVE_RALLY', 'CANCEL_RALLY', 'LAUNCH_RALLY', 'RECALL_RALLY', 'BOOST_RALLY_MARCH'];
const rallyAction = (v) => exports.RALLY_ACTIONS.includes(v);
exports.rallyAction = rallyAction;
const fail = (r) => { throw Error('RALLY_' + r); };
const int = (n, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => map(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const point = (p) => exact(p, ['x', 'y']) && (0, world_1.validCoord)(p.x) && (0, world_1.validCoord)(p.y);
const same = (a, b) => a.x === b.x && a.y === b.y;
const xy = (p) => ({ x: p.x, y: p.y });
const uid = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');
const unitCount = (u) => Object.values(u).reduce((n, v) => n + v, 0);
exports.unitCount = unitCount;
// Fictional map speed is the slowest tier's integer speed; mixed corps move together.
const rallyTravel = (a, b, speed) => cityMarch_1.MARCH_RULES.baseMs + Math.ceil((0, world_1.distance)(a, b) * cityMarch_1.MARCH_RULES.tileMs * 8 / speed);
exports.rallyTravel = rallyTravel;
const rallyAway = (s) => (0, exports.unitCount)(s.rallyDuty?.units ?? {});
exports.rallyAway = rallyAway;
const rallyBusy = (s, slot, hero) => !!s.rallyDuty && (slot > 0 && s.rallyDuty.slot === slot || hero > 0 && s.rallyDuty.hero === hero);
exports.rallyBusy = rallyBusy;
const rallyLimits = (s) => ({ maxMembers: Math.min(5, 3 + Number(s.buildings.CASTLE >= 15) + Number(s.buildings.CASTLE >= 22)), capacity: Math.min(exports.RALLY_RULES.maxCapacity, (0, formations_1.formationCapacity)(s) * (s.buildings.CASTLE >= 22 ? 4 : 3)) });
exports.rallyLimits = rallyLimits;
const rallyTotals = (r) => Object.values(r.entries).reduce((a, e) => ({ units: a.units + e.count, score: a.score + e.score, members: a.members + 1 }), { units: 0, score: 0, members: 0 });
exports.rallyTotals = rallyTotals;
function rallyQuote(s, target, slot, now, r, previousCount) {
    const f = (0, formations_1.formationSummary)(s, slot), terms = (0, warProperties_1.corpsTerms)(s, slot, now), dist = s.home ? (0, world_1.distance)(s.home, target) : 999;
    // Reuse the already paid mobilization cost. Shrinking never refunds supplies.
    const cost = previousCount !== undefined ?
        { wheat: Math.max(0, f.count - previousCount), iron: Math.max(0, Math.ceil(f.count / 4) - Math.ceil(previousCount / 4)), gold: 0 } :
        { wheat: 150 + f.count + dist * 5, iron: 60 + Math.ceil(f.count / 4), gold: 35 }, blockers = [];
    if (!s.home || dist === 0 || dist > cityMarch_1.MARCH_RULES.range)
        blockers.push('RALLY_RANGE');
    if (s.buildings.CASTLE < exports.RALLY_RULES.castle)
        blockers.push('RALLY_CASTLE_REQUIRED');
    if (s.cityMarch || s.rallyDuty || s.supportDuty)
        blockers.push('RALLY_PARTY_BUSY');
    if (s.shieldUntilMs > now)
        blockers.push('MARCH_SHIELDED');
    if ((s.cityCooldownUntilMs ?? 0) > now || (s.rallyCooldownUntilMs ?? 0) > now)
        blockers.push('MARCH_COOLDOWN');
    if (!f.ready || !f.hero || f.count < cityMarch_1.MARCH_RULES.minUnits)
        blockers.push('FORMATION_NOT_READY');
    if ((0, cityMarch_1.marchSlotBusy)(s, slot, f.hero) || (0, exports.rallyBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (r && (r.phase !== 'ASSEMBLY' || now >= r.expiresAtMs))
        blockers.push('RALLY_ASSEMBLY_CLOSED');
    if (r && ((0, exports.rallyTotals)(r).members >= r.maxMembers || (0, exports.rallyTotals)(r).units + f.count > r.capacity))
        blockers.push('RALLY_CAPACITY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    const durationMs = terms.speed ? (0, exports.rallyTravel)(s.home ?? target, target, terms.speed) : 0;
    const groupMs = Math.max(durationMs, r ? assemblyPlan(r, now).durationMs : 0);
    const room = r ? r.capacity - (0, exports.rallyTotals)(r).units : (0, exports.rallyLimits)(s).capacity;
    return { slot, hero: f.hero, count: f.count, score: terms.attackScore, speed: terms.speed, durationMs, groupMs, roomAfter: room - f.count, cost, distance: dist, eligible: !blockers.length, blockers };
}
function targetBlockers(captain, target, now, protectedRelation) {
    const b = [];
    if (!captain.home || !target?.home || target.home.realm !== captain.home.realm || same(captain.home, target.home))
        b.push('MARCH_TARGET_UNAVAILABLE');
    if (!target || target.buildings.CASTLE < exports.RALLY_RULES.castle || captain.buildings.CASTLE < exports.RALLY_RULES.castle)
        b.push('RALLY_CASTLE_REQUIRED');
    if (target && Math.abs(captain.buildings.CASTLE - target.buildings.CASTLE) > cityMarch_1.MARCH_RULES.maxCastleGap)
        b.push('MARCH_LEVEL_GAP');
    if (captain.home && target?.home && (0, world_1.distance)(captain.home, target.home) > cityMarch_1.MARCH_RULES.range)
        b.push('RALLY_RANGE');
    if (target?.cityMarch || target?.rallyDuty)
        b.push('RALLY_PARTY_BUSY');
    if ((target?.shieldUntilMs ?? 0) > now)
        b.push('MARCH_SHIELDED');
    if ((target?.cityCooldownUntilMs ?? 0) > now || (target?.rallyCooldownUntilMs ?? 0) > now)
        b.push('MARCH_COOLDOWN');
    if (protectedRelation)
        b.push('MARCH_PACT_OR_ALLY');
    return b;
}
function reserve(s, units) { for (const [k, n] of Object.entries(units)) {
    if (!s.troops[k] || s.troops[k].available < n)
        fail('RESERVATION_INTEGRITY');
    s.troops[k].available -= n;
} }
function enrollRally(s, r, user, identity, epoch, slot, now, previousCount) {
    const q = rallyQuote(s, r.target, slot, now, r, previousCount);
    if (!q.eligible)
        throw Error(q.blockers[0]);
    if (Object.hasOwn(r.entries, identity) || s.rallyReports?.some(x => x.id === r.id))
        fail('ALREADY_JOINED');
    const units = { ...(0, formations_1.getFormation)(s, slot).units };
    reserve(s, units);
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    const profile = (0, matchup_1.profileFor)((0, warProperties_1.corpsTerms)(s, slot, now, units, q.hero), 'ATTACK');
    const home = xy(s.home);
    r.entries[identity] = { profile, uid: user, identity, epoch, home, slot, hero: q.hero, count: q.count, score: q.score, speed: q.speed, joinedAtMs: now };
    r.revision++;
    s.rallyDuty = { id: r.id, tag: r.tag, realm: r.realm, role: 'MEMBER', home, target: r.target, slot, hero: q.hero, units, score: q.score, profile, breakdown: (0, warProperties_1.scoreBreakdown)((0, warProperties_1.corpsTerms)(s, slot, now, units, q.hero), 'ATTACK'), speed: q.speed, joinedAtMs: now, departAtMs: null, arriveAtMs: null, returnAtMs: null, wounded: {}, deadlineVersion: 1 };
    return q;
}
function openRally(s, role, tag, id, realm, user, identity, epoch, targetUid, targetToken, target, old, slot, now) {
    if (role !== 'LEADER' && role !== 'OFFICER')
        fail('STAFF_REQUIRED');
    if (old && old.phase !== 'CLOSED')
        fail('ACTIVE');
    const r = { id, realm, tag, revision: old?.revision ?? 0, captain: identity, targetUid, targetToken, target, openedAtMs: now, expiresAtMs: now + exports.RALLY_RULES.assemblyMs, ...(0, exports.rallyLimits)(s), phase: 'ASSEMBLY', entries: {}, departAtMs: null, arriveAtMs: null, defenseScore: null, closedAtMs: null, outcome: null };
    const quote = enrollRally(s, r, user, identity, epoch, slot, now);
    return { r, quote };
}
const rallyBaseEnd = (r) => r.departAtMs + Math.max(...Object.values(r.entries).map(e => (0, exports.rallyTravel)(e.home, r.target, e.speed)));
const mirroredBoost = (t, r) => (0, marchBoosts_1.sameBoosts)(t.outboundBoosts, r.outboundBoosts) && t.outboundBaseEndMs === (r.outboundBoosts ? rallyBaseEnd(r) : undefined);
function verifyRallyMember(s, r, e) {
    const t = s.rallyDuty;
    if (!t || t.id !== r.id || t.tag !== r.tag || t.realm !== r.realm || t.role !== 'MEMBER' || !same(t.home, e.home) || !same(t.target, r.target) || t.slot !== e.slot || t.hero !== e.hero || t.score !== e.score || !(0, matchup_1.sameProfile)(t.profile, e.profile) || t.speed !== e.speed || (0, exports.unitCount)(t.units) !== e.count || t.joinedAtMs !== e.joinedAtMs || t.departAtMs !== r.departAtMs || t.arriveAtMs !== r.arriveAtMs || t.lootVersion !== r.lootVersion || !mirroredBoost(t, r) || t.returnAtMs !== null)
        return fail('PAIR_INTEGRITY');
    return t;
}
function departRally(r, players, d, now) {
    if (r.phase !== 'ASSEMBLY' || now < r.openedAtMs + exports.RALLY_RULES.minAssemblyMs || now >= r.expiresAtMs || (0, exports.rallyTotals)(r).members < exports.RALLY_RULES.minMembers)
        fail('LAUNCH_NOT_READY');
    for (const [id, e] of Object.entries(r.entries))
        verifyRallyMember(players.get(id), r, e);
    const duration = assemblyPlan(r, now).durationMs;
    r.phase = 'MARCHING';
    r.lootVersion = 1;
    r.departAtMs = now;
    r.arriveAtMs = now + duration;
    r.revision++;
    for (const s of players.values()) {
        s.rallyDuty.departAtMs = now;
        s.rallyDuty.arriveAtMs = r.arriveAtMs;
        s.rallyDuty.deadlineVersion = 1;
        s.rallyDuty.lootVersion = 1;
    }
    const guard = (0, garrison_1.reserveDefense)(d), terms = (0, warProperties_1.corpsTerms)(d, guard.slot, now, guard.units, guard.hero), score = Math.floor(terms.defenseScore * exports.RALLY_RULES.defensePercent / 100);
    d.rallyDuty = { ...guard, lootVersion: 1, lootProtection: (0, warLoot_1.treasuryProtection)(d), id: r.id, tag: r.tag, realm: r.realm, role: 'DEFENDER', home: xy(d.home), target: r.target, score, profile: (0, matchup_1.profileFor)(terms, 'RALLY_DEFENSE'), breakdown: (0, warProperties_1.scoreBreakdown)(terms, 'RALLY_DEFENSE'), speed: terms.speed, joinedAtMs: now, departAtMs: now, arriveAtMs: r.arriveAtMs, returnAtMs: null, wounded: {}, deadlineVersion: 1 };
    r.defenseScore = score;
    r.defenseProfile = d.rallyDuty.profile;
}
function release(s, t) { if (!(0, garrison_1.restoreStanding)(s, t))
    for (const [k, n] of Object.entries(t.units)) {
        const w = t.wounded[k] ?? 0;
        s.troops[k].available += n - w;
        s.troops[k].wounded += w;
    } delete s.rallyDuty; }
function append(s, t, outcome, atMs, groupScore, opponentScore, match, fortWear, loot) { s.rallyReports = [...(s.rallyReports ?? []), { troopReceipt: (0, warProperties_1.troopReceipt)(t.units, t.wounded), ...(loot ? { loot } : {}), ...(fortWear ? { fortWear } : {}), ...(match ? { match } : {}), ...(t.breakdown ? { breakdown: t.breakdown } : {}), id: t.id, tag: t.tag, realm: t.realm, role: t.role, outcome, atMs, units: (0, exports.unitCount)(t.units), wounded: (0, exports.unitCount)(t.wounded), ownScore: t.score, groupScore, opponentScore, target: t.target }].slice(-exports.RALLY_RULES.historyLimit); }
function leaveRally(s, r, id, now) {
    if (r.phase !== 'ASSEMBLY' || now >= r.expiresAtMs || r.captain === id || !r.entries[id])
        fail('LEAVE_DENIED');
    const t = verifyRallyMember(s, r, r.entries[id]);
    append(s, t, 'LEFT', now, (0, exports.rallyTotals)(r).score, 0);
    release(s, t);
    delete r.entries[id];
    r.revision++;
    // Cannot rejoin the same rally after leaving; preserved private reports detect duplicate participation.
}
function closeAssembly(r, players, now, expired) {
    if (r.phase !== 'ASSEMBLY' || expired && now < r.expiresAtMs || !expired && now >= r.expiresAtMs)
        fail('ASSEMBLY_CLOSED');
    const at = expired ? r.expiresAtMs : now, score = (0, exports.rallyTotals)(r).score, outcome = expired ? 'EXPIRED' : 'CANCELLED';
    for (const [id, e] of Object.entries(r.entries)) {
        const s = players.get(id), t = verifyRallyMember(s, r, e);
        append(s, t, outcome, at, score, 0);
        release(s, t);
    }
    r.phase = 'CLOSED';
    r.closedAtMs = at;
    r.outcome = outcome;
    r.revision++;
}
function wound(t, rate) { t.wounded = Object.fromEntries(Object.entries(t.units).map(([k, n]) => [k, Math.floor(n * rate / 100)]).filter(([, n]) => Number(n) > 0)); }
function verifyRallyDefender(r, d) {
    const t = d.rallyDuty;
    if (!t || t.role !== 'DEFENDER' || t.id !== r.id || t.tag !== r.tag || t.realm !== r.realm || t.score !== r.defenseScore || !(0, matchup_1.sameProfile)(t.profile, r.defenseProfile) || !same(t.home, r.target) || !same(t.target, r.target) || t.departAtMs !== r.departAtMs || t.arriveAtMs !== r.arriveAtMs || t.lootVersion !== r.lootVersion || !mirroredBoost(t, r) || t.returnAtMs !== null)
        return fail('PAIR_INTEGRITY');
    return t;
}
function boostRallyOutbound(r, players, d, captain, item, now) {
    if (r.phase !== 'MARCHING' || r.departAtMs === null || players.get(r.captain) !== captain)
        fail('PAIR_INTEGRITY');
    const duties = [verifyRallyDefender(r, d), ...Object.entries(r.entries).map(([id, e]) => verifyRallyMember(players.get(id), r, e))], base = rallyBaseEnd(r);
    const q = (0, marchBoosts_1.spendBoost)(captain, r.departAtMs, base, r.outboundBoosts, 'OUTBOUND', item, now);
    r.outboundBoosts = structuredClone(q.steps);
    r.arriveAtMs = q.endsAtMs;
    r.revision++;
    for (const t of duties) {
        t.outboundBaseEndMs = base;
        t.outboundBoosts = structuredClone(q.steps);
        t.arriveAtMs = q.endsAtMs;
        t.deadlineVersion = 1;
    }
    return q;
}
function rallyOutbound(t) {
    if (t.departAtMs === null || t.arriveAtMs === null)
        return fail('STATE_INTEGRITY');
    return (0, marchBoosts_1.travelTimeline)(t.departAtMs, t.outboundBaseEndMs ?? t.arriveAtMs, t.outboundBoosts, 'OUTBOUND');
}
function rallyReturnTiming(t) {
    if (t.arriveAtMs === null)
        return fail('STATE_INTEGRITY');
    const start = t.returnStartedAtMs ?? t.arriveAtMs, duration = (0, exports.rallyTravel)(t.home, t.target, t.speed);
    const fraction = t.returnStartedAtMs === undefined ? 1000000 : rallyOutbound(t).at(start);
    const baseEnd = start + Math.max(cityMarch_1.MARCH_RULES.baseMs, Math.ceil(duration * fraction / 1000000));
    return { start, baseEnd, fraction };
}
function recallRally(r, players, d, now) {
    if (r.phase !== 'MARCHING' || r.departAtMs === null || r.arriveAtMs === null || now < r.departAtMs || now >= r.arriveAtMs)
        fail('RECALL_NOT_READY');
    const t = verifyRallyDefender(r, d), total = (0, exports.rallyTotals)(r).score;
    for (const [id, e] of Object.entries(r.entries)) {
        const p = players.get(id), m = verifyRallyMember(p, r, e);
        m.returnStartedAtMs = now;
        m.deadlineVersion = 1;
        const timing = rallyReturnTiming(m);
        m.returnAtMs = timing.baseEnd;
        append(p, m, 'RECALLED', now, total, 0);
        p.rallyCooldownUntilMs = m.returnAtMs + cityMarch_1.MARCH_RULES.attackerCooldownMs;
    }
    // Recall before combat: no wounded, no supply refund and no newly awarded defender cooldown.
    append(d, t, 'RECALLED', now, t.score, 0);
    release(d, t);
    r.phase = 'CLOSED';
    r.outcome = 'RECALLED';
    r.closedAtMs = now;
    r.revision++;
}
function boostRallyReturn(s, item, now) {
    const t = s.rallyDuty;
    if (!t || t.role !== 'MEMBER' || t.returnAtMs === null || t.arriveAtMs === null)
        throw Error('MARCH_BOOST_PHASE');
    const timing = rallyReturnTiming(t), q = (0, marchBoosts_1.spendBoost)(s, timing.start, timing.baseEnd, t.returnBoosts, 'RETURN', item, now);
    t.returnBoosts = structuredClone(q.steps);
    t.returnAtMs = q.endsAtMs;
    t.deadlineVersion = 1;
    return q;
}
function settleRally(r, players, d, now, supportScore = 0, match) {
    if (r.phase !== 'MARCHING' || r.arriveAtMs === null || now < r.arriveAtMs)
        fail('NOT_READY');
    const t = verifyRallyDefender(r, d);
    const total = (0, exports.rallyTotals)(r).score, defense = t.score + supportScore, attackers = Object.values(r.entries).map(e => ({ score: e.score, profile: e.profile }));
    const result = match ?? (0, matchup_1.resolveMatch)(attackers, [{ score: t.score, profile: t.profile }, ...(supportScore ? [{ score: supportScore }] : [])]);
    if (result) {
        (0, matchup_1.checkMatch)(result, total, defense);
        if (!(0, matchup_1.matchingSides)(result.attackers, attackers) || !(0, matchup_1.includesSide)(result.defenders, t.score, t.profile))
            return fail('PAIR_INTEGRITY');
    }
    const win = result?.attackerWon ?? total > defense, at = r.arriveAtMs, out = win ? 'VICTORY' : 'DEFEAT';
    const participants = Object.entries(r.entries).map(([id, e]) => { const p = players.get(id), m = verifyRallyMember(p, r, e); wound(m, win ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : cityMarch_1.MARCH_RULES.loserWoundedPercent); return { id, state: p, units: m.units, wounded: m.wounded }; });
    const loot = r.lootVersion === 1 ? (0, warLoot_1.settleLoot)(d, t.lootProtection, participants, r.id, now, win) : undefined;
    for (const [id, e] of Object.entries(r.entries)) {
        const p = players.get(id), m = verifyRallyMember(p, r, e);
        append(p, m, out, at, total, defense, result, undefined, loot?.receipts.get(id));
        m.returnAtMs = at + (0, exports.rallyTravel)(m.home, r.target, m.speed);
        m.deadlineVersion = 1;
        p.rallyCooldownUntilMs = m.returnAtMs + cityMarch_1.MARCH_RULES.attackerCooldownMs;
        returnRally(p, now);
    }
    wound(t, win ? cityMarch_1.MARCH_RULES.loserWoundedPercent : cityMarch_1.MARCH_RULES.winnerWoundedPercent);
    append(d, t, win ? 'DEFEAT' : 'VICTORY', at, defense, total, result, (0, combatDoctrine_1.wearFortification)(d, t.breakdown, 'RALLY', !win), loot?.loss);
    d.rallyCooldownUntilMs = at + cityMarch_1.MARCH_RULES.defenderCooldownMs;
    release(d, t);
    r.phase = 'CLOSED';
    r.outcome = out;
    r.closedAtMs = at;
    r.revision++;
    if (supportScore > 0)
        r.reinforcementScore = supportScore;
    if (result)
        r.match = result;
}
function returnRally(s, now) { const t = s.rallyDuty; if (!t || t.returnAtMs === null || now < t.returnAtMs)
    return false; release(s, t); return true; }
function checkRallyRecord(raw, tag) {
    if (raw === undefined)
        return null;
    const r = raw;
    if (!exact(r, ['id', 'realm', 'tag', 'revision', 'captain', 'targetUid', 'targetToken', 'target', 'openedAtMs', 'expiresAtMs', 'maxMembers', 'capacity', 'phase', 'entries', 'departAtMs', 'arriveAtMs', 'defenseScore', 'closedAtMs', 'outcome', ...(r?.outboundBoosts !== undefined ? ['outboundBoosts'] : []), ...(r?.reinforcementScore !== undefined ? ['reinforcementScore'] : []), ...(r?.lootVersion !== undefined ? ['lootVersion'] : []), ...(r?.defenseProfile !== undefined ? ['defenseProfile'] : []), ...(r?.match !== undefined ? ['match'] : [])]) || r.lootVersion !== undefined && (r.lootVersion !== 1 || r.departAtMs === null) || !(0, alliance_1.validId)(r.id) || !(0, kingdoms_1.validKingdom)(r.realm) || r.tag !== tag || !(0, alliance_1.validTag)(tag) || !int(r.revision, 1) || !(0, alliance_1.validId)(r.captain) || !uid(r.targetUid) || !(0, alliance_1.validId)(r.targetToken) || !point(r.target) || !int(r.openedAtMs) || r.expiresAtMs !== r.openedAtMs + exports.RALLY_RULES.assemblyMs || !int(r.maxMembers, 3, 5) || !int(r.capacity, 300, exports.RALLY_RULES.maxCapacity) || !['ASSEMBLY', 'MARCHING', 'CLOSED'].includes(r.phase) || !map(r.entries) || !Object.hasOwn(r.entries, r.captain))
        return fail('RECORD_INTEGRITY');
    const ids = new Set();
    for (const [id, e] of Object.entries(r.entries)) {
        if (!exact(e, ['uid', 'identity', 'epoch', 'home', 'slot', 'hero', 'count', 'score', 'speed', 'joinedAtMs', ...(e?.profile !== undefined ? ['profile'] : [])]) || !(0, alliance_1.validId)(id) || id !== e.identity || !uid(e.uid) || e.uid === r.targetUid || ids.has(e.uid) || typeof e.epoch !== 'string' || !/^\d+:\d+$/.test(e.epoch) || !point(e.home) || same(e.home, r.target) || (0, world_1.distance)(e.home, r.target) > cityMarch_1.MARCH_RULES.range || !int(e.slot, 1, 3) || !int(e.hero, 1, 10) || !int(e.count, cityMarch_1.MARCH_RULES.minUnits, 10000) || !int(e.score, 1) || ![8, 10, 14].includes(e.speed) || !int(e.joinedAtMs, r.openedAtMs, r.expiresAtMs - 1))
            return fail('RECORD_INTEGRITY');
        if (e.profile !== undefined)
            (0, matchup_1.checkProfile)(e.profile, e.score, e.count);
        ids.add(e.uid);
    }
    const totals = (0, exports.rallyTotals)(r);
    if (r.reinforcementScore !== undefined && (!int(r.reinforcementScore, 1) || r.phase !== 'CLOSED' || !['VICTORY', 'DEFEAT'].includes(r.outcome ?? '')))
        return fail('RECORD_INTEGRITY');
    if (totals.members > r.maxMembers || totals.units > r.capacity)
        return fail('RECORD_INTEGRITY');
    if (r.defenseProfile !== undefined) {
        if (r.defenseScore === null)
            return fail('RECORD_INTEGRITY');
        (0, matchup_1.checkProfile)(r.defenseProfile, r.defenseScore);
    }
    if (r.match !== undefined) {
        if (r.phase !== 'CLOSED' || !['VICTORY', 'DEFEAT'].includes(r.outcome ?? ''))
            return fail('RECORD_INTEGRITY');
        (0, matchup_1.checkMatch)(r.match, totals.score, r.defenseScore + (r.reinforcementScore ?? 0), r.outcome === 'VICTORY');
        if (!(0, matchup_1.matchingSides)(r.match.attackers, Object.values(r.entries).map(e => ({ score: e.score, profile: e.profile }))) || !(0, matchup_1.includesSide)(r.match.defenders, r.defenseScore, r.defenseProfile))
            return fail('RECORD_INTEGRITY');
    }
    if (r.phase === 'CLOSED' && ['VICTORY', 'DEFEAT'].includes(r.outcome ?? '') && r.reinforcementScore === undefined && r.defenseScore !== null) {
        const expected = (0, matchup_1.resolveMatch)(Object.values(r.entries).map(e => ({ score: e.score, profile: e.profile })), [{ score: r.defenseScore, profile: r.defenseProfile }]);
        if (!!expected !== !!r.match || r.match && r.match.defenders.length !== 1)
            return fail('RECORD_INTEGRITY');
    }
    const launched = r.departAtMs !== null;
    if (launched ? (!int(r.departAtMs, r.openedAtMs + exports.RALLY_RULES.minAssemblyMs, r.expiresAtMs - 1) || r.arriveAtMs !== (0, marchBoosts_1.travelTimeline)(r.departAtMs, rallyBaseEnd(r), r.outboundBoosts, 'OUTBOUND').end || Object.values(r.entries).some(e => e.joinedAtMs > r.departAtMs) || !int(r.defenseScore, 1) || totals.members < exports.RALLY_RULES.minMembers) : r.arriveAtMs !== null || r.defenseScore !== null || r.outboundBoosts !== undefined)
        return fail('RECORD_INTEGRITY');
    if (r.phase === 'ASSEMBLY' ? (launched || r.closedAtMs !== null || r.outcome !== null) : r.phase === 'MARCHING' ? (!launched || r.closedAtMs !== null || r.outcome !== null) : launched ? (r.outcome === 'RECALLED' ? (!int(r.closedAtMs, r.departAtMs, r.arriveAtMs - 1) || r.outboundBoosts?.some(b => b.atMs > r.closedAtMs)) : (r.closedAtMs !== r.arriveAtMs || r.outcome !== ((r.match?.attackerWon ?? totals.score > r.defenseScore + (r.reinforcementScore ?? 0)) ? 'VICTORY' : 'DEFEAT'))) : !(r.outcome === 'EXPIRED' ? r.closedAtMs === r.expiresAtMs : r.outcome === 'CANCELLED' && int(r.closedAtMs, r.openedAtMs, r.expiresAtMs - 1)))
        return fail('RECORD_INTEGRITY');
    return r;
}
function checkRallyState(s) {
    if (s.rallyCooldownUntilMs !== undefined && !int(s.rallyCooldownUntilMs))
        fail('STATE_INTEGRITY');
    const reports = s.rallyReports ?? [];
    if (!Array.isArray(reports) || reports.length > exports.RALLY_RULES.historyLimit)
        fail('STATE_INTEGRITY');
    const ids = new Set();
    let last = 0;
    for (const r of reports) {
        if (!exact(r, ['id', 'tag', 'realm', 'role', 'outcome', 'atMs', 'units', 'wounded', 'ownScore', 'groupScore', 'opponentScore', 'target', ...(r?.troopReceipt !== undefined ? ['troopReceipt'] : []), ...(r?.breakdown !== undefined ? ['breakdown'] : []), ...(r?.match !== undefined ? ['match'] : []), ...(r?.fortWear !== undefined ? ['fortWear'] : []), ...(r?.loot !== undefined ? ['loot'] : [])]) || !(0, alliance_1.validId)(r.id) || ids.has(r.id) || !(0, alliance_1.validTag)(r.tag) || !(0, kingdoms_1.validKingdom)(r.realm) || !['MEMBER', 'DEFENDER'].includes(r.role) || !['VICTORY', 'DEFEAT', 'CANCELLED', 'LEFT', 'EXPIRED', 'RECALLED'].includes(r.outcome) || !int(r.atMs, last) || !int(r.units, 0, 10000) || !int(r.wounded, 0, r.units) || r.outcome === 'RECALLED' && (r.wounded !== 0 || r.opponentScore !== 0) || !int(r.ownScore, 1) || !int(r.groupScore, 1) || !int(r.opponentScore) || !point(r.target))
            fail('STATE_INTEGRITY');
        (0, warProperties_1.checkTroopReceipt)(r.troopReceipt, r.units, r.wounded, r.outcome === 'VICTORY' ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : r.outcome === 'DEFEAT' ? cityMarch_1.MARCH_RULES.loserWoundedPercent : 0);
        if (r.breakdown !== undefined)
            (0, combatDoctrine_1.checkScoreBreakdown)(r.breakdown, r.ownScore, r.role === 'MEMBER' ? 'ATTACK' : 'RALLY_DEFENSE');
        if (r.match !== undefined) {
            if (!['VICTORY', 'DEFEAT'].includes(r.outcome))
                fail('STATE_INTEGRITY');
            (0, matchup_1.checkMatch)(r.match, r.role === 'MEMBER' ? r.groupScore : r.opponentScore, r.role === 'MEMBER' ? r.opponentScore : r.groupScore, r.role === 'MEMBER' ? r.outcome === 'VICTORY' : r.outcome === 'DEFEAT');
        }
        if (r.role === 'DEFENDER' && ['VICTORY', 'DEFEAT'].includes(r.outcome) && r.breakdown?.fortificationCondition !== undefined && r.breakdown.fortificationLevel > 0 && r.fortWear === undefined)
            fail('STATE_INTEGRITY');
        if (r.fortWear !== undefined) {
            if (r.role !== 'DEFENDER' || !['VICTORY', 'DEFEAT'].includes(r.outcome))
                fail('STATE_INTEGRITY');
            (0, combatDoctrine_1.checkFortWear)(r.fortWear, r.breakdown, 'RALLY', r.outcome === 'VICTORY');
        }
        if (r.loot !== undefined) {
            if (!['VICTORY', 'DEFEAT'].includes(r.outcome))
                fail('STATE_INTEGRITY');
            (0, warLoot_1.checkLootReceipt)(r.loot, r.role === 'MEMBER' ? r.outcome === 'VICTORY' : r.outcome === 'DEFEAT');
        }
        ids.add(r.id);
        last = r.atMs;
    }
    const t = s.rallyDuty;
    if (t === undefined)
        return;
    if (!exact(t, ['id', 'tag', 'realm', 'role', 'home', 'target', 'slot', 'hero', 'units', 'score', 'speed', 'joinedAtMs', 'departAtMs', 'arriveAtMs', 'returnAtMs', 'wounded', ...(t?.lootVersion !== undefined ? ['lootVersion'] : []), ...(t?.lootProtection !== undefined ? ['lootProtection'] : []), ...(t?.breakdown !== undefined ? ['breakdown'] : []), ...(t?.profile !== undefined ? ['profile'] : []), ...(t?.standingSince !== undefined ? ['standingSince'] : []), ...(t?.outboundBoosts !== undefined ? ['outboundBoosts', 'outboundBaseEndMs'] : []), ...(t?.returnBoosts !== undefined ? ['returnBoosts'] : []), ...(t?.returnStartedAtMs !== undefined ? ['returnStartedAtMs'] : []), ...(t?.deadlineVersion !== undefined ? ['deadlineVersion'] : [])]) || t.deadlineVersion !== undefined && t.deadlineVersion !== 1 || !(0, alliance_1.validId)(t.id) || !(0, alliance_1.validTag)(t.tag) || !s.home || t.realm !== s.home.realm || !point(t.home) || !point(t.target) || !same(s.home, t.home) || !['MEMBER', 'DEFENDER'].includes(t.role) || s.cityMarch || !int(t.slot, 0, 3) || !int(t.hero, 0, 10) || !map(t.units) || !map(t.wounded) || Object.entries(t.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !int(n, 1, 10000) || !s.troops[k]) || Object.entries(t.wounded).some(([k, n]) => !int(n, 1, t.units[k] ?? 0)) || (0, exports.unitCount)(t.units) > (0, formations_1.formationCapacity)(s) || !int(t.score, 1) || t.speed !== (0, warProperties_1.corpsTerms)(s, 0, 0, t.units, 0).speed || !int(t.joinedAtMs))
        fail('STATE_INTEGRITY');
    (0, warLoot_1.checkLootDuty)(t);
    if (t.lootVersion !== undefined && t.departAtMs === null)
        fail('STATE_INTEGRITY');
    if (t.breakdown !== undefined)
        (0, combatDoctrine_1.checkScoreBreakdown)(t.breakdown, t.score, t.role === 'MEMBER' ? 'ATTACK' : 'RALLY_DEFENSE');
    (0, garrison_1.checkStandingDuty)(s, t, t.departAtMs ?? t.joinedAtMs);
    if (t.profile !== undefined)
        (0, matchup_1.checkProfile)(t.profile, t.score, (0, exports.unitCount)(t.units), t.units, t.breakdown?.doctrine, t.breakdown ? Math.floor(t.breakdown.base * t.breakdown.scalePercent / 100) : t.score);
    if (t.role === 'MEMBER' && (t.slot === 0 || t.hero === 0 || (0, exports.unitCount)(t.units) < cityMarch_1.MARCH_RULES.minUnits || same(t.home, t.target) || (0, world_1.distance)(t.home, t.target) > cityMarch_1.MARCH_RULES.range) || t.role === 'DEFENDER' && (!same(t.home, t.target) || t.departAtMs === null) || t.slot === 0 && (t.hero !== 0 || (0, exports.unitCount)(t.units) !== 0) || t.slot > 0 && (!t.hero || !s.heroes[String(t.hero)]?.unlocked || !(0, exports.unitCount)(t.units)))
        fail('STATE_INTEGRITY');
    if (t.departAtMs === null ? t.arriveAtMs !== null || t.returnAtMs !== null || t.outboundBoosts !== undefined : !int(t.departAtMs, t.joinedAtMs) || !int(t.arriveAtMs, t.departAtMs + 1, t.departAtMs + cityMarch_1.MARCH_RULES.baseMs + cityMarch_1.MARCH_RULES.range * cityMarch_1.MARCH_RULES.tileMs))
        fail('STATE_INTEGRITY');
    if (t.departAtMs !== null) {
        const base = t.outboundBaseEndMs ?? t.arriveAtMs;
        if (!int(base, t.departAtMs + cityMarch_1.MARCH_RULES.baseMs, t.departAtMs + cityMarch_1.MARCH_RULES.baseMs + cityMarch_1.MARCH_RULES.range * cityMarch_1.MARCH_RULES.tileMs) || t.role === 'MEMBER' && base < t.departAtMs + (0, exports.rallyTravel)(t.home, t.target, t.speed) || t.arriveAtMs !== (0, marchBoosts_1.travelTimeline)(t.departAtMs, base, t.outboundBoosts, 'OUTBOUND').end)
            fail('STATE_INTEGRITY');
    }
    if (t.returnStartedAtMs !== undefined && (t.departAtMs === null || t.arriveAtMs === null || t.returnAtMs === null || !int(t.returnStartedAtMs, t.departAtMs, t.arriveAtMs - 1) || t.outboundBoosts?.some(b => b.atMs > t.returnStartedAtMs)))
        fail('STATE_INTEGRITY');
    if (t.returnAtMs === null ? (ids.has(t.id) || Object.keys(t.wounded).length > 0 || t.returnBoosts !== undefined) : t.role !== 'MEMBER' || !ids.has(t.id) || t.arriveAtMs === null)
        fail('STATE_INTEGRITY');
    if (t.returnAtMs !== null) {
        const timing = rallyReturnTiming(t);
        if (t.returnAtMs !== (0, marchBoosts_1.travelTimeline)(timing.start, timing.baseEnd, t.returnBoosts, 'RETURN').end)
            fail('STATE_INTEGRITY');
    }
    // Check conflict using a copy without its own rally duty.
    if (t.slot > 0 && (0, cityMarch_1.marchSlotBusy)({ ...s, rallyDuty: undefined }, t.slot, t.hero))
        fail('STATE_INTEGRITY');
    if (t.returnAtMs !== null) {
        const r = reports.find(x => x.id === t.id), timing = rallyReturnTiming(t), rate = r.outcome === 'RECALLED' ? 0 : r.outcome === 'VICTORY' ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : cityMarch_1.MARCH_RULES.loserWoundedPercent;
        (0, warProperties_1.checkTroopReceipt)(r.troopReceipt, r.units, r.wounded, rate, t.units, t.wounded);
        if ((r.loot !== undefined) !== (t.lootVersion === 1 && r.outcome !== 'RECALLED'))
            fail('STATE_INTEGRITY');
        if (r.loot)
            (0, warLoot_1.checkLootReceipt)(r.loot, r.outcome === 'VICTORY', r.outcome === 'VICTORY' ? (0, warLoot_1.lootCapacity)(t.units, t.wounded) : 0);
        if (!['VICTORY', 'DEFEAT', 'RECALLED'].includes(r.outcome) || (r.outcome === 'RECALLED') !== (t.returnStartedAtMs !== undefined) || r.atMs !== timing.start || r.units !== (0, exports.unitCount)(t.units) || r.wounded !== (0, exports.unitCount)(t.wounded) || r.ownScore !== t.score || r.match !== undefined && !(0, matchup_1.includesSide)(r.match.attackers, t.score, t.profile) || !(0, combatDoctrine_1.sameScoreBreakdown)(t.breakdown, r.breakdown) || r.role !== t.role || r.realm !== t.realm || r.tag !== t.tag || !same(r.target, t.target) || Object.entries(t.units).some(([k, n]) => (t.wounded[k] ?? 0) !== Math.floor(n * rate / 100)) || s.rallyCooldownUntilMs !== timing.baseEnd + cityMarch_1.MARCH_RULES.attackerCooldownMs)
            fail('STATE_INTEGRITY');
    }
}
function rallyPersonalView(s, now) {
    const t = s.rallyDuty;
    let speedups = [], movement = null;
    if (t?.role === 'MEMBER' && t.departAtMs !== null && t.arriveAtMs !== null) {
        const returning = t.returnAtMs !== null, timing = returning ? rallyReturnTiming(t) : null, start = timing?.start ?? t.departAtMs, base = timing?.baseEnd ?? t.outboundBaseEndMs ?? t.arriveAtMs, trail = returning ? t.returnBoosts : t.outboundBoosts, phase = returning ? 'RETURN' : 'OUTBOUND';
        const progress = (0, marchBoosts_1.travelTimeline)(start, base, trail, phase).at(now);
        speedups = (0, marchBoosts_1.boostOptions)(s, start, base, trail, phase, now);
        movement = { atMs: now, progressPpm: timing ? Math.floor(timing.fraction * (1000000 - progress) / 1000000) : progress };
    }
    return { active: t ? { ...t, speedups, movement, phase: t.returnAtMs !== null ? 'RETURNING' : t.departAtMs === null ? 'ASSEMBLY' : now < t.arriveAtMs ? 'MARCHING' : 'READY' } : null, reports: s.rallyReports ?? [], cooldownUntilMs: s.rallyCooldownUntilMs ?? 0 };
}
function rallyView(r, id, now) { if (!r)
    return null; const { targetUid, targetToken, defenseProfile, entries, ...publicFields } = r; return { ...publicFields, ...(r.phase === 'ASSEMBLY' ? { assembly: assemblyPlan(r, now) } : {}), defenseScore: r.phase === 'CLOSED' && (r.outcome === 'VICTORY' || r.outcome === 'DEFEAT') ? r.defenseScore + (r.reinforcementScore ?? 0) : null, ...(0, exports.rallyTotals)(r), mine: Object.hasOwn(entries, id), captainMe: r.captain === id, canRecall: r.phase === 'MARCHING' && r.captain === id && now < r.arriveAtMs, canLaunch: r.phase === 'ASSEMBLY' && r.captain === id && now >= r.openedAtMs + exports.RALLY_RULES.minAssemblyMs && now < r.expiresAtMs && (0, exports.rallyTotals)(r).members >= exports.RALLY_RULES.minMembers, entries: Object.values(entries).map(({ uid, epoch, ...e }) => e) }; }
// Timings use the longest route, identical to departRally. No defender data enters this projection.
function assemblyPlan(r, now) {
    const routes = Object.values(r.entries).map(e => (0, exports.rallyTravel)(e.home, r.target, e.speed));
    const total = (0, exports.rallyTotals)(r), durationMs = Math.max(0, ...routes);
    const launchAtMs = Math.max(now, r.openedAtMs + exports.RALLY_RULES.minAssemblyMs);
    return { durationMs, launchAtMs, firstArrivalMs: launchAtMs + durationMs,
        missing: Math.max(0, exports.RALLY_RULES.minMembers - total.members), freeMembers: r.maxMembers - total.members,
        freeUnits: r.capacity - total.units, windowOpen: launchAtMs < r.expiresAtMs };
}
function detachForSwap(s, r, user, id, epoch, now) {
    if (r.phase !== 'ASSEMBLY' || now >= r.expiresAtMs)
        fail('ASSEMBLY_CLOSED');
    const e = r.entries[id];
    if (!e || e.uid !== user || e.identity !== id || e.epoch !== epoch)
        fail('MEMBERSHIP_CHANGED');
    const duty = verifyRallyMember(s, r, e);
    if (Object.keys(duty.wounded).length || duty.departAtMs !== null)
        fail('PAIR_INTEGRITY');
    release(s, duty);
    delete r.entries[id];
    return e;
}
// Run on transaction-local drafts only. A failed enrollment never writes either document.
function swapRallyCorps(s, r, user, id, epoch, slot, now) {
    const old = detachForSwap(s, r, user, id, epoch, now);
    if (old.slot === slot)
        fail('SAME_CORPS');
    const q = enrollRally(s, r, user, id, epoch, slot, now, old.count);
    r.entries[id].joinedAtMs = old.joinedAtMs;
    s.rallyDuty.joinedAtMs = old.joinedAtMs;
    return { previousSlot: old.slot, previousCount: old.count, slot, count: q.count, cost: q.cost };
}
function swapRallyOptions(source, record, user, id, epoch, now) {
    if (record.phase !== 'ASSEMBLY' || now >= record.expiresAtMs || !record.entries[id])
        return [];
    const s = structuredClone(source), r = structuredClone(record);
    const old = detachForSwap(s, r, user, id, epoch, now);
    return [1, 2, 3].filter(slot => slot !== old.slot).map(slot => rallyQuote(s, r.target, slot, now, r, old.count));
}

},
"./warProperties":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.corpsTerms = corpsTerms;
exports.warCorpsView = warCorpsView;
exports.scoreBreakdown = scoreBreakdown;
exports.troopReceipt = troopReceipt;
exports.checkTroopReceipt = checkTroopReceipt;
const combatDoctrine_1 = require("./combatDoctrine");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
function corpsTerms(s, slot, now, units = (0, formations_1.getFormation)(s, slot).units, hero = (0, formations_1.getFormation)(s, slot).hero) {
    const h = (0, strategy_1.heroStats)(s, hero), weapon = h?.weaponId ?? 0;
    // The city's selected hero may not be the commander of this corps. Never copy its weapon by accident.
    const context = { ...s, equippedHero: hero, equippedWeapon: weapon };
    const m = (0, strategy_1.modifiers)(context, now), rows = Object.entries(units).sort(([a], [b]) => a.localeCompare(b)).map(([key, count]) => {
        const [type, level] = key.split(':'), t = type, stats = (0, strategy_1.troopStats)(t, Number(level)), bonus = m.totals[t] ?? 0;
        const attack = Math.floor(count * stats.attack * (100 + bonus) / 100), defense = Math.floor(count * stats.defense * (100 + bonus) / 100), health = Math.floor(count * stats.health * (100 + bonus) / 100);
        return { key, count, type, tier: Number(level), base: stats, bonus, attack, defense, health, load: count * stats.load, speed: stats.speed };
    });
    const total = rows.reduce((n, r) => ({ count: n.count + r.count, attack: n.attack + r.attack, defense: n.defense + r.defense, health: n.health + r.health, load: n.load + r.load, speed: Math.min(n.speed, r.speed) }), { count: 0, attack: 0, defense: 0, health: 0, load: 0, speed: 1000 });
    const heroAttack = h ? h.attack + Math.floor(h.health / 10) + h.skill * 25 : 0, heroDefense = h ? h.defense + Math.floor(h.health / 10) + h.skill * 25 : 0;
    const baseWalls = s.buildings.CASTLE * 60 + s.buildings.ROYAL_CAMP * 20;
    const doctrine = (0, combatDoctrine_1.doctrineTerms)((0, combatDoctrine_1.doctrineOf)(s, slot), rows), attackBase = total.attack + Math.floor(total.health / 10) + heroAttack, defenseBase = total.defense + Math.floor(total.health / 10) + heroDefense;
    const fieldDefenseScore = defenseBase + doctrine.defenseBonus;
    const fortification = (0, combatDoctrine_1.fortificationTerms)((0, combatDoctrine_1.fortificationLevel)(s), baseWalls, fieldDefenseScore, (0, combatDoctrine_1.fortificationCondition)(s));
    const walls = baseWalls + fortification.wallBonus;
    return { slot, hero, weapon, heroStats: h, capacity: (0, formations_1.formationCapacity)(s), rows, ...total, speed: rows.length ? total.speed : 0, attackScore: attackBase + doctrine.attackBonus, defenseScore: fieldDefenseScore + walls + fortification.garrisonBonus, attackBase, defenseBase, fieldDefenseScore, baseWalls, walls, doctrine, fortification, propertySources: m.sources.filter(x => ['INFANTRY', 'CAVALRY', 'ARCHER'].includes(x.property)), propertyTotals: { INFANTRY: m.totals.INFANTRY, CAVALRY: m.totals.CAVALRY, ARCHER: m.totals.ARCHER } };
}
function warCorpsView(s, now) {
    return { doctrines: (0, combatDoctrine_1.doctrineCatalog)(), fortification: (0, combatDoctrine_1.fortificationQuote)(s), presetSlots: 3, capacity: (0, formations_1.formationCapacity)(s), capacitySources: { base: 200, castle: s.buildings.CASTLE * 100, commander: s.commander.level * 20, research: s.research.TRAINING * 50 }, corps: [1, 2, 3].map(slot => ({ ...corpsTerms(s, slot, now), ready: (0, formations_1.formationSummary)(s, slot).ready, doctrineLocked: (0, combatDoctrine_1.doctrineBusy)(s, slot) })) };
}
// Persist this arithmetic at dispatch. Later hero, research and fortification changes cannot rewrite a battle.
function scoreBreakdown(t, mode) {
    const defending = mode === 'CITY_DEFENSE' || mode === 'RALLY_DEFENSE', attack = mode === 'ATTACK', scalePercent = mode === 'SUPPORT' ? 80 : mode === 'RALLY_DEFENSE' ? 160 : 100;
    const base = attack ? t.attackBase : t.defenseBase, doctrineBonus = attack ? t.doctrine.attackBonus : t.doctrine.defenseBonus;
    const walls = defending ? t.baseWalls : 0, fortificationLevel = defending ? t.fortification.level : 0, fortificationBonus = defending ? t.fortification.wallBonus + t.fortification.garrisonBonus : 0;
    return { mode, doctrine: t.doctrine.doctrine, base, doctrineBonus, walls, fortificationLevel, ...(defending ? { fortificationCondition: t.fortification.condition } : {}), fortificationBonus, scalePercent, score: Math.max(mode === 'SUPPORT' ? 1 : 0, Math.floor((base + doctrineBonus + walls + fortificationBonus) * scalePercent / 100)) };
}
function troopReceipt(units, wounds) {
    return Object.fromEntries(Object.keys(units).sort().map(key => [key, { sent: units[key], wounded: wounds[key] ?? 0 }]));
}
function checkTroopReceipt(raw, total, wounded, rate, units, wounds) {
    if (raw === undefined)
        return; // Historical saves before this release have aggregate counts only.
    const fail = () => { throw Error('TROOP_RECEIPT_INTEGRITY'); };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return fail();
    const rows = Object.entries(raw);
    if (rows.length > 30 || units && rows.length !== Object.keys(units).length)
        return fail();
    let sent = 0, injured = 0;
    for (const [key, row] of rows) {
        if (!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(key) || !row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).length !== 2 ||
            !Number.isSafeInteger(row.sent) || row.sent < 1 || row.sent > 10000 || !Number.isSafeInteger(row.wounded) || row.wounded !== Math.floor(row.sent * rate / 100) ||
            units && row.sent !== units[key] || wounds && row.wounded !== (wounds[key] ?? 0))
            return fail();
        sent += row.sent;
        injured += row.wounded;
    }
    if (sent !== total || injured !== wounded)
        return fail();
}

},
"./cityMarch":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.marchDuration = exports.marchHeroes = exports.marchBusy = exports.marchAway = exports.dueMarches = exports.hasIncoming = exports.outgoingCount = exports.outgoingLimit = exports.cityDuty = exports.cityDuties = exports.marchCount = exports.marchAction = exports.MARCH_ACTIONS = exports.MARCH_RULES = void 0;
exports.cityOutbound = cityOutbound;
exports.cityReturnBase = cityReturnBase;
exports.boostCityOutbound = boostCityOutbound;
exports.verifyCityReturn = verifyCityReturn;
exports.boostCityReturn = boostCityReturn;
exports.marchSlotBusy = marchSlotBusy;
exports.marchQuote = marchQuote;
exports.launchMarch = launchMarch;
exports.finishMarch = finishMarch;
exports.returnMarch = returnMarch;
exports.checkMarchRecord = checkMarchRecord;
exports.verifyMarchPair = verifyMarchPair;
exports.checkCityState = checkCityState;
exports.marchView = marchView;
const warLoot_1 = require("./warLoot");
const matchup_1 = require("./matchup");
const garrison_1 = require("./garrison");
const combatDoctrine_1 = require("./combatDoctrine");
const reinforcements_1 = require("./reinforcements");
const marchBoosts_1 = require("./marchBoosts");
const rallies_1 = require("./rallies");
const warProperties_1 = require("./warProperties");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
const world_1 = require("./world");
const kingdoms_1 = require("./kingdoms");
const alliance_1 = require("./alliance");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const frontier_1 = require("./frontier");
exports.MARCH_RULES = { castle: 8, maxCastleGap: 5, range: 120, minUnits: 100, baseMs: 60000, tileMs: 6000, defenderCooldownMs: 6 * 3600000, attackerCooldownMs: 30 * 60000, winnerWoundedPercent: 8, loserWoundedPercent: 25, historyLimit: 24, secondCastle: 12, secondCamp: 10, thirdCastle: 20, thirdCamp: 18, thirdResearch: 6, maxOutgoing: 3 };
exports.MARCH_ACTIONS = ['SET_GARRISON_PLAN', 'STATION_CITY_GARRISON', 'REPLENISH_CITY_GARRISON', 'RELEASE_CITY_GARRISON', 'START_CITY_MARCH', 'RECALL_CITY_MARCH', 'SET_CITY_GARRISON', 'BOOST_CITY_MARCH'];
const marchAction = (type) => exports.MARCH_ACTIONS.includes(type);
exports.marchAction = marchAction;
const fail = (x) => { throw Error('MARCH_' + x); };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const map = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => map(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const point = (p) => exact(p, ['x', 'y']) && (0, world_1.validCoord)(p.x) && (0, world_1.validCoord)(p.y);
const same = (a, b) => a.x === b.x && a.y === b.y;
const xy = (p) => ({ x: p.x, y: p.y });
const marchCount = (u) => Object.values(u).reduce((a, b) => a + b, 0);
exports.marchCount = marchCount;
// Keep the first duty in the legacy field; the bounded extension is optional for old saves.
const cityDuties = (s) => [...(s.cityMarch ? [s.cityMarch] : []), ...(s.extraCityMarches ?? [])];
exports.cityDuties = cityDuties;
const cityDuty = (s, id) => (0, exports.cityDuties)(s).find(t => t.id === id);
exports.cityDuty = cityDuty;
const outgoingLimit = (s) => s.buildings.CASTLE >= exports.MARCH_RULES.thirdCastle && s.buildings.ROYAL_CAMP >= exports.MARCH_RULES.thirdCamp && s.research.TRAINING >= exports.MARCH_RULES.thirdResearch ? 3 : s.buildings.CASTLE >= exports.MARCH_RULES.secondCastle && s.buildings.ROYAL_CAMP >= exports.MARCH_RULES.secondCamp ? 2 : 1;
exports.outgoingLimit = outgoingLimit;
const outgoingCount = (s) => (0, exports.cityDuties)(s).filter(t => t.role === 'ATTACKER').length;
exports.outgoingCount = outgoingCount;
const hasIncoming = (s) => (0, exports.cityDuties)(s).some(t => t.role === 'DEFENDER');
exports.hasIncoming = hasIncoming;
const dueMarches = (s, now) => (0, exports.cityDuties)(s).filter(t => t.returnAtMs === null && t.arriveAtMs <= now).sort((a, b) => a.arriveAtMs - b.arriveAtMs || a.id.localeCompare(b.id));
exports.dueMarches = dueMarches;
const marchAway = (s) => (0, exports.cityDuties)(s).reduce((n, t) => n + (0, exports.marchCount)(t.units), 0);
exports.marchAway = marchAway;
const marchBusy = (s, slot, hero) => (0, garrison_1.stationedBusy)(s, slot, hero) || (0, reinforcements_1.supportBusy)(s, slot, hero) || (0, exports.cityDuties)(s).some(t => t.slot === slot && slot > 0 || hero > 0 && t.hero === hero);
exports.marchBusy = marchBusy;
const marchHeroes = (s) => [...(0, exports.cityDuties)(s).map(t => t.hero), s.supportDuty?.hero ?? 0, s.standingGarrison?.hero ?? 0].filter(n => n > 0);
exports.marchHeroes = marchHeroes;
const marchDuration = (a, b, speed = 8) => exports.MARCH_RULES.baseMs + Math.ceil((0, world_1.distance)(a, b) * exports.MARCH_RULES.tileMs * 8 / speed);
exports.marchDuration = marchDuration;
const validSpeed = (v) => v === 8 || v === 10 || v === 14;
function cityOutbound(t) { return (0, marchBoosts_1.travelTimeline)(t.departAtMs, t.departAtMs + (0, exports.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND'); }
function cityReturnBase(t, at, recall) {
    const duration = (0, exports.marchDuration)(t.from, t.to, t.speed);
    if (!recall)
        return at + duration;
    // Old recalls retain exact elapsed-time semantics; accelerated recalls use distance already travelled.
    return at + Math.max(exports.MARCH_RULES.baseMs, t.outboundBoosts ? Math.ceil(duration * cityOutbound(t).at(at) / 1000000) : at - t.departAtMs);
}
function boostCityOutbound(a, d, r, item, now) {
    verifyMarchPair(r, a, d);
    const x = (0, exports.cityDuty)(a, r.id), y = (0, exports.cityDuty)(d, r.id);
    const q = (0, marchBoosts_1.spendBoost)(a, x.departAtMs, x.departAtMs + (0, exports.marchDuration)(x.from, x.to, x.speed), x.outboundBoosts, 'OUTBOUND', item, now);
    for (const t of [x, y, r]) {
        t.outboundBoosts = structuredClone(q.steps);
        t.arriveAtMs = q.endsAtMs;
    }
    return q;
}
function verifyCityReturn(s, r) {
    const t = (0, exports.cityDuty)(s, r.id);
    if (!t || t.role !== 'ATTACKER' || t.returnAtMs === null || r.resolution === null || r.closedAtMs === null || t.realm !== r.realm || !same(t.from, r.from) || !same(t.to, r.to) || t.departAtMs !== r.departAtMs || t.arriveAtMs !== r.arriveAtMs || t.speed !== r.speed || t.lootVersion !== r.lootVersion || !(0, marchBoosts_1.sameBoosts)(t.outboundBoosts, r.outboundBoosts) || !(0, marchBoosts_1.sameBoosts)(t.returnBoosts, r.returnBoosts))
        return fail('PAIR_INTEGRITY');
    const report = s.cityReports?.find(x => x.id === r.id);
    if (!report || report.atMs !== r.closedAtMs || (report.outcome === 'RECALLED') !== (r.resolution === 'RECALLED'))
        return fail('PAIR_INTEGRITY');
    const base = cityReturnBase(r, r.closedAtMs, r.resolution === 'RECALLED');
    if ((0, marchBoosts_1.travelTimeline)(r.closedAtMs, base, r.returnBoosts, 'RETURN').end !== t.returnAtMs)
        return fail('PAIR_INTEGRITY');
    return { t, base, closedAtMs: r.closedAtMs };
}
function boostCityReturn(s, r, item, now) {
    const { t, base, closedAtMs } = verifyCityReturn(s, r);
    const q = (0, marchBoosts_1.spendBoost)(s, closedAtMs, base, t.returnBoosts, 'RETURN', item, now);
    t.returnBoosts = structuredClone(q.steps);
    r.returnBoosts = structuredClone(q.steps);
    t.returnAtMs = q.endsAtMs;
    // Never shorten existing city protection from another battle or bypass the original cooldown.
    return q;
}
const dutySpeed = (t) => corpsSpeed(t.units);
function corpsSpeed(units) { return Math.min(...Object.keys(units).map(k => (0, strategy_1.troopStats)(k.split(':')[0], Number(k.split(':')[1])).speed)); }
function setDuties(s, list) { if (list.length)
    s.cityMarch = list[0];
else
    delete s.cityMarch; if (list.length > 1)
    s.extraCityMarches = list.slice(1);
else
    delete s.extraCityMarches; }
function addDuty(s, t) { setDuties(s, [...(0, exports.cityDuties)(s), t]); }
function marchSlotBusy(s, slot, hero) { return (0, exports.marchBusy)(s, slot, hero) || (0, rallies_1.rallyBusy)(s, slot, hero) || (0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === hero) || (0, trials_1.trials)(s).active?.slot === slot || (0, trials_1.trials)(s).active?.hero === hero || (0, frontier_1.frontier)(s).active?.slot === slot || (0, frontier_1.frontier)(s).active?.hero === hero || s.palaceDuty?.slot === slot || s.palaceDuty?.hero === hero || s.landDuty?.slot === slot || s.landDuty?.hero === hero || s.wildlife?.active?.slot === slot || s.wildlife?.active?.hero === hero; }
function marchQuote(a, d, slot, now, relationBlocked) {
    const f = (0, formations_1.formationSummary)(a, slot), terms = (0, warProperties_1.corpsTerms)(a, slot, now), speed = validSpeed(terms.speed) ? terms.speed : 8, dist = a.home && d?.home ? (0, world_1.distance)(a.home, d.home) : 0, durationMs = a.home && d?.home ? (0, exports.marchDuration)(a.home, d.home, speed) : 0;
    const cost = { wheat: 100 + f.count + dist * 5, iron: 50 + Math.ceil(f.count / 4), gold: 25 };
    const blockers = [];
    if (!a.home || !d?.home || a.home.realm !== d.home.realm || same(a.home, d.home))
        blockers.push('MARCH_TARGET_UNAVAILABLE');
    if (a.buildings.CASTLE < exports.MARCH_RULES.castle || !d || d.buildings.CASTLE < exports.MARCH_RULES.castle)
        blockers.push('MARCH_CASTLE_REQUIRED');
    if (d && Math.abs(a.buildings.CASTLE - d.buildings.CASTLE) > exports.MARCH_RULES.maxCastleGap)
        blockers.push('MARCH_LEVEL_GAP');
    if (dist > exports.MARCH_RULES.range)
        blockers.push('MARCH_RANGE');
    // An outbound fleet is not immunity from incoming attacks. A city may defend once while its other corps are away.
    if ((0, exports.hasIncoming)(a) || d && (0, exports.hasIncoming)(d) || a.rallyDuty || d?.rallyDuty || a.supportDuty)
        blockers.push('MARCH_PARTY_BUSY');
    if ((0, exports.outgoingCount)(a) >= (0, exports.outgoingLimit)(a))
        blockers.push('MARCH_FLEET_FULL');
    if (d?.home && (0, exports.cityDuties)(a).some(t => t.role === 'ATTACKER' && same(t.to, d.home)))
        blockers.push('MARCH_TARGET_ALREADY_BOOKED');
    if ((a.cityCooldownUntilMs ?? 0) > now || (d?.cityCooldownUntilMs ?? 0) > now || (a.rallyCooldownUntilMs ?? 0) > now || (d?.rallyCooldownUntilMs ?? 0) > now)
        blockers.push('MARCH_COOLDOWN');
    if (a.shieldUntilMs > now || (d?.shieldUntilMs ?? 0) > now)
        blockers.push('MARCH_SHIELDED');
    if (relationBlocked)
        blockers.push('MARCH_PACT_OR_ALLY');
    if (!f.ready || f.count < exports.MARCH_RULES.minUnits || !f.hero)
        blockers.push('FORMATION_NOT_READY');
    if (marchSlotBusy(a, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => a.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { slot, count: f.count, hero: f.hero, score: terms.attackScore, speed, limit: (0, exports.outgoingLimit)(a), used: (0, exports.outgoingCount)(a), distance: dist, durationMs, cost, eligible: !blockers.length, blockers };
}
function reserve(s, units) { for (const [k, n] of Object.entries(units)) {
    if (!s.troops[k] || s.troops[k].available < n)
        return fail('RESERVATION_INTEGRITY');
    s.troops[k].available -= n;
} }
function launchMarch(a, d, id, slot, now, relationBlocked) {
    const q = marchQuote(a, d, slot, now, relationBlocked);
    if (!q.eligible)
        throw Error(q.blockers[0]);
    const from = xy(a.home), to = xy(d.home), base = { lootVersion: 1, id, realm: a.home.realm, from, to, departAtMs: now, arriveAtMs: now + q.durationMs, speed: q.speed, returnAtMs: null, wounded: {} };
    const f = (0, formations_1.getFormation)(a, slot), units = { ...f.units };
    reserve(a, units);
    for (const k of ['wheat', 'iron', 'gold'])
        a.resources[k] -= q.cost[k];
    addDuty(a, { ...base, role: 'ATTACKER', slot, hero: f.hero, units, score: q.score, profile: (0, matchup_1.profileFor)((0, warProperties_1.corpsTerms)(a, slot, now, units, f.hero), 'ATTACK'), breakdown: (0, warProperties_1.scoreBreakdown)((0, warProperties_1.corpsTerms)(a, slot, now, units, f.hero), 'ATTACK') });
    const guard = (0, garrison_1.reserveDefense)(d), terms = (0, warProperties_1.corpsTerms)(d, guard.slot, now, guard.units, guard.hero);
    addDuty(d, { ...base, ...guard, lootProtection: (0, warLoot_1.treasuryProtection)(d), role: 'DEFENDER', score: terms.defenseScore, profile: (0, matchup_1.profileFor)(terms, 'CITY_DEFENSE'), breakdown: (0, warProperties_1.scoreBreakdown)(terms, 'CITY_DEFENSE') });
    return q;
}
const wounds = (u, rate) => Object.fromEntries(Object.entries(u).map(([k, n]) => [k, Math.floor(n * rate / 100)]).filter(([, n]) => Number(n) > 0));
function report(s, t, other, outcome, atMs, wounded, match, fortWear, loot) {
    const entry = { troopReceipt: (0, warProperties_1.troopReceipt)(t.units, wounded), ...(loot ? { loot } : {}), ...(fortWear ? { fortWear } : {}), ...(match ? { match } : {}), ...(t.breakdown ? { breakdown: t.breakdown } : {}), id: t.id, realm: t.realm, role: t.role, from: t.from, to: t.to, outcome, atMs, ownScore: t.score, otherScore: outcome === 'RECALLED' ? 0 : other.score, wounded: (0, exports.marchCount)(wounded), units: (0, exports.marchCount)(t.units) };
    s.cityReports = [...(s.cityReports ?? []), entry].sort((a, b) => a.atMs - b.atMs || a.id.localeCompare(b.id)).slice(-exports.MARCH_RULES.historyLimit);
}
function release(s, t) { if (!(0, garrison_1.restoreStanding)(s, t))
    for (const [k, n] of Object.entries(t.units)) {
        const w = t.wounded[k] ?? 0;
        s.troops[k].available += n - w;
        s.troops[k].wounded += w;
    } setDuties(s, (0, exports.cityDuties)(s).filter(j => j.id !== t.id)); }
function finishMarch(a, d, now, recall, id = a.cityMarch?.id, supportScore = 0, match) {
    const x = id ? (0, exports.cityDuty)(a, id) : undefined, y = id ? (0, exports.cityDuty)(d, id) : undefined;
    if (!x || !y || x.role !== 'ATTACKER' || y.role !== 'DEFENDER' || x.id !== y.id || x.returnAtMs !== null || y.returnAtMs !== null || x.realm !== y.realm || !same(x.from, y.from) || !same(x.to, y.to) || x.departAtMs !== y.departAtMs || x.arriveAtMs !== y.arriveAtMs || x.speed !== y.speed || x.lootVersion !== y.lootVersion || !(0, marchBoosts_1.sameBoosts)(x.outboundBoosts, y.outboundBoosts))
        return fail('PAIR_INTEGRITY');
    if (!int(now, x.departAtMs) || recall && now >= x.arriveAtMs || !recall && now < x.arriveAtMs)
        return fail('NOT_READY');
    const at = recall ? now : x.arriveAtMs, defense = { ...y, score: y.score + (recall ? 0 : supportScore) };
    const result = recall ? undefined : match ?? (0, matchup_1.resolveMatch)([{ score: x.score, profile: x.profile }], [{ score: y.score, profile: y.profile }, ...(supportScore ? [{ score: supportScore }] : [])]);
    if (result) {
        (0, matchup_1.checkMatch)(result, x.score, defense.score);
        if (!(0, matchup_1.includesSide)(result.attackers, x.score, x.profile) || !(0, matchup_1.includesSide)(result.defenders, y.score, y.profile))
            return fail('PAIR_INTEGRITY');
    }
    const win = result?.attackerWon ?? x.score > defense.score;
    const aW = recall ? {} : wounds(x.units, win ? exports.MARCH_RULES.winnerWoundedPercent : exports.MARCH_RULES.loserWoundedPercent), dW = recall ? {} : wounds(y.units, win ? exports.MARCH_RULES.loserWoundedPercent : exports.MARCH_RULES.winnerWoundedPercent);
    const loot = !recall && x.lootVersion === 1 ? (0, warLoot_1.settleLoot)(d, y.lootProtection, [{ id: x.id, state: a, units: x.units, wounded: aW }], x.id, now, win) : undefined;
    report(a, x, defense, recall ? 'RECALLED' : win ? 'VICTORY' : 'DEFEAT', at, aW, result, undefined, loot?.receipts.get(x.id));
    report(d, defense, x, recall ? 'RECALLED' : win ? 'DEFEAT' : 'VICTORY', at, dW, result, recall ? undefined : (0, combatDoctrine_1.wearFortification)(d, y.breakdown, 'CITY', !win), loot?.loss);
    x.wounded = aW;
    y.wounded = dW;
    x.returnAtMs = cityReturnBase(x, at, recall);
    a.cityCooldownUntilMs = Math.max(a.cityCooldownUntilMs ?? 0, x.returnAtMs + exports.MARCH_RULES.attackerCooldownMs);
    if (!recall)
        d.cityCooldownUntilMs = Math.max(d.cityCooldownUntilMs ?? 0, at + exports.MARCH_RULES.defenderCooldownMs);
    release(d, y);
    returnMarch(a, now);
    return { outcome: recall ? 'RECALLED' : win ? 'VICTORY' : 'DEFEAT', atMs: at, returnAtMs: x.returnAtMs };
}
function returnMarch(s, now) { let changed = false; for (const t of (0, exports.cityDuties)(s))
    if (t.returnAtMs !== null && now >= t.returnAtMs) {
        release(s, t);
        changed = true;
    } return changed; }
function checkMarchRecord(raw, id) {
    const r = raw;
    if (!exact(r, ['id', 'realm', 'attackerUid', 'defenderUid', 'from', 'to', 'departAtMs', 'arriveAtMs', 'closedAtMs', 'resolution', ...(r?.lootVersion !== undefined ? ['lootVersion'] : []), ...(r?.speed !== undefined ? ['speed'] : []), ...(r?.outboundBoosts !== undefined ? ['outboundBoosts'] : []), ...(r?.returnBoosts !== undefined ? ['returnBoosts'] : [])]) || r?.lootVersion !== undefined && r.lootVersion !== 1 || (r?.speed !== undefined && !validSpeed(r.speed)) || !(0, alliance_1.validId)(id) || r.id !== id || !(0, kingdoms_1.validKingdom)(r.realm) || typeof r.attackerUid !== 'string' || typeof r.defenderUid !== 'string' || !r.attackerUid || !r.defenderUid || r.attackerUid === r.defenderUid || !point(r.from) || !point(r.to) || same(r.from, r.to) || (0, world_1.distance)(r.from, r.to) > exports.MARCH_RULES.range || !int(r.departAtMs) || r.arriveAtMs !== cityOutbound(r).end || r.resolution === null && r.returnBoosts !== undefined || r.returnBoosts !== undefined && (r.closedAtMs === null || (0, marchBoosts_1.travelTimeline)(r.closedAtMs, cityReturnBase(r, r.closedAtMs, r.resolution === 'RECALLED'), r.returnBoosts, 'RETURN').end <= r.closedAtMs) || !(r.resolution === null ? r.closedAtMs === null : r.resolution === 'BATTLE' ? r.closedAtMs === r.arriveAtMs : r.resolution === 'RECALLED' && int(r.closedAtMs, r.departAtMs, r.arriveAtMs - 1)))
        return fail('RECORD_INTEGRITY');
    if (r.resolution === 'RECALLED' && r.outboundBoosts?.some(b => b.atMs > r.closedAtMs))
        return fail('RECORD_INTEGRITY');
    return r;
}
function verifyMarchPair(r, a, b) {
    for (const [s, role, home] of [[a, 'ATTACKER', r.from], [b, 'DEFENDER', r.to]]) {
        const t = (0, exports.cityDuty)(s, r.id);
        if (!t || r.resolution !== null || t.id !== r.id || t.realm !== r.realm || t.role !== role || !s.home || !same(s.home, home) || !same(t.from, r.from) || !same(t.to, r.to) || t.departAtMs !== r.departAtMs || t.arriveAtMs !== r.arriveAtMs || t.speed !== r.speed || t.lootVersion !== r.lootVersion || !(0, marchBoosts_1.sameBoosts)(t.outboundBoosts, r.outboundBoosts) || t.returnAtMs !== null)
            return fail('PAIR_INTEGRITY');
    }
}
function checkCityState(s) {
    if (s.cityGarrison !== undefined && !int(s.cityGarrison, 0, 3) || s.cityCooldownUntilMs !== undefined && !int(s.cityCooldownUntilMs))
        return fail('STATE_INTEGRITY');
    const entries = s.cityReports ?? [];
    if (!Array.isArray(entries) || entries.length > exports.MARCH_RULES.historyLimit)
        return fail('STATE_INTEGRITY');
    const ids = new Set();
    let last = 0;
    for (const r of entries) {
        if (!exact(r, ['id', 'realm', 'role', 'from', 'to', 'outcome', 'atMs', 'ownScore', 'otherScore', 'wounded', 'units', ...(r?.troopReceipt !== undefined ? ['troopReceipt'] : []), ...(r?.breakdown !== undefined ? ['breakdown'] : []), ...(r?.match !== undefined ? ['match'] : []), ...(r?.fortWear !== undefined ? ['fortWear'] : []), ...(r?.loot !== undefined ? ['loot'] : [])]) || !(0, alliance_1.validId)(r.id) || ids.has(r.id) || !(0, kingdoms_1.validKingdom)(r.realm) || !point(r.from) || !point(r.to) || !['ATTACKER', 'DEFENDER'].includes(r.role) || !['VICTORY', 'DEFEAT', 'RECALLED'].includes(r.outcome) || !int(r.atMs, last) || !int(r.ownScore) || !int(r.otherScore) || !int(r.units, 0, 10000) || !int(r.wounded, 0, r.units) || r.outcome === 'RECALLED' && (r.wounded !== 0 || r.otherScore !== 0))
            return fail('STATE_INTEGRITY');
        (0, warProperties_1.checkTroopReceipt)(r.troopReceipt, r.units, r.wounded, r.outcome === 'VICTORY' ? exports.MARCH_RULES.winnerWoundedPercent : r.outcome === 'DEFEAT' ? exports.MARCH_RULES.loserWoundedPercent : 0);
        if (r.breakdown !== undefined)
            (0, combatDoctrine_1.checkScoreBreakdown)(r.breakdown, r.ownScore, r.role === 'ATTACKER' ? 'ATTACK' : 'CITY_DEFENSE', r.role === 'DEFENDER');
        if (r.match !== undefined) {
            if (r.outcome === 'RECALLED')
                return fail('STATE_INTEGRITY');
            (0, matchup_1.checkMatch)(r.match, r.role === 'ATTACKER' ? r.ownScore : r.otherScore, r.role === 'ATTACKER' ? r.otherScore : r.ownScore, r.role === 'ATTACKER' ? r.outcome === 'VICTORY' : r.outcome === 'DEFEAT');
        }
        if (r.role === 'DEFENDER' && r.outcome !== 'RECALLED' && r.breakdown?.fortificationCondition !== undefined && r.breakdown.fortificationLevel > 0 && r.fortWear === undefined)
            return fail('STATE_INTEGRITY');
        if (r.fortWear !== undefined) {
            if (r.role !== 'DEFENDER' || r.outcome === 'RECALLED')
                return fail('STATE_INTEGRITY');
            (0, combatDoctrine_1.checkFortWear)(r.fortWear, r.breakdown, 'CITY', r.outcome === 'VICTORY');
        }
        if (r.loot !== undefined) {
            if (r.outcome === 'RECALLED')
                return fail('STATE_INTEGRITY');
            (0, warLoot_1.checkLootReceipt)(r.loot, r.role === 'ATTACKER' ? r.outcome === 'VICTORY' : r.outcome === 'DEFEAT');
        }
        ids.add(r.id);
        last = r.atMs;
    }
    if (s.cityMarch !== undefined && !map(s.cityMarch))
        return fail('STATE_INTEGRITY');
    if (s.extraCityMarches !== undefined && (!s.cityMarch || !Array.isArray(s.extraCityMarches) || s.extraCityMarches.length < 1 || s.extraCityMarches.length > 3))
        return fail('STATE_INTEGRITY');
    const duties = (0, exports.cityDuties)(s), seen = new Set(), slots = new Set(), heroes = new Set(), targets = new Set();
    if ((0, exports.outgoingCount)(s) > (0, exports.outgoingLimit)(s) || duties.filter(t => t?.role === 'DEFENDER').length > 1 || duties.length > 4)
        return fail('STATE_INTEGRITY');
    for (const t of duties) {
        if (!t || seen.has(t.id) || t.slot > 0 && slots.has(t.slot) || t.hero > 0 && heroes.has(t.hero))
            return fail('STATE_INTEGRITY');
        seen.add(t.id);
        if (t.slot > 0)
            slots.add(t.slot);
        if (t.hero > 0)
            heroes.add(t.hero);
        if (!exact(t, ['id', 'realm', 'role', 'from', 'to', 'slot', 'hero', 'units', 'score', 'departAtMs', 'arriveAtMs', 'returnAtMs', 'wounded', ...(t.lootVersion !== undefined ? ['lootVersion'] : []), ...(t.lootProtection !== undefined ? ['lootProtection'] : []), ...(t.breakdown !== undefined ? ['breakdown'] : []), ...(t.profile !== undefined ? ['profile'] : []), ...(t.standingSince !== undefined ? ['standingSince'] : []), ...(t.speed !== undefined ? ['speed'] : []), ...(t.outboundBoosts !== undefined ? ['outboundBoosts'] : []), ...(t.returnBoosts !== undefined ? ['returnBoosts'] : [])]) || (t.speed !== undefined && !validSpeed(t.speed)) || !(0, alliance_1.validId)(t.id) || !s.home || t.realm !== s.home.realm || !point(t.from) || !point(t.to) || same(t.from, t.to) || (0, world_1.distance)(t.from, t.to) > exports.MARCH_RULES.range || !['ATTACKER', 'DEFENDER'].includes(t.role) || !same(s.home, t.role === 'ATTACKER' ? t.from : t.to) || !int(t.slot, 0, 3) || !int(t.hero, 0, 10) || !map(t.units) || !map(t.wounded) || Object.entries(t.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !int(n, 1, 10000) || !s.troops[k]) || Object.entries(t.wounded).some(([k, n]) => !int(n, 1, t.units[k] ?? 0)) || (0, exports.marchCount)(t.units) > (0, formations_1.formationCapacity)(s) || !int(t.score, 1) || !int(t.departAtMs) || t.arriveAtMs !== cityOutbound(t).end)
            return fail('STATE_INTEGRITY');
        (0, warLoot_1.checkLootDuty)(t);
        if (t.breakdown !== undefined)
            (0, combatDoctrine_1.checkScoreBreakdown)(t.breakdown, t.score, t.role === 'ATTACKER' ? 'ATTACK' : 'CITY_DEFENSE');
        (0, garrison_1.checkStandingDuty)(s, t, t.departAtMs);
        if (t.profile !== undefined)
            (0, matchup_1.checkProfile)(t.profile, t.score, (0, exports.marchCount)(t.units), t.units, t.breakdown?.doctrine, t.breakdown ? Math.floor(t.breakdown.base * t.breakdown.scalePercent / 100) : t.score);
        if (t.role === 'ATTACKER') {
            const key = t.to.x + ':' + t.to.y;
            if (targets.has(key) || t.speed !== undefined && t.speed !== dutySpeed(t))
                return fail('STATE_INTEGRITY');
            targets.add(key);
        }
        if (t.role === 'ATTACKER' && (t.slot === 0 || t.hero === 0 || (0, exports.marchCount)(t.units) < exports.MARCH_RULES.minUnits) || t.slot === 0 && (t.hero !== 0 || (0, exports.marchCount)(t.units) !== 0) || t.slot > 0 && (!t.hero || !s.heroes[String(t.hero)]?.unlocked || !(0, exports.marchCount)(t.units)))
            return fail('STATE_INTEGRITY');
        if (t.returnAtMs === null ? (ids.has(t.id) || Object.keys(t.wounded).length > 0 || t.returnBoosts !== undefined) : t.role !== 'ATTACKER' || !ids.has(t.id) || !int(t.returnAtMs, t.departAtMs + 1, t.arriveAtMs + (0, exports.marchDuration)(t.from, t.to, t.speed)))
            return fail('STATE_INTEGRITY');
        if (t.returnAtMs !== null) {
            const r = entries.find(x => x.id === t.id);
            (0, warProperties_1.checkTroopReceipt)(r.troopReceipt, r.units, r.wounded, r.outcome === 'VICTORY' ? exports.MARCH_RULES.winnerWoundedPercent : r.outcome === 'DEFEAT' ? exports.MARCH_RULES.loserWoundedPercent : 0, t.units, t.wounded);
            const rate = r.outcome === 'RECALLED' ? 0 : r.outcome === 'VICTORY' ? exports.MARCH_RULES.winnerWoundedPercent : exports.MARCH_RULES.loserWoundedPercent;
            if ((r.loot !== undefined) !== (t.lootVersion === 1 && r.outcome !== 'RECALLED'))
                return fail('STATE_INTEGRITY');
            if (r.loot)
                (0, warLoot_1.checkLootReceipt)(r.loot, r.outcome === 'VICTORY', r.outcome === 'VICTORY' ? (0, warLoot_1.lootCapacity)(t.units, t.wounded) : 0);
            const expectedReturn = (0, marchBoosts_1.travelTimeline)(r.atMs, cityReturnBase(t, r.atMs, r.outcome === 'RECALLED'), t.returnBoosts, 'RETURN').end;
            if (r.realm !== t.realm || r.role !== t.role || !same(r.from, t.from) || !same(r.to, t.to) || r.ownScore !== t.score || r.match !== undefined && !(0, matchup_1.includesSide)(r.match.attackers, t.score, t.profile) || !(0, combatDoctrine_1.sameScoreBreakdown)(t.breakdown, r.breakdown) || r.units !== (0, exports.marchCount)(t.units) || r.wounded !== (0, exports.marchCount)(t.wounded) || Object.keys(wounds(t.units, rate)).some(k => t.wounded[k] !== wounds(t.units, rate)[k]) || Object.keys(t.wounded).length !== Object.keys(wounds(t.units, rate)).length || !int(r.atMs, t.departAtMs, t.arriveAtMs) || r.outcome !== 'RECALLED' && r.atMs !== t.arriveAtMs || r.outcome === 'RECALLED' && (r.atMs >= t.arriveAtMs || t.outboundBoosts?.some(b => b.atMs > r.atMs)) || t.returnAtMs !== expectedReturn || (s.cityCooldownUntilMs ?? 0) < cityReturnBase(t, r.atMs, r.outcome === 'RECALLED') + exports.MARCH_RULES.attackerCooldownMs)
                return fail('STATE_INTEGRITY');
        }
        if (t.slot > 0 && ((0, adventures_1.adventureState)(s).active.some(j => j.slot === t.slot || j.hero === t.hero) || (0, trials_1.trials)(s).active?.slot === t.slot || (0, trials_1.trials)(s).active?.hero === t.hero || (0, frontier_1.frontier)(s).active?.slot === t.slot || (0, frontier_1.frontier)(s).active?.hero === t.hero || s.landDuty?.slot === t.slot || s.landDuty?.hero === t.hero || s.wildlife?.active?.slot === t.slot || s.wildlife?.active?.hero === t.hero))
            return fail('STATE_INTEGRITY');
    }
}
function marchView(s, now) {
    const duties = (0, exports.cityDuties)(s).map(t => {
        const out = cityOutbound(t), r = t.returnAtMs !== null ? s.cityReports?.find(x => x.id === t.id) : undefined;
        const back = r ? (0, marchBoosts_1.travelTimeline)(r.atMs, cityReturnBase(t, r.atMs, r.outcome === 'RECALLED'), t.returnBoosts, 'RETURN') : null;
        const ppm = back && r ? Math.floor(out.at(r.atMs) * (1000000 - back.at(now)) / 1000000) : out.at(now);
        const speedups = t.role !== 'ATTACKER' ? [] : back && r ? (0, marchBoosts_1.boostOptions)(s, r.atMs, cityReturnBase(t, r.atMs, r.outcome === 'RECALLED'), t.returnBoosts, 'RETURN', now) : (0, marchBoosts_1.boostOptions)(s, t.departAtMs, t.departAtMs + (0, exports.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND', now);
        return { ...t, phase: t.returnAtMs !== null ? 'RETURNING' : now < t.arriveAtMs ? t.role === 'ATTACKER' ? 'MARCHING' : 'INCOMING' : 'READY', movement: { atMs: now, progressPpm: ppm }, speedups };
    });
    const limit = (0, exports.outgoingLimit)(s), used = (0, exports.outgoingCount)(s);
    return { standing: (0, garrison_1.garrisonView)(s, now), garrison: s.cityGarrison ?? 1, cooldownUntilMs: s.cityCooldownUntilMs ?? 0, active: duties[0] ?? null, activeMarches: duties, command: { limit, used, free: Math.max(0, limit - used), incoming: (0, exports.hasIncoming)(s), requirements: { second: { castle: exports.MARCH_RULES.secondCastle, camp: exports.MARCH_RULES.secondCamp }, third: { castle: exports.MARCH_RULES.thirdCastle, camp: exports.MARCH_RULES.thirdCamp, research: exports.MARCH_RULES.thirdResearch } } }, reports: s.cityReports ?? [] };
}

},
"./diplomacy":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.diplomacyCounts = exports.emptyDiplomacy = exports.tradeLive = exports.pactLive = exports.offerEnd = exports.pactKey = exports.pactPair = exports.PACT_COMMANDS = exports.PACT_KINDS = exports.DIPLOMACY_RULES = void 0;
exports.pactEnd = pactEnd;
exports.pactPhase = pactPhase;
exports.checkPact = checkPact;
exports.checkDiplomacy = checkDiplomacy;
exports.validatePairIndex = validatePairIndex;
exports.updateDiplomacyIndex = updateDiplomacyIndex;
exports.parseDiplomacy = parseDiplomacy;
exports.diplomacyOptions = diplomacyOptions;
exports.transitionDiplomacy = transitionDiplomacy;
exports.viewPact = viewPact;
// Fictional alliance diplomacy; all times and authorization are supplied by the server.
// A compact pair ledger is authoritative. Mirrored bounded indices make discovery cheap.
const alliance_1 = require("./alliance");
exports.DIPLOMACY_RULES = { castle: 8, minimumMembers: 2, offerMs: 86400000, pactMs: 7 * 86400000, noticeMs: 86400000, reofferMs: 12 * 3600000, maxActive: 4, maxOutgoing: 3, maxIncoming: 6, historyLimit: 8 };
exports.PACT_KINDS = ['NON_AGGRESSION', 'TRADE_ACCORD'];
exports.PACT_COMMANDS = ['PROPOSE', 'ACCEPT', 'DECLINE', 'WITHDRAW', 'NOTICE'];
const fail = (why) => { throw Error('DIPLOMACY_' + why); };
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const kind = (v) => exports.PACT_KINDS.includes(v);
const pactPair = (a, b) => { if (!(0, alliance_1.validTag)(a) || !(0, alliance_1.validTag)(b) || a === b)
    return fail('INVALID_PARTNER'); return [a, b].sort(); };
exports.pactPair = pactPair;
const pactKey = (a, b) => (0, exports.pactPair)(a, b).join('_');
exports.pactKey = pactKey;
const participant = (p, tag) => tag === p.a || tag === p.b;
const offerEnd = (p) => p.offeredAtMs + exports.DIPLOMACY_RULES.offerMs;
exports.offerEnd = offerEnd;
function pactEnd(p) { if (p.acceptedAtMs === null)
    return (0, exports.offerEnd)(p); const end = p.acceptedAtMs + exports.DIPLOMACY_RULES.pactMs; return p.noticeAtMs === null ? end : Math.min(end, p.noticeAtMs + exports.DIPLOMACY_RULES.noticeMs); }
function pactPhase(p, now) {
    if (p.closedReason)
        return p.closedReason;
    if (p.acceptedAtMs === null)
        return now < (0, exports.offerEnd)(p) ? 'OFFER' : 'EXPIRED_OFFER';
    return now >= pactEnd(p) ? 'EXPIRED_PACT' : p.noticeAtMs === null ? 'ACTIVE' : 'NOTICE';
}
const pactLive = (p, now) => !!p && ['ACTIVE', 'NOTICE'].includes(pactPhase(p, now));
exports.pactLive = pactLive;
const tradeLive = (p, now) => p?.kind === 'TRADE_ACCORD' && (0, exports.pactLive)(p, now);
exports.tradeLive = tradeLive;
const indexed = (p, now) => ['OFFER', 'ACTIVE', 'NOTICE'].includes(pactPhase(p, now));
function checkPact(raw, x, y) {
    const [a, b] = (0, exports.pactPair)(x, y);
    if (raw === undefined)
        return null;
    const p = raw;
    if (!exact(p, ['a', 'b', 'revision', 'baseRevision', 'round', 'kind', 'proposer', 'offeredAtMs', 'acceptedAtMs', 'noticeAtMs', 'noticeBy', 'closedAtMs', 'closedBy', 'closedReason', 'history']) || p.a !== a || p.b !== b || !int(p.baseRevision) || !int(p.revision, 1) || !int(p.round, 1) || p.baseRevision < p.round - 1 || !kind(p.kind) || !participant(p, p.proposer) || !int(p.offeredAtMs, 0, Number.MAX_SAFE_INTEGER - 8 * 86400000))
        return fail('INTEGRITY');
    const accepted = p.acceptedAtMs !== null, noticed = p.noticeAtMs !== null, closed = p.closedAtMs !== null;
    if (accepted && !int(p.acceptedAtMs, p.offeredAtMs, (0, exports.offerEnd)(p) - 1) || noticed && (!accepted || !int(p.noticeAtMs, p.acceptedAtMs, p.acceptedAtMs + exports.DIPLOMACY_RULES.pactMs - 1) || !participant(p, p.noticeBy)) || !noticed && p.noticeBy !== null)
        return fail('INTEGRITY');
    if (closed && (accepted || !int(p.closedAtMs, p.offeredAtMs, (0, exports.offerEnd)(p) - 1) || !participant(p, p.closedBy) || !(p.closedReason === 'DECLINED' && p.closedBy !== p.proposer || p.closedReason === 'WITHDRAWN' && p.closedBy === p.proposer)) || !closed && (p.closedBy !== null || p.closedReason !== null) || p.revision !== p.baseRevision + 1 + Number(accepted) + Number(noticed) + Number(closed))
        return fail('INTEGRITY');
    if (!Array.isArray(p.history) || p.history.length !== Math.min(p.round - 1, exports.DIPLOMACY_RULES.historyLimit))
        return fail('INTEGRITY');
    let last = 0;
    for (const [i, h] of p.history.entries()) {
        if (!exact(h, ['round', 'kind', 'proposer', 'resolution', 'atMs']) || h.round !== p.round - p.history.length + i || !kind(h.kind) || !participant(p, h.proposer) || !['DECLINED', 'WITHDRAWN', 'EXPIRED_OFFER', 'EXPIRED_PACT'].includes(h.resolution) || !int(h.atMs, last, p.offeredAtMs - exports.DIPLOMACY_RULES.reofferMs))
            return fail('INTEGRITY');
        last = h.atMs;
    }
    return p;
}
const emptyDiplomacy = (tag) => ({ tag, revision: 0, partners: {} });
exports.emptyDiplomacy = emptyDiplomacy;
function checkDiplomacy(raw, tag) {
    if (!(0, alliance_1.validTag)(tag))
        return fail('INTEGRITY');
    if (raw === undefined)
        return (0, exports.emptyDiplomacy)(tag);
    const b = raw;
    if (!exact(b, ['tag', 'revision', 'partners']) || b.tag !== tag || !int(b.revision) || !plain(b.partners) || Object.keys(b.partners).length > exports.DIPLOMACY_RULES.maxActive + exports.DIPLOMACY_RULES.maxOutgoing + exports.DIPLOMACY_RULES.maxIncoming || Object.keys(b.partners).length > b.revision)
        return fail('INDEX_INTEGRITY');
    for (const [k, m] of Object.entries(b.partners))
        if (!(0, alliance_1.validTag)(k) || k === tag || !exact(m, ['revision', 'proposer', 'phase', 'untilMs']) || !int(m.revision, 1) || !(m.proposer === tag || m.proposer === k) || !['OFFER', 'PACT'].includes(m.phase) || !int(m.untilMs))
            return fail('INDEX_INTEGRITY');
    return b;
}
const current = (b, now) => Object.fromEntries(Object.entries(b.partners).filter(([, m]) => m.untilMs > now));
function counts(b, now) { const items = Object.values(current(b, now)); const result = { active: items.filter(m => m.phase === 'PACT').length, outgoing: items.filter(m => m.phase === 'OFFER' && m.proposer === b.tag).length, incoming: items.filter(m => m.phase === 'OFFER' && m.proposer !== b.tag).length }; if (result.active > exports.DIPLOMACY_RULES.maxActive || result.outgoing > exports.DIPLOMACY_RULES.maxOutgoing || result.incoming > exports.DIPLOMACY_RULES.maxIncoming)
    return fail('INDEX_INTEGRITY'); return result; }
const mark = (p) => ({ revision: p.revision, proposer: p.proposer, phase: p.acceptedAtMs === null ? 'OFFER' : 'PACT', untilMs: pactEnd(p) });
function validatePairIndex(p, a, b, now) {
    const matched = (idx, other) => {
        const m = idx.partners[other];
        if (!p || !indexed(p, now)) {
            if (m && m.untilMs > now)
                return fail('INDEX_INTEGRITY');
            return;
        }
        const e = mark(p);
        if (!m || m.revision !== e.revision || m.proposer !== e.proposer || m.phase !== e.phase || m.untilMs !== e.untilMs)
            return fail('INDEX_INTEGRITY');
    };
    matched(a, b.tag);
    matched(b, a.tag);
}
function updateDiplomacyIndex(b, other, p, now) {
    const partners = current(b, now);
    if (indexed(p, now))
        partners[other] = mark(p);
    else
        delete partners[other];
    return checkDiplomacy({ tag: b.tag, revision: b.revision + 1, partners }, b.tag);
}
function parseDiplomacy(raw) {
    if (!exact(raw, ['type', 'partner', 'kind', 'revision']))
        return fail('INVALID_COMMAND');
    const c = raw;
    if (!exports.PACT_COMMANDS.includes(c.type) || !(0, alliance_1.validTag)(c.partner) || !int(c.revision) || !(c.type === 'PROPOSE' ? kind(c.kind) : c.kind === null))
        return fail('INVALID_COMMAND');
    return c;
}
function diplomacyOptions(ctx, p, a, b, now) {
    const phase = p ? pactPhase(p, now) : null, ours = counts(a, now), theirs = counts(b, now);
    const common = [];
    if (ctx.role !== 'LEADER')
        common.push('DIPLOMACY_LEADER_REQUIRED');
    if (!ctx.hasHome)
        common.push('JOIN_WORLD_REQUIRED');
    const start = [...common];
    if (!ctx.rivalExists)
        start.push('DIPLOMACY_PARTNER_UNAVAILABLE');
    if (ctx.castle < exports.DIPLOMACY_RULES.castle)
        start.push('DIPLOMACY_CASTLE_REQUIRED');
    if (ctx.ownMembers < exports.DIPLOMACY_RULES.minimumMembers || ctx.otherMembers < exports.DIPLOMACY_RULES.minimumMembers)
        start.push('DIPLOMACY_MEMBERS_REQUIRED');
    if (!ctx.ownFlag || !ctx.otherFlag)
        start.push('DIPLOMACY_FLAGS_REQUIRED');
    if (ctx.contest)
        start.push('DIPLOMACY_CONTEST_ACTIVE');
    const ended = p?.closedAtMs ?? (p ? pactEnd(p) : 0);
    const q = (type, blockers) => ({ type, eligible: !blockers.length, blockers });
    const propose = [...start];
    if (p && indexed(p, now))
        propose.push('DIPLOMACY_ALREADY_OPEN');
    else if (p && now < ended + exports.DIPLOMACY_RULES.reofferMs)
        propose.push('DIPLOMACY_REOFFER_COOLDOWN');
    if (ours.outgoing >= exports.DIPLOMACY_RULES.maxOutgoing)
        propose.push('DIPLOMACY_OUTGOING_FULL');
    if (theirs.incoming >= exports.DIPLOMACY_RULES.maxIncoming)
        propose.push('DIPLOMACY_INCOMING_FULL');
    const accept = [...start];
    if (phase !== 'OFFER' || p?.proposer === ctx.tag)
        accept.push('DIPLOMACY_OFFER_REQUIRED');
    if (ours.active >= exports.DIPLOMACY_RULES.maxActive || theirs.active >= exports.DIPLOMACY_RULES.maxActive)
        accept.push('DIPLOMACY_ACTIVE_FULL');
    const decline = [...common], withdraw = [...common], notice = [...common];
    if (phase !== 'OFFER' || p?.proposer === ctx.tag)
        decline.push('DIPLOMACY_OFFER_REQUIRED');
    if (phase !== 'OFFER' || p?.proposer !== ctx.tag)
        withdraw.push('DIPLOMACY_OUTGOING_REQUIRED');
    if (phase !== 'ACTIVE')
        notice.push('DIPLOMACY_ACTIVE_REQUIRED');
    return [q('PROPOSE', propose), q('ACCEPT', accept), q('DECLINE', decline), q('WITHDRAW', withdraw), q('NOTICE', notice)];
}
function transitionDiplomacy(ctx, old, a, b, c, now) {
    if (ctx.tag !== a.tag || c.partner !== b.tag)
        return fail('INVALID_PARTNER');
    validatePairIndex(old, a, b, now);
    if (old && now < old.offeredAtMs)
        return fail('CLOCK_INTEGRITY');
    if (c.revision !== (old?.revision ?? 0))
        return fail('REVISION_CONFLICT');
    const option = diplomacyOptions(ctx, old, a, b, now).find(x => x.type === c.type);
    if (!option.eligible)
        throw Error(option.blockers[0]);
    let next;
    if (c.type === 'PROPOSE') {
        const [x, y] = (0, exports.pactPair)(a.tag, b.tag), history = old ? [...old.history, { round: old.round, kind: old.kind, proposer: old.proposer, resolution: pactPhase(old, now), atMs: old.closedAtMs ?? pactEnd(old) }].slice(-exports.DIPLOMACY_RULES.historyLimit) : [];
        next = { a: x, b: y, revision: (old?.revision ?? 0) + 1, baseRevision: old?.revision ?? 0, round: (old?.round ?? 0) + 1, kind: c.kind, proposer: a.tag, offeredAtMs: now, acceptedAtMs: null, noticeAtMs: null, noticeBy: null, closedAtMs: null, closedBy: null, closedReason: null, history };
    }
    else {
        if (!old)
            return fail('OFFER_REQUIRED');
        next = structuredClone(old);
        next.revision++;
        if (c.type === 'ACCEPT')
            next.acceptedAtMs = now;
        else if (c.type === 'NOTICE') {
            next.noticeAtMs = now;
            next.noticeBy = a.tag;
        }
        else {
            next.closedAtMs = now;
            next.closedBy = a.tag;
            next.closedReason = c.type === 'DECLINE' ? 'DECLINED' : 'WITHDRAWN';
        }
    }
    checkPact(next, a.tag, b.tag);
    return { pact: next, a: updateDiplomacyIndex(a, b.tag, next, now), b: updateDiplomacyIndex(b, a.tag, next, now) };
}
function viewPact(p, tag, now) {
    if (!p)
        return null;
    return { partner: p.a === tag ? p.b : p.a, revision: p.revision, round: p.round, kind: p.kind, proposer: p.proposer, phase: pactPhase(p, now), offeredAtMs: p.offeredAtMs, acceptedAtMs: p.acceptedAtMs, deadlineMs: p.closedAtMs ?? pactEnd(p), noticeBy: p.noticeBy, protection: (0, exports.pactLive)(p, now), trade: (0, exports.tradeLive)(p, now), history: p.history };
}
exports.diplomacyCounts = counts;

},
"./catalog":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GOLD_SHOP = exports.WEAPON_TIME_MULT = exports.WEAPON_COST_MULT = exports.HERO_TIME_MULT = exports.HERO_COST_MULT = exports.HERO_RARITIES = exports.ITEMS = exports.RESEARCH = exports.SKINS = exports.HERO_SHARDS = exports.TROOPS = exports.BUILDINGS = exports.RULESET = void 0;
exports.has = has;
// GDD v0.1: provisional, original demo balance. Stable Android identifiers retained.
exports.RULESET = 'gdd-0.2-strategy-demo';
exports.BUILDINGS = { CASTLE: [2500, 2000, 800, 180], FARM_1: [800, 500, 100, 90], MINE_1: [900, 600, 150, 120], GOLD_1: [1100, 850, 200, 150], BARRACKS_1: [1400, 1000, 250, 150], BARRACKS_2: [1600, 1200, 300, 180], HOSPITAL: [1000, 800, 200, 120], ARCHERY_RANGE: [1500, 1100, 280, 165], ROYAL_CAMP: [1800, 1400, 400, 240] };
exports.TROOPS = { INFANTRY: [40, 25, 0, 12, 4], CAVALRY: [55, 35, 0, 15, 5], ARCHER: [45, 30, 0, 13, 4], SIEGE: [65, 50, 5, 20, 6] };
exports.HERO_SHARDS = [10, 20, 30, 50, 80, 100, 150, 200, 250, 350];
exports.SKINS = { DEFAULT: [0, 0, 0, 0, 0, 0, 0], AMETHYST: [2000000, 5, 5, 0, 0, 0, 0], EMERALD: [4000000, 0, 0, 8, 0, 8, 0], INFERNO: [6000000, 0, 0, 0, 0, 0, 10], LUNAR: [8000000, 0, 0, 0, 12, 0, 0], COSMIC: [10000000, 0, 15, 15, 15, 5, 0] }; // price, build, wheat, iron, gold, healing, cavalry
exports.RESEARCH = ['ECONOMY', 'CONSTRUCTION', 'TRAINING'];
exports.ITEMS = { SPEED_5M: 300000, SPEED_15M: 900000, SPEED_30M: 1800000, SPEED_1H: 3600000, SPEED_2H: 7200000, SPEED_8H: 28800000, SHIELD_8H: 28800000, SHIELD_24H: 86400000, SHIELD_3D: 259200000, SHIELD_7D: 604800000, XP_BOOK: 100, FORGE_MATERIAL: 1, HERO_XP_BOOK: 250, VIP_1H: 3600000, VIP_8H: 28800000, VIP_24H: 86400000, VIP_3D: 259200000, VIP_7D: 604800000, VIP_30D: 2592000000, DEVELOPMENT_MEDAL: 1, REFINE_MATERIAL: 1, SPEED_BUILD_15M: 900000, SPEED_TRAIN_15M: 900000, SPEED_HEAL_15M: 900000, SPEED_RESEARCH_15M: 900000, SPEED_PROMOTE_15M: 900000 };
function has(obj, key) { return typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key); }
exports.HERO_RARITIES = ["COMMON", "COMMON", "COMMON", "RARE", "RARE", "RARE", "LEGENDARY", "LEGENDARY", "EPIC", "MYTHIC"];
exports.HERO_COST_MULT = [1, 1, 1, 3, 3, 3, 8, 8, 5, 12];
exports.HERO_TIME_MULT = [1, 1, 1, 2, 2, 2, 4, 4, 3, 5];
exports.WEAPON_COST_MULT = [3, 3, 8, 8];
exports.WEAPON_TIME_MULT = [2, 2, 4, 4];
// Prices in fictional gold only; provisional free-play catalog, no billing.
exports.GOLD_SHOP = { VIP_1H: 1000, VIP_8H: 6000, VIP_24H: 16000, VIP_3D: 45000, VIP_7D: 100000, VIP_30D: 400000, SHIELD_8H: 5000, SHIELD_24H: 12000, SHIELD_3D: 30000, SHIELD_7D: 65000, SPEED_BUILD_15M: 2000, SPEED_TRAIN_15M: 1500, SPEED_HEAL_15M: 1000, SPEED_RESEARCH_15M: 1800, SPEED_PROMOTE_15M: 1500, HERO_XP_BOOK: 750, FORGE_MATERIAL: 3000, REFINE_MATERIAL: 2500, SPEED_5M: 500, SPEED_15M: 1500, SPEED_30M: 3000, SPEED_1H: 6000, SPEED_2H: 12000, SPEED_8H: 48000, XP_BOOK: 600, DEVELOPMENT_MEDAL: 4000 };

},
"./regionalSeats":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptySeat = exports.seatStart = exports.seatWeek = exports.seatAction = exports.SEAT_ACTIONS = exports.SEAT_RULES = void 0;
exports.checkSeat = checkSeat;
exports.checkSeatTicket = checkSeatTicket;
exports.seatTicketMatches = seatTicketMatches;
exports.seatRanking = seatRanking;
exports.steward = steward;
exports.seatLandEligible = seatLandEligible;
exports.seatAccess = seatAccess;
exports.supportQuote = supportQuote;
exports.supportSeat = supportSeat;
exports.claimQuote = claimQuote;
exports.claimSeat = claimSeat;
exports.seatView = seatView;
const alliance_1 = require("./alliance");
const worldLand_1 = require("./worldLand");
const provinces_1 = require("./provinces");
const season_1 = require("./season");
const kingdoms_1 = require("./kingdoms");
exports.SEAT_RULES = { castle: 8, minLand: 3, dailyLimit: 3, weeklyLimit: 12, minMembers: 2, minUnits: 6, awardUnits: 3, maxParticipants: 500, honorCap: 24, honorRealmPoints: 25, cost: { wheat: 1600, iron: 900, gold: 120 }, award: { wheat: 3000, iron: 1800, gold: 200 }, weekMs: season_1.SEASON_WEEK_MS };
exports.SEAT_ACTIONS = ['SUPPORT_REGIONAL_SEAT', 'CLAIM_REGIONAL_SEAT'];
const seatAction = (x) => exports.SEAT_ACTIONS.includes(x);
exports.seatAction = seatAction;
const fail = (x) => { throw Error('SEAT_' + x); };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const map = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, k) => map(x) && Object.keys(x).length === k.length && k.every(v => Object.hasOwn(x, v));
exports.seatWeek = season_1.seasonWeek;
const seatStart = (week) => week * season_1.SEASON_WEEK_MS - 259200000;
exports.seatStart = seatStart;
const epoch = (m) => m.joinedAtMs + ':' + (m.joinedRevision ?? 0);
const validEpoch = (x) => typeof x === 'string' && /^\d{1,16}:\d{1,16}$/.test(x);
const emptySeat = (region, week) => ({ region, week, revision: 0, entries: {} });
exports.emptySeat = emptySeat;
function checkSeat(raw, region, week) {
    if (!(0, provinces_1.validProvince)(region) || !int(week, 1))
        return fail('INTEGRITY');
    if (raw === undefined)
        return (0, exports.emptySeat)(region, week);
    const r = raw;
    if (!exact(r, ['week', 'region', 'revision', 'entries']) || r.week !== week || r.region !== region || !int(r.revision, 0, exports.SEAT_RULES.maxParticipants * exports.SEAT_RULES.weeklyLimit) || !map(r.entries) || Object.keys(r.entries).length > exports.SEAT_RULES.maxParticipants)
        return fail('INTEGRITY');
    let sum = 0;
    for (const [id, e] of Object.entries(r.entries)) {
        if (!(0, alliance_1.validId)(id) || !exact(e, ['tag', 'epoch', 'days', 'units', 'firstAtMs', 'lastAtMs']) || !(0, alliance_1.validTag)(e.tag) || !validEpoch(e.epoch) || !Array.isArray(e.days) || e.days.length !== 7 || e.days.some(d => !int(d, 0, exports.SEAT_RULES.dailyLimit)) || !int(e.units, 1, exports.SEAT_RULES.weeklyLimit) || e.days.reduce((a, b) => a + b, 0) !== e.units || !int(e.firstAtMs, (0, exports.seatStart)(week), (0, exports.seatStart)(week + 1) - 1) || !int(e.lastAtMs, e.firstAtMs, (0, exports.seatStart)(week + 1) - 1) || !e.days[Math.floor((e.firstAtMs - (0, exports.seatStart)(week)) / 86400000)] || !e.days[Math.floor((e.lastAtMs - (0, exports.seatStart)(week)) / 86400000)] || e.days.some((d, i) => d > 0 && (i < Math.floor((e.firstAtMs - (0, exports.seatStart)(week)) / 86400000) || i > Math.floor((e.lastAtMs - (0, exports.seatStart)(week)) / 86400000))))
            return fail('INTEGRITY');
        sum += e.units;
    }
    if (sum !== r.revision)
        return fail('INTEGRITY');
    return r;
}
function checkSeatTicket(raw, week) {
    if (raw === undefined)
        return null;
    const t = raw;
    if (!exact(t, ['realm', 'week', 'region', 'tag', 'epoch', 'units', 'claimed']) || !(0, kingdoms_1.validKingdom)(t.realm) || t.week !== week || !(0, provinces_1.validProvince)(t.region) || !(0, alliance_1.validTag)(t.tag) || !validEpoch(t.epoch) || !int(t.units, 1, exports.SEAT_RULES.weeklyLimit) || typeof t.claimed !== 'boolean' || t.claimed && t.units < exports.SEAT_RULES.awardUnits)
        return fail('INTEGRITY');
    return t;
}
function seatTicketMatches(t, r, id, realm) {
    const e = r.entries[id];
    if (!t) {
        if (e)
            return fail('INTEGRITY');
        return;
    }
    // A ticket for another region/kingdom is expected to have no entry in this board.
    if (t.realm !== realm || t.region !== r.region) {
        if (e)
            return fail('INTEGRITY');
        return;
    }
    if (!e || t.tag !== e.tag || t.epoch !== e.epoch || t.units !== e.units)
        return fail('INTEGRITY');
}
function seatRanking(r) {
    const teams = new Map();
    for (const e of Object.values(r.entries)) {
        const t = teams.get(e.tag) ?? { tag: e.tag, units: 0, members: 0, firstAtMs: e.firstAtMs };
        t.units += e.units;
        t.members++;
        t.firstAtMs = Math.min(t.firstAtMs, e.firstAtMs);
        teams.set(e.tag, t);
    }
    return [...teams.values()].map(t => ({ ...t, qualified: t.units >= exports.SEAT_RULES.minUnits && t.members >= exports.SEAT_RULES.minMembers })).sort((a, b) => Number(b.qualified) - Number(a.qualified) || b.units - a.units || b.members - a.members || a.firstAtMs - b.firstAtMs || a.tag.localeCompare(b.tag));
}
function steward(r) { return seatRanking(r).find(t => t.qualified) ?? null; }
function seatLandEligible(a, region) {
    const p = a.flag ? (0, worldLand_1.parseTile)(a.flag) : null;
    return !!p && (0, provinces_1.provinceAt)(p.x, p.y) === region && a.plots.filter(k => { const q = (0, worldLand_1.parseTile)(k); return (0, provinces_1.provinceAt)(q.x, q.y) === region; }).length >= exports.SEAT_RULES.minLand;
}
function seatAccess(s, m, region) {
    const blockers = [];
    if (!s.home)
        blockers.push('JOIN_WORLD_REQUIRED');
    if (s.buildings.CASTLE < exports.SEAT_RULES.castle)
        blockers.push('SEAT_CASTLE_REQUIRED');
    if (!m)
        blockers.push('SEAT_ALLIANCE_REQUIRED');
    else {
        const a = (0, worldLand_1.checkAllianceLand)(m.land, m.tag);
        if (!seatLandEligible(a, region))
            blockers.push('SEAT_LAND_REQUIRED');
    }
    return blockers;
}
function supportQuote(s, m, r, t, id, realm, now) {
    seatTicketMatches(t, r, id, realm);
    const b = seatAccess(s, m, r.region), entry = r.entries[id], day = Math.floor((now - (0, exports.seatStart)(r.week)) / 86400000);
    if ((0, exports.seatWeek)(now) !== r.week)
        b.push('SEAT_WEEK_CHANGED');
    if (t?.claimed && t.region === r.region && t.realm === realm)
        return fail('INTEGRITY');
    if (t && (t.region !== r.region || t.realm !== realm || t.tag !== m?.tag || t.epoch !== (m ? epoch(m.member) : null)))
        b.push('SEAT_PARTICIPATION_PINNED');
    if (entry && entry.units >= exports.SEAT_RULES.weeklyLimit)
        b.push('SEAT_WEEKLY_LIMIT');
    if (entry && entry.days[day] >= exports.SEAT_RULES.dailyLimit)
        b.push('SEAT_DAILY_LIMIT');
    if (!entry && Object.keys(r.entries).length >= exports.SEAT_RULES.maxParticipants)
        b.push('SEAT_CAPACITY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < exports.SEAT_RULES.cost[k]))
        b.push('INSUFFICIENT_RESOURCES');
    return { eligible: !b.length, blockers: b, cost: exports.SEAT_RULES.cost, units: entry?.units ?? 0, today: entry?.days[day] ?? 0 };
}
function supportSeat(s, m, r, t, id, realm, now) {
    const q = supportQuote(s, m, r, t, id, realm, now);
    if (!q.eligible || !m)
        throw Error(q.blockers[0] ?? 'SEAT_ALLIANCE_REQUIRED');
    const next = structuredClone(r), prior = next.entries[id], day = Math.floor((now - (0, exports.seatStart)(r.week)) / 86400000);
    const e = prior ?? { tag: m.tag, epoch: epoch(m.member), days: Array(7).fill(0), units: 0, firstAtMs: now, lastAtMs: now };
    if (now < e.lastAtMs)
        return fail('INTEGRITY');
    e.days[day]++;
    e.units++;
    e.lastAtMs = now;
    next.entries[id] = e;
    next.revision++;
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    const ticket = { realm, region: r.region, week: r.week, tag: e.tag, epoch: e.epoch, units: e.units, claimed: false };
    checkSeat(next, r.region, r.week);
    seatTicketMatches(ticket, next, id, realm);
    return { round: next, ticket };
}
function claimQuote(s, m, r, t, id, realm, now) {
    seatTicketMatches(t, r, id, realm);
    const b = [], w = steward(r);
    if ((0, exports.seatWeek)(now) <= r.week)
        b.push('SEAT_AWARD_WINDOW');
    if (!t || t.realm !== realm || t.region !== r.region || !w || t.tag !== w.tag || t.units < exports.SEAT_RULES.awardUnits)
        b.push('SEAT_AWARD_NOT_EARNED');
    else if (t.claimed)
        b.push('SEAT_AWARD_CLAIMED');
    if (!m || !t || m.tag !== t.tag || epoch(m.member) !== t.epoch)
        b.push('SEAT_MEMBERSHIP_CHANGED');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] + exports.SEAT_RULES.award[k] > 1_000_000_000_000))
        b.push('BALANCE_LIMIT');
    return { eligible: !b.length, blockers: b, reward: exports.SEAT_RULES.award };
}
function claimSeat(s, m, r, t, id, realm, now) {
    const q = claimQuote(s, m, r, t, id, realm, now);
    if (!q.eligible || !t)
        throw Error(q.blockers[0] ?? 'SEAT_AWARD_NOT_EARNED');
    return { ticket: { ...t, claimed: true }, reward: { ...q.reward } };
}
function seatView(s, m, current, previous, awardRound, t, old, id, realm, now) {
    const ranking = seatRanking(current), rows = ranking.slice(0, 20), mine = ranking.find(x => x.tag === m?.tag) ?? null;
    return { region: current.region, week: current.week, revision: current.revision, endsAtMs: (0, exports.seatStart)(current.week + 1), ranking: rows, mine, teamCount: ranking.length, steward: steward(previous), termUntilMs: (0, exports.seatStart)(current.week + 1), support: supportQuote(s, m, current, t, id, realm, now), award: { week: awardRound.week, revision: awardRound.revision, winner: steward(awardRound), ...claimQuote(s, m, awardRound, old, id, realm, now) }, pinnedRegion: t?.region ?? null, awardRegion: old?.region ?? null, claimed: old?.region === awardRound.region && old.claimed === true };
}

},
"./seatFunds":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fundAction = exports.FUND_ACTIONS = exports.FUND_RULES = void 0;
exports.checkFund = checkFund;
exports.fundView = fundView;
exports.transitionFund = transitionFund;
const alliance_1 = require("./alliance");
const provinces_1 = require("./provinces");
const regionalSeats_1 = require("./regionalSeats");
exports.FUND_RULES = { slots: 20, castle: 3, grant: { wheat: 1500, iron: 750, gold: 150 }, deposit: { wheat: 30000, iron: 15000, gold: 3000 } };
exports.FUND_ACTIONS = ['OPEN_SEAT_FUND', 'CLAIM_SEAT_FUND', 'CLOSE_SEAT_FUND'];
const fundAction = (x) => exports.FUND_ACTIONS.includes(x);
exports.fundAction = fundAction;
const fail = (why) => { throw Error('SEAT_FUND_' + why); };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const keys = ['region', 'week', 'tag', 'sponsor', 'createdAtMs', 'revision', 'claims', 'closedAtMs', 'refundUnits'];
function checkFund(raw, region, week) {
    if (!(0, provinces_1.validProvince)(region) || !int(week, 1))
        return fail('INTEGRITY');
    if (raw === undefined)
        return null;
    const f = raw;
    if (!plain(f) || Object.keys(f).length !== keys.length || !keys.every(k => Object.hasOwn(f, k)) || f.region !== region || f.week !== week || !(0, alliance_1.validTag)(f.tag) || !(0, alliance_1.validId)(f.sponsor) || !int(f.createdAtMs, (0, regionalSeats_1.seatStart)(week), (0, regionalSeats_1.seatStart)(week + 1) - 1) || !plain(f.claims) || Object.keys(f.claims).length > exports.FUND_RULES.slots || Object.entries(f.claims).some(([id, at]) => !(0, alliance_1.validId)(id) || !int(at, f.createdAtMs, (0, regionalSeats_1.seatStart)(week + 1) - 1)))
        return fail('INTEGRITY');
    const count = Object.keys(f.claims).length;
    if (!int(f.revision, 1, exports.FUND_RULES.slots + 2) || f.revision !== 1 + count + Number(f.closedAtMs !== null) || !(f.closedAtMs === null ? f.refundUnits === 0 : int(f.closedAtMs, (0, regionalSeats_1.seatStart)(week + 1)) && f.refundUnits === exports.FUND_RULES.slots - count))
        return fail('INTEGRITY');
    return f;
}
const amounts = (units) => ({ wheat: exports.FUND_RULES.grant.wheat * units, iron: exports.FUND_RULES.grant.iron * units, gold: exports.FUND_RULES.grant.gold * units });
function fundView(s, m, f, winner, region, week, id, now) {
    const count = f ? Object.keys(f.claims).length : 0, open = [], claim = [], close = [];
    if ((0, regionalSeats_1.seatWeek)(now) !== week)
        open.push('SEAT_FUND_TERM_CHANGED');
    if (f)
        open.push('SEAT_FUND_EXISTS');
    if (!s.home || s.buildings.CASTLE < 8)
        open.push('SEAT_FUND_SPONSOR_CASTLE_REQUIRED');
    if (!winner || !m || m.tag !== winner || m.member.role !== 'LEADER' || !(0, regionalSeats_1.seatLandEligible)(m.land, region))
        open.push('SEAT_FUND_STEWARD_REQUIRED');
    if (Object.keys(exports.FUND_RULES.deposit).some(k => s.resources[k] < exports.FUND_RULES.deposit[k]))
        open.push('INSUFFICIENT_RESOURCES');
    if (!f)
        claim.push('SEAT_FUND_NOT_OPEN');
    if ((0, regionalSeats_1.seatWeek)(now) !== week || f?.closedAtMs != null)
        claim.push('SEAT_FUND_TERM_CHANGED');
    if (!s.home || (0, provinces_1.provinceAt)(s.home.x, s.home.y) !== region || s.buildings.CASTLE < exports.FUND_RULES.castle)
        claim.push('SEAT_FUND_RESIDENT_REQUIRED');
    if (f && Object.hasOwn(f.claims, id))
        claim.push('SEAT_FUND_ALREADY_RECEIVED');
    if (count >= exports.FUND_RULES.slots)
        claim.push('SEAT_FUND_EMPTY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] + exports.FUND_RULES.grant[k] > 1_000_000_000_000))
        claim.push('BALANCE_LIMIT');
    if (!f || f.sponsor !== id)
        close.push('SEAT_FUND_SPONSOR_REQUIRED');
    if ((0, regionalSeats_1.seatWeek)(now) <= week)
        close.push('SEAT_FUND_TERM_ACTIVE');
    if (f?.closedAtMs != null)
        close.push('SEAT_FUND_CLOSED');
    if (f && f.closedAtMs === null && ['wheat', 'iron', 'gold'].some(k => s.resources[k] + amounts(exports.FUND_RULES.slots - count)[k] > 1_000_000_000_000))
        close.push('BALANCE_LIMIT');
    return { region, week, revision: f?.revision ?? 0, tag: f?.tag ?? null, slots: exports.FUND_RULES.slots, distributed: count, remaining: f && f.closedAtMs === null ? exports.FUND_RULES.slots - count : 0, closed: !!f && f.closedAtMs !== null, endsAtMs: (0, regionalSeats_1.seatStart)(week + 1),
        open: { eligible: !open.length, blockers: open, cost: exports.FUND_RULES.deposit }, claim: { eligible: !claim.length, blockers: claim, reward: exports.FUND_RULES.grant }, close: { eligible: !close.length, blockers: close, refund: f && f.closedAtMs === null ? amounts(exports.FUND_RULES.slots - count) : amounts(0) } };
}
function transitionFund(s, m, f, winner, region, week, id, now, type) {
    const q = fundView(s, m, f, winner, region, week, id, now);
    if (type === 'OPEN_SEAT_FUND') {
        if (!q.open.eligible || !winner)
            throw Error(q.open.blockers[0] ?? 'SEAT_FUND_STEWARD_REQUIRED');
        for (const k of ['wheat', 'iron', 'gold'])
            s.resources[k] -= q.open.cost[k];
        const fund = { region, week, tag: winner, sponsor: id, createdAtMs: now, revision: 1, claims: {}, closedAtMs: null, refundUnits: 0 };
        return { fund, grant: null };
    }
    const part = type === 'CLAIM_SEAT_FUND' ? q.claim : q.close;
    if (!part.eligible || !f)
        throw Error(part.blockers[0] ?? 'SEAT_FUND_NOT_OPEN');
    const next = structuredClone(f);
    next.revision++;
    let grant;
    if (type === 'CLAIM_SEAT_FUND') {
        next.claims[id] = now;
        grant = { ...q.claim.reward };
    }
    else {
        next.closedAtMs = now;
        next.refundUnits = exports.FUND_RULES.slots - Object.keys(next.claims).length;
        grant = q.close.refund;
    }
    checkFund(next, region, week);
    return { fund: next, grant };
}

},
"./landContests":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dutyAway = exports.contestAction = exports.CONTEST_ACTIONS = exports.CONTEST_RULES = void 0;
exports.contestTotals = contestTotals;
exports.checkContest = checkContest;
exports.checkLock = checkLock;
exports.lockFor = lockFor;
exports.lockMatches = lockMatches;
exports.markFor = markFor;
exports.checkContestIndex = checkContestIndex;
exports.indexTransition = indexTransition;
exports.topology = topology;
exports.dutyBusy = dutyBusy;
exports.dutyQuote = dutyQuote;
exports.openContestQuote = openContestQuote;
exports.joinContestQuote = joinContestQuote;
exports.openContest = openContest;
exports.joinContest = joinContest;
exports.resolveContest = resolveContest;
exports.contestView = contestView;
exports.expireDuty = expireDuty;
exports.checkDuty = checkDuty;
exports.checkContestHistory = checkContestHistory;
exports.appendContestHistory = appendContestHistory;
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const alliance_1 = require("./alliance");
const world_1 = require("./world");
const worldLand_1 = require("./worldLand");
const kingdoms_1 = require("./kingdoms");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const frontier_1 = require("./frontier");
const wildlife_1 = require("./wildlife");
exports.CONTEST_RULES = { durationMs: 86400000, cooldownMs: 172800000, minAgeMs: 86400000, castle: 8, minUnits: 100, minPower: 500, maxScore: 5000, maxMembers: 5, minChallengers: 2, flagDefense: 500, developmentDefense: 300, openCost: { wheat: 1800, iron: 1000, gold: 150 }, joinCost: { wheat: 350, iron: 200, gold: 25 } };
exports.CONTEST_ACTIONS = ['OPEN_LAND_CONTEST', 'JOIN_LAND_CONTEST', 'RESOLVE_LAND_CONTEST'];
const contestAction = (x) => exports.CONTEST_ACTIONS.includes(x);
exports.contestAction = contestAction;
const fail = (why) => { throw Error('CONTEST_' + why); };
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => map(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const side = (v) => v === 'CHALLENGER' || v === 'HOLDER';
const same = (p, q) => p.x === q.x && p.y === q.y;
const count = (units) => Object.values(units).reduce((a, b) => a + b, 0);
const power = (units) => Object.entries(units).reduce((a, [k, n]) => { const [t, l] = k.split(':'); return a + (0, strategy_1.troopStats)(t, Number(l)).power * n; }, 0);
const score = (p) => Math.min(exports.CONTEST_RULES.maxScore, p);
function contestTotals(c) {
    const a = Object.values(c.entries).filter(e => e.side === 'CHALLENGER'), b = Object.values(c.entries).filter(e => e.side === 'HOLDER');
    const challenger = a.reduce((n, e) => n + e.score, 0), holder = b.reduce((n, e) => n + e.score, 0) + c.holderFlagLevel * exports.CONTEST_RULES.flagDefense + c.holderDevelopment * exports.CONTEST_RULES.developmentDefense;
    return { challenger, holder, challengers: a.length, holders: b.length, winner: a.length >= exports.CONTEST_RULES.minChallengers && challenger > holder ? c.challenger : c.holder };
}
function checkContest(raw, p) {
    if (raw === undefined)
        return null;
    const c = raw;
    if (!exact(c, ['x', 'y', 'id', 'revision', 'baseRevision', 'challenger', 'holder', 'challengerRevision', 'holderRevision', 'holderFlagLevel', 'holderDevelopment', 'openedAtMs', 'endsAtMs', 'entries', 'resolvedAtMs', 'winner', 'cooldownUntilMs']) || !same(c, p) || !(0, world_1.validCoord)(c.x) || !(0, world_1.validCoord)(c.y) || (0, worldLand_1.protectedLand)(c.x, c.y) || !(0, alliance_1.validId)(c.id) || !(0, alliance_1.validTag)(c.challenger) || !(0, alliance_1.validTag)(c.holder) || c.challenger === c.holder || !int(c.baseRevision) || !int(c.revision, 1) || !int(c.challengerRevision, 1) || !int(c.holderRevision, 1) || !int(c.holderFlagLevel, 1, 3) || !int(c.holderDevelopment, 0, 3) || !int(c.openedAtMs) || c.endsAtMs !== c.openedAtMs + exports.CONTEST_RULES.durationMs || !map(c.entries) || Object.keys(c.entries).length < 1 || Object.keys(c.entries).length > 2 * exports.CONTEST_RULES.maxMembers)
        return fail('INTEGRITY');
    for (const [id, e] of Object.entries(c.entries))
        if (!(0, alliance_1.validId)(id) || !exact(e, ['side', 'score', 'atMs', 'units']) || !side(e.side) || !int(e.score, exports.CONTEST_RULES.minPower, exports.CONTEST_RULES.maxScore) || !int(e.units, exports.CONTEST_RULES.minUnits, 10000) || !int(e.atMs, c.openedAtMs, c.endsAtMs - 1))
            return fail('INTEGRITY');
    const t = contestTotals(c), len = Object.keys(c.entries).length;
    if (t.challengers < 1 || t.challengers > exports.CONTEST_RULES.maxMembers || t.holders > exports.CONTEST_RULES.maxMembers || !Object.values(c.entries).some(e => e.side === 'CHALLENGER' && e.atMs === c.openedAtMs) || c.revision !== c.baseRevision + len + Number(c.resolvedAtMs !== null) || !(c.resolvedAtMs === null ? c.winner === null && c.cooldownUntilMs === 0 : int(c.resolvedAtMs, c.endsAtMs) && c.winner === t.winner && c.cooldownUntilMs === c.resolvedAtMs + exports.CONTEST_RULES.cooldownMs))
        return fail('INTEGRITY');
    return c;
}
function checkLock(raw, tag) {
    if (raw === undefined)
        return null;
    const l = raw;
    if (!exact(l, ['id', 'tag', 'side', 'x', 'y']) || l.tag !== tag || !(0, alliance_1.validTag)(tag) || !(0, alliance_1.validId)(l.id) || !side(l.side) || !(0, world_1.validCoord)(l.x) || !(0, world_1.validCoord)(l.y) || (0, worldLand_1.protectedLand)(l.x, l.y))
        return fail('INTEGRITY');
    return l;
}
function lockFor(c, s) { return { id: c.id, tag: s === 'CHALLENGER' ? c.challenger : c.holder, side: s, x: c.x, y: c.y }; }
function lockMatches(l, c, s) { const expected = lockFor(c, s); if (!l || l.id !== expected.id || l.tag !== expected.tag || l.side !== s || !same(l, c))
    return fail('LOCK_INTEGRITY'); }
function markFor(c) { return { id: c.id, x: c.x, y: c.y, challenger: c.challenger, holder: c.holder, endsAtMs: c.endsAtMs }; }
function checkContestIndex(raw, cx, cy) {
    if (raw === undefined)
        return { revision: 0, items: {} };
    const b = raw;
    if (!exact(b, ['revision', 'items']) || !int(b.revision) || !map(b.items) || Object.keys(b.items).length > 1024 || Object.keys(b.items).length > b.revision)
        return fail('INTEGRITY');
    for (const [k, m] of Object.entries(b.items))
        if (!exact(m, ['id', 'x', 'y', 'challenger', 'holder', 'endsAtMs']) || !(0, alliance_1.validId)(m.id) || !(0, world_1.validCoord)(m.x) || !(0, world_1.validCoord)(m.y) || Math.floor(m.x / 32) !== cx || Math.floor(m.y / 32) !== cy || (0, world_1.tileKey)(m.x, m.y) !== k || !(0, alliance_1.validTag)(m.challenger) || !(0, alliance_1.validTag)(m.holder) || m.challenger === m.holder || !int(m.endsAtMs) || (0, worldLand_1.protectedLand)(m.x, m.y))
            return fail('INTEGRITY');
    return b;
}
function indexTransition(b, c, add) {
    const next = structuredClone(b), key = (0, world_1.tileKey)(c.x, c.y), mark = next.items[key];
    if (add) {
        if (mark)
            return fail('INDEX_INTEGRITY');
        next.items[key] = markFor(c);
    }
    else {
        if (!mark || !same(mark, c) || mark.id !== c.id || mark.challenger !== c.challenger || mark.holder !== c.holder || mark.endsAtMs !== c.endsAtMs)
            return fail('INDEX_INTEGRITY');
        delete next.items[key];
    }
    next.revision++;
    return checkContestIndex(next, Math.floor(c.x / 32), Math.floor(c.y / 32));
}
function topology(a, b, p, plot) {
    const blockers = [], key = (0, world_1.tileKey)(p.x, p.y);
    if (!a || !b || a.tag === b.tag || !plot || plot.tag !== b.tag)
        blockers.push('CONTEST_RIVAL_REQUIRED');
    if (!a?.flag || !b?.flag)
        blockers.push('CONTEST_FLAG_REQUIRED');
    if (plot?.flagLevel || b?.flag === key)
        blockers.push('CONTEST_FLAG_PROTECTED');
    if (a && a.plots.length >= worldLand_1.LAND_CAP[a.level])
        blockers.push('CONTEST_LAND_CAPACITY');
    if (a && !(0, worldLand_1.neighbors)(p).some(k => a.plots.includes(k)))
        blockers.push('CONTEST_CONNECTION_REQUIRED');
    if (b && (!b.plots.includes(key) || !(0, worldLand_1.connected)(b.plots.filter(k => k !== key))))
        blockers.push('CONTEST_HOLDER_CONNECTION');
    return blockers;
}
function dutyBusy(s, slot, hero) { const d = s.landDuty, p = s.palaceDuty; return !!p && (p.slot === slot || hero > 0 && p.hero === hero) || !!d && (d.slot === slot || hero > 0 && d.hero === hero) || (0, cityMarch_1.marchBusy)(s, slot, hero) || (0, rallies_1.rallyBusy)(s, slot, hero); }
const dutyAway = (s) => count(s.landDuty?.units ?? {}) + count(s.palaceDuty?.units ?? {});
exports.dutyAway = dutyAway;
function dutyQuote(s, slot, cost) {
    const f = (0, formations_1.formationSummary)(s, slot), blockers = [];
    if (!s.home)
        blockers.push('JOIN_WORLD_REQUIRED');
    if (s.buildings.CASTLE < exports.CONTEST_RULES.castle)
        blockers.push('CONTEST_CASTLE_REQUIRED');
    if (s.landDuty)
        blockers.push('CONTEST_DUTY_ACTIVE');
    if (!f.ready || !f.hero || f.count < exports.CONTEST_RULES.minUnits || f.power < exports.CONTEST_RULES.minPower)
        blockers.push('FORMATION_NOT_READY');
    if ((0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === f.hero) || (0, trials_1.trials)(s).active?.slot === slot || (0, trials_1.trials)(s).active?.hero === f.hero || (0, frontier_1.frontier)(s).active?.slot === slot || (0, frontier_1.frontier)(s).active?.hero === f.hero || (0, wildlife_1.wildlifeBusy)(s, slot, f.hero) || s.palaceDuty?.slot === slot || s.palaceDuty?.hero === f.hero || (0, cityMarch_1.marchBusy)(s, slot, f.hero) || (0, rallies_1.rallyBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { slot, hero: f.hero, count: f.count, score: score(f.power), cost, eligible: !blockers.length, blockers };
}
function openContestQuote(s, role, a, b, p, plot, old, ownLock, otherLock, now, slot) {
    const q = dutyQuote(s, slot, exports.CONTEST_RULES.openCost), blockers = [...topology(a, b, p, plot), ...q.blockers];
    if (role !== 'LEADER' && role !== 'OFFICER')
        blockers.push('CONTEST_STAFF_REQUIRED');
    if (old?.resolvedAtMs === null || ownLock || otherLock)
        blockers.push('CONTEST_GUILD_LOCKED');
    if (old && now < old.cooldownUntilMs)
        blockers.push('CONTEST_COOLDOWN');
    if (plot && now < plot.claimedAtMs + exports.CONTEST_RULES.minAgeMs)
        blockers.push('CONTEST_NEW_LAND_PROTECTED');
    return { ...q, eligible: !blockers.length, blockers };
}
function joinContestQuote(s, c, tag, id, slot, now) {
    const q = dutyQuote(s, slot, exports.CONTEST_RULES.joinCost), blockers = [...q.blockers], which = tag === c?.challenger ? 'CHALLENGER' : tag === c?.holder ? 'HOLDER' : null;
    if (!c || c.resolvedAtMs !== null || now >= c.endsAtMs)
        blockers.push('CONTEST_NOT_OPEN');
    if (!which)
        blockers.push('CONTEST_SIDE_REQUIRED');
    if (c && Object.hasOwn(c.entries, id))
        blockers.push('CONTEST_ALREADY_JOINED');
    if (c && which && Object.values(c.entries).filter(e => e.side === which).length >= exports.CONTEST_RULES.maxMembers)
        blockers.push('CONTEST_SIDE_FULL');
    return { ...q, side: which, eligible: !blockers.length, blockers };
}
function reserve(s, c, tag, which, id, q, now) {
    if (!q.eligible)
        throw Error(q.blockers[0] ?? 'CONTEST_INELIGIBLE');
    const units = { ...(0, formations_1.getFormation)(s, q.slot).units };
    for (const [k, n] of Object.entries(units))
        s.troops[k].available -= n;
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    s.landDuty = { x: c.x, y: c.y, id: c.id, realm: s.home.realm, tag, side: which, slot: q.slot, hero: q.hero, units, score: q.score, startedAtMs: now, endsAtMs: c.endsAtMs };
    c.entries[id] = { side: which, score: q.score, units: q.count, atMs: now };
    c.revision++;
}
function openContest(s, role, a, b, p, plot, old, ownLock, otherLock, now, slot, id, contestId) {
    const q = openContestQuote(s, role, a, b, p, plot, old, ownLock, otherLock, now, slot);
    if (!q.eligible)
        throw Error(q.blockers[0] ?? 'CONTEST_INELIGIBLE');
    const c = { ...p, id: contestId, revision: old?.revision ?? 0, baseRevision: old?.revision ?? 0, challenger: a.tag, holder: b.tag, challengerRevision: a.revision, holderRevision: b.revision, holderFlagLevel: b.level, holderDevelopment: plot.development ?? 0, openedAtMs: now, endsAtMs: now + exports.CONTEST_RULES.durationMs, entries: {}, resolvedAtMs: null, winner: null, cooldownUntilMs: 0 };
    reserve(s, c, a.tag, 'CHALLENGER', id, q, now);
    return checkContest(c, p);
}
function joinContest(s, old, tag, id, slot, now) {
    const q = joinContestQuote(s, old, tag, id, slot, now);
    if (!q.eligible || !q.side || !tag)
        throw Error(q.blockers[0] ?? 'CONTEST_INELIGIBLE');
    const c = structuredClone(old);
    reserve(s, c, tag, q.side, id, q, now);
    return checkContest(c, c);
}
function resolveContest(c, a, b, board, now) {
    if (c.resolvedAtMs !== null || now < c.endsAtMs)
        return fail('NOT_READY');
    const key = (0, world_1.tileKey)(c.x, c.y), plot = board.plots[key] ?? null;
    if (a.revision !== c.challengerRevision || b.revision !== c.holderRevision || a.tag !== c.challenger || b.tag !== c.holder || b.level !== c.holderFlagLevel || (plot?.development ?? 0) !== c.holderDevelopment || topology(a, b, c, plot).length)
        return fail('LAND_INTEGRITY');
    const next = structuredClone(c), winner = contestTotals(c).winner;
    next.winner = winner;
    next.resolvedAtMs = now;
    next.cooldownUntilMs = now + exports.CONTEST_RULES.cooldownMs;
    next.revision++;
    const lands = { challenger: structuredClone(a), holder: structuredClone(b), board: structuredClone(board) };
    if (winner === a.tag) {
        lands.challenger.plots.push(key);
        lands.challenger.plots.sort();
        lands.challenger.revision++;
        lands.holder.plots = lands.holder.plots.filter(k => k !== key);
        lands.holder.revision++;
        lands.board.plots[key] = { x: c.x, y: c.y, tag: a.tag, claimedAtMs: now, flagLevel: 0, ...(plot?.development ? { development: plot.development } : {}) };
        lands.board.revision++;
    }
    (0, worldLand_1.checkAllianceLand)(lands.challenger, a.tag);
    (0, worldLand_1.checkAllianceLand)(lands.holder, b.tag);
    (0, worldLand_1.checkLandBoard)(lands.board, Math.floor(c.x / 32), Math.floor(c.y / 32));
    return { contest: checkContest(next, c), ...lands, changed: winner === a.tag };
}
function contestView(c, now, id) {
    if (!c)
        return null;
    const t = contestTotals(c);
    return { id: c.id, x: c.x, y: c.y, revision: c.revision, challenger: c.challenger, holder: c.holder, openedAtMs: c.openedAtMs, endsAtMs: c.endsAtMs, resolvedAtMs: c.resolvedAtMs, winner: c.winner, cooldownUntilMs: c.cooldownUntilMs, phase: c.resolvedAtMs !== null ? 'RESOLVED' : now >= c.endsAtMs ? 'READY' : 'OPEN', challengerScore: t.challenger, holderScore: t.holder, holderDevelopment: c.holderDevelopment, holderFlagLevel: c.holderFlagLevel, challengers: t.challengers, holders: t.holders, mine: c.entries[id]?.side ?? null, resolveEligible: c.resolvedAtMs === null && now >= c.endsAtMs };
}
function expireDuty(s, now) {
    const d = s.landDuty;
    if (!d || now < d.endsAtMs)
        return false;
    for (const [k, n] of Object.entries(d.units))
        s.troops[k].available += n;
    delete s.landDuty;
    return true;
}
function checkDuty(s) {
    const d = s.landDuty;
    if (d === undefined)
        return;
    if (!exact(d, ['x', 'y', 'id', 'realm', 'tag', 'side', 'slot', 'hero', 'units', 'score', 'startedAtMs', 'endsAtMs']) || !(0, world_1.validCoord)(d.x) || !(0, world_1.validCoord)(d.y) || (0, worldLand_1.protectedLand)(d.x, d.y) || !(0, alliance_1.validId)(d.id) || !s.home || !(0, kingdoms_1.validKingdom)(d.realm) || d.realm !== s.home.realm || !(0, alliance_1.validTag)(d.tag) || !side(d.side) || !int(d.slot, 1, 3) || !int(d.hero, 1, 10) || !s.heroes[String(d.hero)]?.unlocked || !map(d.units) || !Object.keys(d.units).length || Object.entries(d.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !int(n, 1, 10000) || !s.troops[k]) || !int(d.startedAtMs) || !int(d.endsAtMs, d.startedAtMs + 1, d.startedAtMs + exports.CONTEST_RULES.durationMs) || s.buildings.CASTLE < exports.CONTEST_RULES.castle || count(d.units) < exports.CONTEST_RULES.minUnits || count(d.units) > (0, formations_1.formationCapacity)(s) || power(d.units) < exports.CONTEST_RULES.minPower || d.score !== score(power(d.units)) || (0, adventures_1.adventureState)(s).active.some(j => j.slot === d.slot || j.hero === d.hero) || (0, trials_1.trials)(s).active?.slot === d.slot || (0, trials_1.trials)(s).active?.hero === d.hero || (0, frontier_1.frontier)(s).active?.slot === d.slot || (0, frontier_1.frontier)(s).active?.hero === d.hero || (0, wildlife_1.wildlifeBusy)(s, d.slot, d.hero))
        return fail('DUTY_INTEGRITY');
}
function checkContestHistory(raw) {
    if (raw === undefined)
        return { revision: 0, results: [] };
    const h = raw;
    if (!exact(h, ['revision', 'results']) || !int(h.revision) || !Array.isArray(h.results) || h.results.length !== Math.min(8, h.revision) || new Set(h.results.map(r => r?.id)).size !== h.results.length)
        return fail('HISTORY_INTEGRITY');
    let last = 0;
    for (const r of h.results) {
        if (!exact(r, ['id', 'challenger', 'holder', 'winner', 'atMs', 'challengerScore', 'holderScore']) || !(0, alliance_1.validId)(r.id) || !(0, alliance_1.validTag)(r.challenger) || !(0, alliance_1.validTag)(r.holder) || r.challenger === r.holder || ![r.challenger, r.holder].includes(r.winner) || !int(r.atMs, last) || !int(r.challengerScore, exports.CONTEST_RULES.minPower, exports.CONTEST_RULES.maxMembers * exports.CONTEST_RULES.maxScore) || !int(r.holderScore, exports.CONTEST_RULES.flagDefense, exports.CONTEST_RULES.maxMembers * exports.CONTEST_RULES.maxScore + 3 * (exports.CONTEST_RULES.flagDefense + exports.CONTEST_RULES.developmentDefense)) || r.winner === r.challenger && r.challengerScore <= r.holderScore)
            return fail('HISTORY_INTEGRITY');
        last = r.atMs;
    }
    return h;
}
function appendContestHistory(old, c) {
    if (c.resolvedAtMs === null || !c.winner || old.results.some(r => r.id === c.id))
        return fail('HISTORY_INTEGRITY');
    const t = contestTotals(c);
    return checkContestHistory({ revision: old.revision + 1, results: [...old.results, { id: c.id, challenger: c.challenger, holder: c.holder, winner: c.winner, atMs: c.resolvedAtMs, challengerScore: t.challenger, holderScore: t.holder }].slice(-8) });
}

},
"./kingdoms":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RELOCATION_COOLDOWN = exports.FREE_TRANSFER_LEVEL = exports.validKingdom = exports.MAX_KINGDOMS = exports.FIRST_KINGDOM = exports.KINGDOMS = void 0;
exports.residenceId = residenceId;
exports.residence = residence;
exports.checkResidence = checkResidence;
exports.chooseKingdom = chooseKingdom;
exports.activeMobilityWork = activeMobilityWork;
exports.freeTransferStatus = freeTransferStatus;
exports.regionalPending = regionalPending;
exports.moveBlockers = moveBlockers;
exports.transferResidence = transferResidence;
exports.detachRegional = detachRegional;
exports.kingdomCatalog = kingdomCatalog;
exports.mobilityEffects = mobilityEffects;
exports.checkedMobilityReceipt = checkedMobilityReceipt;
exports.mobilityCandidates = mobilityCandidates;
exports.KINGDOMS = [{ id: 'demo-realm-1', number: 1, capacity: 500 }, { id: 'demo-realm-2', number: 2, capacity: 500 }, { id: 'demo-realm-3', number: 3, capacity: 500 }];
exports.FIRST_KINGDOM = exports.KINGDOMS[0].id;
exports.MAX_KINGDOMS = 32;
// Syntax only; shared operations separately check that the registry contains the realm.
const validKingdom = (v) => typeof v === 'string' && /^demo-realm-[1-9][0-9]?$/.test(v) && Number(v.slice(11)) <= exports.MAX_KINGDOMS;
exports.validKingdom = validKingdom;
exports.FREE_TRANSFER_LEVEL = 5, exports.RELOCATION_COOLDOWN = 86400000;
const int = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const fail = (reason) => { throw Error('KINGDOM_' + reason); };
function residenceId(s) {
    const id = s?.kingdom?.id ?? s?.home?.realm ?? exports.FIRST_KINGDOM;
    if (!(0, exports.validKingdom)(id) || s?.home && s.home.realm !== id)
        return fail('RESIDENCE_INTEGRITY');
    return id;
}
function residence(s, now) { return s.kingdom ?? { id: residenceId(s), freeUsed: false, assignedAtMs: now, lastTransferAtMs: null, lastRelocateAtMs: null }; }
function checkResidence(s) {
    const id = residenceId(s), k = s.kingdom;
    if (k === undefined)
        return;
    if (!k || typeof k !== 'object' || Array.isArray(k) || Object.keys(k).length !== 5 || !['id', 'freeUsed', 'assignedAtMs', 'lastTransferAtMs', 'lastRelocateAtMs'].every(x => Object.hasOwn(k, x)) || k.id !== id || typeof k.freeUsed !== 'boolean' || !int(k.assignedAtMs) || !(k.lastTransferAtMs === null || int(k.lastTransferAtMs) && k.lastTransferAtMs >= k.assignedAtMs) || !(k.lastRelocateAtMs === null || int(k.lastRelocateAtMs) && k.lastRelocateAtMs >= k.assignedAtMs) || k.freeUsed !== (k.lastTransferAtMs !== null))
        return fail('RESIDENCE_INTEGRITY');
}
function chooseKingdom(counts) {
    for (const k of exports.KINGDOMS) {
        const n = counts[k.id];
        if (!int(n))
            return fail('POPULATION_INTEGRITY');
        if (n < k.capacity)
            return k.id;
    }
    return fail('CAPACITY');
}
function activeMobilityWork(s) {
    const rows = [];
    const group = (kind, ends) => { if (ends.length)
        rows.push({ kind, count: ends.length, untilMs: ends.includes(null) ? null : Math.max(...ends) }); };
    for (const kind of new Set(s.jobs.map(j => j.kind)))
        group('JOB_' + kind, s.jobs.filter(j => j.kind === kind).map(j => j.endsAtMs));
    group('CITY_MARCH', [...(s.cityMarch ? [s.cityMarch] : []), ...(s.extraCityMarches ?? [])].map(d => d.returnAtMs));
    group('GARRISON', s.standingGarrison ? [null] : []);
    group('SUPPORT_OUT', s.supportDuty ? [s.supportDuty.returnAtMs] : []);
    group('SUPPORT_IN', (s.incomingSupports ?? []).map(() => null));
    group('RALLY', s.rallyDuty ? [s.rallyDuty.returnAtMs] : []);
    group('LAND', s.landDuty ? [s.landDuty.endsAtMs] : []);
    group('PALACE', s.palaceDuty ? [s.palaceDuty.returnAtMs] : []);
    group('WILDLIFE', s.wildlife?.active ? [s.wildlife.active.expiresAtMs] : []);
    group('FRONTIER', s.frontier?.active ? [s.frontier.active.endsAtMs] : []);
    group('TRIAL', s.trials?.active ? [s.trials.active.endsAtMs] : []);
    group('CARAVAN', [...(s.expedition ? [s.expedition] : []), ...(s.extraExpeditions ?? [])].map(d => d.endsAtMs));
    return rows;
}
function freeTransferStatus(s, now) {
    return residence(s, now).freeUsed ? 'USED' : s.buildings.CASTLE <= exports.FREE_TRANSFER_LEVEL ? 'AVAILABLE' : 'EXPIRED';
}
function regionalPending(s) {
    return { frontier: Object.values(s.frontier?.regions ?? {}).reduce((n, r) => n + r.earned.filter(e => !e.claimed).length, 0),
        province: Object.values(s.province?.entries ?? {}).filter(e => e.claimedAtMs === null).length,
        occasions: Object.entries(s.activities?.occasions?.earned ?? {}).reduce((n, [k, v]) => n + Math.max(0, v - (s.activities?.occasions?.claimed[k] ?? 0)), 0),
        exchange: s.exchange?.open.length ?? 0 };
}
function moveBlockers(s, member, palaceEnrolled, now, kind) {
    const r = residence(s, now), out = [];
    if (!s.home)
        out.push('JOIN_WORLD_REQUIRED');
    if (activeMobilityWork(s).length)
        out.push('KINGDOM_ACTIVE_WORK');
    if (kind === 'TRANSFER') {
        if (s.buildings.CASTLE > exports.FREE_TRANSFER_LEVEL || r.freeUsed)
            out.push('KINGDOM_FREE_TRANSFER_UNAVAILABLE');
        if (member)
            out.push('KINGDOM_ALLIANCE_MEMBER');
        if (palaceEnrolled)
            out.push('KINGDOM_PALACE_ENROLLED');
        if (s.exchange?.open.length)
            out.push('KINGDOM_ESCROW_OPEN');
        const pending = regionalPending(s);
        if (pending.frontier || pending.province || pending.occasions)
            out.push('KINGDOM_UNCLAIMED_REWARDS');
    }
    else if (r.lastRelocateAtMs !== null && now < r.lastRelocateAtMs + exports.RELOCATION_COOLDOWN)
        out.push('KINGDOM_RELOCATE_COOLDOWN');
    return out;
}
function transferResidence(s, to, now) {
    const prior = residence(s, now);
    if (prior.id === to || !(0, exports.validKingdom)(to))
        return fail('DESTINATION');
    if (s.buildings.CASTLE > exports.FREE_TRANSFER_LEVEL || prior.freeUsed)
        return fail('FREE_TRANSFER_UNAVAILABLE');
    return { ...prior, id: to, freeUsed: true, lastTransferAtMs: now, lastRelocateAtMs: null };
}
// A kingdom's infrastructure and cooperative records remain attached to the source kingdom.
// Portable city, inventory, heroes, troops, research, cumulative activities and personal claims remain.
function detachRegional(s) {
    const bound = { ...(s.frontier ? { frontier: s.frontier } : {}), ...(s.logistics ? { logistics: s.logistics } : {}), ...(s.province ? { province: s.province } : {}), ...(s.activities?.allianceCharter ? { allianceCharter: s.activities.allianceCharter } : {}), ...(s.activities?.occasions ? { occasions: s.activities.occasions } : {}), ...(s.palacePrizes ? { palacePrizes: s.palacePrizes } : {}) };
    delete s.frontier;
    delete s.logistics;
    delete s.province;
    if (s.activities) {
        delete s.activities.allianceCharter;
        delete s.activities.occasions;
    }
    delete s.palacePrizes;
    // Route/mission history references the previous map and is archived, not interpreted in the new one.
    const journeys = { ...(s.expeditionHistory ? { expeditionHistory: s.expeditionHistory } : {}), ...(s.lastExpedition ? { lastExpedition: s.lastExpedition } : {}) };
    delete s.expeditionHistory;
    delete s.lastExpedition;
    return { ...bound, ...journeys };
}
function kingdomCatalog() { return { kingdoms: exports.KINGDOMS, regionsPerKingdom: 16, freeTransferCastle: exports.FREE_TRANSFER_LEVEL, freeTransferMinCastle: 1, freeTransferUses: 1, relocationCooldownMs: exports.RELOCATION_COOLDOWN, paidTransferEnabled: false }; }
// Counts are an explanation of the actual archive, not a new inventory transfer.
function mobilityEffects(s) {
    const regional = detachRegional(structuredClone(s));
    return { retained: ['CITY', 'RESOURCES', 'TROOPS', 'HEROES', 'EQUIPMENT', 'RESEARCH', 'INVENTORY', 'SKINS'],
        archived: Object.keys(regional).sort(), availableTroops: Object.values(s.troops).reduce((n, t) => n + t.available, 0),
        woundedTroops: Object.values(s.troops).reduce((n, t) => n + t.wounded, 0), resources: { ...s.resources } };
}
function checkedMobilityReceipt(raw, kind, s, now) {
    if (raw === undefined)
        return null;
    const r = raw, point = (p) => p && Object.keys(p).length === 3 && (0, exports.validKingdom)(p.realm) && int(p.x) && p.x < 1000 && int(p.y) && p.y < 1000;
    const k = residence(s, now), at = kind === 'TRANSFER' ? k.lastTransferAtMs : k.lastRelocateAtMs;
    if (!r || Object.keys(r).length !== 5 || r.kind !== kind || !point(r.from) || !point(r.to) || !int(r.atMs) || r.atMs !== at || r.atMs > now || !int(r.revision) || r.revision > s.revision || r.to.realm !== k.id || (kind === 'TRANSFER' ? r.from.realm === r.to.realm : r.from.realm !== r.to.realm || r.from.x === r.to.x && r.from.y === r.to.y))
        return fail('RECEIPT_INTEGRITY');
    return r;
}
// At most sixteen distinct probes. No random sampling, no disclosure of residents.
function mobilityCandidates(x, y) {
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
    return [8, 16].flatMap(d => dirs.map(([dx, dy]) => ({ x: x + d * dx, y: y + d * dy, distance: d }))).filter(p => p.x >= 0 && p.x < 1000 && p.y >= 0 && p.y < 1000);
}

},
"./wildlifeMap":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WILD_RANGE = exports.WILD_LIMIT = exports.WILD_GRACE_MS = exports.WILD_LEVELS = exports.WILD_TYPES = void 0;
exports.wildAnchor = wildAnchor;
exports.wildAnchorAt = wildAnchorAt;
exports.wildTier = wildTier;
exports.nearbyWildAnchors = nearbyWildAnchors;
// Fictional historical wildlife sites. Static anchors, dynamic leases per kingdom.
const world_1 = require("./world");
exports.WILD_TYPES = ['WOLF', 'BOAR', 'BEAR'];
exports.WILD_LEVELS = [
    { level: 1, type: 'WOLF', castle: 3, score: 120, units: 20, workMs: 120000, respawnMs: 300000, cost: { wheat: 100, iron: 20, gold: 0 }, reward: { wheat: 240, iron: 100, gold: 60 } },
    { level: 2, type: 'BOAR', castle: 7, score: 650, units: 100, workMs: 240000, respawnMs: 600000, cost: { wheat: 300, iron: 100, gold: 0 }, reward: { wheat: 650, iron: 280, gold: 180 } },
    { level: 3, type: 'BEAR', castle: 12, score: 2500, units: 300, workMs: 480000, respawnMs: 900000, cost: { wheat: 800, iron: 350, gold: 0 }, reward: { wheat: 1600, iron: 850, gold: 500 } }
];
exports.WILD_GRACE_MS = 600000, exports.WILD_LIMIT = 8, exports.WILD_RANGE = 64;
function wildAnchor(cx, cy) {
    if (!(0, world_1.validChunk)(cx) || !(0, world_1.validChunk)(cy) || (cx + cy * 2) % 4 !== 0)
        return null;
    const x = cx * 32 + (cx === 31 ? 7 : 19), y = cy * 32 + (cy === 31 ? 7 : 19);
    const tier = exports.WILD_LEVELS[(Math.floor(cx / 4) + cy) % 3];
    return { x, y, level: tier.level, type: tier.type };
}
function wildAnchorAt(x, y) { if (!(0, world_1.validCoord)(x) || !(0, world_1.validCoord)(y))
    return null; const a = wildAnchor(Math.floor(x / 32), Math.floor(y / 32)); return a && a.x === x && a.y === y ? a : null; }
function wildTier(p) { const a = wildAnchorAt(p.x, p.y); return a ? exports.WILD_LEVELS[a.level - 1] : undefined; }
/** Static discovery only: actual availability, lease and command eligibility come from the tile API. */
function nearbyWildAnchors(home) {
    if (!(0, world_1.validCoord)(home.x) || !(0, world_1.validCoord)(home.y))
        return [];
    const minX = Math.max(0, Math.floor((home.x - exports.WILD_RANGE) / 32)), maxX = Math.min(31, Math.floor((home.x + exports.WILD_RANGE) / 32));
    const minY = Math.max(0, Math.floor((home.y - exports.WILD_RANGE) / 32)), maxY = Math.min(31, Math.floor((home.y + exports.WILD_RANGE) / 32));
    const sites = [];
    for (let cy = minY; cy <= maxY; cy++)
        for (let cx = minX; cx <= maxX; cx++) {
            const a = wildAnchor(cx, cy);
            if (!a)
                continue;
            const d = (0, world_1.distance)(home, a);
            if (d <= exports.WILD_RANGE)
                sites.push({ ...a, distance: d });
        }
    return sites.sort((a, b) => a.distance - b.distance || a.y - b.y || a.x - b.x);
}

},
"./wildlife":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.wildlifeAway = exports.emptyLease = exports.automaticWild = void 0;
exports.wildTimeline = wildTimeline;
exports.wildMotion = wildMotion;
exports.wildSpeedups = wildSpeedups;
exports.checkWildLease = checkWildLease;
exports.wildPhase = wildPhase;
exports.wildView = wildView;
exports.wildlife = wildlife;
exports.wildlifeBusy = wildlifeBusy;
exports.wildlifeQuote = wildlifeQuote;
exports.launchWild = launchWild;
exports.expireWild = expireWild;
exports.resolveWild = resolveWild;
exports.recallWild = recallWild;
exports.boostWild = boostWild;
exports.recordWildReward = recordWildReward;
exports.checkWildState = checkWildState;
const landContests_1 = require("./landContests");
const marchBoosts_1 = require("./marchBoosts");
const kingdoms_1 = require("./kingdoms");
const world_1 = require("./world");
const wildlifeMap_1 = require("./wildlifeMap");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const frontier_1 = require("./frontier");
const alliance_1 = require("./alliance");
const fail = (why) => { throw Error('WILD_' + why); };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const map = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => map(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const op = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(x) && !/^__.*__$/.test(x);
const sum = (u) => Object.values(u).reduce((a, b) => a + b, 0);
function unitPower(u) { return Object.entries(u).reduce((a, [k, n]) => { const [t, l] = k.split(':'); return a + (0, strategy_1.troopStats)(t, Number(l)).power * n; }, 0); }
const automaticWild = (v) => v === 1 || v === 2;
exports.automaticWild = automaticWild;
function wildTracks(t, home) {
    const d = (0, wildlifeMap_1.wildTier)(t);
    if (!d)
        return fail('INTEGRITY');
    const travel = Math.max(1, (0, world_1.distance)(home, t)) * 20000;
    if (t.autoVersion !== 2 && (t.recallAtMs !== undefined || t.outboundBoosts !== undefined || t.returnBoosts !== undefined))
        return fail('INTEGRITY');
    const out = (0, marchBoosts_1.travelTimeline)(t.startedAtMs, t.startedAtMs + travel, t.outboundBoosts, 'OUTBOUND'), arrival = out.end, naturalWorkEnd = arrival + d.workMs;
    if (t.recallAtMs !== undefined && (!int(t.recallAtMs, t.startedAtMs, naturalWorkEnd - 1) || out.anchor > t.recallAtMs))
        return fail('INTEGRITY');
    const workEnd = t.recallAtMs ?? naturalWorkEnd, turnPpm = t.recallAtMs === undefined ? 1000000 : out.at(t.recallAtMs);
    // Historical unboosted recalls retain their exact elapsed-ms duration. A boosted
    // leg returns from the actual reached fraction, at the ordinary unboosted rate.
    const returnDuration = t.recallAtMs === undefined ? travel : Math.max(1000, t.outboundBoosts ? Math.ceil(travel * turnPpm / 1000000) : Math.min(travel, workEnd - t.startedAtMs));
    const baseReturn = workEnd + returnDuration;
    const back = t.autoVersion === 2 ? (0, marchBoosts_1.travelTimeline)(workEnd, baseReturn, t.returnBoosts, 'RETURN') : null;
    const returnAt = back?.end ?? null;
    return { out, back, baseReturn, turnPpm, timeline: { travel, arrival, naturalWorkEnd, workEnd, returnAt, finishAt: returnAt ?? naturalWorkEnd } };
}
function wildTimeline(t, home) { return wildTracks(t, home).timeline; }
function wildMotion(t, home) {
    if (!t.outboundBoosts && !t.returnBoosts)
        return undefined;
    const a = wildTracks(t, home);
    if (!a.back)
        return fail('INTEGRITY');
    return { outboundAnchorMs: a.out.anchor, outboundProgressPpm: a.out.progress, returnAnchorMs: a.back.anchor, returnProgressPpm: a.back.progress, turnPpm: a.turnPpm };
}
function wildSpeedups(s, now) {
    const t = s.wildlife?.active;
    if (!t || t.autoVersion !== 2 || !s.home)
        return null;
    const a = wildTracks(t, s.home), v = a.timeline;
    if (now < t.startedAtMs || now >= v.finishAt)
        return null;
    if (now < Math.min(v.arrival, v.workEnd))
        return { phase: 'OUTBOUND', options: (0, marchBoosts_1.boostOptions)(s, t.startedAtMs, t.startedAtMs + v.travel, t.outboundBoosts, 'OUTBOUND', now) };
    if (now >= v.workEnd)
        return { phase: 'RETURN', options: (0, marchBoosts_1.boostOptions)(s, v.workEnd, a.baseReturn, t.returnBoosts, 'RETURN', now) };
    return null;
}
const emptyLease = () => ({ revision: 0, owner: null, operation: null, readyAtMs: 0, expiresAtMs: 0, respawnAtMs: 0 });
exports.emptyLease = emptyLease;
function checkWildLease(raw, p) {
    if (!(0, wildlifeMap_1.wildTier)(p))
        return fail('INTEGRITY');
    if (raw === undefined)
        return (0, exports.emptyLease)();
    const l = raw;
    if (!exact(l, ['revision', 'owner', 'operation', 'readyAtMs', 'expiresAtMs', 'respawnAtMs', ...((0, exports.automaticWild)(l?.autoVersion) ? ['autoVersion'] : [])]) || ![l.revision, l.readyAtMs, l.expiresAtMs, l.respawnAtMs].every(v => int(v)) ||
        (l.owner === null ? l.autoVersion !== undefined || l.operation !== null || l.readyAtMs !== 0 || l.expiresAtMs !== 0 : !(0, alliance_1.validId)(l.owner) || !op(l.operation) || l.readyAtMs === 0 || l.expiresAtMs !== l.readyAtMs + wildlifeMap_1.WILD_GRACE_MS || l.respawnAtMs !== 0) || l.revision === 0 && (l.owner !== null || l.respawnAtMs !== 0))
        return fail('INTEGRITY');
    return l;
}
function wildPhase(l, now) { return l.owner !== null && ((0, exports.automaticWild)(l.autoVersion) || now < l.expiresAtMs) ? 'ENGAGED' : now < l.respawnAtMs ? 'RESPAWNING' : 'AVAILABLE'; }
function wildView(p, l, now, owner) { const a = (0, wildlifeMap_1.wildAnchorAt)(p.x, p.y); return { ...a, revision: l.revision, phase: wildPhase(l, now), nextAtMs: wildPhase(l, now) === 'ENGAGED' ? ((0, exports.automaticWild)(l.autoVersion) ? l.readyAtMs : l.expiresAtMs) : wildPhase(l, now) === 'RESPAWNING' ? l.respawnAtMs : null, mine: l.owner === owner && ((0, exports.automaticWild)(l.autoVersion) || now < l.expiresAtMs), automatic: (0, exports.automaticWild)(l.autoVersion) }; }
function wildlife(s, now = 0) { return s.wildlife ?? { day: Math.floor(now / 86400000), attempts: 0, completed: 0, history: [] }; }
const wildlifeAway = (s) => sum(s.wildlife?.active?.units ?? {});
exports.wildlifeAway = wildlifeAway;
function wildlifeBusy(s, slot, hero) { const a = s.wildlife?.active; return !!a && (a.slot === slot || hero > 0 && a.hero === hero); }
function wildlifeQuote(s, p, l, now, slot, occupied) {
    const d = (0, wildlifeMap_1.wildTier)(p);
    if (!d)
        return fail('INVALID_SITE');
    const a = wildlife(s, now), f = (0, formations_1.formationSummary)(s, slot), h = (0, strategy_1.heroStats)(s, f.hero), heroPower = h ? Math.floor((h.attack + h.defense + h.health / 10) / 5) + h.skill * 5 : 0;
    const score = f.power + heroPower, blockers = [];
    if (occupied)
        blockers.push('WILD_SITE_OCCUPIED');
    if (wildPhase(l, now) !== 'AVAILABLE')
        blockers.push('WILD_NOT_AVAILABLE');
    if (!s.home || (0, world_1.distance)(s.home, p) > wildlifeMap_1.WILD_RANGE)
        blockers.push('WILD_RANGE');
    if (s.buildings.CASTLE < d.castle)
        blockers.push('CASTLE_LEVEL_REQUIRED');
    if (a.active)
        blockers.push('WILD_ACTIVE');
    if (a.day === Math.floor(now / 86400000) && a.attempts >= wildlifeMap_1.WILD_LIMIT)
        blockers.push('WILD_DAILY_LIMIT');
    if (!f.ready || !f.hero || f.count < d.units || score < d.score)
        blockers.push('FORMATION_NOT_READY');
    if ((0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === f.hero) || (0, trials_1.trials)(s).active?.slot === slot || (0, trials_1.trials)(s).active?.hero === f.hero || (0, frontier_1.frontier)(s).active?.slot === slot || (0, frontier_1.frontier)(s).active?.hero === f.hero || (0, landContests_1.dutyBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < d.cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    const travelMs = Math.max(1, s.home ? (0, world_1.distance)(s.home, p) : wildlifeMap_1.WILD_RANGE) * 20000, durationMs = d.workMs + travelMs;
    return { slot, hero: f.hero, score, heroPower, count: f.count, requiredScore: d.score, requiredUnits: d.units, cost: d.cost, reward: d.reward, durationMs, roundTripMs: durationMs + travelMs, travelMs, workMs: d.workMs, eligible: blockers.length === 0, blockers };
}
function launchWild(s, p, l, owner, id, slot, now, occupied, automatic = false) {
    const q = wildlifeQuote(s, p, l, now, slot, occupied);
    if (!q.eligible)
        throw Error(q.blockers[0]);
    const f = (0, formations_1.getFormation)(s, slot), units = { ...f.units }, a = wildlife(s, now), day = Math.floor(now / 86400000);
    for (const [k, n] of Object.entries(units))
        s.troops[k].available -= n;
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    const active = { ...p, id, realm: s.home.realm, slot, hero: f.hero, units, score: q.score, heroPower: q.heroPower, level: (0, wildlifeMap_1.wildTier)(p).level, startedAtMs: now, readyAtMs: now + (automatic === 2 ? q.roundTripMs : q.durationMs), expiresAtMs: now + (automatic === 2 ? q.roundTripMs : q.durationMs) + wildlifeMap_1.WILD_GRACE_MS, spawnRevision: l.revision + 1, ...(automatic ? { autoVersion: automatic === 2 ? 2 : 1 } : {}) };
    s.wildlife = { ...a, day, attempts: (a.day === day ? a.attempts : 0) + 1, active };
    const lease = { revision: active.spawnRevision, owner, operation: id, readyAtMs: active.readyAtMs, expiresAtMs: active.expiresAtMs, respawnAtMs: 0, ...(automatic ? { autoVersion: automatic === 2 ? 2 : 1 } : {}) };
    return { lease, active };
}
function release(s, status, now) {
    const a = s.wildlife, t = a.active;
    for (const [key, n] of Object.entries(t.units))
        s.troops[key].available += n;
    const time = t.autoVersion === 2 ? wildTimeline(t, s.home) : null;
    const journey = time ? { from: { x: s.home.x, y: s.home.y }, slot: t.slot, hero: t.hero, unitCount: sum(t.units), score: t.score,
        startedAtMs: t.startedAtMs, arrivesAtMs: time.arrival, workEndsAtMs: time.workEnd, returnsAtMs: time.finishAt, recalledAtMs: t.recallAtMs ?? null, ...(t.outboundBoosts ? { outboundBoosts: structuredClone(t.outboundBoosts) } : {}), ...(t.returnBoosts ? { returnBoosts: structuredClone(t.returnBoosts) } : {}) } : undefined;
    a.history = [...a.history, { x: t.x, y: t.y, realm: t.realm, id: t.id, level: t.level, atMs: now, status, ...(journey ? { journey } : {}) }].slice(-24);
    if (status === 'COMPLETE')
        a.completed++;
    delete a.active;
}
function expireWild(s, now) { if (s.wildlife?.active && !(0, exports.automaticWild)(s.wildlife.active.autoVersion) && now >= s.wildlife.active.expiresAtMs) {
    release(s, 'EXPIRED', s.wildlife.active.expiresAtMs);
    return true;
} return false; }
function resolveWild(s, p, l, owner, jobId, now, cancel) {
    const t = s.wildlife?.active;
    if (!t || t.id !== jobId || t.x !== p.x || t.y !== p.y || t.realm !== s.home?.realm)
        return fail('NO_ACTIVE');
    const owns = l.owner === owner && l.operation === t.id && l.revision === t.spawnRevision && l.readyAtMs === t.readyAtMs && l.expiresAtMs === t.expiresAtMs && l.autoVersion === t.autoVersion;
    if ((0, exports.automaticWild)(t.autoVersion)) {
        if (!owns)
            return fail('LEASE_INTEGRITY');
        if (cancel && t.autoVersion === 2)
            return fail('RECALL_REQUIRED');
        if (cancel && now >= t.readyAtMs)
            return fail('AUTO_READY');
        if (!cancel && now < t.readyAtMs)
            return fail('NOT_READY');
        const at = cancel ? now : t.readyAtMs, d = (0, wildlifeMap_1.wildTier)(p);
        const cancelled = cancel || t.recallAtMs !== undefined;
        release(s, cancelled ? 'CANCELLED' : 'COMPLETE', at);
        return { lease: { ...(0, exports.emptyLease)(), revision: l.revision + 1, respawnAtMs: at + (cancelled ? 60000 : d.respawnMs) }, changed: true, reward: cancelled ? null : { ...d.reward } };
    }
    if (!owns && now < t.expiresAtMs)
        return fail('LEASE_INTEGRITY');
    if (!cancel && now < t.readyAtMs)
        return fail('NOT_READY');
    if (cancel && !owns) {
        release(s, 'EXPIRED', now);
        return { lease: l, changed: false, reward: null };
    }
    if (now >= t.expiresAtMs) {
        release(s, 'EXPIRED', now);
        return { lease: l, changed: false, reward: null };
    }
    const d = (0, wildlifeMap_1.wildTier)(p);
    release(s, cancel ? 'CANCELLED' : 'COMPLETE', now);
    return { lease: { ...(0, exports.emptyLease)(), revision: l.revision + 1, respawnAtMs: cancel ? now + 60000 : now + d.respawnMs }, changed: true, reward: cancel ? null : { ...d.reward } };
}
/** V2 summons the original formation home without paying any reward or refunding supplies. */
function recallWild(s, p, l, owner, id, now) {
    const t = s.wildlife?.active;
    if (!t || t.autoVersion !== 2 || t.id !== id || t.realm !== s.home?.realm || t.x !== p.x || t.y !== p.y)
        return fail('NO_ACTIVE');
    if (l.owner !== owner || l.operation !== id || l.revision !== t.spawnRevision || l.readyAtMs !== t.readyAtMs || l.expiresAtMs !== t.expiresAtMs || l.autoVersion !== 2)
        return fail('LEASE_INTEGRITY');
    if (t.recallAtMs !== undefined || now >= wildTimeline(t, s.home).naturalWorkEnd || now < t.startedAtMs)
        return fail('RECALL_UNAVAILABLE');
    t.recallAtMs = now;
    t.readyAtMs = wildTimeline(t, s.home).finishAt;
    t.expiresAtMs = t.readyAtMs + wildlifeMap_1.WILD_GRACE_MS;
    t.spawnRevision++;
    return { active: t, lease: { ...l, revision: t.spawnRevision, readyAtMs: t.readyAtMs, expiresAtMs: t.expiresAtMs } };
}
/** Atomic acceleration of only the currently moving leg, spending an existing inventory item. */
function boostWild(s, p, l, owner, id, phase, item, now) {
    const t = s.wildlife?.active;
    if (!t || t.autoVersion !== 2 || t.id !== id || t.realm !== s.home?.realm || t.x !== p.x || t.y !== p.y)
        return fail('NO_ACTIVE');
    if (l.owner !== owner || l.operation !== id || l.revision !== t.spawnRevision || l.readyAtMs !== t.readyAtMs || l.expiresAtMs !== t.expiresAtMs || l.autoVersion !== 2)
        return fail('LEASE_INTEGRITY');
    const a = wildTracks(t, s.home), v = a.timeline;
    const activePhase = now >= t.startedAtMs && now < Math.min(v.arrival, v.workEnd) ? 'OUTBOUND' : now >= v.workEnd && now < v.finishAt ? 'RETURN' : null;
    if (phase !== activePhase)
        return fail('BOOST_PHASE');
    const boost = phase === 'OUTBOUND' ? (0, marchBoosts_1.spendBoost)(s, t.startedAtMs, t.startedAtMs + v.travel, t.outboundBoosts, phase, item, now) :
        (0, marchBoosts_1.spendBoost)(s, v.workEnd, a.baseReturn, t.returnBoosts, phase, item, now);
    if (phase === 'OUTBOUND')
        t.outboundBoosts = boost.steps;
    else
        t.returnBoosts = boost.steps;
    t.readyAtMs = wildTimeline(t, s.home).finishAt;
    t.expiresAtMs = t.readyAtMs + wildlifeMap_1.WILD_GRACE_MS;
    t.spawnRevision++;
    const { steps, ...receipt } = boost;
    return { active: t, lease: { ...l, revision: t.spawnRevision, readyAtMs: t.readyAtMs, expiresAtMs: t.expiresAtMs }, boost: receipt };
}
// Record the credited resources and any discarded overflow, not just the catalogue promise.
function recordWildReward(s, reward) {
    const h = s.wildlife?.history.at(-1), d = h && (0, wildlifeMap_1.wildTier)(h);
    if (!h || h.status !== 'COMPLETE' || !d || h.reward || h.overflow)
        return fail('INTEGRITY');
    const overflow = { ...reward };
    for (const k of ['wheat', 'iron', 'gold']) {
        if (!int(reward[k], 0, d.reward[k]))
            return fail('INTEGRITY');
        overflow[k] = d.reward[k] - reward[k];
    }
    h.reward = { ...reward };
    h.overflow = overflow;
}
function checkWildReward(h) {
    if (h.reward === undefined && h.overflow === undefined)
        return true;
    const d = (0, wildlifeMap_1.wildTier)(h);
    if (!d || h.status !== 'COMPLETE' || !exact(h.reward, ['wheat', 'iron', 'gold']) || !exact(h.overflow, ['wheat', 'iron', 'gold']))
        return false;
    return ['wheat', 'iron', 'gold'].every(k => int(h.reward[k], 0, d.reward[k]) && int(h.overflow[k], 0, d.reward[k]) && h.reward[k] + h.overflow[k] === d.reward[k]);
}
function boostKeys(t) {
    return [...(t.outboundBoosts !== undefined ? ['outboundBoosts'] : []), ...(t.returnBoosts !== undefined ? ['returnBoosts'] : [])];
}
function checkWildJourney(h) {
    const j = h.journey;
    if (j === undefined)
        return true;
    if (!map(j))
        return false;
    const d = (0, wildlifeMap_1.wildTier)(h);
    if (!d || !exact(j, ['from', 'slot', 'hero', 'unitCount', 'score', 'startedAtMs', 'arrivesAtMs', 'workEndsAtMs', 'returnsAtMs', 'recalledAtMs', ...boostKeys(j)]) ||
        !exact(j.from, ['x', 'y']) || !int(j.from.x, 0, 999) || !int(j.from.y, 0, 999) || (0, world_1.distance)(j.from, h) > wildlifeMap_1.WILD_RANGE ||
        !int(j.slot, 1, 3) || !int(j.hero, 1, 10) || !int(j.unitCount, d.units) || !int(j.score, d.score) || !int(j.startedAtMs) || !int(j.arrivesAtMs) || !int(j.workEndsAtMs) || !int(j.returnsAtMs))
        return false;
    try {
        const time = wildTimeline({ x: h.x, y: h.y, autoVersion: 2, startedAtMs: j.startedAtMs, recallAtMs: j.recalledAtMs ?? undefined, outboundBoosts: j.outboundBoosts, returnBoosts: j.returnBoosts }, j.from);
        if (j.arrivesAtMs !== time.arrival || j.workEndsAtMs !== time.workEnd || j.returnsAtMs !== time.finishAt || j.returnsAtMs !== h.atMs)
            return false;
        if (j.recalledAtMs === null)
            return h.status === 'COMPLETE' && !!h.reward && !!h.overflow;
        return h.status === 'CANCELLED' && int(j.recalledAtMs) && h.reward === undefined && h.overflow === undefined;
    }
    catch {
        return false;
    }
}
function checkWildState(s) {
    const a = s.wildlife;
    if (a === undefined)
        return;
    if (!map(a) || Object.keys(a).some(k => !['day', 'attempts', 'completed', 'history', 'active'].includes(k)) || !int(a.day) || !int(a.attempts, 0, wildlifeMap_1.WILD_LIMIT) || !int(a.completed, 0, Number.MAX_SAFE_INTEGER - 1) || !Array.isArray(a.history) || a.history.length > 24)
        return fail('INTEGRITY');
    let last = 0;
    const ids = new Set();
    for (const h of a.history) {
        if (!exact(h, ['id', 'realm', 'x', 'y', 'level', 'atMs', 'status', ...(h?.reward !== undefined || h?.overflow !== undefined ? ['reward', 'overflow'] : []), ...(h?.journey !== undefined ? ['journey'] : [])]) || !op(h.id) || ids.has(h.id) || !(0, kingdoms_1.validKingdom)(h.realm) || (0, wildlifeMap_1.wildTier)(h)?.level !== h.level || !int(h.atMs, last) || !['COMPLETE', 'CANCELLED', 'EXPIRED'].includes(h.status) || !checkWildReward(h) || !checkWildJourney(h))
            return fail('INTEGRITY');
        ids.add(h.id);
        last = h.atMs;
    }
    if (a.completed < a.history.filter(h => h.status === 'COMPLETE').length)
        return fail('INTEGRITY');
    const t = a.active;
    if (!t)
        return;
    if (!exact(t, ['id', 'realm', 'x', 'y', 'slot', 'hero', 'units', 'score', 'heroPower', 'level', 'startedAtMs', 'readyAtMs', 'expiresAtMs', 'spawnRevision', ...((0, exports.automaticWild)(t.autoVersion) ? ['autoVersion'] : []), ...(t.autoVersion === 2 && t.recallAtMs !== undefined ? ['recallAtMs'] : []), ...(t.autoVersion === 2 ? boostKeys(t) : [])]) || !s.home || t.realm !== s.home.realm || !op(t.id) || ids.has(t.id) || !int(t.slot, 1, 3) || !int(t.hero, 1, 10) || !s.heroes[String(t.hero)]?.unlocked || !map(t.units) || !Object.keys(t.units).length || Object.entries(t.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !int(n, 1, 10000) || !s.troops[k]) || !int(t.startedAtMs, last) || !int(t.heroPower, 0, 100000) || !int(t.score) || !int(t.spawnRevision, 1) || a.attempts === 0 || a.day !== Math.floor(t.startedAtMs / 86400000))
        return fail('INTEGRITY');
    let expected;
    try {
        expected = wildTimeline(t, s.home);
    }
    catch {
        return fail('INTEGRITY');
    }
    const d = (0, wildlifeMap_1.wildTier)(t);
    if (!d || d.level !== t.level || s.buildings.CASTLE < d.castle || sum(t.units) < d.units || sum(t.units) > (0, formations_1.formationCapacity)(s) || t.score !== unitPower(t.units) + t.heroPower || t.score < d.score || (0, world_1.distance)(s.home, t) > wildlifeMap_1.WILD_RANGE || t.readyAtMs !== expected.finishAt || t.recallAtMs !== undefined && (!int(t.recallAtMs, t.startedAtMs, expected.naturalWorkEnd - 1) || t.autoVersion !== 2) || t.expiresAtMs !== t.readyAtMs + wildlifeMap_1.WILD_GRACE_MS || (0, adventures_1.adventureState)(s).active.some(j => j.slot === t.slot || j.hero === t.hero) || (0, trials_1.trials)(s).active?.slot === t.slot || (0, trials_1.trials)(s).active?.hero === t.hero || (0, frontier_1.frontier)(s).active?.slot === t.slot || (0, frontier_1.frontier)(s).active?.hero === t.hero)
        return fail('INTEGRITY');
}

},
"./worldLand":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.landCapacity = exports.TERRITORY_PAGE_SIZE = exports.TERRITORY_PLAN_LIMIT = exports.protectedLand = exports.emptyAllianceLand = exports.emptyLand = exports.landAction = exports.LAND_ACTIONS = exports.CLAIM_COST = exports.LAND_DEVELOP_TIERS = exports.FLAG_TIERS = exports.LAND_CAP = void 0;
exports.parseTile = parseTile;
exports.checkLandBoard = checkLandBoard;
exports.neighbors = neighbors;
exports.connected = connected;
exports.checkAllianceLand = checkAllianceLand;
exports.landQuote = landQuote;
exports.changeLand = changeLand;
exports.validTerritoryPlan = validTerritoryPlan;
exports.territoryBorder = territoryBorder;
exports.territoryShape = territoryShape;
exports.territoryPlan = territoryPlan;
const alliance_1 = require("./alliance");
const world_1 = require("./world");
const wildlifeMap_1 = require("./wildlifeMap");
const fail = (why) => { throw Error('LAND_' + why); };
const int = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const map = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => map(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
exports.LAND_CAP = [0, 8, 16, 32];
exports.FLAG_TIERS = [{ level: 1, castle: 3, capacity: 8, cost: { wheat: 1200, iron: 800, gold: 200 } }, { level: 2, castle: 8, capacity: 16, cost: { wheat: 5000, iron: 3000, gold: 900 } }, { level: 3, castle: 15, capacity: 32, cost: { wheat: 14000, iron: 10000, gold: 3000 } }];
exports.LAND_DEVELOP_TIERS = [{ level: 1, castle: 6, flag: 1, cost: { wheat: 2000, iron: 1200, gold: 150 } }, { level: 2, castle: 12, flag: 2, cost: { wheat: 4500, iron: 3000, gold: 600 } }, { level: 3, castle: 18, flag: 3, cost: { wheat: 10000, iron: 6500, gold: 1600 } }];
exports.CLAIM_COST = { wheat: 250, iron: 150, gold: 25 };
exports.LAND_ACTIONS = ['CLAIM_LAND', 'PLANT_FLAG', 'UPGRADE_FLAG', 'DEVELOP_LAND', 'RELEASE_LAND'];
const landAction = (v) => exports.LAND_ACTIONS.includes(v);
exports.landAction = landAction;
const emptyLand = () => ({ revision: 0, plots: {} });
exports.emptyLand = emptyLand;
const emptyAllianceLand = (tag) => ({ tag, revision: 0, plots: [], flag: null, level: 0 });
exports.emptyAllianceLand = emptyAllianceLand;
function parseTile(key) {
    if (!/^\d{1,3}_\d{1,3}$/.test(key))
        return fail('INTEGRITY');
    const [x, y] = key.split('_').map(Number);
    if (!(0, world_1.validCoord)(x) || !(0, world_1.validCoord)(y) || (0, world_1.tileKey)(x, y) !== key)
        return fail('INTEGRITY');
    return { x, y };
}
const protectedLand = (x, y) => (0, world_1.reserved)(x, y) || !!(0, wildlifeMap_1.wildAnchorAt)(x, y);
exports.protectedLand = protectedLand;
function checkLandBoard(raw, cx, cy) {
    if (raw === undefined)
        return (0, exports.emptyLand)();
    const b = raw;
    if (!exact(b, ['revision', 'plots']) || !int(b.revision) || !map(b.plots) || Object.keys(b.plots).length > 1024 || Object.keys(b.plots).length > b.revision)
        return fail('INTEGRITY');
    for (const [key, p] of Object.entries(b.plots)) {
        const q = parseTile(key);
        if (!(exact(p, ['x', 'y', 'tag', 'claimedAtMs', 'flagLevel']) || exact(p, ['x', 'y', 'tag', 'claimedAtMs', 'flagLevel', 'development']) && p.flagLevel === 0 && int(p.development) && p.development !== undefined && p.development >= 1 && p.development <= 3) || p.x !== q.x || p.y !== q.y || Math.floor(q.x / world_1.CHUNK_SIZE) !== cx || Math.floor(q.y / world_1.CHUNK_SIZE) !== cy || (0, exports.protectedLand)(q.x, q.y) || !(0, alliance_1.validTag)(p.tag) || !int(p.claimedAtMs) || !int(p.flagLevel) || p.flagLevel > 3)
            return fail('INTEGRITY');
    }
    return b;
}
function neighbors(p) { return [{ x: p.x - 1, y: p.y }, { x: p.x + 1, y: p.y }, { x: p.x, y: p.y - 1 }, { x: p.x, y: p.y + 1 }].filter(q => (0, world_1.validCoord)(q.x) && (0, world_1.validCoord)(q.y)).map(q => (0, world_1.tileKey)(q.x, q.y)); }
function connected(keys) { if (!keys.length)
    return true; const left = new Set(keys), queue = [keys[0]]; left.delete(keys[0]); while (queue.length) {
    for (const k of neighbors(parseTile(queue.shift())))
        if (left.delete(k))
            queue.push(k);
} return left.size === 0; }
function checkAllianceLand(raw, tag) {
    if (raw === undefined)
        return (0, exports.emptyAllianceLand)(tag);
    const a = raw;
    if (!exact(a, ['tag', 'revision', 'plots', 'flag', 'level']) || a.tag !== tag || !(0, alliance_1.validTag)(tag) || !int(a.revision) || !int(a.level) || a.level > 3 || !Array.isArray(a.plots) || a.plots.length > (a.level === 0 ? 1 : exports.LAND_CAP[a.level]) || a.revision < a.plots.length || new Set(a.plots).size !== a.plots.length || a.plots.some(k => typeof k !== 'string' || (0, exports.protectedLand)(parseTile(k).x, parseTile(k).y)) || !connected(a.plots) || !(a.level === 0 ? a.flag === null : typeof a.flag === 'string' && a.plots.includes(a.flag)))
        return fail('INTEGRITY');
    return a;
}
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
function landQuote(s, role, a, b, p, occupied, kind) {
    const key = (0, world_1.tileKey)(p.x, p.y), plot = b.plots[key], blockers = [];
    let cost = zero(), capacity = a ? (a.level === 0 ? 1 : exports.LAND_CAP[a.level]) : 0;
    if (!s.home)
        blockers.push('JOIN_WORLD_REQUIRED');
    if (!a || !(role === 'LEADER' || role === 'OFFICER'))
        blockers.push('LAND_STAFF_REQUIRED');
    if ((0, exports.protectedLand)(p.x, p.y) || occupied)
        blockers.push('LAND_TILE_RESERVED');
    if (a && ((plot?.tag === a.tag) !== a.plots.includes(key) || ((a.flag === key) !== Boolean(plot?.tag === a.tag && plot?.flagLevel)) || a.flag === key && a.level !== plot?.flagLevel))
        return fail('INTEGRITY');
    if (plot && plot.tag !== a?.tag)
        blockers.push('LAND_OTHER_ALLIANCE');
    if (a && s.home) {
        const mine = plot?.tag === a.tag && a.plots.includes(key);
        switch (kind) {
            case 'CLAIM_LAND':
                cost = { ...exports.CLAIM_COST };
                if (s.buildings.CASTLE < 3)
                    blockers.push('LAND_CASTLE_REQUIRED');
                if (mine)
                    blockers.push('LAND_ALREADY_OWNED');
                if (a.plots.length >= capacity)
                    blockers.push('LAND_CAPACITY');
                if (a.plots.length === 0 ? (0, world_1.distance)(s.home, p) > 24 : !neighbors(p).some(k => a.plots.includes(k)))
                    blockers.push('LAND_CONNECTION_REQUIRED');
                break;
            case 'PLANT_FLAG':
                cost = { ...exports.FLAG_TIERS[0].cost };
                if (s.buildings.CASTLE < exports.FLAG_TIERS[0].castle)
                    blockers.push('LAND_CASTLE_REQUIRED');
                if (a.flag !== null)
                    blockers.push('LAND_FLAG_EXISTS');
                if (a.plots.length ? !mine : (0, world_1.distance)(s.home, p) > 24)
                    blockers.push('LAND_CONNECTION_REQUIRED');
                break;
            case 'UPGRADE_FLAG': {
                const tier = a.level === 3 ? undefined : exports.FLAG_TIERS[a.level];
                if (a.flag !== key || !mine)
                    blockers.push('LAND_FLAG_REQUIRED');
                if (!tier)
                    blockers.push('LAND_LEVEL_LIMIT');
                else {
                    cost = { ...tier.cost };
                    if (s.buildings.CASTLE < tier.castle)
                        blockers.push('LAND_CASTLE_REQUIRED');
                }
                break;
            }
            case 'DEVELOP_LAND': {
                if (!mine)
                    blockers.push('LAND_NOT_OWNED');
                if (!a.flag || plot?.flagLevel)
                    blockers.push('LAND_DEVELOP_PARCEL_REQUIRED');
                const level = plot?.development ?? 0, tier = level === 3 ? undefined : exports.LAND_DEVELOP_TIERS[level];
                if (!tier)
                    blockers.push('LAND_DEVELOP_MAX');
                else {
                    cost = { ...tier.cost };
                    if (s.buildings.CASTLE < tier.castle)
                        blockers.push('LAND_CASTLE_REQUIRED');
                    if (a.level < tier.flag)
                        blockers.push('LAND_DEVELOP_FLAG_LEVEL');
                }
                break;
            }
            case 'RELEASE_LAND':
                if (!mine)
                    blockers.push('LAND_NOT_OWNED');
                if (a.flag === key && a.plots.length > 1 || !connected(a.plots.filter(k => k !== key)))
                    blockers.push('LAND_CONNECTION_REQUIRED');
                break;
        }
    }
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { type: kind, eligible: blockers.length === 0, blockers, cost, capacity };
}
function changeLand(s, role, old, board, p, occupied, kind, now) {
    const q = landQuote(s, role, old, board, p, occupied, kind);
    if (!q.eligible || !old)
        throw Error(q.blockers[0] ?? 'LAND_STAFF_REQUIRED');
    const a = structuredClone(old), b = structuredClone(board), key = (0, world_1.tileKey)(p.x, p.y);
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    if (kind === 'RELEASE_LAND') {
        delete b.plots[key];
        a.plots = a.plots.filter(k => k !== key);
        if (a.flag === key) {
            a.flag = null;
            a.level = 0;
        }
    }
    else if (kind === 'CLAIM_LAND') {
        a.plots.push(key);
        b.plots[key] = { ...p, tag: a.tag, claimedAtMs: now, flagLevel: 0 };
    }
    else if (kind === 'PLANT_FLAG') {
        if (!a.plots.includes(key))
            a.plots.push(key);
        a.flag = key;
        a.level = 1;
        b.plots[key] = { ...p, tag: a.tag, claimedAtMs: b.plots[key]?.claimedAtMs ?? now, flagLevel: 1 };
    }
    else if (kind === 'DEVELOP_LAND') {
        b.plots[key].development = ((b.plots[key].development ?? 0) + 1);
    }
    else {
        a.level = (a.level + 1);
        b.plots[key].flagLevel = a.level;
    }
    a.plots.sort();
    a.revision++;
    b.revision++;
    checkAllianceLand(a, a.tag);
    checkLandBoard(b, Math.floor(p.x / world_1.CHUNK_SIZE), Math.floor(p.y / world_1.CHUNK_SIZE));
    return { a, b, quote: q };
}
// Bounded orders for the alliance's own connected territory. No client cost or result.
exports.TERRITORY_PLAN_LIMIT = 6, exports.TERRITORY_PAGE_SIZE = 12;
function validTerritoryPlan(raw) {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > exports.TERRITORY_PLAN_LIMIT)
        return false;
    const keys = new Set();
    for (const p of raw) {
        if (!exact(p, ['type', 'x', 'y', 'boardRevision']) || !['CLAIM_LAND', 'DEVELOP_LAND'].includes(p.type) ||
            !(0, world_1.validCoord)(p.x) || !(0, world_1.validCoord)(p.y) || !int(p.boardRevision))
            return false;
        const k = (0, world_1.tileKey)(p.x, p.y);
        if (keys.has(k))
            return false;
        keys.add(k);
    }
    return true;
}
const landCapacity = (a) => a.level === 0 ? 1 : exports.LAND_CAP[a.level];
exports.landCapacity = landCapacity;
function territoryBorder(a) {
    const own = new Set(a.plots);
    return [...new Set(a.plots.flatMap(k => neighbors(parseTile(k))))].filter(k => !own.has(k) && !(0, exports.protectedLand)(parseTile(k).x, parseTile(k).y)).map(parseTile).sort((a, b) => a.y - b.y || a.x - b.x);
}
function territoryShape(a, plots) {
    if (plots.length !== a.plots.length || new Set(plots.map(p => (0, world_1.tileKey)(p.x, p.y))).size !== plots.length || plots.some(p => !a.plots.includes((0, world_1.tileKey)(p.x, p.y)) || p.tag !== a.tag || p.flagLevel !== (a.flag === (0, world_1.tileKey)(p.x, p.y) ? a.level : 0)))
        return fail('INTEGRITY');
    const levels = plots.reduce((n, p) => n + (p.development ?? 0), 0), developed = plots.filter(p => p.development).length;
    return { used: a.plots.length, capacity: (0, exports.landCapacity)(a), level: a.level, developed, developmentLevels: levels, frontier: territoryBorder(a).length };
}
// Reuses each existing single-tile rule, accumulating the actual costs. The input player's
// balance and original boards remain unchanged if any step is invalid.
function territoryPlan(s, role, old, boards, occupied, steps, now) {
    if (!validTerritoryPlan(steps))
        return fail('INVALID_PLAN');
    const working = { ...s, resources: { ...s.resources } }, nextBoards = new Map(boards);
    let a = old;
    const rows = [];
    for (const p of steps) {
        const cx = Math.floor(p.x / world_1.CHUNK_SIZE), cy = Math.floor(p.y / world_1.CHUNK_SIZE), chunk = cx + '_' + cy, key = (0, world_1.tileKey)(p.x, p.y);
        const original = boards.get(chunk), b = nextBoards.get(chunk);
        if (!original || !b || original.revision !== p.boardRevision)
            return fail('REVISION_CONFLICT');
        const before = b.plots[key] ?? null, q = changeLand(working, role, a, b, { x: p.x, y: p.y }, occupied.has(key), p.type, now);
        a = q.a;
        nextBoards.set(chunk, q.b);
        rows.push({ type: p.type, x: p.x, y: p.y, before, after: q.b.plots[key], cost: q.quote.cost });
    }
    const cost = Object.fromEntries(['wheat', 'iron', 'gold'].map(k => [k, s.resources[k] - working.resources[k]]));
    return { a, boards: nextBoards, rows, cost, balance: working.resources };
}

},
"./alliance":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DIRECTORY_PAGE_SIZE = exports.COORDINATION_FOCUS_COOLDOWN = exports.COORDINATION_MEMBER_COOLDOWN = exports.COORDINATION_FOCUS_MS = exports.COORDINATION_MEMBER_MS = exports.COORDINATION_KINDS = exports.validId = exports.validTag = exports.HISTORY_LIMIT = exports.REQUEST_TTL = exports.REQUEST_LIMIT = exports.MEMBER_LIMIT = void 0;
exports.isCoordination = isCoordination;
exports.parseCoordination = parseCoordination;
exports.coordinationView = coordinationView;
exports.coordinate = coordinate;
exports.parseCommand = parseCommand;
exports.checkLink = checkLink;
exports.checkGuild = checkGuild;
exports.transition = transition;
exports.viewGuild = viewGuild;
exports.allianceHistory = allianceHistory;
exports.directoryQuery = directoryQuery;
exports.directoryPage = directoryPage;
// Civilian cooperation groups; pure deterministic transition, emulator only.
exports.MEMBER_LIMIT = 50, exports.REQUEST_LIMIT = 50, exports.REQUEST_TTL = 7 * 86400000;
exports.HISTORY_LIMIT = 40;
const fail = (reason) => { throw new Error('ALLIANCE_' + reason); };
const validTag = (x) => typeof x === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(x);
exports.validTag = validTag;
const validId = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
exports.validId = validId;
const integer = (x) => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const types = ['CREATE', 'JOIN', 'REQUEST', 'WITHDRAW', 'APPROVE', 'REJECT', 'PROMOTE', 'DEMOTE', 'TRANSFER', 'REMOVE', 'LEAVE', 'CLOSE', 'MODE'];
const targets = ['APPROVE', 'REJECT', 'PROMOTE', 'DEMOTE', 'TRANSFER', 'REMOVE'];
// Fixed in-game coordination only: no arbitrary text, addresses, recipient IDs or player data.
exports.COORDINATION_KINDS = ['CITY_WORKS', 'PROJECTS', 'REINFORCEMENTS', 'RALLIES', 'TERRITORY', 'PALACE'];
exports.COORDINATION_MEMBER_MS = 2 * 60 * 60000, exports.COORDINATION_FOCUS_MS = 6 * 60 * 60000;
exports.COORDINATION_MEMBER_COOLDOWN = 60000, exports.COORDINATION_FOCUS_COOLDOWN = 5 * 60000;
const exact = (x, keys) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const kind = (x) => x === null || exports.COORDINATION_KINDS.includes(x);
const staff = (m) => m.role === 'LEADER' || m.role === 'OFFICER';
const emptyCoordination = () => ({ revision: 0, members: [], focus: null });
function isCoordination(raw) {
    return !!raw && typeof raw === 'object' && ['COORDINATION_SIGNAL', 'COORDINATION_FOCUS'].includes(raw.type);
}
function parseCoordination(raw) {
    if (!exact(raw, ['type', 'tag', 'revision', 'boardRevision', 'kind']) || !isCoordination(raw) || !(0, exports.validTag)(raw.tag) || !integer(raw.revision) || raw.revision < 1 || !integer(raw.boardRevision) || !kind(raw.kind))
        return fail('INVALID_COMMAND');
    return { type: raw.type, tag: raw.tag, revision: raw.revision, boardRevision: raw.boardRevision, kind: raw.kind };
}
function checkCoordination(g) {
    if (g.coordination === undefined)
        return emptyCoordination();
    const b = g.coordination;
    if (!exact(b, ['revision', 'members', 'focus']) || !integer(b.revision) || b.revision < 1 || !Array.isArray(b.members) || b.members.length > exports.MEMBER_LIMIT)
        return fail('COORDINATION_INTEGRITY');
    function signal(e, lead) {
        if (!exact(e, ['id', 'kind', 'atMs']) || !(0, exports.validId)(e.id) || !kind(e.kind) || !integer(e.atMs) || e.atMs > Number.MAX_SAFE_INTEGER - exports.COORDINATION_FOCUS_MS)
            return fail('COORDINATION_INTEGRITY');
        const member = g.members.find(m => m.id === e.id);
        if (!member || e.atMs < member.joinedAtMs || g.closed || lead && !staff(member))
            return fail('COORDINATION_INTEGRITY');
    }
    const ids = new Set();
    for (const e of b.members) {
        signal(e, false);
        if (ids.has(e.id))
            return fail('COORDINATION_INTEGRITY');
        ids.add(e.id);
    }
    if (b.focus !== null)
        signal(b.focus, true);
    return b;
}
function bumpBoard(b) { if (b.revision >= Number.MAX_SAFE_INTEGER)
    return fail('COORDINATION_INTEGRITY'); b.revision++; }
function pruneCoordination(g) {
    const b = g.coordination;
    if (!b)
        return;
    const n = b.members.length, focus = b.focus;
    b.members = b.members.filter(e => g.members.some(m => m.id === e.id && m.joinedAtMs <= e.atMs));
    if (b.focus && !g.members.some(m => m.id === b.focus.id && m.joinedAtMs <= b.focus.atMs && staff(m)))
        b.focus = null;
    if (n !== b.members.length || focus !== b.focus)
        bumpBoard(b);
}
function signalView(e, now, ttl, cooldown) {
    if (e && e.atMs > now)
        return fail('COORDINATION_INTEGRITY');
    const active = !!e && e.kind !== null && now - e.atMs < ttl;
    return { kind: active ? e.kind : null, untilMs: active ? e.atMs + ttl : null, nextAtMs: e ? Math.max(now, e.atMs + cooldown) : now };
}
function coordinationView(g, actor, now) {
    const me = g.members.find(m => m.id === actor);
    if (!me || g.closed)
        return null;
    const b = checkCoordination(g);
    const counts = exports.COORDINATION_KINDS.map(k => ({ kind: k, count: b.members.filter(e => signalView(e, now, exports.COORDINATION_MEMBER_MS, exports.COORDINATION_MEMBER_COOLDOWN).kind === k).length }));
    return { revision: b.revision, memberCount: g.members.length, counts, own: signalView(b.members.find(e => e.id === actor), now, exports.COORDINATION_MEMBER_MS, exports.COORDINATION_MEMBER_COOLDOWN), focus: signalView(b.focus, now, exports.COORDINATION_FOCUS_MS, exports.COORDINATION_FOCUS_COOLDOWN), canSetFocus: staff(me) };
}
function coordinate(old, actor, link, raw, now) {
    const c = parseCoordination(raw);
    if (!(0, exports.validId)(actor) || !integer(now))
        return fail('COORDINATION_INTEGRITY');
    if (checkLink(link).tag !== c.tag)
        return fail('NOT_MEMBER');
    if (!old)
        return fail('NOT_FOUND');
    const g = structuredClone(checkGuild(old, c.tag)), me = g.members.find(m => m.id === actor);
    if (!me || g.closed)
        return fail('NOT_MEMBER');
    if (c.revision !== g.revision)
        return fail('REVISION_CONFLICT');
    const b = checkCoordination(g);
    if (c.boardRevision !== b.revision)
        return fail('REVISION_CONFLICT');
    const focus = c.type === 'COORDINATION_FOCUS';
    if (focus && !staff(me))
        return fail('FORBIDDEN');
    if (now < me.joinedAtMs || now > Number.MAX_SAFE_INTEGER - exports.COORDINATION_FOCUS_MS)
        return fail('COORDINATION_INTEGRITY');
    const prev = focus ? b.focus : b.members.find(e => e.id === actor);
    const v = signalView(prev, now, focus ? exports.COORDINATION_FOCUS_MS : exports.COORDINATION_MEMBER_MS, focus ? exports.COORDINATION_FOCUS_COOLDOWN : exports.COORDINATION_MEMBER_COOLDOWN);
    if (c.kind === v.kind)
        return fail('COORDINATION_UNCHANGED');
    // Clear immediately; a fresh signal still respects cooldown. No economy or gameplay change.
    if (c.kind !== null && now < v.nextAtMs)
        return fail('COORDINATION_COOLDOWN');
    const e = { id: actor, kind: c.kind, atMs: now };
    if (focus)
        b.focus = e;
    else
        b.members = [...b.members.filter(x => x.id !== actor), e];
    bumpBoard(b);
    g.coordination = b;
    return checkGuild(g, c.tag);
}
function parseCommand(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return fail('INVALID_COMMAND');
    const x = raw;
    if (Object.keys(x).length !== 5 || !['mode', 'revision', 'tag', 'target', 'type'].every(k => Object.hasOwn(x, k)) || typeof x.type !== 'string' || !types.includes(x.type) || !(0, exports.validTag)(x.tag) || !integer(x.revision))
        return fail('INVALID_COMMAND');
    if (targets.includes(x.type) ? !(0, exports.validId)(x.target) : x.target !== null)
        return fail('INVALID_COMMAND');
    if (['CREATE', 'MODE'].includes(x.type) ? !(x.mode === 'OPEN' || x.mode === 'APPROVAL') : x.mode !== null)
        return fail('INVALID_COMMAND');
    return { type: x.type, tag: x.tag, revision: x.revision, target: x.target, mode: x.mode };
}
function checkLink(raw) {
    if (!raw || typeof raw !== 'object' || Object.keys(raw).join(',') !== 'tag')
        return fail('INTEGRITY');
    const x = raw.tag;
    if (x !== null && !(0, exports.validTag)(x))
        return fail('INTEGRITY');
    return { tag: x };
}
function checkGuild(g, tag) {
    if (!g || g.tag !== tag || !(0, exports.validTag)(g.tag) || !integer(g.revision) || g.revision < 1 || !integer(g.createdAtMs) || typeof g.closed !== 'boolean' || !['OPEN', 'APPROVAL'].includes(g.mode) || !Array.isArray(g.members) || !Array.isArray(g.requests) || g.members.length > exports.MEMBER_LIMIT || g.requests.length > exports.REQUEST_LIMIT)
        return fail('INTEGRITY');
    const ids = new Set(), epochs = new Set();
    let leaders = 0;
    for (const m of g.members) {
        if (!m || !(0, exports.validId)(m.id) || ids.has(m.id) || !integer(m.joinedAtMs) || m.joinedAtMs < g.createdAtMs || (m.joinedRevision !== undefined && (!integer(m.joinedRevision) || m.joinedRevision < 1 || m.joinedRevision > g.revision)) || !['LEADER', 'OFFICER', 'MEMBER'].includes(m.role))
            return fail('INTEGRITY');
        ids.add(m.id);
        if (m.joinedRevision !== undefined) {
            if (epochs.has(m.joinedRevision))
                return fail('INTEGRITY');
            epochs.add(m.joinedRevision);
        }
        if (m.role === 'LEADER')
            leaders++;
    }
    for (const r of g.requests) {
        if (!r || !(0, exports.validId)(r.id) || ids.has(r.id) || !integer(r.atMs) || r.atMs < g.createdAtMs)
            return fail('INTEGRITY');
        ids.add(r.id);
    }
    if (g.closed ? (g.members.length !== 0 || g.requests.length !== 0) : (leaders !== 1))
        return fail('INTEGRITY');
    // Legacy guilds have no journal. The first new command begins a contiguous retained suffix.
    if (g.history !== undefined) {
        if (!Array.isArray(g.history) || g.history.length < 1 || g.history.length > exports.HISTORY_LIMIT)
            return fail('INTEGRITY');
        let previousTime = g.createdAtMs;
        for (const [i, e] of g.history.entries()) {
            if (!e || Object.keys(e).length !== 6 || !integer(e.revision) || e.revision !== g.revision - g.history.length + i + 1 || e.revision < 1 || !integer(e.atMs) || e.atMs < previousTime || !(0, exports.validId)(e.actor))
                return fail('INTEGRITY');
            try {
                parseCommand({ type: e.type, tag: g.tag, revision: e.revision - 1, target: e.target, mode: e.mode });
            }
            catch {
                return fail('INTEGRITY');
            }
            if ((e.type === 'CREATE') !== (e.revision === 1))
                return fail('INTEGRITY');
            previousTime = e.atMs;
        }
    }
    checkCoordination(g);
    return g;
}
function transition(old, actor, actorLink, targetLink, c, now) {
    if (!(0, exports.validId)(actor) || !integer(now))
        return fail('INTEGRITY');
    const al = checkLink(actorLink);
    if (c.type === 'CREATE') {
        if (old || c.revision !== 0)
            return fail('TAG_RESERVED');
        if (al.tag !== null)
            return fail('ALREADY_MEMBER');
        return { guild: checkGuild({ tag: c.tag, revision: 1, mode: c.mode, closed: false, createdAtMs: now, members: [{ id: actor, role: 'LEADER', joinedAtMs: now, joinedRevision: 1 }], requests: [], history: [{ revision: 1, atMs: now, type: c.type, actor, target: null, mode: c.mode }] }, c.tag), actorLink: { tag: c.tag } };
    }
    if (!old)
        return fail('NOT_FOUND');
    const g = structuredClone(checkGuild(old, c.tag));
    if (g.closed)
        return fail('CLOSED');
    if (g.revision !== c.revision)
        return fail('REVISION_CONFLICT');
    if (now < g.createdAtMs || g.revision >= Number.MAX_SAFE_INTEGER)
        return fail('INTEGRITY');
    g.requests = g.requests.filter(r => now - r.atMs < exports.REQUEST_TTL);
    const me = g.members.find(m => m.id === actor), other = g.members.find(m => m.id === c.target), request = g.requests.find(r => r.id === c.target);
    if ((al.tag === c.tag) !== Boolean(me))
        return fail('INTEGRITY');
    const lead = me?.role === 'LEADER', staff = lead || me?.role === 'OFFICER';
    let next = al, tl;
    const requireMember = () => { if (!me)
        return fail('NOT_MEMBER'); };
    const requireLeader = () => { if (!lead)
        return fail('FORBIDDEN'); };
    const requireStaff = () => { if (!staff)
        return fail('FORBIDDEN'); };
    const free = () => { if (al.tag !== null)
        return fail('ALREADY_MEMBER'); };
    const room = () => { if (g.members.length >= exports.MEMBER_LIMIT)
        return fail('FULL'); };
    const removeRequest = (id) => { g.requests = g.requests.filter(r => r.id !== id); };
    const add = (id) => { room(); g.members.push({ id, role: 'MEMBER', joinedAtMs: now, joinedRevision: g.revision + 1 }); removeRequest(id); };
    switch (c.type) {
        case 'JOIN':
            free();
            if (g.mode !== 'OPEN')
                return fail('APPROVAL_REQUIRED');
            add(actor);
            next = { tag: c.tag };
            break;
        case 'REQUEST':
            free();
            if (g.mode !== 'APPROVAL')
                return fail('OPEN_JOIN');
            if (g.requests.some(r => r.id === actor))
                return fail('ALREADY_REQUESTED');
            if (g.requests.length >= exports.REQUEST_LIMIT)
                return fail('REQUESTS_FULL');
            g.requests.push({ id: actor, atMs: now });
            break;
        case 'WITHDRAW':
            if (!g.requests.some(r => r.id === actor))
                return fail('NO_REQUEST');
            removeRequest(actor);
            break;
        case 'APPROVE':
            requireStaff();
            if (!request || !targetLink)
                return fail('NO_REQUEST');
            if (checkLink(targetLink).tag !== null)
                return fail('ALREADY_MEMBER');
            add(request.id);
            tl = { tag: c.tag };
            break;
        case 'REJECT':
            requireStaff();
            if (!request)
                return fail('NO_REQUEST');
            removeRequest(request.id);
            break;
        case 'PROMOTE':
        case 'DEMOTE':
        case 'TRANSFER':
        case 'REMOVE': {
            requireLeader();
            if (!other || other.id === actor || !targetLink || checkLink(targetLink).tag !== c.tag)
                return fail('INVALID_TARGET');
            if (c.type === 'PROMOTE') {
                if (other.role !== 'MEMBER')
                    return fail('INVALID_ROLE');
                other.role = 'OFFICER';
            }
            if (c.type === 'DEMOTE') {
                if (other.role !== 'OFFICER')
                    return fail('INVALID_ROLE');
                other.role = 'MEMBER';
            }
            if (c.type === 'TRANSFER') {
                me.role = 'MEMBER';
                other.role = 'LEADER';
            }
            if (c.type === 'REMOVE') {
                g.members = g.members.filter(m => m.id !== other.id);
                tl = { tag: null };
            }
            break;
        }
        case 'LEAVE':
            requireMember();
            if (lead)
                return fail('TRANSFER_OR_CLOSE');
            g.members = g.members.filter(m => m.id !== actor);
            next = { tag: null };
            break;
        case 'CLOSE':
            requireLeader();
            if (g.members.length !== 1)
                return fail('MEMBERS_REMAIN');
            g.closed = true;
            g.members = [];
            g.requests = [];
            next = { tag: null };
            break;
        case 'MODE':
            requireLeader();
            g.mode = c.mode;
            break;
        default: return fail('INVALID_COMMAND');
    }
    g.revision++;
    pruneCoordination(g);
    g.history = [...(g.history ?? []), { revision: g.revision, atMs: now, type: c.type, actor, target: c.target, mode: c.mode }].slice(-exports.HISTORY_LIMIT);
    return { guild: checkGuild(g, c.tag), actorLink: next, ...(tl ? { targetLink: tl } : {}) };
}
function viewGuild(g, actor, now) {
    checkGuild(g, g.tag);
    const me = g.members.find(m => m.id === actor), staff = me?.role === 'LEADER' || me?.role === 'OFFICER';
    return { tag: g.tag, revision: g.revision, mode: g.mode, closed: g.closed, memberCount: g.members.length, memberLimit: exports.MEMBER_LIMIT, role: me?.role ?? null, requested: g.requests.some(r => r.id === actor && now - r.atMs < exports.REQUEST_TTL), members: me ? g.members : [], requests: staff ? g.requests.filter(r => now - r.atMs < exports.REQUEST_TTL) : [], coordination: me ? coordinationView(g, actor, now) : null };
}
// Admission requests are private to the applicant and staff. No free text or raw account UID.
function allianceHistory(g, actor) {
    checkGuild(g, g.tag);
    const me = g.members.find(m => m.id === actor);
    if (!me)
        return [];
    const staff = me.role === 'LEADER' || me.role === 'OFFICER';
    const privateTypes = new Set(['REQUEST', 'WITHDRAW', 'REJECT', 'APPROVE']);
    return (g.history ?? []).filter(e => staff || !privateTypes.has(e.type) || e.actor === actor || e.target === actor)
        .slice().reverse().map(e => ({ ...e }));
}
// Bounded public directory, no member IDs, candidate IDs or private contribution data.
// A tag prefix is optional. Cursor is the last returned tag, scoped to the same search.
exports.DIRECTORY_PAGE_SIZE = 20;
function directoryQuery(prefix, after) {
    if (typeof prefix !== 'string' || !(/^(?:[A-Z][A-Z0-9]{0,7})?$/.test(prefix)))
        return fail('INVALID_DIRECTORY');
    if (after !== null && (!(0, exports.validTag)(after) || !after.startsWith(prefix)))
        return fail('INVALID_DIRECTORY');
    return { prefix, after: after };
}
function directoryPage(rows, query) {
    if (rows.length > exports.DIRECTORY_PAGE_SIZE + 1)
        return fail('INTEGRITY');
    let last = query.after ?? '';
    for (const row of rows) {
        const g = checkGuild(row.guild, row.tag);
        if (g.closed || !row.tag.startsWith(query.prefix) || row.tag <= last)
            return fail('INTEGRITY');
        last = row.tag;
    }
    const visible = rows.slice(0, exports.DIRECTORY_PAGE_SIZE);
    return { entries: visible.map(({ guild: g }) => ({ tag: g.tag, revision: g.revision, mode: g.mode, memberCount: g.members.length, memberLimit: exports.MEMBER_LIMIT, full: g.members.length >= exports.MEMBER_LIMIT })),
        nextCursor: rows.length > exports.DIRECTORY_PAGE_SIZE ? visible[visible.length - 1].tag : null };
}

},
"./exchange":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.exchangeCommand = exports.liveOffers = exports.emptyExchangeBoard = exports.emptyExchange = exports.validExchangeId = exports.opposite = exports.validExchangeResource = exports.exchangeFee = exports.EXCHANGE_HISTORY_LIMIT = exports.EXCHANGE_BOARD_LIMIT = exports.EXCHANGE_TTL = exports.EXCHANGE_LOTS = void 0;
exports.stripOwner = stripOwner;
exports.exchangeAccess = exchangeAccess;
exports.checkExchange = checkExchange;
exports.checkExchangeBoard = checkExchangeBoard;
exports.viewOffer = viewOffer;
exports.reachable = reachable;
exports.dayVolume = dayVolume;
exports.postExchange = postExchange;
exports.cancelExchange = cancelExchange;
exports.acceptExchange = acceptExchange;
const logistics_1 = require("./logistics");
const allianceCharters_1 = require("./allianceCharters");
exports.EXCHANGE_LOTS = [{ amount: 500, castle: 3, station: 0, frontier: 0 }, { amount: 1500, castle: 7, station: 1, frontier: 1 }, { amount: 5000, castle: 12, station: 2, frontier: 1 }, { amount: 15000, castle: 18, station: 3, frontier: 2 }];
exports.EXCHANGE_TTL = 24 * 3600000, exports.EXCHANGE_BOARD_LIMIT = 100, exports.EXCHANGE_HISTORY_LIMIT = 24;
const exchangeFee = (amount) => Math.ceil(amount * 2 / 100);
exports.exchangeFee = exchangeFee;
const validExchangeResource = (x) => x === 'wheat' || x === 'iron';
exports.validExchangeResource = validExchangeResource;
const opposite = (r) => r === 'wheat' ? 'iron' : 'wheat';
exports.opposite = opposite;
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const tagValid = (x) => typeof x === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(x);
const validExchangeId = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
exports.validExchangeId = validExchangeId;
const validEpoch = (x) => typeof x === 'string' && /^\d{1,16}:\d{1,16}$/.test(x) && x.split(':').every(v => int(Number(v)));
const fail = (r) => { throw Error('EXCHANGE_' + r); };
const offerKeys = ['id', 'tag', 'give', 'tier', 'region', 'epoch', 'createdAtMs', 'expiresAtMs'];
const dayAt = (now) => Math.floor(now / 86400000);
const amount = (o) => exports.EXCHANGE_LOTS[o.tier - 1].amount;
const checkOffer = (x) => exact(x, offerKeys) && (0, exports.validExchangeId)(x.id) && tagValid(x.tag) && (0, exports.validExchangeResource)(x.give) && int(x.tier, 1, 4) && (0, logistics_1.validRegion)(x.region) && validEpoch(x.epoch) && int(x.createdAtMs) && int(x.expiresAtMs) && x.expiresAtMs === x.createdAtMs + exports.EXCHANGE_TTL && Number(x.epoch.split(':')[0]) <= x.createdAtMs;
function stripOwner(o) { const { ownerUid, ownerId, ...offer } = o; return offer; }
const same = (a, b) => offerKeys.every(k => a[k] === b[k]);
const emptyExchange = () => ({ open: [], history: [], day: 0, dayVolume: 0, completed: 0, volume: 0 });
exports.emptyExchange = emptyExchange;
const emptyExchangeBoard = (tag) => ({ tag, revision: 0, offers: [] });
exports.emptyExchangeBoard = emptyExchangeBoard;
function exchangeAccess(s) {
    const region = s.home ? (0, logistics_1.regionAt)(s.home.x, s.home.y) : null, station = (0, logistics_1.homeLevel)(s), frontier = region === null ? 0 : (s.frontier?.regions[String(region)]?.earned.length ?? 0);
    return { region, station, frontier, castle: s.buildings.CASTLE, slots: 1 + Math.floor(station / 2), dailyCap: 10000 + station * 10000, lots: exports.EXCHANGE_LOTS.map((l, i) => ({ ...l, tier: i + 1, fee: (0, exports.exchangeFee)(l.amount), eligible: region !== null && s.buildings.CASTLE >= l.castle && station >= l.station && frontier >= l.frontier })) };
}
function checkExchange(s) {
    const e = s.exchange;
    if (e === undefined)
        return;
    if (!s.home || !exact(e, ['open', 'history', 'day', 'dayVolume', 'completed', 'volume']) || !Array.isArray(e.open) || e.open.length > 3 || e.open.some(o => !checkOffer(o) || o.region !== (0, logistics_1.regionAt)(s.home.x, s.home.y)) || new Set(e.open.map(o => o.id)).size !== e.open.length || !Array.isArray(e.history) || e.history.length > exports.EXCHANGE_HISTORY_LIMIT || !int(e.day, 0, dayAt(Number.MAX_SAFE_INTEGER)) || !int(e.dayVolume, 0, 50000) || e.dayVolume % 500 !== 0 || !int(e.completed) || !int(e.volume) || e.volume % 500 !== 0 || e.volume < e.completed * 500 || e.volume > e.completed * 15000 || e.dayVolume > e.volume || (e.completed === 0 && e.volume !== 0))
        return fail('STATE_INTEGRITY');
    const seen = new Set(e.open.map(o => o.id));
    let recent = 0;
    for (const h of e.history) {
        if (!exact(h, ['id', 'tag', 'side', 'give', 'tier', 'status', 'atMs']) || !(0, exports.validExchangeId)(h.id) || !tagValid(h.tag) || !(0, exports.validExchangeResource)(h.give) || !int(h.tier, 1, 4) || !['SELLER', 'BUYER'].includes(h.side) || !['TRADED', 'CANCELLED', 'EXPIRED'].includes(h.status) || !int(h.atMs) || seen.has(h.id) || (h.side === 'BUYER' && h.status !== 'TRADED'))
            return fail('STATE_INTEGRITY');
        seen.add(h.id);
        if (h.status === 'TRADED')
            recent++;
    }
    if (recent > e.completed)
        return fail('STATE_INTEGRITY');
}
function checkExchangeBoard(raw, tag) {
    const b = raw;
    if (!exact(b, ['tag', 'revision', 'offers']) || !tagValid(tag) || b.tag !== tag || !int(b.revision) || !Array.isArray(b.offers) || b.offers.length > exports.EXCHANGE_BOARD_LIMIT)
        return fail('BOARD_INTEGRITY');
    const ids = new Set();
    for (const o of b.offers) {
        if (!exact(o, [...offerKeys, 'ownerUid', 'ownerId']) || !checkOffer(stripOwner(o)) || o.tag !== tag || typeof o.ownerUid !== 'string' || o.ownerUid.length < 1 || o.ownerUid.length > 128 || !(0, exports.validExchangeId)(o.ownerId) || ids.has(o.id))
            return fail('BOARD_INTEGRITY');
        ids.add(o.id);
    }
    return b;
}
const memberMatches = (o, members) => members.some(m => m.id === o.ownerId && (0, allianceCharters_1.membershipEpoch)(m) === o.epoch);
const liveOffers = (b, members, now) => b.offers.filter(o => now < o.expiresAtMs && memberMatches(o, members));
exports.liveOffers = liveOffers;
function viewOffer(o, ownId, access, now) {
    const { epoch, ...offer } = stripOwner(o);
    return { ...offer, own: o.ownerId === ownId, amount: amount(o), fee: (0, exports.exchangeFee)(amount(o)), want: (0, exports.opposite)(o.give), reachable: reachable(access.region, o.region, o.tier), eligible: access.lots[o.tier - 1].eligible && reachable(access.region, o.region, o.tier) && o.ownerId !== ownId && now < o.expiresAtMs };
}
function reachable(a, b, tier) { if (a === null)
    return false; if (a === b)
    return true; return tier >= 3 && Math.abs(a % 4 - b % 4) + Math.abs(Math.floor(a / 4) - Math.floor(b / 4)) === 1; }
const MAX = 1_000_000_000_000;
function adjust(s, r, delta) { const n = s.resources[r] + delta; if (!int(n, 0, MAX))
    return fail(delta < 0 ? 'INSUFFICIENT_RESOURCES' : 'BALANCE_LIMIT'); s.resources[r] = n; }
function data(s) { return s.exchange ?? (s.exchange = (0, exports.emptyExchange)()); }
function checkAccess(s, tier) { const a = exchangeAccess(s); if (!a.lots[tier - 1]?.eligible)
    return fail('REQUIREMENTS'); return a; }
function history(s, o, side, status, now) {
    const e = data(s);
    e.history = [...e.history, { id: o.id, tag: o.tag, side, give: side === 'SELLER' ? o.give : (0, exports.opposite)(o.give), tier: o.tier, status, atMs: now }].slice(-exports.EXCHANGE_HISTORY_LIMIT);
}
function dayVolume(s, now) { const e = s.exchange; return e && e.day === dayAt(now) ? e.dayVolume : 0; }
function useVolume(s, o, now) { const a = exchangeAccess(s), e = data(s), next = dayVolume(s, now) + amount(o); if (next > a.dailyCap)
    return fail('DAILY_LIMIT'); e.day = dayAt(now); e.dayVolume = next; if (!int(e.completed + 1) || !int(e.volume + amount(o)))
    return fail('LIMIT'); e.completed++; e.volume += amount(o); }
function changedBoard(b, offers) { return checkExchangeBoard({ ...b, revision: b.revision + 1, offers }, b.tag); }
function postExchange(s, b, uid, member, members, id, give, tier, now) {
    const access = checkAccess(s, tier), e = data(s);
    if (e.open.length >= access.slots)
        return fail('SLOTS_FULL');
    const live = (0, exports.liveOffers)(b, members, now);
    if (live.length >= exports.EXCHANGE_BOARD_LIMIT)
        return fail('BOARD_FULL');
    if (!(0, exports.validExchangeId)(id) || e.open.some(o => o.id === id) || live.some(o => o.id === id))
        return fail('ID_CONFLICT');
    const lot = exports.EXCHANGE_LOTS[tier - 1], o = { id, tag: b.tag, give, tier, region: access.region, epoch: (0, allianceCharters_1.membershipEpoch)(member), createdAtMs: now, expiresAtMs: now + exports.EXCHANGE_TTL };
    adjust(s, give, -lot.amount - (0, exports.exchangeFee)(lot.amount));
    e.open.push(o);
    return changedBoard(b, [...live, { ...o, ownerUid: uid, ownerId: member.id }]);
}
function cancelExchange(s, b, o, uid, member, now) {
    const row = b.offers.find(x => x.id === o.id);
    if (row && (row.ownerUid !== uid || !same(stripOwner(row), o)))
        return fail('ESCROW_INTEGRITY');
    if (!row && now < o.expiresAtMs && member && (0, allianceCharters_1.membershipEpoch)(member) === o.epoch)
        return fail('ESCROW_INTEGRITY');
    adjust(s, o.give, amount(o));
    const e = data(s);
    e.open = e.open.filter(x => x.id !== o.id);
    history(s, o, 'SELLER', now >= o.expiresAtMs ? 'EXPIRED' : 'CANCELLED', now);
    return row ? changedBoard(b, b.offers.filter(x => x.id !== o.id)) : b;
}
function acceptExchange(buyer, seller, b, o, buyerId, now) {
    if (o.ownerId === buyerId)
        return fail('SELF_TRADE');
    if (now >= o.expiresAtMs)
        return fail('EXPIRED');
    const a = checkAccess(buyer, o.tier), z = checkAccess(seller, o.tier);
    if (z.region !== o.region || !reachable(a.region, o.region, o.tier))
        return fail('REGION_UNREACHABLE');
    const escrow = seller.exchange?.open.find(x => x.id === o.id);
    if (!escrow || !same(escrow, stripOwner(o)))
        return fail('ESCROW_INTEGRITY');
    const n = amount(o), want = (0, exports.opposite)(o.give);
    // Validate all limits before commit; callers work on cloned states.
    useVolume(buyer, o, now);
    useVolume(seller, o, now);
    adjust(buyer, want, -n - (0, exports.exchangeFee)(n));
    adjust(buyer, o.give, n);
    adjust(seller, want, n);
    seller.exchange.open = seller.exchange.open.filter(x => x.id !== o.id);
    history(seller, o, 'SELLER', 'TRADED', now);
    history(buyer, o, 'BUYER', 'TRADED', now);
    return changedBoard(b, b.offers.filter(x => x.id !== o.id));
}
const exchangeCommand = (a) => ['POST_EXCHANGE', 'ACCEPT_EXCHANGE', 'ACCEPT_TREATY_EXCHANGE', 'CANCEL_EXCHANGE'].includes(a.type);
exports.exchangeCommand = exchangeCommand;

},
"./palaceCampaign":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PALACE_PRIZES = exports.PALACE_TRIAL_POINTS = exports.PALACE_LOGISTICS_POINTS = exports.PALACE_FRONTIER_POINTS = exports.CAMPAIGN_BASIS = void 0;
exports.palaceScoreParts = palaceScoreParts;
exports.palaceScore = palaceScore;
exports.checkPalaceParts = checkPalaceParts;
exports.campaignProgress = campaignProgress;
exports.prizeView = prizeView;
exports.palacePrize = palacePrize;
const realm_1 = require("./realm");
exports.CAMPAIGN_BASIS = 'CAMPAIGN_V2';
exports.PALACE_FRONTIER_POINTS = [0, 120, 360, 720], exports.PALACE_LOGISTICS_POINTS = [0, 80, 200, 360, 600], exports.PALACE_TRIAL_POINTS = 100;
function palaceScoreParts(s, realmPoints = (0, realm_1.contribution)(s)) {
    return { development: realmPoints, frontier: Object.values(s.frontier?.regions ?? {}).reduce((n, r) => n + exports.PALACE_FRONTIER_POINTS[r.earned.length], 0), logistics: Object.values(s.logistics ?? {}).reduce((n, r) => n + exports.PALACE_LOGISTICS_POINTS[r.level], 0), trials: Object.keys(s.trials?.earned ?? {}).length * exports.PALACE_TRIAL_POINTS };
}
function palaceScore(s, realmPoints) { return Object.values(palaceScoreParts(s, realmPoints)).reduce((a, b) => a + b, 0); }
const SCORE_KEYS = ['development', 'frontier', 'logistics', 'trials'];
function checkPalaceParts(raw, expected) {
    const p = raw;
    if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).length !== SCORE_KEYS.length || SCORE_KEYS.some(k => !Number.isSafeInteger(p[k]) || p[k] < 0) || !Number.isSafeInteger(SCORE_KEYS.reduce((n, k) => n + p[k], 0)) || expected !== undefined && SCORE_KEYS.reduce((n, k) => n + p[k], 0) !== expected)
        throw Error('PALACE_INVALID_MEMBER');
    return p;
}
function campaignProgress(baseline, current, future, recorded, baselineTotal) {
    checkPalaceParts(baseline, baselineTotal);
    checkPalaceParts(current);
    checkPalaceParts(future);
    const sources = SCORE_KEYS.map(key => {
        if (current[key] < baseline[key] || future[key] < current[key])
            throw Error('PALACE_INVALID_FORECAST');
        return { key, baseline: baseline[key], earned: current[key] - baseline[key], pending: future[key] - current[key], projected: future[key] - baseline[key] };
    });
    const earned = sources.reduce((n, x) => n + x.earned, 0), projected = sources.reduce((n, x) => n + x.projected, 0);
    if (!Number.isSafeInteger(recorded) || recorded < 0 || recorded > earned)
        throw Error('PALACE_INVALID_MEMBER');
    return { sources, earned, recorded, pending: projected - earned, projected };
}
exports.PALACE_PRIZES = [
    { tier: 1, minimum: 30, team: false, reward: { resources: { wheat: 1000, iron: 1000, gold: 500 }, items: { SPEED_BUILD_15M: 1 } } },
    { tier: 2, minimum: 250, team: false, reward: { resources: { wheat: 3500, iron: 3500, gold: 1750 }, items: { SPEED_RESEARCH_15M: 2 } } },
    { tier: 3, minimum: 800, team: false, reward: { resources: { wheat: 9000, iron: 9000, gold: 4500 }, items: { FORGE_MATERIAL: 3 } } },
    { tier: 4, minimum: 30, team: true, reward: { resources: { wheat: 5000, iron: 5000, gold: 2500 }, items: { DEVELOPMENT_MEDAL: 2 } } }
];
function prizeView(s, context) {
    const bits = s.palacePrizes?.[String(context.weekId)] ?? 0;
    return { ...context, prizes: exports.PALACE_PRIZES.map(p => ({ ...p, eligible: context.points >= p.minimum && (!p.team || context.winner), claimed: !!(bits & (1 << (p.tier - 1))) })) };
}
function palacePrize(s, weekId, tier, context) {
    if (s.sharedRealmPoints === undefined || !context || context.weekId !== weekId)
        throw Error('PALACE_SHARED_ONLY');
    const p = prizeView(s, context).prizes.find(p => p.tier === tier);
    if (!p?.eligible)
        throw Error('PALACE_PRIZE_LOCKED');
    if (p.claimed)
        throw Error('PALACE_PRIZE_CLAIMED');
    const claims = s.palacePrizes ?? (s.palacePrizes = {}), key = String(weekId);
    if (!Object.hasOwn(claims, key) && Object.keys(claims).length >= 5200)
        throw Error('PALACE_PRIZE_LIMIT');
    claims[key] = (claims[key] ?? 0) | (1 << (tier - 1));
    return p.reward;
}

},
"./palace":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PALACE_PARTICIPANT_LIMIT = exports.PALACE_RANKING_LIMIT = exports.PALACE_HISTORY_LIMIT = exports.emptyPalace = exports.PALACE_REQUIRED_LEVEL = void 0;
exports.rankTeams = rankTeams;
exports.palaceEndOf = palaceEndOf;
exports.advancePalace = advancePalace;
exports.updatePalace = updatePalace;
exports.palaceTeamRace = palaceTeamRace;
exports.palaceView = palaceView;
exports.palaceArchive = palaceArchive;
exports.checkPalaceArchive = checkPalaceArchive;
exports.checkPalaceWinner = checkPalaceWinner;
const realm_1 = require("./realm");
const palaceCampaign_1 = require("./palaceCampaign");
/** Server-owned weekly stewardship contest. No client scores or paid entries. */
exports.PALACE_REQUIRED_LEVEL = 10;
const WEEK = 604800000;
const validTag = (x) => typeof x === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(x);
function rankTeams(roster, projection) {
    const scores = projection ? new Map(projection.map(p => [p.id, p.points])) : null;
    const groups = new Map();
    for (const m of roster) {
        const members = groups.get(m.tag) ?? [];
        members.push({ id: m.id, points: scores?.get(m.id) ?? m.points });
        groups.set(m.tag, members);
    }
    const entries = [...groups].map(([tag, members]) => { const positive = rank(members), best = positive.slice(0, 5), points = best.reduce((n, m) => n + m.points, 0); if (!valid(points))
        fail('PALACE_INVALID_SCORE'); return { row: { tag, points, contributors: positive.length, counted: best.length }, ids: best.map(m => m.id) }; }).filter(x => x.row.contributors >= 2).sort((a, b) => b.row.points - a.row.points || (a.row.tag < b.row.tag ? -1 : a.row.tag > b.row.tag ? 1 : 0));
    return { teams: groups.size, eligible: entries.length, ranking: entries.slice(0, 20).map(x => x.row), leader: entries[0]?.row ?? null, winningIds: entries[0]?.ids ?? [] };
}
function publicTeams(result) { const { winningIds, ...view } = result; return view; }
const emptyPalace = () => ({ round: null, history: [] });
exports.emptyPalace = emptyPalace;
exports.PALACE_HISTORY_LIMIT = 8, exports.PALACE_RANKING_LIMIT = 20;
// Bounded single-document emulator implementation; production must shard/index registrations.
exports.PALACE_PARTICIPANT_LIMIT = 500;
function valid(n) { return Number.isSafeInteger(n) && n >= 0; }
function fail(reason) { throw new Error(reason); }
// The same UTC week anchor as palaceWindow. End is Saturday 19:00 UTC.
function palaceEndOf(weekId) { return weekId * WEEK - 259200000 + 5 * 86400000 + 19 * 3600000; }
function validLeader(x) {
    if (!x || typeof x !== 'object')
        return false;
    const row = x;
    return typeof row.id === 'string' && /^[a-f0-9]{64}$/.test(row.id) && valid(row.points);
}
function rank(scores) { return scores.filter(x => x.points > 0).sort((a, b) => b.points - a.points); }
function assertActiveRound(r) {
    if (!valid(r.weekId) || !valid(r.participants) || !Array.isArray(r.ranking) || r.ranking.length > exports.PALACE_RANKING_LIMIT || r.ranking.length > r.participants || r.ranking.some((x, i) => !validLeader(x) || x.points === 0 || (i > 0 && r.ranking[i - 1].points < x.points)) || new Set(r.ranking.map(x => x.id)).size !== r.ranking.length)
        fail('PALACE_STATE_INCONSISTENT');
    if (r.basis !== undefined && r.basis !== palaceCampaign_1.CAMPAIGN_BASIS)
        fail('PALACE_STATE_INCONSISTENT');
    if (r.basis === palaceCampaign_1.CAMPAIGN_BASIS) {
        if (!Array.isArray(r.teamRoster) || !Array.isArray(r.projections) || r.teamRoster.length > r.participants)
            fail('PALACE_STATE_INCONSISTENT');
        const scores = new Map(r.projections.map(x => [x.id, x.points]));
        if (r.teamRoster.some(x => !validLeader(x) || !validTag(x.tag) || (scores.get(x.id) ?? -1) < x.points) || new Set(r.teamRoster.map(x => x.id)).size !== r.teamRoster.length)
            fail('PALACE_STATE_INCONSISTENT');
    }
    else if (r.teamRoster !== undefined)
        fail('PALACE_STATE_INCONSISTENT');
    const first = r.ranking[0];
    if (first ? (!validLeader(r.leader) || r.leader.id !== first.id || r.leader.points !== first.points) : r.leader !== null)
        fail('PALACE_STATE_INCONSISTENT');
    if (r.projections !== undefined) {
        if (!Array.isArray(r.projections) || r.participants > exports.PALACE_PARTICIPANT_LIMIT || r.projections.length !== r.participants || r.projections.some(x => !validLeader(x)))
            fail('PALACE_STATE_INCONSISTENT');
        const scores = new Map(r.projections.map(x => [x.id, x.points]));
        if (scores.size !== r.participants || r.ranking.some(x => (scores.get(x.id) ?? -1) < x.points))
            fail('PALACE_STATE_INCONSISTENT');
    }
}
function advancePalace(old, now) {
    if (!valid(now))
        fail('PALACE_INVALID_TIME');
    const r = old.round;
    if (!r)
        return old;
    assertActiveRound(r);
    if (now < palaceEndOf(r.weekId))
        return old;
    const { projections, teamRoster, ...round } = r;
    const ranking = projections ? rank(projections).slice(0, exports.PALACE_RANKING_LIMIT) : round.ranking;
    return { round: null, history: [{ ...round, ranking, leader: ranking[0] ?? null, closedAtMs: palaceEndOf(r.weekId), scoring: projections ? 'CUTOFF' : 'LEGACY', ...(projections ? { finalScores: projections } : {}), ...(teamRoster ? { teamResult: rankTeams(teamRoster, projections) } : {}) }, ...old.history].slice(0, exports.PALACE_HISTORY_LIMIT) };
}
function updatePalace(old, member, action, weekId, id, personalPoints, realmLevel, now, forecastPoints, campaign) {
    if (forecastPoints !== undefined && (!valid(forecastPoints) || forecastPoints < personalPoints))
        fail('PALACE_INVALID_FORECAST');
    if (!valid(personalPoints) || !valid(weekId) || !/^[a-f0-9]{64}$/.test(id))
        fail('PALACE_INVALID_DATA');
    const window = (0, realm_1.palaceWindow)(now, realmLevel);
    if (weekId !== window.weekId)
        fail('PALACE_WEEK_CHANGED');
    if (window.phase !== 'OPEN')
        fail('PALACE_NOT_OPEN');
    const base = advancePalace(old, now);
    const r = base.round ?? { weekId, participants: 0, leader: null, ranking: [], ...(forecastPoints !== undefined ? { projections: [] } : {}), ...(campaign ? { basis: palaceCampaign_1.CAMPAIGN_BASIS, teamRoster: [] } : {}) };
    if (r.weekId !== weekId)
        fail('PALACE_WEEK_CHANGED');
    const existing = member?.weekId === weekId ? member : undefined;
    if (existing?.baselineParts !== undefined) {
        if (existing.basis !== palaceCampaign_1.CAMPAIGN_BASIS)
            fail('PALACE_INVALID_MEMBER');
        (0, palaceCampaign_1.checkPalaceParts)(existing.baselineParts, existing.baseline);
    }
    if (action === 'JOIN') {
        if (existing)
            return { ledger: base, member: existing, changed: base !== old, memberChanged: false };
        if (r.basis === palaceCampaign_1.CAMPAIGN_BASIS && (!campaign || (campaign.tag !== null && !validTag(campaign.tag)) || forecastPoints === undefined))
            fail('PALACE_INVALID_TEAM');
        if (campaign?.baselineParts !== undefined)
            (0, palaceCampaign_1.checkPalaceParts)(campaign.baselineParts, personalPoints);
        const participants = r.participants + 1;
        if (!valid(participants) || (r.projections && participants > exports.PALACE_PARTICIPANT_LIMIT))
            fail('PALACE_LIMIT');
        if (r.projections && (forecastPoints === undefined || r.projections.length !== r.participants || r.projections.some(x => x.id === id)))
            fail('PALACE_STATE_INCONSISTENT');
        const nextRound = { ...r, participants, ...(r.teamRoster && campaign?.tag ? { teamRoster: [...r.teamRoster, { id, tag: campaign.tag, points: 0 }] } : {}), ...(r.projections ? { projections: [...r.projections, { id, points: forecastPoints - personalPoints }] } : {}) };
        return { ledger: { ...base, round: nextRound }, member: { weekId, baseline: personalPoints, points: 0, ...(r.basis === palaceCampaign_1.CAMPAIGN_BASIS ? { basis: palaceCampaign_1.CAMPAIGN_BASIS, teamTag: campaign.tag, ...(campaign.baselineParts ? { baselineParts: { ...campaign.baselineParts } } : {}) } : {}) }, changed: true, memberChanged: true };
    }
    if (action !== 'RECORD')
        fail('PALACE_INVALID_ACTION');
    if (!existing)
        fail('PALACE_JOIN_REQUIRED');
    if (!valid(existing.baseline) || !valid(existing.points) || personalPoints < existing.baseline || existing.points > personalPoints - existing.baseline)
        fail('PALACE_INVALID_MEMBER');
    if (r.basis === palaceCampaign_1.CAMPAIGN_BASIS) {
        const row = r.teamRoster.find(x => x.id === id);
        if (existing.basis !== palaceCampaign_1.CAMPAIGN_BASIS || existing.teamTag === undefined || (existing.teamTag !== null && !validTag(existing.teamTag)) || (row?.tag ?? null) !== existing.teamTag || (row && row.points !== existing.points))
            fail('PALACE_INVALID_MEMBER');
    }
    const points = personalPoints - existing.baseline;
    const teamChanged = !!r.teamRoster?.some(x => x.id === id && x.points !== points);
    const teamRoster = teamChanged ? r.teamRoster.map(x => x.id === id ? { ...x, points } : x) : r.teamRoster;
    let projectionChanged = false;
    let projections = r.projections;
    if (projections) {
        if (forecastPoints === undefined || projections.length !== r.participants || !projections.some(x => x.id === id))
            fail('PALACE_STATE_INCONSISTENT');
        const projected = forecastPoints - existing.baseline;
        projectionChanged = projections.some(x => x.id === id && x.points !== projected);
        if (projectionChanged)
            projections = projections.map(x => x.id === id ? { id, points: projected } : x);
    }
    if (points === existing.points)
        return { ledger: projectionChanged ? { ...base, round: { ...r, projections } } : base, member: existing, changed: base !== old || projectionChanged, memberChanged: false };
    // Stable sort: first to record an equal score keeps precedence. Keep only the top 20.
    const ranking = [...r.ranking.filter(x => x.id !== id), { id, points }].sort((a, b) => b.points - a.points).slice(0, exports.PALACE_RANKING_LIMIT);
    const rankingChanged = ranking.length !== r.ranking.length || ranking.some((x, i) => x.id !== r.ranking[i]?.id || x.points !== r.ranking[i]?.points);
    const leader = ranking[0] ?? null;
    return { ledger: rankingChanged || projectionChanged || teamChanged ? { ...base, round: { ...r, ranking, leader, ...(teamRoster ? { teamRoster } : {}), ...(projections ? { projections } : {}) } } : base, member: { ...existing, points }, changed: base !== old || rankingChanged || projectionChanged || teamChanged, memberChanged: true };
}
// Team's own race planning only: no private opponent membership or per-player points.
function palaceTeamRace(r, member, id) {
    if (!r?.teamRoster || !r.projections || !member?.teamTag || member.weekId !== r.weekId)
        return null;
    assertActiveRound(r);
    const team = r.teamRoster.filter(x => x.tag === member.teamTag), projected = new Map(r.projections.map(x => [x.id, x.points]));
    if (!team.some(x => x.id === id))
        fail('PALACE_INVALID_MEMBER');
    const best = rank(team.map(x => ({ id: x.id, points: projected.get(x.id) }))), counted = best.slice(0, 5), points = counted.reduce((n, m) => n + m.points, 0);
    const result = rankTeams(r.teamRoster, r.projections), leader = result.leader, position = result.ranking.findIndex(x => x.tag === member.teamTag);
    return { tag: member.teamTag, registered: team.length, contributors: best.length, requiredContributors: 2, counted: counted.length, cap: 5,
        projectedPoints: points, ownCounted: counted.some(x => x.id === id), qualified: best.length >= 2, projectedRank: position < 0 ? null : position + 1,
        leader: leader ? { tag: leader.tag, points: leader.points } : null, gapToLead: leader?.tag === member.teamTag ? 0 : leader ? Math.max(0, leader.points - points + 1) : 0 };
}
function palaceView(old, member, personalPoints, realmLevel, now, id) {
    const ledger = advancePalace(old, now), window = (0, realm_1.palaceWindow)(now, realmLevel);
    const r = ledger.round?.weekId === window.weekId ? ledger.round : null;
    const mine = member?.weekId === window.weekId ? member : undefined;
    const last = ledger.history[0] ?? null;
    const currentResult = ledger.history.find(x => x.weekId === window.weekId);
    const projected = r?.projections?.find(x => x.id === id);
    // Closed score must include cutoff completions even when the member never returned.
    const finalRank = currentResult?.finalScores?.find(x => x.id === id) ?? currentResult?.ranking.find(x => x.id === id);
    const finalRankIndex = currentResult ? rank(currentResult.finalScores ?? currentResult.ranking).findIndex(x => x.id === id) : -1;
    const liveRankIndex = r?.ranking.findIndex(x => x.id === id) ?? -1;
    const lastPersonal = last?.finalScores?.find(x => x.id === id) ?? last?.ranking.find(x => x.id === id);
    // A term expires at the end of the next weekly contest, even if it has no entrants.
    const liveTeams = r?.teamRoster ? rankTeams(r.teamRoster) : null;
    const forecastTeams = r?.teamRoster ? rankTeams(r.teamRoster, r.projections) : null;
    const teams = liveTeams ?? currentResult?.teamResult ?? null;
    const teamCrown = last?.teamResult?.leader && now < last.closedAtMs + WEEK ? { ...last.teamResult.leader, untilMs: last.closedAtMs + WEEK } : null;
    const crown = last?.leader && now < last.closedAtMs + WEEK ? { ...last.leader, untilMs: last.closedAtMs + WEEK } : null;
    return { ...window, mode: 'SHARED_EMULATOR', contest: 'STEWARDSHIP', participants: r?.participants ?? (last?.weekId === window.weekId ? last.participants : 0), leader: r?.leader ?? (last?.weekId === window.weekId ? last.leader : null), ranking: r?.ranking ?? (last?.weekId === window.weekId ? last.ranking : []), joined: !!mine, personalPoints: finalRank?.points ?? mine?.points ?? 0, personalRank: currentResult ? (finalRankIndex >= 0 ? finalRankIndex + 1 : null) : (liveRankIndex >= 0 ? liveRankIndex + 1 : null), lastPersonalResult: last && lastPersonal ? { weekId: last.weekId, points: lastPersonal.points } : null, scoring: r?.projections || currentResult?.scoring === 'CUTOFF' ? 'CUTOFF' : 'LEGACY', rankingProvisional: window.phase === 'OPEN', projectedPersonalPoints: projected?.points ?? null, unrecordedPoints: window.phase === 'OPEN' && mine ? Math.max(0, personalPoints - mine.baseline - mine.points) : 0, crown, isRuler: crown?.id === id, basis: r?.basis ?? currentResult?.basis ?? 'LEGACY', nextBasis: palaceCampaign_1.CAMPAIGN_BASIS, teamTag: mine?.teamTag ?? null, teams: teams ? publicTeams(teams) : null, projectedTeams: forecastTeams ? publicTeams(forecastTeams) : null, teamCrown, history: ledger.history.map(({ finalScores, teamResult, ...result }) => ({ ...result, ...(teamResult ? { teamResult: publicTeams(teamResult) } : {}) })) };
}
function palaceArchive(result) {
    if (result.basis !== palaceCampaign_1.CAMPAIGN_BASIS)
        return null;
    if (!result.finalScores || !result.teamResult)
        fail('PALACE_ARCHIVE_INVALID');
    return checkPalaceArchive({ weekId: result.weekId, closedAtMs: result.closedAtMs, scores: result.finalScores, winningIds: result.teamResult.winningIds, winningTag: result.teamResult.leader?.tag ?? null, winningPoints: result.teamResult.leader?.points ?? 0 }, result.weekId);
}
function checkPalaceArchive(raw, weekId) {
    const a = raw;
    if (!a || a.weekId !== weekId || !valid(weekId) || a.closedAtMs !== palaceEndOf(weekId) || !Array.isArray(a.scores) || a.scores.length > exports.PALACE_PARTICIPANT_LIMIT || a.scores.some(x => !validLeader(x)) || new Set(a.scores.map(x => x.id)).size !== a.scores.length || !Array.isArray(a.winningIds) || a.winningIds.length > 5 || a.winningIds.length === 1 || new Set(a.winningIds).size !== a.winningIds.length || a.winningIds.some(id => !a.scores.some(x => x.id === id && x.points > 0)))
        fail('PALACE_ARCHIVE_INVALID');
    if (a.winningTag !== undefined || a.winningPoints !== undefined) {
        const points = a.winningIds.reduce((n, id) => n + a.scores.find(x => x.id === id).points, 0);
        if (a.winningPoints !== points || !valid(points) || (a.winningIds.length ? !validTag(a.winningTag) : a.winningTag !== null))
            fail('PALACE_ARCHIVE_INVALID');
    }
    return a;
}
// A finalized campaign is the sole source of the royal term. Validate the winning
// alliance summary against the frozen individual cutoff scores before granting authority.
function checkPalaceWinner(r) {
    if (!r.teamResult)
        return null;
    const t = r.teamResult, a = palaceArchive(r);
    if (!a || !Array.isArray(t.ranking) || t.ranking.length > exports.PALACE_RANKING_LIMIT || !valid(t.teams) || t.teams > r.participants || !valid(t.eligible) || t.eligible > t.teams || t.eligible > Math.floor(r.participants / 2) || a.scores.length !== r.participants || t.ranking.length !== Math.min(t.eligible, exports.PALACE_RANKING_LIMIT) || new Set(t.ranking.map(x => x.tag)).size !== t.ranking.length)
        fail('PALACE_ARCHIVE_INVALID');
    for (const [i, row] of t.ranking.entries()) {
        if (!validTag(row.tag) || !valid(row.points) || row.points === 0 || !valid(row.contributors) || row.contributors < 2 || row.contributors > r.participants || row.counted !== Math.min(5, row.contributors) || i > 0 && (t.ranking[i - 1].points < row.points || t.ranking[i - 1].points === row.points && t.ranking[i - 1].tag >= row.tag))
            fail('PALACE_ARCHIVE_INVALID');
    }
    const head = t.ranking[0];
    if (!head) {
        if (t.leader !== null || a.winningIds.length)
            fail('PALACE_ARCHIVE_INVALID');
        return null;
    }
    if (!t.leader || t.leader.tag !== head.tag || t.leader.points !== head.points || t.leader.contributors !== head.contributors || t.leader.counted !== head.counted || a.winningIds.length !== head.counted || a.scores.length !== r.participants || a.winningIds.reduce((n, id) => n + a.scores.find(x => x.id === id).points, 0) !== head.points)
        fail('PALACE_ARCHIVE_INVALID');
    return head.tag;
}

},
"./palaceSiege":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SIEGE_AWARDS = exports.SIEGE_REWARD_BASIS = exports.SIEGE_RULES = exports.SIEGE_POINT = void 0;
exports.siegeTimeline = siegeTimeline;
exports.siegeResult = siegeResult;
exports.siegeAttendance = siegeAttendance;
exports.readSiege = readSiege;
exports.siegeQuote = siegeQuote;
exports.siegeEntry = siegeEntry;
exports.joinSiege = joinSiege;
exports.matchesSiegeEntry = matchesSiegeEntry;
exports.siegeSpeedups = siegeSpeedups;
exports.boostSiege = boostSiege;
exports.recallSiege = recallSiege;
exports.siegeMotion = siegeMotion;
exports.releaseSiege = releaseSiege;
exports.checkSiegeDuty = checkSiegeDuty;
exports.siegePersonalReport = siegePersonalReport;
exports.claimSiegePrize = claimSiegePrize;
const palace_1 = require("./palace");
const realm_1 = require("./realm");
const formations_1 = require("./formations");
const warProperties_1 = require("./warProperties");
const cityMarch_1 = require("./cityMarch");
const alliance_1 = require("./alliance");
const kingdoms_1 = require("./kingdoms");
const world_1 = require("./world");
const marchBoosts_1 = require("./marchBoosts");
const palaceRecovery_1 = require("./palaceRecovery");
exports.SIEGE_POINT = { x: 500, y: 500 };
exports.SIEGE_RULES = { castle: 10, minUnits: 100, minMembers: 2, teamLimit: 5, roundLimit: 100, recovery: palaceRecovery_1.PALACE_RECOVERY_RULES };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x) && Number(x) >= min && Number(x) <= max;
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => obj(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const idOk = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(x) && !/^__.*__$/.test(x);
const count = (u) => Object.values(u).reduce((a, b) => a + b, 0);
const fail = () => { throw Error('PALACE_SIEGE_INTEGRITY'); };
const tagOrder = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const timeKeys = ['startedAtMs', 'arrivesAtMs', 'returnAtMs'];
const boostKeys = (e) => ['recoveryBasis', 'recallAtMs', 'baseTravelMs', 'outboundBoosts', 'returnBoosts'].filter(k => Object.hasOwn(e, k));
function siegeTimeline(d) {
    const end = (0, palace_1.palaceEndOf)(d.weekId), base = d.baseTravelMs ?? d.arrivesAtMs - d.startedAtMs;
    if (!int(base, 1, 14400000) || d.baseTravelMs !== undefined && (!int(d.baseTravelMs, 1, 14400000) || !d.outboundBoosts && !d.returnBoosts) || d.baseTravelMs === undefined && (d.outboundBoosts !== undefined || d.returnBoosts !== undefined))
        return fail();
    const outbound = (0, marchBoosts_1.travelTimeline)(d.startedAtMs, d.startedAtMs + base, d.outboundBoosts, 'OUTBOUND');
    if (d.recallAtMs !== undefined && (!int(d.recallAtMs, d.startedAtMs, end - 1) || outbound.anchor > d.recallAtMs))
        return fail();
    const workEnd = d.recallAtMs ?? end, turnPpm = d.recallAtMs === undefined ? 1000000 : outbound.at(workEnd);
    // Recall keeps the original route and turn fraction; the return uses the normal
    // rate for the actual traveled fraction, with a minimum one-second reservation.
    const baseReturn = workEnd + (d.recallAtMs === undefined ? base : Math.max(1000, Math.ceil(base * turnPpm / 1000000)));
    const returning = (0, marchBoosts_1.travelTimeline)(workEnd, baseReturn, d.returnBoosts, 'RETURN');
    if (outbound.end !== d.arrivesAtMs || returning.end !== d.returnAtMs || outbound.end >= end)
        return fail();
    return { base, outbound, returning, workEnd, baseReturn, turnPpm };
}
function recoveryBasisForRound(r) { return Object.values(r.entries).some(e => e.recoveryBasis === undefined) ? undefined : palaceRecovery_1.PALACE_RECOVERY_BASIS; }
function validTimeline(e, week) { try {
    siegeTimeline({ ...e, weekId: week });
    return true;
}
catch {
    return false;
} }
function validEntry(e, week) {
    const end = (0, palace_1.palaceEndOf)(week);
    return exact(e, ['id', 'tag', 'slot', 'hero', 'attack', 'defense', 'speed', 'count', ...timeKeys, ...boostKeys(e ?? {}), ...(e?.manifest !== undefined ? ['manifest'] : [])]) && idOk(e.id) && (0, alliance_1.validTag)(e.tag) && int(e.slot, 1, 3) && int(e.hero, 1, 10) && int(e.attack, 1, 1e12) && int(e.defense, 1, 1e12) && int(e.speed, 1, 1000) && int(e.count, exports.SIEGE_RULES.minUnits, 300000) && int(e.startedAtMs, end - 14400000, end - 1) && int(e.arrivesAtMs, e.startedAtMs + 1, end - 1) && validTimeline(e, week) && (!Object.hasOwn(e, 'recoveryBasis') || e.recoveryBasis === palaceRecovery_1.PALACE_RECOVERY_BASIS) && (e.manifest === undefined || obj(e.manifest) && Object.keys(e.manifest).length <= 30 && Object.entries(e.manifest).every(([k, n]) => /^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) && int(n, 1, 10000)) && count(e.manifest) === e.count);
}
function siegeResult(r, now) {
    const end = (0, palace_1.palaceEndOf)(r.weekId), cut = Math.min(now, end), entries = Object.values(r.entries), rows = new Map();
    for (const e of entries) {
        if (!rows.has(e.tag))
            rows.set(e.tag, { tag: e.tag, joined: 0, arrived: 0, attack: 0, defense: 0, controlMs: 0 });
        rows.get(e.tag).joined++;
    }
    // One deterministic event per arrival or departure. Simultaneous events
    // are applied as a group before comparing fictional team scores.
    const events = entries.flatMap(e => e.recallAtMs !== undefined && e.recallAtMs <= e.arrivesAtMs ? [] : [
        { at: e.arrivesAtMs, e, delta: 1 }, ...(e.recallAtMs !== undefined ? [{ at: e.recallAtMs, e, delta: -1 }] : [])
    ]).filter(v => v.at <= cut).sort((a, b) => a.at - b.at);
    const changes = [];
    let holder = null, previous = cut;
    for (let i = 0; i < events.length;) {
        const at = events[i].at;
        if (holder)
            rows.get(holder).controlMs += at - previous;
        const arriving = new Set(), departing = new Set();
        do {
            const { e, delta } = events[i++], row = rows.get(e.tag);
            (delta === 1 ? arriving : departing).add(row.tag);
            row.arrived += delta;
            row.attack += delta * e.attack;
            row.defense += delta * e.defense;
        } while (i < events.length && events[i].at === at);
        const prior = holder, opposingDefense = prior ? rows.get(prior).defense : 0;
        if (holder && rows.get(holder).arrived < exports.SIEGE_RULES.minMembers)
            holder = null;
        const reconsider = !holder || !!prior && departing.has(prior);
        const challengers = [...rows.values()].filter(row => row.arrived >= exports.SIEGE_RULES.minMembers && row.tag !== holder && (reconsider || arriving.has(row.tag))).sort((a, b) => b.attack - a.attack || tagOrder(a.tag, b.tag));
        if (challengers.length && (!holder || challengers[0].attack > opposingDefense))
            holder = challengers[0].tag;
        if (holder !== prior)
            changes.push({ atMs: at, from: prior, to: holder, attack: holder ? rows.get(holder).attack : 0, opposingDefense });
        previous = at;
    }
    if (holder)
        rows.get(holder).controlMs += cut - previous;
    const ranking = [...rows.values()].sort((a, b) => (entries.some(e => e.recallAtMs !== undefined) ? Number(b.arrived >= exports.SIEGE_RULES.minMembers) - Number(a.arrived >= exports.SIEGE_RULES.minMembers) : 0) || b.controlMs - a.controlMs || Number(b.tag === holder) - Number(a.tag === holder) || tagOrder(a.tag, b.tag));
    const competitive = ranking.filter(r => r.arrived >= exports.SIEGE_RULES.minMembers).length >= 2;
    return { holder, winner: now >= end && competitive ? ranking.find(r => r.arrived >= exports.SIEGE_RULES.minMembers)?.tag ?? null : null, competitive, ranking, changes };
}
// Aggregate attendance never exposes player IDs, unit manifests or route times.
function siegeAttendance(r, now) {
    const cut = Math.min(now, (0, palace_1.palaceEndOf)(r.weekId)), teams = new Map();
    for (const e of Object.values(r.entries)) {
        if (!teams.has(e.tag))
            teams.set(e.tag, { tag: e.tag, registered: 0, atSite: 0, enRoute: 0, withdrawn: 0 });
        const row = teams.get(e.tag);
        row.registered++;
        if (e.recallAtMs !== undefined && e.recallAtMs <= cut)
            row.withdrawn++;
        else if (e.arrivesAtMs <= cut)
            row.atSite++;
        else
            row.enRoute++;
    }
    return [...teams.values()].sort((a, b) => tagOrder(a.tag, b.tag)).map(r => ({ ...r, qualified: r.atSite >= exports.SIEGE_RULES.minMembers, slotsLeft: exports.SIEGE_RULES.teamLimit - r.registered }));
}
function readSiege(raw, week) {
    if (raw === undefined)
        return { weekId: week, revision: 0, entries: {} };
    const r = raw;
    if (!exact(r, ['weekId', 'revision', 'entries', ...(r?.result !== undefined ? ['result'] : [])]) || r.weekId !== week || !int(week) || !obj(r.entries) || !int(r.revision, 0, exports.SIEGE_RULES.roundLimit) || Object.keys(r.entries).length !== r.revision)
        return fail();
    const teams = new Map(), ids = new Set();
    for (const [id, e] of Object.entries(r.entries)) {
        if (!(0, alliance_1.validId)(id) || !validEntry(e, week) || e.recoveryBasis !== undefined && e.manifest === undefined || ids.has(e.id))
            return fail();
        ids.add(e.id);
        const n = (teams.get(e.tag) ?? 0) + 1;
        if (n > exports.SIEGE_RULES.teamLimit)
            return fail();
        teams.set(e.tag, n);
    }
    const recoveryBasis = recoveryBasisForRound(r);
    if (Object.values(r.entries).some(e => e.recoveryBasis !== recoveryBasis))
        return fail();
    if (r.result !== undefined) {
        const canonical = siegeResult(r, (0, palace_1.palaceEndOf)(week));
        if (!exact(r.result, ['holder', 'winner', 'competitive', 'ranking', 'changes']) || r.result.holder !== canonical.holder || r.result.winner !== canonical.winner || r.result.competitive !== canonical.competitive || !Array.isArray(r.result.ranking) || r.result.ranking.length !== canonical.ranking.length || r.result.ranking.some((v, i) => !exact(v, Object.keys(canonical.ranking[i])) || Object.entries(canonical.ranking[i]).some(([k, n]) => v[k] !== n)) || !Array.isArray(r.result.changes) || r.result.changes.length !== canonical.changes.length || r.result.changes.some((v, i) => !exact(v, Object.keys(canonical.changes[i])) || Object.entries(canonical.changes[i]).some(([k, n]) => v[k] !== n)))
            return fail();
    }
    return r;
}
function siegeQuote(s, r, tag, actor, slot, level, now) {
    const window = (0, realm_1.palaceWindow)(now, level), f = (0, formations_1.formationSummary)(s, slot), terms = (0, warProperties_1.corpsTerms)(s, slot, now), travelMs = s.home && terms.speed ? (0, cityMarch_1.marchDuration)(s.home, exports.SIEGE_POINT, terms.speed) : 0;
    const arrivesAtMs = now + travelMs, returnAtMs = window.endAtMs + travelMs, cost = { wheat: 100 + 2 * f.count, iron: 50 + Math.ceil(f.count / 2), gold: 30 }, blockers = [];
    if (window.phase !== 'OPEN' || r.result || r.weekId !== window.weekId)
        blockers.push('PALACE_SIEGE_NOT_OPEN');
    if (!s.home || !tag)
        blockers.push('PALACE_SIEGE_MEMBERSHIP_REQUIRED');
    if (s.buildings.CASTLE < exports.SIEGE_RULES.castle)
        blockers.push('PALACE_SIEGE_CASTLE_REQUIRED');
    if (s.palaceDuty || r.entries[actor])
        blockers.push('PALACE_SIEGE_ALREADY_JOINED');
    if (r.revision >= exports.SIEGE_RULES.roundLimit || Object.values(r.entries).filter(e => e.tag === tag).length >= exports.SIEGE_RULES.teamLimit)
        blockers.push('PALACE_SIEGE_CAPACITY');
    if (!f.ready || !f.hero || f.count < exports.SIEGE_RULES.minUnits)
        blockers.push('FORMATION_NOT_READY');
    if ((0, cityMarch_1.marchSlotBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (!travelMs || arrivesAtMs >= window.endAtMs)
        blockers.push('PALACE_SIEGE_TOO_LATE');
    if (s.resources.wheat < cost.wheat || s.resources.iron < cost.iron || s.resources.gold < cost.gold)
        blockers.push('INSUFFICIENT_RESOURCES');
    const recovery = (0, palaceRecovery_1.palaceRecoveryView)({ arrivesAtMs, returnAtMs, recoveryBasis: recoveryBasisForRound(r) }, Object.fromEntries(f.units.map(u => [u.key, u.count])), window.endAtMs, now);
    return { slot, hero: f.hero, count: f.count, units: f.units, recovery, attack: terms.attackScore, defense: terms.fieldDefenseScore, speed: terms.speed, travelMs, arrivesAtMs, returnAtMs, cost, eligible: !blockers.length, blockers };
}
function siegeEntry(d) { const { realm, weekId, endsAtMs, units, ...rest } = d; return { ...rest, count: count(units) }; }
function joinSiege(s, r, tag, actor, slot, level, id, now) {
    const q = siegeQuote(s, r, tag, actor, slot, level, now);
    if (!q.eligible)
        throw Error(q.blockers[0]);
    const units = structuredClone((0, formations_1.getFormation)(s, slot).units);
    for (const [k, n] of Object.entries(units))
        s.troops[k].available -= n;
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    const basis = recoveryBasisForRound(r);
    const d = { ...(basis ? { recoveryBasis: basis } : {}), id, realm: s.home.realm, weekId: r.weekId, tag, slot, hero: q.hero, units, attack: q.attack, defense: q.defense, speed: q.speed, startedAtMs: now, arrivesAtMs: q.arrivesAtMs, endsAtMs: (0, palace_1.palaceEndOf)(r.weekId), returnAtMs: q.returnAtMs };
    s.palaceDuty = d;
    const round = readSiege({ ...r, revision: r.revision + 1, entries: { ...r.entries, [actor]: { ...siegeEntry(d), manifest: structuredClone(units) } } }, r.weekId);
    return { round, duty: d, quote: q };
}
// The ledger mirrors the same travel trail. A boost never rewrites the
// occupied interval retrospectively and a return boost cannot change the winner.
function matchesSiegeEntry(entry, d) {
    if (!entry)
        return false;
    const expected = siegeEntry(d);
    return Object.entries(expected).every(([k, v]) => k === 'outboundBoosts' || k === 'returnBoosts' || entry[k] === v) &&
        entry.recoveryBasis === d.recoveryBasis && entry.recallAtMs === d.recallAtMs && entry.baseTravelMs === d.baseTravelMs && (0, marchBoosts_1.sameBoosts)(entry.outboundBoosts, d.outboundBoosts) && (0, marchBoosts_1.sameBoosts)(entry.returnBoosts, d.returnBoosts) &&
        (!entry.manifest || Object.keys(entry.manifest).length === Object.keys(d.units).length && Object.entries(d.units).every(([k, n]) => entry.manifest[k] === n));
}
function siegeSpeedups(s, now) {
    const d = s.palaceDuty;
    if (!d)
        return null;
    const t = siegeTimeline(d), phase = now < Math.min(d.arrivesAtMs, t.workEnd) ? 'OUTBOUND' : now >= t.workEnd && now < d.returnAtMs ? 'RETURN' : null;
    return phase ? { id: d.id, phase, options: phase === 'OUTBOUND' ? (0, marchBoosts_1.boostOptions)(s, d.startedAtMs, d.startedAtMs + t.base, d.outboundBoosts, phase, now) : (0, marchBoosts_1.boostOptions)(s, t.workEnd, t.baseReturn, d.returnBoosts, phase, now) } : null;
}
function boostSiege(s, round, actor, id, phase, item, now) {
    const d = s.palaceDuty;
    if (!d || d.id !== id || d.weekId !== round.weekId || !matchesSiegeEntry(round.entries[actor], d))
        throw Error('PALACE_SIEGE_DUTY_CHANGED');
    const t = siegeTimeline(d), actual = siegeSpeedups(s, now);
    if (!actual || actual.phase !== phase || phase === 'OUTBOUND' && round.result)
        throw Error('PALACE_SIEGE_TRAVEL_REQUIRED');
    const boost = phase === 'OUTBOUND' ? (0, marchBoosts_1.spendBoost)(s, d.startedAtMs, d.startedAtMs + t.base, d.outboundBoosts, phase, item, now) : (0, marchBoosts_1.spendBoost)(s, t.workEnd, t.baseReturn, d.returnBoosts, phase, item, now);
    d.baseTravelMs = t.base;
    if (phase === 'OUTBOUND') {
        d.outboundBoosts = boost.steps;
        d.arrivesAtMs = boost.endsAtMs;
    }
    else {
        d.returnBoosts = boost.steps;
        d.returnAtMs = boost.endsAtMs;
    }
    const updated = readSiege({ ...round, entries: { ...round.entries, [actor]: { ...round.entries[actor], ...siegeEntry(d) } } }, round.weekId);
    return { round: updated, duty: d, boost, recovery: (0, palaceRecovery_1.palaceRecoveryView)(d, d.units, d.endsAtMs, now) };
}
function recallSiege(s, round, actor, id, now) {
    const d = s.palaceDuty;
    if (!d || d.id !== id || d.weekId !== round.weekId || !matchesSiegeEntry(round.entries[actor], d))
        throw Error('PALACE_SIEGE_DUTY_CHANGED');
    if (d.recallAtMs !== undefined || round.result || now < d.startedAtMs || now >= d.endsAtMs)
        throw Error('PALACE_SIEGE_RECALL_UNAVAILABLE');
    const t = siegeTimeline(d), turnPpm = t.outbound.at(now), previousEndMs = d.returnAtMs;
    d.recallAtMs = now;
    d.returnAtMs = now + Math.max(1000, Math.ceil(t.base * turnPpm / 1000000));
    if (d.returnAtMs > previousEndMs)
        throw Error('PALACE_SIEGE_INTEGRITY');
    const updated = readSiege({ ...round, entries: { ...round.entries, [actor]: { ...round.entries[actor], ...siegeEntry(d) } } }, round.weekId);
    return { round: updated, duty: d, recovery: (0, palaceRecovery_1.palaceRecoveryView)(d, d.units, d.endsAtMs, now), recall: { atMs: now, turnPpm, previousEndMs, returnAtMs: d.returnAtMs } };
}
function siegeMotion(d) {
    const t = siegeTimeline(d);
    return { outboundAnchorMs: t.outbound.anchor, outboundProgressPpm: t.outbound.progress, returnAnchorMs: t.returning.anchor, returnProgressPpm: t.returning.progress, turnPpm: t.turnPpm };
}
function releaseSiege(s, now) {
    const d = s.palaceDuty;
    if (!d || now < d.returnAtMs)
        return false;
    const care = (0, palaceRecovery_1.palaceRecoveryView)(d, d.units, d.endsAtMs, now);
    for (const [k, n] of Object.entries(d.units)) {
        const injured = care.woundedUnits[k] ?? 0;
        s.troops[k].available += n - injured;
        s.troops[k].wounded += injured;
    }
    delete s.palaceDuty;
    return true;
}
function checkSiegeDuty(s) {
    const d = s.palaceDuty;
    if (d === undefined)
        return;
    if (!exact(d, ['id', 'realm', 'weekId', 'tag', 'slot', 'hero', 'units', 'attack', 'defense', 'speed', 'startedAtMs', 'arrivesAtMs', 'endsAtMs', 'returnAtMs', ...boostKeys(d)]) || !(0, kingdoms_1.validKingdom)(d.realm) || !s.home || d.realm !== s.home.realm || !(0, world_1.validCoord)(s.home.x) || !(0, world_1.validCoord)(s.home.y) || !int(d.weekId) || d.endsAtMs !== (0, palace_1.palaceEndOf)(d.weekId) || !obj(d.units) || !Object.keys(d.units).length || Object.entries(d.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !int(n, 1, 10000) || !s.troops[k]) || !validEntry(siegeEntry(d), d.weekId) || !s.heroes[String(d.hero)]?.unlocked || count(d.units) > (0, formations_1.formationCapacity)(s) || s.buildings.CASTLE < exports.SIEGE_RULES.castle || d.speed !== (0, warProperties_1.corpsTerms)(s, d.slot, 0, d.units, d.hero).speed || siegeTimeline(d).base !== (0, cityMarch_1.marchDuration)(s.home, exports.SIEGE_POINT, d.speed) || (0, cityMarch_1.marchSlotBusy)({ ...s, palaceDuty: undefined }, d.slot, d.hero))
        return fail();
}
// Private immutable participation record and fixed virtual (non-purchasable) rewards.
// No eligibility from the current alliance, mutable player power or a client-supplied score.
exports.SIEGE_REWARD_BASIS = 'OCCUPATION_V1';
exports.SIEGE_AWARDS = {
    WINNER: { resources: { wheat: 6000, iron: 4000, gold: 300 }, items: { FORGE_MATERIAL: 2, DEVELOPMENT_MEDAL: 1 } },
    PARTICIPANT: { resources: { wheat: 2000, iron: 1200, gold: 80 }, items: { SPEED_15M: 2 } },
};
function awardKind(round, actor) {
    const e = round.entries[actor], result = siegeResult(round, (0, palace_1.palaceEndOf)(round.weekId));
    if (!e || e.recallAtMs !== undefined || !result.competitive || !result.winner || !result.ranking.some(r => r.tag === e.tag && r.arrived >= exports.SIEGE_RULES.minMembers))
        return null;
    return result.winner === e.tag ? 'WINNER' : 'PARTICIPANT';
}
function siegePersonalReport(round, actor, raw, now) {
    const e = round.entries[actor], cutoff = (0, palace_1.palaceEndOf)(round.weekId), closed = now >= cutoff, final = closed ? siegeResult(round, cutoff) : null;
    const kind = closed ? awardKind(round, actor) : null;
    let claim = null;
    if (raw !== undefined) {
        const c = raw;
        if (!exact(c, ['basis', 'weekId', 'dutyId', 'kind', 'claimedAtMs']) || !e || !kind || c.basis !== exports.SIEGE_REWARD_BASIS || c.weekId !== round.weekId || c.dutyId !== e.id || c.kind !== kind || !int(c.claimedAtMs, e.returnAtMs, now) || !round.result)
            return fail();
        claim = c;
    }
    const status = !e ? 'NOT_JOINED' : e.recallAtMs !== undefined ? (now < e.returnAtMs ? 'WITHDRAWING' : 'WITHDRAWN') : !closed ? 'PENDING' : !final.competitive ? 'NO_CONTEST' : !kind ? 'UNQUALIFIED' : claim ? 'CLAIMED' : now < e.returnAtMs ? 'RETURNING' : 'AVAILABLE';
    const actualArrival = e && e.arrivesAtMs <= now && (e.recallAtMs === undefined || e.recallAtMs > e.arrivesAtMs) ? e.arrivesAtMs : null;
    const leftAt = e && Math.min(e.recallAtMs ?? cutoff, cutoff) <= now ? Math.min(e.recallAtMs ?? cutoff, cutoff) : null;
    const participation = e ? { arrivedAtMs: actualArrival, leftAtMs: leftAt, presenceMs: actualArrival === null ? 0 : Math.max(0, Math.min(now, leftAt ?? cutoff) - actualArrival) } : null;
    const recovery = e ? (0, palaceRecovery_1.palaceRecoveryView)(e, e.manifest ?? {}, cutoff, now) : null;
    if (recovery && e && !e.manifest) {
        recovery.total = e.count;
        recovery.ready = e.count;
    }
    return { weekId: round.weekId, cutoff, closed, entry: e ?? null, participation, recovery, standing: e && final ? final.ranking.find(r => r.tag === e.tag) ?? null : null, winner: final?.winner ?? null, status, kind, reward: kind ? structuredClone(exports.SIEGE_AWARDS[kind]) : null, claimedAtMs: claim?.claimedAtMs ?? null };
}
function claimSiegePrize(round, actor, raw, now) {
    const report = siegePersonalReport(round, actor, raw, now);
    if (report.status === 'CLAIMED')
        throw Error('PALACE_SIEGE_PRIZE_CLAIMED');
    if (report.status !== 'AVAILABLE')
        throw Error('PALACE_SIEGE_PRIZE_LOCKED');
    const closed = round.result ? round : readSiege({ ...round, result: siegeResult(round, (0, palace_1.palaceEndOf)(round.weekId)) }, round.weekId);
    const receipt = { basis: exports.SIEGE_REWARD_BASIS, weekId: round.weekId, dutyId: report.entry.id, kind: report.kind, claimedAtMs: now };
    return { round: closed, receipt, reward: report.reward, report: siegePersonalReport(closed, actor, receipt, now) };
}

},
"./commerce":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COMMERCE = void 0;
// Catalog only: no payment or entitlement action is exposed. Prices are draft USD cents.
const catalog_1 = require("./catalog");
const itemCategory = (k) => k.startsWith('SPEED_') ? 'speedups' : k.startsWith('VIP_') || k.startsWith('SHIELD_') ? 'royal' : k.endsWith('XP_BOOK') ? 'heroes' : 'materials';
const draftPrice = (k) => k === 'VIP_30D' ? 999 : k.endsWith('_7D') ? 499 : k.endsWith('_3D') || k === 'SPEED_8H' ? 299 : k.endsWith('_24H') || k === 'SPEED_2H' ? 199 : 99;
const individual = Object.keys(catalog_1.ITEMS).map(raw => { const k = raw; return { id: 'btt_item_' + k.toLowerCase(), category: itemCategory(k), ar: '', en: '', priceCents: draftPrice(k), items: { [k]: 1 } }; });
const products = [...individual,
    { id: 'btt_supply_wheat', category: 'resources', ar: 'حمولة القمح', en: 'Wheat shipment', priceCents: 99, resources: { wheat: 10000, iron: 0, gold: 0 } },
    { id: 'btt_supply_iron', category: 'resources', ar: 'حمولة الحديد', en: 'Iron shipment', priceCents: 99, resources: { wheat: 0, iron: 10000, gold: 0 } },
    { id: 'btt_supply_gold', category: 'resources', ar: 'حمولة الذهب', en: 'Gold shipment', priceCents: 99, resources: { wheat: 0, iron: 0, gold: 5000 } },
    { id: 'btt_pack_foundation', category: 'packs', ar: 'حزمة المعمار', en: 'Builder pack', priceCents: 499, items: { SPEED_BUILD_15M: 4, DEVELOPMENT_MEDAL: 2 }, resources: { wheat: 5000, iron: 5000, gold: 1000 } },
    { id: 'btt_pack_academy', category: 'packs', ar: 'حزمة دار الحكمة', en: 'Academy pack', priceCents: 499, items: { SPEED_RESEARCH_15M: 4, XP_BOOK: 4, HERO_XP_BOOK: 4 } },
    { id: 'btt_pack_artisan', category: 'packs', ar: 'حزمة الحرفيين', en: 'Artisan pack', priceCents: 499, items: { FORGE_MATERIAL: 5, REFINE_MATERIAL: 5 } },
    { id: 'btt_pack_royal', category: 'packs', ar: 'حزمة الضيافة الملكية', en: 'Royal hospitality', priceCents: 499, items: { VIP_24H: 1, SHIELD_24H: 1, SPEED_15M: 4 } },
    ...Object.keys(catalog_1.SKINS).filter(k => k !== 'DEFAULT').map(k => ({ id: 'btt_skin_' + k.toLowerCase(), category: 'skins', ar: '', en: '', priceCents: 499, skin: k }))];
exports.COMMERCE = { version: 1, currency: 'USD', mode: 'CATALOG_PREVIEW_ONLY', products, resourceAdOffers: [{ id: 'ad_wheat', resource: 'wheat', amount: 500 }, { id: 'ad_iron', resource: 'iron', amount: 500 }, { id: 'ad_gold', resource: 'gold', amount: 200 }], adsEnabled: false, purchasesEnabled: false };

},
"./frontier":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyFrontierPublic = exports.frontierBusy = exports.frontierAway = exports.frontierRegion = exports.frontier = exports.FRONTIER_TARGETS = exports.FRONTIER_STAGES = void 0;
exports.frontierSites = frontierSites;
exports.frontierView = frontierView;
exports.startFrontier = startFrontier;
exports.finishFrontier = finishFrontier;
exports.cancelFrontier = cancelFrontier;
exports.frontierGift = frontierGift;
exports.checkFrontierPublic = checkFrontierPublic;
exports.reportFrontier = reportFrontier;
exports.frontierMark = frontierMark;
exports.frontierCommunityGift = frontierCommunityGift;
exports.checkFrontier = checkFrontier;
const landContests_1 = require("./landContests");
const wildlife_1 = require("./wildlife");
const formations_1 = require("./formations");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const strategy_1 = require("./strategy");
const realm_1 = require("./realm");
const logistics_1 = require("./logistics");
const world_1 = require("./world");
const keys = ['wheat', 'iron', 'gold'];
const res = (wheat, iron, gold) => ({ wheat, iron, gold });
const stage = (castle, realm, units, score, minutes, cost, reward, community) => ({ castle, realm, units, score, workMs: minutes * 60000, cost, reward, community });
exports.FRONTIER_STAGES = [
    stage(3, 1, 25, 200, 3, res(150, 80, 0), { resources: res(350, 220, 150), items: { HERO_XP_BOOK: 1 } }, { resources: res(200, 100, 100), items: { SPEED_5M: 1 } }),
    stage(8, 5, 100, 700, 10, res(800, 450, 100), { resources: res(1700, 1000, 650), items: { FORGE_MATERIAL: 2 } }, { resources: res(1000, 600, 350), items: { SPEED_TRAIN_15M: 1 } }),
    stage(15, 12, 300, 2500, 25, res(2700, 1600, 400), { resources: res(6000, 3500, 2000), items: { REFINE_MATERIAL: 2, DEVELOPMENT_MEDAL: 1 } }, { resources: res(3000, 1800, 1000), items: { DEVELOPMENT_MEDAL: 1 } })
];
exports.FRONTIER_TARGETS = [2, 3, 5];
const frontier = (s) => s.frontier ?? { regions: {}, history: [], retryAtMs: 0 };
exports.frontier = frontier;
const mut = (s) => s.frontier ?? (s.frontier = (0, exports.frontier)(s));
const emptyRegion = () => ({ earned: [], communityClaimed: 0 });
const frontierRegion = (s, region) => (0, exports.frontier)(s).regions[String(region)] ?? emptyRegion();
exports.frontierRegion = frontierRegion;
const mutableRegion = (s, region) => mut(s).regions[String(region)] ?? (mut(s).regions[String(region)] = emptyRegion());
const sum = (u) => Object.values(u).reduce((n, v) => n + v, 0);
const frontierAway = (s) => sum((0, exports.frontier)(s).active?.units ?? {});
exports.frontierAway = frontierAway;
const frontierBusy = (s, slot, hero) => { const m = (0, exports.frontier)(s).active; return !!m && (m.slot === slot || (hero > 0 && m.hero === hero)); };
exports.frontierBusy = frontierBusy;
function scoreWith(units, heroPower) { const unitPower = Object.entries(units).reduce((a, [k, n]) => { const [t, tier] = k.split(':'); return a + (0, strategy_1.troopStats)(t, Number(tier)).power * n; }, 0); return { unitPower, heroPower, score: unitPower + heroPower }; }
function terms(s, slot) { const f = (0, formations_1.getFormation)(s, slot), h = (0, strategy_1.heroStats)(s, f.hero); return scoreWith(f.units, h ? Math.floor((h.attack + h.defense + h.health / 10) / 5) + h.skill * 5 : 0); }
// Nearest existing resource-site landmark per region; no new castle collisions or geometry changes.
function frontierSites(s) {
    const result = new Map(), home = s.home;
    if (!home)
        return result;
    const range = (0, logistics_1.routeRange)((0, logistics_1.homeLevel)(s)), radius = Math.ceil(range / 32), cx = Math.floor(home.x / 32), cy = Math.floor(home.y / 32);
    for (let y = Math.max(0, cy - radius); y <= Math.min(31, cy + radius); y++)
        for (let x = Math.max(0, cx - radius); x <= Math.min(31, cx + radius); x++)
            for (const n of (0, world_1.nodes)(x, y)) {
                const d = (0, world_1.distance)(home, n);
                if (d > range)
                    continue;
                const region = (0, logistics_1.regionAt)(n.x, n.y), old = result.get(region);
                if (!old || d < (0, world_1.distance)(home, old) || d === (0, world_1.distance)(home, old) && n.id < old.id)
                    result.set(region, n);
            }
    return result;
}
function timeQuote(s, n, tier, p = (0, logistics_1.routeProfile)(s, n.x, n.y)) {
    const q = s.home && (0, world_1.expeditionQuote)(s.home, n.id, (0, logistics_1.routeRange)(p.homeLevel));
    if (!q)
        return null;
    const travelMs = Math.ceil(q.travelMs * (100 - (0, logistics_1.travelReduction)(p)) / 100), workMs = exports.FRONTIER_STAGES[tier - 1].workMs;
    return { travelMs, workMs, durationMs: 2 * travelMs + workMs, profile: p };
}
function choices(s, region, tier, slot, now, n) {
    const d = exports.FRONTIER_STAGES[tier - 1], r = (0, exports.frontierRegion)(s, region), a = (0, exports.frontier)(s), f = (0, formations_1.formationSummary)(s, slot), t = terms(s, slot), blockers = [];
    if (!s.home || !n)
        blockers.push('FRONTIER_UNREACHABLE');
    if (s.buildings.CASTLE < d.castle)
        blockers.push('CASTLE_LEVEL_REQUIRED');
    if ((0, realm_1.realmLevelForState)(s) < d.realm)
        blockers.push('REALM_LEVEL_REQUIRED');
    if (r.earned.length >= tier)
        blockers.push('FRONTIER_COMPLETE');
    else if (r.earned.length !== tier - 1 || tier > 1 && !r.earned[tier - 2]?.claimed)
        blockers.push('FRONTIER_PREVIOUS_REQUIRED');
    if (a.active)
        blockers.push('FRONTIER_ACTIVE');
    if (now < a.retryAtMs)
        blockers.push('FRONTIER_COOLDOWN');
    if (!f.ready || !f.hero || f.count < d.units)
        blockers.push('FORMATION_NOT_READY');
    if ((0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === f.hero) || trialBusyLocal(s, slot, f.hero) || (0, wildlife_1.wildlifeBusy)(s, slot, f.hero) || (0, landContests_1.dutyBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (keys.some(k => s.resources[k] < d.cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { slot, count: f.count, hero: f.hero, ...t, expected: t.score >= d.score ? 'SUCCESS' : 'RETRY', eligible: blockers.length === 0, blockers };
}
function trialBusyLocal(s, slot, hero) { const a = (0, trials_1.trials)(s).active; return !!a && (a.slot === slot || a.hero === hero); }
function frontierView(s, now) {
    const a = (0, exports.frontier)(s), sites = frontierSites(s);
    return { joined: !!s.home, active: a.active ?? null, history: a.history, retryAtMs: a.retryAtMs, totalCompleted: Object.values(a.regions).reduce((n, r) => n + r.earned.length, 0), totalClaimed: Object.values(a.regions).reduce((n, r) => n + r.earned.filter(e => e.claimed).length, 0),
        regions: Array.from({ length: 16 }, (_, region) => {
            const r = (0, exports.frontierRegion)(s, region), n = sites.get(region);
            return { region, site: n ?? null, completed: r.earned.length, communityClaimed: r.communityClaimed, stages: exports.FRONTIER_STAGES.map((d, i) => ({ ...d, tier: i + 1, earned: r.earned[i] ?? null, route: n ? timeQuote(s, n, i + 1) : null, formations: n ? [1, 2, 3].map(slot => choices(s, region, i + 1, slot, now, n)) : [] })) };
        }) };
}
function startFrontier(s, region, tier, slot, id, now) {
    const n = frontierSites(s).get(region), d = exports.FRONTIER_STAGES[tier - 1];
    if (!(0, logistics_1.validRegion)(region) || !d || !n)
        throw Error('FRONTIER_UNREACHABLE');
    const q = choices(s, region, tier, slot, now, n);
    if (!q.eligible)
        throw Error(q.blockers[0]);
    const route = timeQuote(s, n, tier);
    const f = (0, formations_1.getFormation)(s, slot), score = terms(s, slot), units = { ...f.units };
    for (const [k, v] of Object.entries(units))
        s.troops[k].available -= v;
    for (const k of keys)
        s.resources[k] -= d.cost[k];
    const active = { id, region, tier, nodeId: n.id, x: n.x, y: n.y, slot, hero: f.hero, units, terms: score, profile: route.profile, startsAtMs: now, arrivesAtMs: now + route.travelMs, workEndsAtMs: now + route.travelMs + route.workMs, endsAtMs: now + route.durationMs };
    mut(s).active = active;
    return { id, kind: 'FRONTIER', target: String(region) + ':' + tier, amount: 1, startsAtMs: now, endsAtMs: active.endsAtMs, ruleset: s.ruleset, cost: { ...d.cost } };
}
function release(s, a, percent) { let wounded = 0; for (const [k, n] of Object.entries(a.units)) {
    const w = Math.floor(n * percent / 100), stack = s.troops[k] ?? (s.troops[k] = { available: 0, wounded: 0 });
    stack.available += n - w;
    stack.wounded += w;
    wounded += w;
} return wounded; }
function record(s, a, atMs, status, wounded) { const log = { id: a.id, region: a.region, tier: a.tier, nodeId: a.nodeId, score: a.terms.score, atMs, status, wounded }; const v = mut(s); v.history = [...v.history, log].slice(-24); delete v.active; return log; }
function finishFrontier(s, j) {
    const a = mut(s), m = a.active;
    if (!m || m.id !== j.id)
        throw Error('FRONTIER_INTEGRITY');
    const d = exports.FRONTIER_STAGES[m.tier - 1], r = (0, exports.frontierRegion)(s, m.region);
    if (r.earned.length !== m.tier - 1)
        throw Error('FRONTIER_INTEGRITY');
    const success = m.terms.score >= d.score, log = record(s, m, j.endsAtMs, success ? 'SUCCESS' : 'RETRY', release(s, m, success ? 5 : 15));
    if (success) {
        mutableRegion(s, m.region).earned.push({ ...log, claimed: false });
        a.retryAtMs = 0;
    }
    else
        a.retryAtMs = j.endsAtMs + 300000;
    return success;
}
function cancelFrontier(s, id, now) { const a = mut(s), m = a.active; if (!m || m.id !== id || now >= m.endsAtMs)
    throw Error('FRONTIER_NOT_ACTIVE'); record(s, m, now, 'CANCELLED', release(s, m, 0)); a.retryAtMs = now + 300000; }
function frontierGift(s, region, tier) { const r = (0, exports.frontierRegion)(s, region), e = r.earned[tier - 1]; if (!e || e.claimed)
    throw Error('FRONTIER_REWARD_UNAVAILABLE'); e.claimed = true; return structuredClone(exports.FRONTIER_STAGES[tier - 1].reward); }
const emptyFrontierPublic = (region) => ({ region, tiers: [0, 0, 0], revision: 0 });
exports.emptyFrontierPublic = emptyFrontierPublic;
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function check(ok) { if (!ok)
    throw Error('FRONTIER_INTEGRITY'); }
function checkFrontierPublic(raw, region) {
    check(map(raw) && Object.keys(raw).length === 3 && raw.region === region && (0, logistics_1.validRegion)(region) && Array.isArray(raw.tiers) && raw.tiers.length === 3 && raw.tiers.every(n => int(n, 0, 1e9)) && raw.tiers[0] >= raw.tiers[1] && raw.tiers[1] >= raw.tiers[2] && int(raw.revision, raw.tiers[0], raw.tiers.reduce((a, b) => a + b, 0)));
    return raw;
}
function reportFrontier(p, prior, earned) {
    p = structuredClone(checkFrontierPublic(p, p.region));
    check(int(earned, 1, 3));
    const reported = frontierMark(p, prior, earned);
    for (let i = reported; i < earned; i++)
        p.tiers[i]++;
    if (reported < earned)
        p.revision++;
    return { public: checkFrontierPublic(p, p.region), reported: earned, changed: reported < earned };
}
function frontierMark(p, prior, earned) {
    checkFrontierPublic(p, p.region);
    if (prior === undefined)
        return 0;
    check(map(prior) && Object.keys(prior).length === 1 && int(prior.achieved, 1, earned) && p.tiers.slice(0, prior.achieved).every(n => n > 0));
    return prior.achieved;
}
function frontierCommunityGift(s, region, tier, ctx) {
    const r = (0, exports.frontierRegion)(s, region);
    if (s.sharedRealmPoints === undefined || !ctx || ctx.public.region !== region || ctx.reported < tier || r.earned.length < tier || r.communityClaimed !== tier - 1 || ctx.public.tiers[tier - 1] < exports.FRONTIER_TARGETS[tier - 1])
        throw Error('FRONTIER_COMMUNITY_UNAVAILABLE');
    r.communityClaimed = tier;
    return structuredClone(exports.FRONTIER_STAGES[tier - 1].community);
}
function checkResult(r) {
    check(map(r) && typeof r.id === 'string' && r.id.length > 0 && r.id.length <= 128 && (0, logistics_1.validRegion)(r.region) && int(r.tier, 1, 3) && int(r.score) && int(r.atMs) && int(r.wounded, 0, 1500) && ['SUCCESS', 'RETRY', 'CANCELLED'].includes(r.status));
    const n = (0, world_1.nodeById)(r.nodeId);
    check(n && (0, logistics_1.regionAt)(n.x, n.y) === r.region);
    const d = exports.FRONTIER_STAGES[r.tier - 1];
    check(r.status === 'SUCCESS' ? r.score >= d.score && r.wounded <= 500 : r.status === 'RETRY' ? r.score < d.score : r.wounded === 0);
}
function checkFrontier(s) {
    const a = s.frontier, jobs = s.jobs.filter(j => j.kind === 'FRONTIER');
    if (a === undefined) {
        check(jobs.length === 0);
        return;
    }
    check(s.home && map(a) && map(a.regions) && Array.isArray(a.history) && a.history.length <= 24 && int(a.retryAtMs));
    const ids = new Map();
    let total = 0;
    for (const [key, r] of Object.entries(a.regions)) {
        check((0, logistics_1.validRegion)(Number(key)) && String(Number(key)) === key && map(r) && Array.isArray(r.earned) && r.earned.length >= 1 && r.earned.length <= 3 && int(r.communityClaimed, 0, r.earned.length));
        for (let i = 0; i < r.earned.length; i++) {
            const e = r.earned[i];
            checkResult(e);
            check(e.status === 'SUCCESS' && e.region === Number(key) && e.tier === i + 1 && typeof e.claimed === 'boolean' && !ids.has(e.id) && (i === 0 || r.earned[i - 1].claimed && e.atMs >= r.earned[i - 1].atMs));
            ids.set(e.id, e);
            total++;
        }
    }
    check(total <= (s.activities?.counts.explore ?? 0));
    const historyIds = new Set();
    let last = 0;
    for (const r of a.history) {
        checkResult(r);
        check(!historyIds.has(r.id) && r.atMs >= last);
        historyIds.add(r.id);
        last = r.atMs;
        const e = ids.get(r.id);
        if (r.status === 'SUCCESS')
            check(e && e.region === r.region && e.tier === r.tier && e.nodeId === r.nodeId && e.score === r.score && e.atMs === r.atMs && e.wounded === r.wounded);
        else
            check(!e);
    }
    if (!a.active) {
        check(jobs.length === 0);
        return;
    }
    const m = a.active, n = (0, world_1.nodeById)(m.nodeId);
    check(map(m) && n && (0, logistics_1.validRegion)(m.region) && (0, logistics_1.regionAt)(n.x, n.y) === m.region && m.x === n.x && m.y === n.y && int(m.tier, 1, 3) && int(m.slot, 1, 3) && int(m.hero, 1, 10) && s.heroes[String(m.hero)].unlocked && typeof m.id === 'string' && m.id.length > 0 && !ids.has(m.id) && !historyIds.has(m.id) && map(m.units) && map(m.terms) && (0, logistics_1.validRouteProfile)(s, m.profile, n.x, n.y) && int(m.startsAtMs) && int(m.endsAtMs));
    const d = exports.FRONTIER_STAGES[m.tier - 1], r = (0, exports.frontierRegion)(s, m.region), q = timeQuote(s, n, m.tier, m.profile);
    check(q && r.earned.length === m.tier - 1 && (m.tier === 1 || r.earned[m.tier - 2].claimed) && s.buildings.CASTLE >= d.castle);
    check(m.arrivesAtMs === m.startsAtMs + q.travelMs && m.workEndsAtMs === m.arrivesAtMs + q.workMs && m.endsAtMs === m.startsAtMs + q.durationMs);
    for (const [k, v] of Object.entries(m.units))
        check(/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) && int(v, 1, 10000));
    check(sum(m.units) >= d.units && sum(m.units) <= (0, formations_1.formationCapacity)(s) && int(m.terms.heroPower, 0, 2000));
    const t = scoreWith(m.units, m.terms.heroPower);
    check(t.unitPower === m.terms.unitPower && t.score === m.terms.score);
    check(!(0, adventures_1.adventureState)(s).active.some(j => j.slot === m.slot || j.hero === m.hero) && !trialBusyLocal(s, m.slot, m.hero));
    const j = jobs[0];
    check(jobs.length === 1 && j.id === m.id && j.target === String(m.region) + ':' + m.tier && j.amount === 1 && j.startsAtMs === m.startsAtMs && j.endsAtMs === m.endsAtMs && keys.every(k => j.cost[k] === d.cost[k]));
}

},
"./logistics":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cargoBonus = exports.travelReduction = exports.routeRange = exports.homeLevel = exports.station = exports.STATION_LEVELS = exports.validRegion = exports.regionAt = exports.REGION_COUNT = exports.REGION_SIZE = void 0;
exports.routeProfile = routeProfile;
exports.validRouteProfile = validRouteProfile;
exports.recordDelivery = recordDelivery;
exports.stationQuote = stationQuote;
exports.finishStation = finishStation;
exports.logisticsView = logisticsView;
exports.checkLogistics = checkLogistics;
exports.REGION_SIZE = 250, exports.REGION_COUNT = 16;
const regionAt = (x, y) => Math.floor(y / exports.REGION_SIZE) * 4 + Math.floor(x / exports.REGION_SIZE);
exports.regionAt = regionAt;
const validRegion = (n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < exports.REGION_COUNT;
exports.validRegion = validRegion;
const keys = ['wheat', 'iron', 'gold'];
const res = (wheat = 0, iron = 0, gold = 0) => ({ wheat, iron, gold });
const cap = 1_000_000_000_000;
const sum = (r) => keys.reduce((a, k) => a + r[k], 0);
const stage = (castle, inn, trips, types, delivered, minutes, w, i, g) => ({ castle, inn, trips, types, delivered, durationMs: minutes * 60000, cost: res(w, i, g) });
exports.STATION_LEVELS = [stage(3, 0, 3, 2, 600, 5, 1200, 900, 300), stage(7, 1, 8, 3, 2400, 20, 3500, 2800, 900), stage(12, 2, 16, 3, 8000, 60, 9000, 7000, 2500), stage(18, 3, 30, 3, 20000, 180, 22000, 18000, 6000)];
const empty = () => ({ level: 0, trips: res(), delivered: res() });
const station = (s, region) => s.logistics?.[String(region)] ?? empty();
exports.station = station;
const homeLevel = (s) => s.home ? (0, exports.station)(s, (0, exports.regionAt)(s.home.x, s.home.y)).level : 0;
exports.homeLevel = homeLevel;
const routeRange = (level = 0) => 64 + 24 * level;
exports.routeRange = routeRange;
const travelReduction = (p) => 5 * p.stationLevel + 2 * p.roadLevels;
exports.travelReduction = travelReduction;
const cargoBonus = (p) => 5 * p.stationLevel;
exports.cargoBonus = cargoBonus;
function roadLevels(s) { if (!s.home)
    return 0; const region = (0, exports.regionAt)(s.home.x, s.home.y); return Object.entries(s.province?.entries ?? {}).filter(([k, v]) => /^ROADS_V1:[1-4]$/.test(k) && v.region === region && v.claimedAtMs !== null).length; }
function routeProfile(s, x, y) { return { version: 1, homeLevel: (0, exports.homeLevel)(s), stationLevel: (0, exports.station)(s, (0, exports.regionAt)(x, y)).level, roadLevels: roadLevels(s) }; }
function validRouteProfile(s, p, x, y, historical = false) {
    if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).length !== 4)
        return false;
    const a = p, cur = routeProfile(s, x, y);
    return a.version === 1 && ['homeLevel', 'stationLevel', 'roadLevels'].every(k => Number.isInteger(a[k]) && a[k] >= 0 && (historical && k !== 'stationLevel' || a[k] <= cur[k]) && a[k] <= 4);
}
function recordDelivery(s, x, y, resource, amount) {
    if (amount <= 0)
        return;
    const region = String((0, exports.regionAt)(x, y)), data = s.logistics ?? (s.logistics = {}), v = data[region] ?? (data[region] = empty());
    // Saturating storage keeps long-running kingdoms well within exact JS integers.
    v.trips[resource] = Math.min(cap, v.trips[resource] + 1);
    v.delivered[resource] = Math.min(cap, v.delivered[resource] + amount);
}
function meets(s, v, q) {
    return s.buildings.CASTLE >= q.castle && (s.heritage?.CARAVANSERAI ?? 0) >= q.inn && sum(v.trips) >= q.trips && keys.filter(k => v.trips[k] > 0).length >= q.types && sum(v.delivered) >= q.delivered;
}
function stationQuote(s, region) {
    if (!(0, exports.validRegion)(region))
        return null;
    const v = (0, exports.station)(s, region), q = exports.STATION_LEVELS[v.level];
    if (!q)
        return null;
    const met = !!s.home && meets(s, v, q), affordable = keys.every(k => s.resources[k] >= q.cost[k]), busy = s.jobs.some(j => j.kind === 'LOGISTICS');
    return { ...q, level: v.level + 1, met, affordable, busy, eligible: met && affordable && !busy };
}
function finishStation(s, j) {
    const region = Number(j.target), q = stationQuote(s, region), v = s.logistics?.[j.target];
    if (!v || !q || !q.met || q.level !== j.amount)
        throw Error('STATE_INCONSISTENT');
    v.level = j.amount;
}
function logisticsView(s) {
    return { joined: !!s.home, homeRegion: s.home ? (0, exports.regionAt)(s.home.x, s.home.y) : null, range: (0, exports.routeRange)((0, exports.homeLevel)(s)), roadLevels: roadLevels(s), regions: Array.from({ length: exports.REGION_COUNT }, (_, region) => {
            const v = (0, exports.station)(s, region), next = stationQuote(s, region), minX = (region % 4) * exports.REGION_SIZE, minY = Math.floor(region / 4) * exports.REGION_SIZE;
            const reachable = !!s.home && Math.max(0, minX - s.home.x, s.home.x - (minX + exports.REGION_SIZE - 1), minY - s.home.y, s.home.y - (minY + exports.REGION_SIZE - 1)) <= (0, exports.routeRange)((0, exports.homeLevel)(s));
            return { region, reachable, ...v, totalTrips: sum(v.trips), totalDelivered: sum(v.delivered), types: keys.filter(k => v.trips[k] > 0).length, travelReduction: v.level * 5, cargoBonus: v.level * 5, next, job: s.jobs.find(j => j.kind === 'LOGISTICS' && j.target === String(region)) ?? null };
        }) };
}
function checkLogistics(s) {
    const need = (ok) => { if (!ok)
        throw Error('LOGISTICS_INTEGRITY'); };
    const valid = (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= cap;
    let total = 0;
    if (s.logistics !== undefined) {
        need(s.home && s.logistics && typeof s.logistics === 'object' && !Array.isArray(s.logistics));
        for (const [k, v] of Object.entries(s.logistics)) {
            need((0, exports.validRegion)(Number(k)) && String(Number(k)) === k && v && Object.keys(v).length === 3 && Number.isInteger(v.level) && v.level >= 0 && v.level <= 4);
            for (const r of [v.trips, v.delivered])
                need(r && typeof r === 'object' && !Array.isArray(r) && Object.keys(r).length === 3 && keys.every(key => valid(r[key])));
            for (const key of keys)
                need(v.delivered[key] >= v.trips[key] && ((v.trips[key] === 0) === (v.delivered[key] === 0)) && v.delivered[key] / Math.max(1, v.trips[key]) <= (key === 'gold' ? 1440 : 4320));
            need(sum(v.trips) > 0);
            total += sum(v.trips);
            if (v.level)
                need(meets(s, v, exports.STATION_LEVELS[v.level - 1]));
        }
    }
    need(total <= (s.activities?.counts.explore ?? 0));
    const jobs = s.jobs.filter(j => j.kind === 'LOGISTICS');
    need(jobs.length <= 1);
    for (const j of jobs) {
        const region = Number(j.target), q = stationQuote(s, region);
        need(q && q.met && String(region) === j.target && j.amount === q.level && j.endsAtMs <= j.startsAtMs + q.durationMs && j.endsAtMs >= j.startsAtMs && keys.every(k => j.cost[k] === q.cost[k]));
    }
}

},
"./world":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CARAVANS = exports.distance = exports.tileKey = exports.chunkKey = exports.validChunk = exports.validCoord = exports.REALM = exports.CHUNK_COUNT = exports.CHUNK_SIZE = exports.WORLD_SIZE = void 0;
exports.nodes = nodes;
exports.visibleNodes = visibleNodes;
exports.visibleResource = visibleResource;
exports.nodeById = nodeById;
exports.reserved = reserved;
exports.candidate = candidate;
exports.expeditionQuote = expeditionQuote;
exports.caravanMode = caravanMode;
exports.caravanOptions = caravanOptions;
exports.caravanQuote = caravanQuote;
exports.resourceSite = resourceSite;
exports.playerCaravanQuote = playerCaravanQuote;
exports.playerResourceSite = playerResourceSite;
exports.activeExpeditions = activeExpeditions;
exports.caravanCapacity = caravanCapacity;
exports.caravanFleetView = caravanFleetView;
const kingdoms_1 = require("./kingdoms");
// Original fictional world, isolated emulator only. All positions are game coordinates.
const logistics_1 = require("./logistics");
exports.WORLD_SIZE = 1000, exports.CHUNK_SIZE = 32, exports.CHUNK_COUNT = Math.ceil(exports.WORLD_SIZE / exports.CHUNK_SIZE);
exports.REALM = 'demo-realm-1';
const validCoord = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < exports.WORLD_SIZE;
exports.validCoord = validCoord;
const validChunk = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < exports.CHUNK_COUNT;
exports.validChunk = validChunk;
const chunkKey = (x, y) => `${x}_${y}`;
exports.chunkKey = chunkKey;
const tileKey = (x, y) => `${x}_${y}`;
exports.tileKey = tileKey;
function nodes(cx, cy) {
    if (!(0, exports.validChunk)(cx) || !(0, exports.validChunk)(cy))
        throw new Error('INVALID_CHUNK');
    const result = [];
    for (let i = 0; i < 3; i++) {
        const x = cx * 32 + 1 + i * 2, y = cy * 32 + 1 + i * 2;
        if (!(0, exports.validCoord)(x) || !(0, exports.validCoord)(y))
            continue;
        const resource = ['wheat', 'iron', 'gold'][i];
        result.push({ x, y, id: `${cx}_${cy}_${i}`, resource, amount: resource === 'gold' ? 100 : 300 });
    }
    return result;
}
// Dense canonical identifiers remain readable for accepted legacy journeys. New public sites use a sparse, balanced atlas.
function visibleNodes(cx, cy) {
    const all = nodes(cx, cy);
    return (cx % 4 === 0 && cy % 4 === 0) || (cx % 5 === 0 && cy % 5 === 0) ? all : all.filter((_, i) => i === (cx * 7 + cy * 11) % 3);
}
function visibleResource(id) { const n = nodeById(id); return !!n && visibleNodes(Math.floor(n.x / 32), Math.floor(n.y / 32)).some(p => p.id === id); }
function nodeById(id) { if (typeof id !== 'string' || !/^\d{1,2}_\d{1,2}_[0-2]$/.test(id))
    return; const [x, y] = id.split('_').map(Number); if (!(0, exports.validChunk)(x) || !(0, exports.validChunk)(y))
    return; return nodes(x, y).find(n => n.id === id); }
function reserved(x, y) { return nodes(Math.floor(x / 32), Math.floor(y / 32)).some(n => n.x === x && n.y === y); }
// Bounded deterministic probing; 7919 is coprime with 1,000,000.
function candidate(seed, i) { const k = ((seed >>> 0) + i * 7919) % 1000000; return { x: k % 1000, y: Math.floor(k / 1000) }; }
const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
exports.distance = distance;
function expeditionQuote(home, id, range = 64) { const n = nodeById(id); if (!n || !(0, kingdoms_1.validKingdom)(home.realm) || !(0, exports.validCoord)(home.x) || !(0, exports.validCoord)(home.y) || (0, exports.distance)(home, n) > range)
    return undefined; const travelMs = Math.max(1, (0, exports.distance)(home, n)) * 10000; return { node: n, travelMs, roundTripMs: 2 * travelMs + 60000 }; }
// Civilian caravan profiles. Classic trips retain their original amounts and deadlines.
// All quantities, prices and time are determined by the shared game engine.
exports.CARAVANS = {
    SMALL: { castle: 1, inn: 0, cargo: 1, gatherMs: 60000, wheat: 0, iron: 0 },
    MERCHANT: { castle: 7, inn: 1, cargo: 4, gatherMs: 240000, wheat: 80, iron: 20 },
    ROYAL: { castle: 15, inn: 3, cargo: 12, gatherMs: 720000, wheat: 240, iron: 60 },
};
function caravanMode(raw) { return typeof raw === 'string' && Object.hasOwn(exports.CARAVANS, raw); }
function caravanOptions(castle, inn) { return Object.keys(exports.CARAVANS).map(mode => { const d = exports.CARAVANS[mode]; return { mode, ...d, unlocked: castle >= d.castle && inn >= d.inn }; }); }
function caravanQuote(home, id, mode, castle, inn, profile) {
    const base = expeditionQuote(home, id, (0, logistics_1.routeRange)(profile?.homeLevel));
    if (!base || !caravanMode(mode))
        return undefined;
    const d = exports.CARAVANS[mode], travelMs = profile ? Math.ceil(base.travelMs * (100 - (0, logistics_1.travelReduction)(profile)) / 100) : base.travelMs;
    return { mode, node: base.node, castle: d.castle, inn: d.inn, unlocked: castle >= d.castle && inn >= d.inn, amount: Math.floor(base.node.amount * d.cargo * (100 + (profile ? (0, logistics_1.cargoBonus)(profile) : 0)) / 100), cost: { wheat: d.wheat, iron: d.iron, gold: 0 }, travelMs, gatherMs: d.gatherMs, roundTripMs: travelMs * 2 + d.gatherMs, ...(profile ? { profile } : {}) };
}
function resourceSite(home, node, castle, inn, profile) {
    const base = caravanQuote(home, node.id, 'SMALL', castle, inn, profile);
    return { ...node, roundTripMs: base?.roundTripMs ?? null, travelMs: base?.travelMs ?? null, caravans: base ? Object.keys(exports.CARAVANS).map(mode => caravanQuote(home, node.id, mode, castle, inn, profile)) : [] };
}
function activeProfile(s, x, y) { const p = (0, logistics_1.routeProfile)(s, x, y); return p.homeLevel || p.stationLevel || p.roadLevels ? p : undefined; }
function playerCaravanQuote(s, id, mode) { const n = nodeById(id); if (!s.home || !n)
    return undefined; return caravanQuote(s.home, id, mode, s.buildings.CASTLE, s.heritage?.CARAVANSERAI ?? 0, activeProfile(s, n.x, n.y)); }
function playerResourceSite(s, n) { if (!s.home)
    throw Error('JOIN_WORLD_REQUIRED'); return resourceSite(s.home, n, s.buildings.CASTLE, s.heritage?.CARAVANSERAI ?? 0, activeProfile(s, n.x, n.y)); }
function activeExpeditions(s) { return [...(s.expedition ? [s.expedition] : []), ...(s.extraExpeditions ?? [])]; }
function caravanCapacity(s) { const castle = s.buildings.CASTLE, inn = s.heritage?.CARAVANSERAI ?? 0; return castle >= 22 && inn >= 4 ? 3 : castle >= 12 && inn >= 2 ? 2 : 1; }
function caravanFleetView(s) { const active = activeExpeditions(s); return { capacity: caravanCapacity(s), active: active.length, occupiedNodes: active.map(e => e.nodeId), slots: [{ castle: 1, inn: 0 }, { castle: 12, inn: 2 }, { castle: 22, inn: 4 }] }; }

},
"./rewards":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MILESTONES = void 0;
// Fixed one-time milestones, no paid/random rewards and no client-supplied quantities.
exports.MILESTONES = { CASTLE_2: { castle: 2, hero: 2, shards: 20, item: 'SPEED_5M', count: 2 }, CASTLE_5: { castle: 5, hero: 3, shards: 30, item: 'FORGE_MATERIAL', count: 1 }, CASTLE_10: { castle: 10, hero: 4, shards: 50, item: 'XP_BOOK', count: 3 }, CASTLE_15: { castle: 15, hero: 5, shards: 80, item: 'SHIELD_8H', count: 1 }, CASTLE_20: { castle: 20, hero: 6, shards: 100, item: 'FORGE_MATERIAL', count: 1 }, CASTLE_25: { castle: 25, hero: 7, shards: 150, item: 'SPEED_1H', count: 2 }, CASTLE_30: { castle: 30, hero: 8, shards: 200, item: 'SHIELD_24H', count: 1 } };

},
"./activities":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WEEKLY = exports.weekId = exports.WEEK_MS = exports.GOALS = void 0;
exports.weeklyAt = weeklyAt;
exports.weeklyGoals = weeklyGoals;
exports.recordWeekly = recordWeekly;
exports.freshActivities = freshActivities;
exports.count = count;
exports.goals = goals;
const allianceCharters_1 = require("./allianceCharters");
const occasions_1 = require("./occasions");
const daily_1 = require("./daily");
const season_1 = require("./season");
// Permanent, non-expiring goals: no streaks or forfeiture, fixed virtual rewards.
exports.GOALS = { TRIAL_3: { counter: 'trial', target: 3, resources: { wheat: 1500, iron: 1000, gold: 500 }, item: 'FORGE_MATERIAL', count: 1 }, TRIAL_6: { counter: 'trial', target: 6, resources: { wheat: 6000, iron: 4000, gold: 2000 }, item: 'REFINE_MATERIAL', count: 2 }, TRIAL_12: { counter: 'trial', target: 12, resources: { wheat: 25000, iron: 20000, gold: 8000 }, item: 'DEVELOPMENT_MEDAL', count: 3 }, BUILD_3: { counter: 'build', target: 3, resources: { wheat: 1000, iron: 750, gold: 300 }, item: 'SPEED_BUILD_15M', count: 1 }, TRAIN_100: { counter: 'train', target: 100, resources: { wheat: 1200, iron: 800, gold: 400 }, item: 'SPEED_TRAIN_15M', count: 1 }, PROMOTE_50: { counter: 'promote', target: 50, resources: { wheat: 1500, iron: 1000, gold: 500 }, item: 'HERO_XP_BOOK', count: 2 }, RESEARCH_3: { counter: 'research', target: 3, resources: { wheat: 1500, iron: 1200, gold: 500 }, item: 'REFINE_MATERIAL', count: 1 }, EXPLORE_3: { counter: 'explore', target: 3, resources: { wheat: 900, iron: 900, gold: 600 }, item: 'FORGE_MATERIAL', count: 1 }, HERO_3: { counter: 'hero', target: 3, resources: { wheat: 500, iron: 500, gold: 800 }, item: 'HERO_XP_BOOK', count: 3 }, COLLECT_3000: { counter: 'collect', target: 3000, resources: { wheat: 600, iron: 600, gold: 300 }, item: 'VIP_1H', count: 1 },
    BUILD_15: { counter: 'build', target: 15, resources: { wheat: 3000, iron: 2400, gold: 900 }, item: 'SPEED_BUILD_15M', count: 2 },
    BUILD_50: { counter: 'build', target: 50, resources: { wheat: 12000, iron: 10000, gold: 3000 }, item: 'DEVELOPMENT_MEDAL', count: 1 },
    TRAIN_500: { counter: 'train', target: 500, resources: { wheat: 3000, iron: 2200, gold: 800 }, item: 'SPEED_TRAIN_15M', count: 2 },
    TRAIN_2500: { counter: 'train', target: 2500, resources: { wheat: 10000, iron: 8000, gold: 2500 }, item: 'SPEED_TRAIN_15M', count: 4 },
    PROMOTE_300: { counter: 'promote', target: 300, resources: { wheat: 3500, iron: 2500, gold: 900 }, item: 'SPEED_PROMOTE_15M', count: 2 },
    PROMOTE_1500: { counter: 'promote', target: 1500, resources: { wheat: 12000, iron: 9000, gold: 3000 }, item: 'DEVELOPMENT_MEDAL', count: 1 },
    RESEARCH_12: { counter: 'research', target: 12, resources: { wheat: 3500, iron: 2800, gold: 1000 }, item: 'SPEED_RESEARCH_15M', count: 2 },
    RESEARCH_30: { counter: 'research', target: 30, resources: { wheat: 10000, iron: 8000, gold: 3000 }, item: 'REFINE_MATERIAL', count: 3 },
    EXPLORE_15: { counter: 'explore', target: 15, resources: { wheat: 3000, iron: 3000, gold: 1500 }, item: 'FORGE_MATERIAL', count: 2 },
    EXPLORE_40: { counter: 'explore', target: 40, resources: { wheat: 9000, iron: 9000, gold: 4000 }, item: 'FORGE_MATERIAL', count: 4 },
    HERO_10: { counter: 'hero', target: 10, resources: { wheat: 2000, iron: 2000, gold: 1500 }, item: 'HERO_XP_BOOK', count: 4 },
    HERO_30: { counter: 'hero', target: 30, resources: { wheat: 6000, iron: 6000, gold: 3500 }, item: 'HERO_XP_BOOK', count: 8 },
    COLLECT_20000: { counter: 'collect', target: 20000, resources: { wheat: 1800, iron: 1800, gold: 800 }, item: 'SPEED_30M', count: 1 },
    COLLECT_100000: { counter: 'collect', target: 100000, resources: { wheat: 6000, iron: 6000, gold: 2500 }, item: 'VIP_1H', count: 2 }
};
// Monday UTC; completed weekly rewards remain claimable without an expiry.
exports.WEEK_MS = 604800000;
const weekId = (ms) => Math.floor((ms + 259200000) / exports.WEEK_MS);
exports.weekId = weekId;
exports.WEEKLY = { BUILD_3: { counter: 'build', target: 3, resources: { wheat: 500, iron: 500, gold: 150 }, item: 'SPEED_BUILD_15M', count: 1 }, TRAIN_100: { counter: 'train', target: 100, resources: { wheat: 500, iron: 300, gold: 150 }, item: 'SPEED_TRAIN_15M', count: 1 }, RESEARCH_3: { counter: 'research', target: 3, resources: { wheat: 500, iron: 400, gold: 200 }, item: 'REFINE_MATERIAL', count: 1 }, EXPLORE_3: { counter: 'explore', target: 3, resources: { wheat: 300, iron: 300, gold: 200 }, item: 'FORGE_MATERIAL', count: 1 } };
function weeklyAt(a, now) { const week = (0, exports.weekId)(now), w = a.weekly; if (!w)
    return { week, counts: {}, earned: {}, claimed: {} }; return week > w.week ? { week, counts: {}, earned: w.earned, claimed: w.claimed } : w; }
function weeklyGoals(a, now) { const w = weeklyAt(a, now); return { week: w.week, endsAtMs: (w.week + 1) * exports.WEEK_MS - 259200000, goals: Object.entries(exports.WEEKLY).map(([id, g]) => ({ ...g, id, progress: w.counts[g.counter] ?? 0, available: (w.earned[id] ?? 0) - (w.claimed[id] ?? 0) })) }; }
function recordWeekly(a, key, n, now) { const w = a.weekly = weeklyAt(a, now); if ((0, exports.weekId)(now) !== w.week)
    return; const old = w.counts[key] ?? 0; const next = Math.min(Number.MAX_SAFE_INTEGER, old + n); w.counts[key] = next; for (const [id, g] of Object.entries(exports.WEEKLY)) {
    if (g.counter === key && old < g.target && next >= g.target) {
        const k = id;
        w.earned[k] = (w.earned[k] ?? 0) + 1;
    }
} }
function freshActivities() { return { counts: {}, claimed: [] }; }
function count(a, key, n, now) { a.counts[key] = Math.min(Number.MAX_SAFE_INTEGER, (a.counts[key] ?? 0) + n); if (now !== undefined) {
    recordWeekly(a, key, n, now);
    (0, season_1.recordSeason)(a, key, n, now);
    (0, daily_1.recordDaily)(a, key, n, now);
    (0, occasions_1.recordOccasion)(a, key, n, now);
    (0, allianceCharters_1.recordCharter)(a, key, n, now);
} }
function goals(a) { return Object.entries(exports.GOALS).map(([id, g]) => ({ id, ...g, progress: a.counts[g.counter] ?? 0, claimed: a.claimed.includes(id) })); }

},
"./allianceCharters":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyPrestige = exports.membershipEpoch = exports.charterTargets = exports.charterKey = exports.charterStart = exports.charterWeek = exports.CHARTER_PAGE_SIZE = exports.CHARTER_ROUND_LIMIT = exports.CHARTER_WEEK_MS = exports.charterTemplate = exports.ALLIANCE_CHARTERS = void 0;
exports.validCharterCursor = validCharterCursor;
exports.checkRound = checkRound;
exports.checkTicket = checkTicket;
exports.checkCharterActive = checkCharterActive;
exports.recordCharter = recordCharter;
exports.openCharter = openCharter;
exports.enrollCharter = enrollCharter;
exports.reportCharter = reportCharter;
exports.claimCharter = claimCharter;
exports.charterRoundView = charterRoundView;
exports.parseCharterCommand = parseCharterCommand;
exports.charterHonors = charterHonors;
exports.markCharterHonor = markCharterHonor;
exports.checkPrestige = checkPrestige;
exports.prestigeCrossing = prestigeCrossing;
exports.awardPrestige = awardPrestige;
exports.prestigeView = prestigeView;
const gift = (wheat, iron, gold, items) => ({ resources: { wheat, iron, gold }, items });
const phase = (requires, reward) => ({ requires, reward });
exports.ALLIANCE_CHARTERS = [
    { id: 'BUILDERS_OATH_V1', castle: 1, realm: 1, projectLevel: 1, prestigeRequired: 0, stages: [phase({ build: 1, collect: 500 }, gift(900, 700, 200, { SPEED_BUILD_15M: 1 })), phase({ build: 3, collect: 2500 }, gift(2400, 1900, 600, { SPEED_BUILD_15M: 2 })), phase({ build: 6, collect: 8000 }, gift(5100, 4300, 1300, { FORGE_MATERIAL: 2 }))] },
    { id: 'GRAIN_PACT_V1', castle: 1, realm: 1, projectLevel: 1, prestigeRequired: 0, stages: [phase({ collect: 1000, build: 1 }, gift(700, 900, 250, { SPEED_5M: 2 })), phase({ collect: 5000, build: 3 }, gift(2200, 2600, 650, { SPEED_30M: 1 })), phase({ collect: 16000, build: 5 }, gift(4800, 5200, 1500, { REFINE_MATERIAL: 2 }))] },
    { id: 'CARAVAN_LEAGUE_V1', castle: 2, realm: 5, projectLevel: 2, prestigeRequired: 1, stages: [phase({ explore: 1, collect: 1500 }, gift(1100, 900, 350, { FORGE_MATERIAL: 1 })), phase({ explore: 4, collect: 7000 }, gift(2900, 2400, 1000, { SPEED_30M: 2 })), phase({ explore: 9, collect: 20000 }, gift(6000, 5200, 2300, { REFINE_MATERIAL: 3 }))] },
    { id: 'ARCHIVISTS_PACT_V1', castle: 3, realm: 10, projectLevel: 3, prestigeRequired: 3, stages: [phase({ research: 1, hero: 1 }, gift(1000, 1100, 400, { HERO_XP_BOOK: 2 })), phase({ research: 4, hero: 3 }, gift(2900, 3100, 1000, { SPEED_RESEARCH_15M: 2 })), phase({ research: 8, hero: 6 }, gift(6000, 6300, 2200, { REFINE_MATERIAL: 3 }))] },
    { id: 'GUARDIANS_OATH_V1', castle: 4, realm: 15, projectLevel: 4, prestigeRequired: 5, stages: [phase({ train: 100, promote: 20 }, gift(1400, 900, 350, { SPEED_TRAIN_15M: 1 })), phase({ train: 350, promote: 100 }, gift(3600, 2600, 950, { SPEED_PROMOTE_15M: 2 })), phase({ train: 900, promote: 300 }, gift(7800, 5700, 2100, { DEVELOPMENT_MEDAL: 1 }))] },
];
const charterTemplate = (x) => exports.ALLIANCE_CHARTERS.find(t => t.id === x);
exports.charterTemplate = charterTemplate;
exports.CHARTER_WEEK_MS = 604800000, exports.CHARTER_ROUND_LIMIT = 100, exports.CHARTER_PAGE_SIZE = 8;
const SHIFT = 259200000;
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, fields) => plain(x) && Object.keys(x).length === fields.length && fields.every(k => Object.hasOwn(x, k));
const tagValid = (x) => typeof x === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(x);
const fail = (reason) => { throw Error('CHARTER_' + reason); };
const charterWeek = (now) => Math.floor((now + SHIFT) / exports.CHARTER_WEEK_MS);
exports.charterWeek = charterWeek;
const charterStart = (week) => week * exports.CHARTER_WEEK_MS - SHIFT;
exports.charterStart = charterStart;
const weekValid = (week) => int(week, 1, Math.floor((Number.MAX_SAFE_INTEGER - exports.CHARTER_WEEK_MS) / exports.CHARTER_WEEK_MS));
const charterKey = (week) => String(week).padStart(10, '0');
exports.charterKey = charterKey;
function validCharterCursor(x) { return typeof x === 'string' && /^\d{10}$/.test(x) && weekValid(Number(x)); }
const charterTargets = (size) => size >= 20 ? [5, 10, 15] : size >= 8 ? [3, 5, 8] : [2, 3, 5];
exports.charterTargets = charterTargets;
const epochValid = (x) => typeof x === 'string' && /^\d{1,16}:\d{1,16}$/.test(x) && x.split(':').every(n => int(Number(n)));
const membershipEpoch = (m) => m.joinedAtMs + ':' + (m.joinedRevision ?? 0);
exports.membershipEpoch = membershipEpoch;
function checkRound(raw, tag, week) {
    if (!exact(raw, ['tag', 'week', 'route', 'openedAtMs', 'openedWith', 'participants', 'tiers', 'revision']) || !tagValid(tag) || raw.tag !== tag || !weekValid(week) || raw.week !== week || !(0, exports.charterTemplate)(raw.route) || !int(raw.openedAtMs, (0, exports.charterStart)(week), (0, exports.charterStart)(week + 1) - 1) || !int(raw.openedWith, 1, 50) || !int(raw.participants, 0, exports.CHARTER_ROUND_LIMIT) || !Array.isArray(raw.tiers) || raw.tiers.length !== 3 || !int(raw.revision, 1 + raw.participants, 1 + raw.participants * 4))
        return fail('ROUND_INTEGRITY');
    let upper = raw.participants;
    for (const n of raw.tiers) {
        if (!int(n, 0, upper))
            return fail('ROUND_INTEGRITY');
        upper = n;
    }
    if (raw.revision < 1 + raw.participants + raw.tiers[0] || raw.revision > 1 + raw.participants + raw.tiers.reduce((a, b) => a + b, 0))
        return fail('ROUND_INTEGRITY');
    return raw;
}
function checkTicket(raw, r) {
    if (!exact(raw, ['tag', 'week', 'route', 'epoch', 'joinedAtMs', 'reported', 'claimed']) || raw.tag !== r.tag || raw.week !== r.week || raw.route !== r.route || !epochValid(raw.epoch) || !int(raw.joinedAtMs, r.openedAtMs, (0, exports.charterStart)(r.week + 1) - 1) || Number(raw.epoch.split(':')[0]) > raw.joinedAtMs || !int(raw.reported, 0, 3) || !int(raw.claimed, 0, raw.reported) || r.participants < 1 || r.tiers.slice(0, raw.reported).some(n => n < 1) || r.tiers.slice(0, raw.claimed).some((n, i) => n < (0, exports.charterTargets)(r.openedWith)[i]))
        return fail('TICKET_INTEGRITY');
    return raw;
}
const reached = (route, p) => (0, exports.charterTemplate)(route).stages.filter(st => Object.entries(st.requires).every(([k, n]) => (p[k] ?? 0) >= n)).length;
function checkCharterActive(a) {
    const x = a?.allianceCharter;
    if (x === undefined)
        return;
    if (!exact(x, ['tag', 'week', 'route', 'epoch', 'joinedAtMs', 'progress', 'achieved']) || !tagValid(x.tag) || !weekValid(x.week) || !(0, exports.charterTemplate)(x.route) || !epochValid(x.epoch) || !int(x.joinedAtMs, (0, exports.charterStart)(x.week), (0, exports.charterStart)(x.week + 1) - 1) || Number(x.epoch.split(':')[0]) > x.joinedAtMs || !plain(x.progress) || !int(x.achieved, 0, 3))
        return fail('ACTIVE_INTEGRITY');
    const cap = (0, exports.charterTemplate)(x.route).stages[2].requires;
    for (const [k, n] of Object.entries(x.progress))
        if (!Object.hasOwn(cap, k) || !int(n, 1, cap[k]) || n > (a?.counts[k] ?? 0))
            return fail('ACTIVE_INTEGRITY');
    if (reached(x.route, x.progress) !== x.achieved)
        return fail('ACTIVE_INTEGRITY');
    return x;
}
function recordCharter(a, k, n, at) {
    const e = a.allianceCharter;
    if (!e || at < e.joinedAtMs || at >= (0, exports.charterStart)(e.week + 1) || !int(n, 1))
        return;
    const cap = (0, exports.charterTemplate)(e.route).stages[2].requires[k];
    if (cap === undefined)
        return;
    e.progress[k] = Math.min(cap, (e.progress[k] ?? 0) + Math.min(cap, n));
    e.achieved = reached(e.route, e.progress);
}
function openCharter(tag, week, route, now, size, member, castle, realm, projectLevel, prestige) {
    const t = (0, exports.charterTemplate)(route);
    if (!t || !weekValid(week) || (0, exports.charterWeek)(now) !== week)
        return fail('WINDOW_CHANGED');
    if (!['LEADER', 'OFFICER'].includes(member.role))
        return fail('FORBIDDEN');
    if (castle < t.castle || realm < t.realm || projectLevel < t.projectLevel || !int(prestige, t.prestigeRequired))
        return fail('LOCKED');
    return checkRound({ tag, week, route, openedAtMs: now, openedWith: size, participants: 0, tiers: [0, 0, 0], revision: 1 }, tag, week);
}
function enrollCharter(s, r, member, now) {
    checkRound(r, r.tag, r.week);
    const t = (0, exports.charterTemplate)(r.route);
    if ((0, exports.charterWeek)(now) !== r.week || now < r.openedAtMs)
        return fail('WINDOW_CHANGED');
    if (!s.home)
        return fail('WORLD_REQUIRED');
    if (s.buildings.CASTLE < t.castle)
        return fail('LOCKED');
    if (checkCharterActive(s.activities)?.week === r.week)
        return fail('ALREADY_ENROLLED');
    if (r.participants >= exports.CHARTER_ROUND_LIMIT)
        return fail('ROUND_FULL');
    const active = { tag: r.tag, week: r.week, route: r.route, epoch: (0, exports.membershipEpoch)(member), joinedAtMs: now, progress: {}, achieved: 0 };
    const next = checkRound({ ...r, participants: r.participants + 1, revision: r.revision + 1 }, r.tag, r.week);
    const ticket = { tag: r.tag, week: r.week, route: r.route, epoch: active.epoch, joinedAtMs: now, reported: 0, claimed: 0 };
    return { active, ticket: checkTicket(ticket, next), round: next };
}
function reportCharter(r, ticket, active, member) {
    checkRound(r, r.tag, r.week);
    checkTicket(ticket, r);
    if (active.tag !== ticket.tag || active.week !== ticket.week || active.route !== ticket.route || active.epoch !== ticket.epoch || active.joinedAtMs !== ticket.joinedAtMs || (0, exports.membershipEpoch)(member) !== ticket.epoch)
        return fail('MEMBERSHIP_CHANGED');
    if (!int(active.achieved, ticket.reported, 3) || reached(active.route, active.progress) !== active.achieved)
        return fail('ACTIVE_INTEGRITY');
    if (active.achieved === ticket.reported)
        return { round: r, ticket, changed: false };
    const next = structuredClone(r);
    for (let i = ticket.reported; i < active.achieved; i++)
        next.tiers[i]++;
    next.revision++;
    checkRound(next, next.tag, next.week);
    return { round: next, ticket: checkTicket({ ...ticket, reported: active.achieved }, next), changed: true };
}
function claimCharter(r, ticket, tier) {
    checkRound(r, r.tag, r.week);
    checkTicket(ticket, r);
    if (!int(tier, 1, 3) || tier !== ticket.claimed + 1 || tier > ticket.reported || r.tiers[tier - 1] < (0, exports.charterTargets)(r.openedWith)[tier - 1])
        return fail('REWARD_UNAVAILABLE');
    return { ticket: checkTicket({ ...ticket, claimed: tier }, r), reward: (0, exports.charterTemplate)(r.route).stages[tier - 1].reward };
}
function charterRoundView(r, ticket) {
    checkRound(r, r.tag, r.week);
    if (ticket)
        checkTicket(ticket, r);
    const targets = (0, exports.charterTargets)(r.openedWith), t = (0, exports.charterTemplate)(r.route);
    return { ...r, endAtMs: (0, exports.charterStart)(r.week + 1), targets, stages: t.stages.map((s, i) => ({ ...s, tier: i + 1, contributors: r.tiers[i], target: targets[i], complete: r.tiers[i] >= targets[i], reported: (ticket?.reported ?? 0) > i, claimed: (ticket?.claimed ?? 0) > i, canClaim: ticket !== null && ticket.claimed === i && ticket.reported > i && r.tiers[i] >= targets[i] })) };
}
function parseCharterCommand(raw) {
    if (!plain(raw) || !weekValid(raw.week))
        return fail('INVALID_COMMAND');
    switch (raw.type) {
        case 'OPEN':
            if (exact(raw, ['type', 'tag', 'week', 'route', 'guildRevision']) && tagValid(raw.tag) && (0, exports.charterTemplate)(raw.route) && int(raw.guildRevision, 1))
                return raw;
            break;
        case 'ENROLL':
            if (exact(raw, ['type', 'tag', 'week', 'route']) && tagValid(raw.tag) && (0, exports.charterTemplate)(raw.route))
                return raw;
            break;
        case 'REPORT':
            if (exact(raw, ['type', 'week']))
                return raw;
            break;
        case 'CLAIM':
            if (exact(raw, ['type', 'week', 'tier']) && int(raw.tier, 1, 3))
                return raw;
            break;
    }
    return fail('INVALID_COMMAND');
}
function charterHonors(a) {
    const h = a?.charterHonors;
    if (h === undefined)
        return { claims: 0, finished: 0, breadth: 0 };
    if (!exact(h, ['routes']) || !plain(h.routes) || Object.keys(h.routes).length > exports.ALLIANCE_CHARTERS.length)
        return fail('HONORS_INTEGRITY');
    let claims = 0, finished = 0, breadth = 0;
    const required = {};
    for (const [route, row] of Object.entries(h.routes)) {
        const t = (0, exports.charterTemplate)(route);
        if (!t || !exact(row, ['claims', 'finished']) || !int(row.claims, 1) || !int(row.finished, 0, Math.floor(Number(row.claims) / 3)))
            return fail('HONORS_INTEGRITY');
        // Every completed charter consumed the final stage's real activity; every remaining claim consumed at least first-stage activity.
        const first = t.stages[0].requires, last = t.stages[2].requires;
        const partial = Math.ceil((row.claims - 3 * row.finished) / 2);
        for (const [k, v] of Object.entries(last)) {
            const key = k;
            required[key] = (required[key] ?? 0) + row.finished * v + partial * (first[key] ?? 0);
        }
        claims += row.claims;
        finished += row.finished;
        if (row.finished > 0)
            breadth++;
    }
    if (!int(claims) || !int(finished) || Object.entries(required).some(([k, v]) => !int(v) || v > (a?.counts[k] ?? 0)))
        return fail('HONORS_INTEGRITY');
    return { claims, finished, breadth };
}
function markCharterHonor(a, route, tier) {
    if (!(0, exports.charterTemplate)(route) || !int(tier, 1, 3))
        return fail('HONORS_INTEGRITY');
    charterHonors(a);
    const ledger = a.charterHonors ?? (a.charterHonors = { routes: {} }), row = ledger.routes[route] ?? (ledger.routes[route] = { claims: 0, finished: 0 });
    row.claims++;
    if (tier === 3)
        row.finished++;
    charterHonors(a);
}
const emptyPrestige = (tag) => ({ tag, revision: 0, stages: 0, finished: 0, routes: {} });
exports.emptyPrestige = emptyPrestige;
function checkPrestige(raw, tag) {
    if (!exact(raw, ['tag', 'revision', 'stages', 'finished', 'routes']) || !tagValid(tag) || raw.tag !== tag || !int(raw.stages) || !int(raw.finished, 0, Math.floor(raw.stages / 3)) || !int(raw.revision, Math.ceil(raw.stages / 3), raw.stages) || !plain(raw.routes) || Object.keys(raw.routes).length > exports.ALLIANCE_CHARTERS.length)
        return fail('PRESTIGE_INTEGRITY');
    let stages = 0, finished = 0;
    for (const [route, v] of Object.entries(raw.routes)) {
        if (!(0, exports.charterTemplate)(route) || !exact(v, ['stages', 'finished']) || !int(v.stages, 1) || !int(v.finished, 0, Math.floor(v.stages / 3)))
            return fail('PRESTIGE_INTEGRITY');
        stages += v.stages;
        finished += v.finished;
    }
    if (stages !== raw.stages || finished !== raw.finished)
        return fail('PRESTIGE_INTEGRITY');
    return raw;
}
function prestigeCrossing(old, next) {
    checkRound(old, old.tag, old.week);
    checkRound(next, old.tag, old.week);
    if (old.route !== next.route || old.openedAtMs !== next.openedAtMs || old.openedWith !== next.openedWith || old.participants !== next.participants || next.revision < old.revision || next.tiers.some((n, i) => n < old.tiers[i] || n > old.tiers[i] + 1))
        return fail('PRESTIGE_INTEGRITY');
    const targets = (0, exports.charterTargets)(old.openedWith), crossed = next.tiers.map((n, i) => old.tiers[i] < targets[i] && n >= targets[i]);
    return { stages: crossed.filter(Boolean).length, finished: crossed[2] ? 1 : 0 };
}
function awardPrestige(ledger, old, next) {
    checkPrestige(ledger, old.tag);
    const delta = prestigeCrossing(old, next);
    if (delta.stages === 0)
        return { ledger, changed: false };
    const p = structuredClone(ledger), route = p.routes[old.route] ?? (p.routes[old.route] = { stages: 0, finished: 0 });
    p.revision++;
    p.stages += delta.stages;
    p.finished += delta.finished;
    route.stages += delta.stages;
    route.finished += delta.finished;
    return { ledger: checkPrestige(p, p.tag), changed: true };
}
function prestigeView(p) { checkPrestige(p, p.tag); const level = Math.min(10, 1 + Math.floor(p.stages / 3)); return { ...p, level, nextLevelStages: level === 10 ? null : level * 3, breadth: Object.values(p.routes).filter(r => r.finished > 0).length }; }

},
"./occasions":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COMMUNITY_TARGETS = exports.validEventId = exports.windowId = exports.occasionTemplate = exports.OCCASIONS = void 0;
exports.checkedWindow = checkedWindow;
exports.checkCalendar = checkCalendar;
exports.nextCalendar = nextCalendar;
exports.defaultCalendar = defaultCalendar;
exports.foundingCalendar = foundingCalendar;
exports.checkOccasions = checkOccasions;
exports.enrollOccasion = enrollOccasion;
exports.recordOccasion = recordOccasion;
exports.occasionGift = occasionGift;
exports.occasionHonors = occasionHonors;
exports.occasionView = occasionView;
exports.emptyPublic = emptyPublic;
exports.checkPublic = checkPublic;
exports.publicUpdate = publicUpdate;
exports.publicView = publicView;
const realm_1 = require("./realm");
const gift = (wheat, iron, gold, items) => ({ resources: { wheat, iron, gold }, items });
const stage = (requires, reward) => ({ requires, reward });
exports.OCCASIONS = [
    { id: 'BUILDERS_CONGRESS_V1', castle: 1, realm: 1, stages: [stage({ build: 1, collect: 500 }, gift(700, 500, 200, { SPEED_BUILD_15M: 1 })), stage({ build: 3, collect: 2500 }, gift(1500, 1300, 400, { SPEED_BUILD_15M: 2 })), stage({ build: 6, collect: 7500 }, gift(3500, 3000, 900, { FORGE_MATERIAL: 2 }))] },
    { id: 'HARVEST_FAIR_V1', castle: 1, realm: 1, stages: [stage({ collect: 1500, build: 1 }, gift(600, 700, 200, { SPEED_5M: 2 })), stage({ collect: 6000, build: 3 }, gift(1800, 2100, 550, { SPEED_30M: 1 })), stage({ collect: 18000, build: 5 }, gift(4000, 4500, 1200, { REFINE_MATERIAL: 2 }))] },
    { id: 'SCHOLARS_FORUM_V1', castle: 2, realm: 2, stages: [stage({ research: 1, collect: 1000 }, gift(600, 800, 250, { SPEED_RESEARCH_15M: 1 })), stage({ research: 3, collect: 5000 }, gift(1800, 2300, 600, { SPEED_RESEARCH_15M: 2 })), stage({ research: 6, collect: 15000 }, gift(4200, 5000, 1400, { HERO_XP_BOOK: 3 }))] },
    { id: 'CARAVAN_FAIR_V1', castle: 2, realm: 2, stages: [stage({ explore: 1, collect: 1000 }, gift(700, 700, 350, { FORGE_MATERIAL: 1 })), stage({ explore: 3, collect: 5000 }, gift(2000, 2000, 850, { SPEED_30M: 1 })), stage({ explore: 6, collect: 15000 }, gift(4500, 4500, 2000, { REFINE_MATERIAL: 2 }))] },
    { id: 'ROYAL_MUSTER_FAIR_V1', castle: 3, realm: 3, stages: [stage({ train: 50, promote: 10 }, gift(1000, 650, 300, { SPEED_TRAIN_15M: 1 })), stage({ train: 200, promote: 50 }, gift(2400, 1800, 700, { SPEED_PROMOTE_15M: 2 })), stage({ train: 600, promote: 200 }, gift(5500, 4500, 1600, { DEVELOPMENT_MEDAL: 1 }))] },
    { id: 'HERO_REVIEW_V1', castle: 4, realm: 4, stages: [stage({ hero: 1, research: 1 }, gift(700, 700, 350, { HERO_XP_BOOK: 2 })), stage({ hero: 3, research: 3 }, gift(2200, 2200, 900, { HERO_XP_BOOK: 3 })), stage({ hero: 6, research: 6 }, gift(4800, 4800, 1800, { REFINE_MATERIAL: 3 }))] }
];
const occasionTemplate = (id) => exports.OCCASIONS.find(t => t.id === id);
exports.occasionTemplate = occasionTemplate;
const HOUR = 3600000, CYCLE = 72 * HOUR, DURATION = 48 * HOUR, HISTORY = 10;
const fail = (reason) => { throw Error(reason); };
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const windowId = (w) => w.template + '-' + w.startAtMs + '-' + w.endAtMs;
exports.windowId = windowId;
const validEventId = (id) => typeof id === 'string' && id.length <= 100 && /^[A-Z_0-9]+-[0-9]+-[0-9]+$/.test(id);
exports.validEventId = validEventId;
const key = (t, i) => t + ':' + i;
const allKeys = new Set(exports.OCCASIONS.flatMap(t => t.stages.map((_, i) => key(t.id, i + 1))));
function checkedWindow(x) {
    if (!exact(x, ['template', 'startAtMs', 'endAtMs']) || !(0, exports.occasionTemplate)(x.template) || !int(x.startAtMs) || !int(x.endAtMs) || x.endAtMs - x.startAtMs < 24 * HOUR || x.endAtMs - x.startAtMs > 7 * 24 * HOUR)
        return fail('OCCASION_CALENDAR_INTEGRITY');
    return x;
}
function checkCalendar(x) {
    if (!exact(x, ['version', 'revision', 'windows']) || x.version !== 1 || !int(x.revision, 1) || !Array.isArray(x.windows) || x.windows.length > 24)
        return fail('OCCASION_CALENDAR_INTEGRITY');
    let end = -1;
    for (const raw of x.windows) {
        const w = checkedWindow(raw);
        if (w.startAtMs < end)
            return fail('OCCASION_CALENDAR_INTEGRITY');
        end = w.endAtMs;
    }
    return x;
}
/** Only future windows may be introduced. A currently open one retains its exact terms. */
function nextCalendar(previous, future, expectedRevision, now) {
    if (!int(now) || !int(expectedRevision) || expectedRevision !== (previous?.revision ?? 0) || !Array.isArray(future))
        return fail('OCCASION_CALENDAR_CONFLICT');
    const current = (previous ? checkCalendar(previous).windows : defaultCalendar(now)).find(w => w.startAtMs <= now && now < w.endAtMs);
    const futureWindows = future.map(checkedWindow);
    if (futureWindows.some(w => w.startAtMs <= now))
        return fail('OCCASION_CALENDAR_FUTURE_ONLY');
    return checkCalendar({ version: 1, revision: expectedRevision + 1, windows: [...(current ? [current] : []), ...futureWindows] });
}
function defaultCalendar(now) {
    if (!int(now, 0, Number.MAX_SAFE_INTEGER - 5 * CYCLE))
        return fail('INVALID_TIME');
    const cycle = Math.floor(now / CYCLE);
    return Array.from({ length: 5 }, (_, i) => cycle + i - 1).filter(i => i >= 0).map(i => ({ template: exports.OCCASIONS[i % exports.OCCASIONS.length].id, startAtMs: i * CYCLE, endAtMs: i * CYCLE + DURATION }));
}
/** Each newly founded realm starts at cycle zero, regardless of global calendar age. */
function foundingCalendar(openedAtMs, now) {
    if (!int(openedAtMs, 0, now) || !int(now, 0, Number.MAX_SAFE_INTEGER - 5 * CYCLE))
        return fail('INVALID_TIME');
    const cycle = Math.floor((now - openedAtMs) / CYCLE);
    return Array.from({ length: 5 }, (_, i) => cycle + i - 1).filter(i => i >= 0).map(i => ({ template: exports.OCCASIONS[i % exports.OCCASIONS.length].id, startAtMs: openedAtMs + i * CYCLE, endAtMs: openedAtMs + i * CYCLE + DURATION }));
}
const reached = (t, p) => t.stages.filter(s => Object.entries(s.requires).every(([k, v]) => (p[k] ?? 0) >= v)).length;
function checkEnrollment(x) {
    if (!exact(x, ['template', 'startAtMs', 'endAtMs', 'id', 'joinedAtMs', 'progress', 'achieved']))
        return fail('OCCASION_INTEGRITY');
    const w = checkedWindow({ template: x.template, startAtMs: x.startAtMs, endAtMs: x.endAtMs });
    if (x.id !== (0, exports.windowId)(w) || !int(x.joinedAtMs, w.startAtMs, w.endAtMs - 1) || !plain(x.progress) || !int(x.achieved, 0, 3))
        return fail('OCCASION_INTEGRITY');
    const t = (0, exports.occasionTemplate)(w.template), cap = t.stages[2].requires;
    for (const [k, v] of Object.entries(x.progress))
        if (!Object.hasOwn(cap, k) || !int(v, 1, cap[k]))
            return fail('OCCASION_INTEGRITY');
    if (reached(t, x.progress) !== x.achieved)
        return fail('OCCASION_INTEGRITY');
    return x;
}
function checkOccasions(a, mode) {
    const x = a?.occasions;
    if (x === undefined)
        return;
    if (!exact(x, ['mode', 'active', 'history', 'earned', 'claimed']) || !['PERSONAL', 'SHARED'].includes(x.mode) || (mode && x.mode !== mode) || !Array.isArray(x.history) || x.history.length > HISTORY || !plain(x.earned) || !plain(x.claimed))
        return fail('OCCASION_INTEGRITY');
    const active = checkEnrollment(x.active), observed = {}, observedProgress = {};
    let end = -1;
    for (const raw of [...x.history, active]) {
        const e = checkEnrollment(raw);
        if (e.startAtMs < end)
            return fail('OCCASION_INTEGRITY');
        end = e.endAtMs;
        for (const [k, v] of Object.entries(e.progress))
            observedProgress[k] = (observedProgress[k] ?? 0) + v;
        for (let i = 1; i <= e.achieved; i++)
            observed[key(e.template, i)] = (observed[key(e.template, i)] ?? 0) + 1;
    }
    const earned = x.earned, claimed = x.claimed;
    for (const [k, v] of Object.entries(earned))
        if (!allKeys.has(k) || !int(v, 1, Math.floor(active.endAtMs / (24 * HOUR))))
            return fail('OCCASION_INTEGRITY');
    for (const [k, v] of Object.entries(claimed))
        if (!allKeys.has(k) || !int(v, 1, earned[k] ?? 0))
            return fail('OCCASION_INTEGRITY');
    const required = {};
    let joined = 0;
    for (const t of exports.OCCASIONS) {
        joined += earned[key(t.id, 1)] ?? 0;
        for (let i = 1; i <= 3; i++) {
            const n = earned[key(t.id, i)] ?? 0, next = earned[key(t.id, i + 1)] ?? 0;
            if (n < (observed[key(t.id, i)] ?? 0) || next > n)
                return fail('OCCASION_INTEGRITY');
            for (const [k, v] of Object.entries(t.stages[i - 1].requires))
                required[k] = (required[k] ?? 0) + (n - next) * v;
        }
    }
    if (!int(joined, 0, Math.floor(active.endAtMs / (24 * HOUR))))
        return fail('OCCASION_INTEGRITY');
    for (const k of new Set([...Object.keys(required), ...Object.keys(observedProgress)]))
        if (Math.max(required[k] ?? 0, observedProgress[k] ?? 0) > (a?.counts[k] ?? 0))
            return fail('OCCASION_INTEGRITY');
    return x;
}
function eligible(s, w) { const t = (0, exports.occasionTemplate)(w.template); return s.buildings.CASTLE >= t.castle && (0, realm_1.realmLevelForState)(s) >= t.realm; }
function enrollOccasion(s, id, now, calendar, mode) {
    const w = calendar.find(w => (0, exports.windowId)(w) === id && w.startAtMs <= now && now < w.endAtMs);
    if (!w)
        return fail('OCCASION_WINDOW_CHANGED');
    if (!eligible(s, w))
        return fail('OCCASION_LOCKED');
    const a = s.activities, old = checkOccasions(a, mode);
    if (old && old.active.endAtMs > w.startAtMs)
        return fail('OCCASION_ALREADY_ENROLLED');
    a.occasions = { mode, active: { ...w, id, joinedAtMs: now, progress: {}, achieved: 0 }, history: old ? [...old.history, old.active].slice(-HISTORY) : [], earned: old?.earned ?? {}, claimed: old?.claimed ?? {} };
}
function recordOccasion(a, k, n, at) {
    const l = a.occasions;
    if (!l)
        return;
    const e = l.active;
    if (at < e.joinedAtMs || at >= e.endAtMs || !int(n, 1))
        return;
    const t = (0, exports.occasionTemplate)(e.template), max = t.stages[2].requires[k];
    if (max === undefined)
        return;
    e.progress[k] = Math.min(max, (e.progress[k] ?? 0) + Math.min(n, max));
    const hit = reached(t, e.progress);
    for (let i = e.achieved + 1; i <= hit; i++) {
        const id = key(e.template, i);
        l.earned[id] = (l.earned[id] ?? 0) + 1;
    }
    e.achieved = hit;
}
function occasionGift(a, t, tier, ordinal) {
    const l = checkOccasions(a), r = (0, exports.occasionTemplate)(t), k = key(t, tier);
    if (!l || !r || !int(tier, 1, 3) || (l.claimed[k] ?? 0) + 1 !== ordinal || ordinal > (l.earned[k] ?? 0))
        return fail('OCCASION_REWARD_NOT_AVAILABLE');
    l.claimed[k] = ordinal;
    return r.stages[tier - 1].reward;
}
function occasionHonors(a) {
    const l = checkOccasions(a), earned = l?.earned ?? {};
    return { stages: Object.values(earned).reduce((n, v) => n + v, 0), completed: exports.OCCASIONS.reduce((n, t) => n + (earned[key(t.id, 3)] ?? 0), 0), breadth: exports.OCCASIONS.filter(t => (earned[key(t.id, 3)] ?? 0) > 0).length };
}
function occasionView(s, now, calendar = s.sharedRealmPoints === undefined ? defaultCalendar(now) : []) {
    const l = checkOccasions(s.activities), e = l?.active;
    const windows = calendar.filter(w => w.endAtMs > now).map(w => { const t = (0, exports.occasionTemplate)(w.template); return { ...w, id: (0, exports.windowId)(w), castle: t.castle, realm: t.realm, status: now < w.startAtMs ? 'UPCOMING' : 'OPEN', eligible: eligible(s, w), canEnroll: w.startAtMs <= now && now < w.endAtMs && eligible(s, w) && (!e || e.endAtMs <= w.startAtMs), stages: t.stages }; });
    const active = e ? { ...e, status: now < e.endAtMs ? 'OPEN' : 'CLOSED', stages: (0, exports.occasionTemplate)(e.template).stages.map((st, i) => ({ ...st, tier: i + 1, achieved: e.achieved > i })) } : null;
    const rewards = exports.OCCASIONS.flatMap(t => t.stages.map((st, i) => { const k = key(t.id, i + 1), earned = l?.earned[k] ?? 0, claimed = l?.claimed[k] ?? 0; return { template: t.id, tier: i + 1, earned, claimed, available: earned - claimed, claimNumber: claimed + 1, reward: st.reward }; }));
    return { windows, active, history: l?.history ?? [], honors: occasionHonors(s.activities), rewards, available: rewards.reduce((n, r) => n + r.available, 0) };
}
exports.COMMUNITY_TARGETS = [2, 3, 5];
function emptyPublic(w) { return { window: { template: w.template, startAtMs: w.startAtMs, endAtMs: w.endAtMs }, participants: 0, tiers: [0, 0, 0], revision: 0 }; }
function checkPublic(raw, w) {
    if (!exact(raw, ['window', 'participants', 'tiers', 'revision']) || (0, exports.windowId)(checkedWindow(raw.window)) !== (0, exports.windowId)(w) || !int(raw.participants) || !Array.isArray(raw.tiers) || raw.tiers.length !== 3 || !int(raw.revision, raw.participants, Math.min(Number.MAX_SAFE_INTEGER, Number(raw.participants) * 4)))
        return fail('OCCASION_PUBLIC_INTEGRITY');
    let max = raw.participants;
    for (const n of raw.tiers) {
        if (!int(n, 0, max))
            return fail('OCCASION_PUBLIC_INTEGRITY');
        max = n;
    }
    return raw;
}
function publicUpdate(publicDoc, prior, e) {
    const p = structuredClone(checkPublic(publicDoc, e));
    checkEnrollment(e);
    if (prior !== undefined && (!exact(prior, ['joinedAtMs', 'achieved']) || prior.joinedAtMs !== e.joinedAtMs || !int(prior.achieved, 0, e.achieved) || p.participants < 1 || p.tiers.slice(0, Number(prior.achieved)).some(n => n < 1)))
        return fail('OCCASION_PUBLIC_INTEGRITY');
    const old = prior;
    const changed = !old || old.achieved < e.achieved;
    if (!old)
        p.participants++;
    for (let i = old?.achieved ?? 0; i < e.achieved; i++)
        p.tiers[i]++;
    if (changed)
        p.revision++;
    return { ledger: checkPublic(p, e), mark: { joinedAtMs: e.joinedAtMs, achieved: e.achieved }, changed };
}
function publicView(p) { return { ...p, id: (0, exports.windowId)(p.window), milestones: p.tiers.map((count, i) => ({ tier: i + 1, count, target: exports.COMMUNITY_TARGETS[i], reached: count >= exports.COMMUNITY_TARGETS[i] })) }; }

},
"./daily":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dayId = exports.dailyId = exports.DAILY = void 0;
exports.recordDaily = recordDaily;
exports.dailyView = dailyView;
exports.dailyGift = dailyGift;
exports.checkDaily = checkDaily;
const DAY = 86400000;
const reward = (wheat, iron, gold, items = {}) => ({ resources: { wheat, iron, gold }, items });
exports.DAILY = {
    BUILD_1: { counter: 'build', target: 1, reward: reward(250, 200, 80, { SPEED_5M: 1 }) },
    COLLECT_1500: { counter: 'collect', target: 1500, reward: reward(200, 200, 100) },
    TRAIN_25: { counter: 'train', target: 25, reward: reward(300, 200, 100) },
    RESEARCH_1: { counter: 'research', target: 1, reward: reward(250, 200, 100) },
    EXPLORE_1: { counter: 'explore', target: 1, reward: reward(150, 150, 100) },
    HERO_1: { counter: 'hero', target: 1, reward: reward(150, 100, 150, { HERO_XP_BOOK: 1 }) },
};
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const ids = Object.keys(exports.DAILY);
const dailyId = (raw) => typeof raw === 'string' && Object.hasOwn(exports.DAILY, raw);
exports.dailyId = dailyId;
const dayId = (now) => Math.floor(now / DAY);
exports.dayId = dayId;
function at(a, now) {
    const day = (0, exports.dayId)(now), d = a.daily;
    return !d ? { day, progress: {}, earned: {}, claimed: {} } : day > d.day ? { day, progress: {}, earned: { ...d.earned }, claimed: { ...d.claimed } } : d;
}
function recordDaily(a, counter, amount, now) {
    const keys = ids.filter(id => exports.DAILY[id].counter === counter);
    if (!keys.length || amount <= 0)
        return;
    const d = at(a, now);
    if ((0, exports.dayId)(now) !== d.day)
        return;
    for (const id of keys) {
        const old = d.progress[id] ?? 0, target = exports.DAILY[id].target, v = Math.min(target, old + amount);
        d.progress[id] = v;
        if (old < target && v === target) {
            const n = (d.earned[id] ?? 0) + 1;
            if (!int(n))
                throw Error('DAILY_LEDGER_INTEGRITY');
            d.earned[id] = n;
        }
    }
    a.daily = d;
}
function dailyView(a, now) {
    const d = at(a, now);
    const tasks = ids.map(id => ({ id, ...exports.DAILY[id], progress: d.progress[id] ?? 0, earned: d.earned[id] ?? 0, claimed: d.claimed[id] ?? 0, available: (d.earned[id] ?? 0) - (d.claimed[id] ?? 0), claimNumber: (d.claimed[id] ?? 0) + 1 }));
    return { day: d.day, endsAtMs: (d.day + 1) * DAY, tasks, available: tasks.reduce((n, t) => n + t.available, 0) };
}
function dailyGift(a, raw, ordinal) {
    if (!(0, exports.dailyId)(raw))
        throw Error('INVALID_DAILY_TASK');
    const d = a.daily, claimed = d?.claimed[raw] ?? 0, earned = d?.earned[raw] ?? 0;
    if (!d || earned <= claimed)
        throw Error('DAILY_REWARD_UNAVAILABLE');
    if (!int(ordinal, 1) || ordinal !== claimed + 1)
        throw Error('DAILY_CLAIM_CHANGED');
    d.claimed[raw] = ordinal;
    return structuredClone(exports.DAILY[raw].reward);
}
function checkDaily(raw, lifetime) {
    if (raw === undefined)
        return;
    if (!map(raw) || !int(raw.day) || !map(raw.progress) || !map(raw.earned) || !map(raw.claimed))
        throw Error('DAILY_LEDGER_INTEGRITY');
    const { progress, earned, claimed } = raw;
    for (const [k, v] of Object.entries(progress))
        if (!(0, exports.dailyId)(k) || !int(v, 0, exports.DAILY[k].target))
            throw Error('DAILY_LEDGER_INTEGRITY');
    for (const ledger of [earned, claimed])
        for (const [k, v] of Object.entries(ledger))
            if (!(0, exports.dailyId)(k) || !int(v, 0, Number(raw.day) + 1))
                throw Error('DAILY_LEDGER_INTEGRITY');
    for (const id of ids) {
        const e = Number(earned[id] ?? 0), c = Number(claimed[id] ?? 0);
        if (c > e || (progress[id] === exports.DAILY[id].target && e === 0))
            throw Error('DAILY_LEDGER_INTEGRITY');
        if (lifetime) {
            const total = lifetime[exports.DAILY[id].counter] ?? 0, target = exports.DAILY[id].target, p = Number(progress[id] ?? 0);
            if (e > Math.floor(total / target) || p > total || (p < target && p > total - e * target))
                throw Error('DAILY_LEDGER_INTEGRITY');
        }
    }
}

},
"./provinces":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.provinceDirectory = exports.provinceWork = exports.validProvince = exports.PROVINCE_WORKS = exports.PROVINCE_COUNT = exports.PROVINCE_SIZE = void 0;
exports.provinceAt = provinceAt;
exports.provinceBounds = provinceBounds;
exports.emptyProvince = emptyProvince;
exports.checkProvince = checkProvince;
exports.parseProvinceCommand = parseProvinceCommand;
exports.checkProvincePlayer = checkProvincePlayer;
exports.localProvince = localProvince;
exports.provinceView = provinceView;
exports.provinceBonuses = provinceBonuses;
exports.provinceTransition = provinceTransition;
const realm_1 = require("./realm");
const world_1 = require("./world");
const logistics_1 = require("./logistics");
exports.PROVINCE_SIZE = logistics_1.REGION_SIZE, exports.PROVINCE_COUNT = logistics_1.REGION_COUNT;
const res = (wheat, iron, gold) => ({ wheat, iron, gold });
const st = (castle, realm, activity, orders, minutes, w, i, g, item) => ({ castle, realm, activity, orders, durationMs: minutes * 60000, cost: res(w, i, g), reward: { resources: res(Math.floor(w / 2), Math.floor(i / 2), Math.floor(g / 2)), items: item } });
exports.PROVINCE_WORKS = [
    { id: 'ROADS_V1', counter: 'explore', property: 'BUILD', stages: [
            st(2, 1, 1, 2, 5, 600, 300, 100, { SPEED_BUILD_15M: 1 }), st(5, 3, 4, 3, 20, 2000, 1200, 500, { SPEED_BUILD_15M: 2 }), st(10, 8, 12, 4, 60, 6500, 4000, 1500, { DEVELOPMENT_MEDAL: 1 }), st(15, 15, 30, 5, 180, 18000, 12000, 4000, { DEVELOPMENT_MEDAL: 2 })
        ] },
    { id: 'IRRIGATION_V1', counter: 'collect', property: 'WHEAT', stages: [
            st(2, 1, 1500, 2, 5, 500, 400, 100, { SPEED_5M: 1 }), st(5, 3, 10000, 3, 20, 1800, 1800, 400, { SPEED_30M: 1 }), st(10, 8, 40000, 4, 60, 5500, 6000, 1200, { FORGE_MATERIAL: 2 }), st(15, 15, 100000, 5, 180, 15000, 17000, 3500, { DEVELOPMENT_MEDAL: 2 })
        ] },
    { id: 'ARCHIVE_V1', counter: 'research', property: 'RESEARCH', stages: [
            st(3, 2, 1, 2, 5, 400, 600, 150, { HERO_XP_BOOK: 1 }), st(6, 4, 3, 3, 25, 1800, 2400, 600, { SPEED_RESEARCH_15M: 2 }), st(11, 9, 8, 4, 75, 5500, 7000, 1800, { REFINE_MATERIAL: 2 }), st(16, 16, 18, 5, 210, 14000, 19000, 4500, { DEVELOPMENT_MEDAL: 2 })
        ] },
    { id: 'CLINIC_V1', counter: 'build', property: 'HEAL', stages: [
            st(3, 2, 2, 2, 5, 500, 500, 150, { SPEED_5M: 2 }), st(6, 4, 6, 3, 25, 2200, 1800, 500, { SPEED_HEAL_15M: 1 }), st(11, 9, 18, 4, 75, 6500, 5000, 1500, { SPEED_HEAL_15M: 3 }), st(16, 16, 40, 5, 210, 19000, 14000, 4000, { DEVELOPMENT_MEDAL: 2 })
        ] }
];
const keys = ['wheat', 'iron', 'gold'];
const integer = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const exact = (v, fields) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === fields.length && fields.every(k => Object.hasOwn(v, k));
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function need(ok, reason = 'PROVINCE_INTEGRITY') { if (!ok)
    throw Error(reason); }
const validProvince = (p) => integer(p, 0, exports.PROVINCE_COUNT - 1);
exports.validProvince = validProvince;
const provinceWork = (id) => exports.PROVINCE_WORKS.find(w => w.id === id);
exports.provinceWork = provinceWork;
function provinceAt(x, y) { need((0, world_1.validCoord)(x) && (0, world_1.validCoord)(y), 'INVALID_PROVINCE'); return (0, logistics_1.regionAt)(x, y); }
function provinceBounds(region) { need((0, exports.validProvince)(region), 'INVALID_PROVINCE'); const x = (region % 4) * exports.PROVINCE_SIZE, y = Math.floor(region / 4) * exports.PROVINCE_SIZE; return { minX: x, maxX: x + 249, minY: y, maxY: y + 249 }; }
const provinceDirectory = () => Array.from({ length: exports.PROVINCE_COUNT }, (_, region) => ({ region, ...provinceBounds(region) }));
exports.provinceDirectory = provinceDirectory;
const key = (work, tier) => work + ':' + tier;
const limit = (m, d) => m === 'PERSONAL' ? 1 : d.orders;
function emptyProvince(region, mode) { need((0, exports.validProvince)(region) && (mode === 'PERSONAL' || mode === 'SHARED')); return { region, mode, revision: 0, works: Object.fromEntries(exports.PROVINCE_WORKS.map(w => [w.id, []])) }; }
function checkProvince(raw, region, mode) {
    need(exact(raw, ['region', 'mode', 'revision', 'works']) && raw.region === region && raw.mode === mode && integer(raw.revision, 0, 256) && exact(raw.works, exports.PROVINCE_WORKS.map(w => w.id)));
    let total = 0;
    for (const w of exports.PROVINCE_WORKS) {
        const rows = raw.works[w.id];
        need(Array.isArray(rows) && rows.length <= w.stages.length);
        let priorEnd = 0;
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i], d = w.stages[i], target = limit(mode, d);
            need(exact(r, ['orders', 'firstAtMs', 'lastAtMs', 'readyAtMs']) && integer(r.orders, 1, target) && integer(r.firstAtMs, priorEnd) && integer(r.lastAtMs, r.firstAtMs) && integer(r.readyAtMs));
            need((r.orders === target && r.readyAtMs === r.lastAtMs + d.durationMs) || (r.orders < target && r.readyAtMs === 0 && i === rows.length - 1));
            if (r.orders === 1)
                need(r.firstAtMs === r.lastAtMs);
            priorEnd = r.readyAtMs;
            total += r.orders;
        }
    }
    need(total === raw.revision);
    return raw;
}
function parseProvinceCommand(raw) {
    need(exact(raw, ['type', 'region', 'work', 'tier']) && (raw.type === 'PLEDGE' || raw.type === 'CLAIM') && (0, exports.validProvince)(raw.region) && !!(0, exports.provinceWork)(raw.work) && integer(raw.tier, 1, 4), 'INVALID_PROVINCE_COMMAND');
    return { type: raw.type, region: raw.region, work: raw.work, tier: raw.tier };
}
function checkProvincePlayer(s, expected) {
    const data = s.province;
    if (data === undefined)
        return;
    need(s.home && (0, world_1.validCoord)(s.home.x) && (0, world_1.validCoord)(s.home.y) && map(data) && (data.mode === 'PERSONAL' || data.mode === 'SHARED') && (!expected || data.mode === expected) && map(data.entries));
    need(exact(data, data.mode === 'PERSONAL' ? ['mode', 'entries', 'local'] : ['mode', 'entries']));
    const entries = data.entries;
    need(Object.keys(entries).length <= 16);
    for (const [k, e] of Object.entries(entries)) {
        const [id, t, ...rest] = k.split(':'), w = (0, exports.provinceWork)(id), tier = Number(t);
        need(!rest.length && w && integer(tier, 1, 4) && key(id, tier) === k && exact(e, ['region', 'pledgedAtMs', 'claimedAtMs']) && (0, exports.validProvince)(e.region) && integer(e.pledgedAtMs, 0, s.production.atMs) && (e.claimedAtMs === null || integer(e.claimedAtMs, e.pledgedAtMs + w.stages[tier - 1].durationMs, s.production.atMs)));
        // A player may join higher communal levels independently. Each stage can be pledged only once realm-wide.
        need(s.buildings.CASTLE >= w.stages[tier - 1].castle && (s.activities?.counts[w.counter] ?? 0) >= w.stages[tier - 1].activity);
    }
    if (data.mode === 'PERSONAL') {
        const region = provinceAt(s.home.x, s.home.y), ledger = checkProvince(data.local, region, 'PERSONAL');
        need(Object.keys(entries).length === ledger.revision);
        for (const w of exports.PROVINCE_WORKS)
            for (const [i, r] of ledger.works[w.id].entries()) {
                const e = entries[key(w.id, i + 1)];
                need(e && e.region === region && e.pledgedAtMs === r.firstAtMs && (e.claimedAtMs === null || e.claimedAtMs >= r.readyAtMs));
            }
    }
}
function localProvince(s) { if (!s.home)
    return null; const region = provinceAt(s.home.x, s.home.y); return s.province?.mode === 'PERSONAL' ? checkProvince(s.province.local, region, 'PERSONAL') : emptyProvince(region, 'PERSONAL'); }
const entries = (s) => s.province?.entries ?? {};
const funded = (r, now) => !!r && r.readyAtMs > 0 && r.readyAtMs <= now;
function blockers(s, l, w, tier, now) {
    const d = w.stages[tier - 1], rows = l.works[w.id], r = rows[tier - 1], own = entries(s)[key(w.id, tier)], result = [];
    if (!s.home)
        result.push('JOIN_WORLD_REQUIRED');
    if (own)
        result.push('PROVINCE_ALREADY_PLEDGED');
    if (tier > 1 && !funded(rows[tier - 2], now))
        result.push('PROVINCE_PREVIOUS_REQUIRED');
    if (r && r.orders >= limit(l.mode, d))
        result.push('PROVINCE_STAGE_FUNDED');
    if (s.buildings.CASTLE < d.castle)
        result.push('CASTLE_LEVEL_REQUIRED');
    if ((0, realm_1.realmLevelForState)(s) < d.realm)
        result.push('REALM_LEVEL_REQUIRED');
    if ((s.activities?.counts[w.counter] ?? 0) < d.activity)
        result.push('PROVINCE_ACTIVITY_REQUIRED');
    if (keys.some(k => s.resources[k] < d.cost[k]))
        result.push('INSUFFICIENT_RESOURCES');
    return result;
}
function provinceView(s, l, now) {
    checkProvince(l, l.region, l.mode);
    checkProvincePlayer(s, l.mode);
    return { mode: l.mode, region: l.region, bounds: provinceBounds(l.region), revision: l.revision, home: s.home ? provinceAt(s.home.x, s.home.y) : null, serverTimeMs: now,
        directory: (0, exports.provinceDirectory)(), participations: Object.entries(entries(s)).map(([k, e]) => ({ work: k.split(':')[0], tier: Number(k.split(':')[1]), ...e })),
        works: exports.PROVINCE_WORKS.map(w => ({ id: w.id, counter: w.counter, property: w.property, stages: w.stages.map((d, i) => {
                const tier = i + 1, r = l.works[w.id][i], own = entries(s)[key(w.id, tier)], b = blockers(s, l, w, tier, now);
                if (own?.region === l.region) {
                    need(r && own.pledgedAtMs >= r.firstAtMs && own.pledgedAtMs <= r.lastAtMs && (own.claimedAtMs === null || (r.readyAtMs > 0 && own.claimedAtMs >= r.readyAtMs)));
                }
                return { tier, ...d, target: limit(l.mode, d), fundedOrders: r?.orders ?? 0, readyAtMs: r?.readyAtMs ?? 0, phase: funded(r, now) ? 'COMPLETE' : r?.readyAtMs ? 'BUILDING' : i > 0 && !funded(l.works[w.id][i - 1], now) ? 'LOCKED' : 'FUNDING',
                    own: own ?? null, activityProgress: s.activities?.counts[w.counter] ?? 0, blockers: b, canPledge: b.length === 0, canClaim: own?.region === l.region && own.claimedAtMs === null && funded(r, now) };
            }) })) };
}
function provinceBonuses(s) { return exports.PROVINCE_WORKS.map(w => ({ property: w.property, value: w.stages.reduce((n, _, i) => n + (entries(s)[key(w.id, i + 1)]?.claimedAtMs != null ? 1 : 0), 0), source: 'PROVINCE:' + w.id })); }
function provinceTransition(s, l, raw, now) {
    const a = parseProvinceCommand(raw);
    need(integer(now) && a.region === l.region);
    checkProvince(l, a.region, l.mode);
    checkProvincePlayer(s, l.mode);
    need(s.home, 'JOIN_WORLD_REQUIRED');
    if (l.mode === 'PERSONAL')
        need(a.region === provinceAt(s.home.x, s.home.y), 'INVALID_PROVINCE');
    const w = (0, exports.provinceWork)(a.work), d = w.stages[a.tier - 1], k = key(w.id, a.tier), rows = l.works[w.id], old = rows[a.tier - 1];
    const ledger = structuredClone(l), p = structuredClone(s.province ?? { mode: l.mode, entries: {} }), rowsNext = ledger.works[w.id];
    if (a.type === 'PLEDGE') {
        const b = blockers(s, l, w, a.tier, now);
        need(!b.length, b[0]);
        need(!old || now >= old.lastAtMs, 'PROVINCE_TIME_CHANGED');
        const total = (old?.orders ?? 0) + 1;
        rowsNext[a.tier - 1] = { orders: total, firstAtMs: old?.firstAtMs ?? now, lastAtMs: now, readyAtMs: total === limit(l.mode, d) ? now + d.durationMs : 0 };
        ledger.revision++;
        p.entries[k] = { region: l.region, pledgedAtMs: now, claimedAtMs: null };
    }
    else {
        const e = p.entries[k];
        need(e && e.region === l.region && e.claimedAtMs === null, 'PROVINCE_REWARD_UNAVAILABLE');
        need(old && e.pledgedAtMs >= old.firstAtMs && e.pledgedAtMs <= old.lastAtMs, 'PROVINCE_INTEGRITY');
        need(funded(old, now), 'PROVINCE_NOT_COMPLETE');
        e.claimedAtMs = now;
    }
    if (l.mode === 'PERSONAL')
        p.local = ledger;
    return { ledger, player: p, cost: a.type === 'PLEDGE' ? structuredClone(d.cost) : res(0, 0, 0), gift: a.type === 'CLAIM' ? structuredClone(d.reward) : null };
}

},
"./season":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seasonRoute = exports.SEASON_ROUTES = exports.SEASON_HISTORY_LIMIT = exports.SEASON_WEEK_MS = exports.SEASON_REALM_LEVEL = void 0;
exports.seasonWeek = seasonWeek;
exports.checkSeason = checkSeason;
exports.validateSeasonCatalog = validateSeasonCatalog;
exports.enrollSeason = enrollSeason;
exports.recordSeason = recordSeason;
exports.seasonGift = seasonGift;
exports.seasonView = seasonView;
const realm_1 = require("./realm");
const catalog_1 = require("./catalog");
exports.SEASON_REALM_LEVEL = 25, exports.SEASON_WEEK_MS = 604800000, exports.SEASON_HISTORY_LIMIT = 8;
const MONDAY_SHIFT = 259200000;
const gift = (wheat, iron, gold, items) => ({ resources: { wheat, iron, gold }, items });
// IDs are reward versions; future revisions add a new ID, never edit a previously earned reward.
exports.SEASON_ROUTES = [
    { id: 'ROYAL_WORKS_V1', castle: 4, stages: [
            { requires: { build: 2, collect: 6000 }, reward: gift(1200, 1000, 300, { SPEED_BUILD_15M: 1 }) },
            { requires: { build: 5, collect: 20000 }, reward: gift(3500, 3000, 900, { SPEED_BUILD_15M: 2 }) },
            { requires: { build: 9, collect: 50000 }, reward: gift(8000, 7000, 2200, { DEVELOPMENT_MEDAL: 1 }) }
        ] },
    { id: 'HARVEST_ROADS_V1', castle: 3, stages: [
            { requires: { collect: 8000, explore: 2 }, reward: gift(1000, 1000, 400, { FORGE_MATERIAL: 1 }) },
            { requires: { collect: 30000, explore: 5 }, reward: gift(3000, 3000, 1200, { SPEED_30M: 1 }) },
            { requires: { collect: 75000, explore: 10 }, reward: gift(7500, 6500, 3000, { REFINE_MATERIAL: 2 }) }
        ] },
    { id: 'HOUSE_OF_KNOWLEDGE_V1', castle: 6, stages: [
            { requires: { research: 2, hero: 1 }, reward: gift(1200, 1000, 400, { HERO_XP_BOOK: 2 }) },
            { requires: { research: 4, hero: 3 }, reward: gift(3500, 3000, 1000, { SPEED_RESEARCH_15M: 2 }) },
            { requires: { research: 8, hero: 6 }, reward: gift(7500, 6500, 2500, { REFINE_MATERIAL: 3 }) }
        ] },
    { id: 'ROYAL_MUSTER_V1', castle: 8, stages: [
            { requires: { train: 100, promote: 50 }, reward: gift(1600, 1100, 400, { SPEED_TRAIN_15M: 1 }) },
            { requires: { train: 400, promote: 150 }, reward: gift(4000, 2800, 1200, { SPEED_PROMOTE_15M: 2 }) },
            { requires: { train: 1000, promote: 400 }, reward: gift(9000, 6500, 2800, { DEVELOPMENT_MEDAL: 1 }) }
        ] }
];
const seasonRoute = (id) => exports.SEASON_ROUTES.find(r => r.id === id);
exports.seasonRoute = seasonRoute;
const fail = (reason) => { throw Error(reason); };
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const integer = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const exact = (v, keys) => plain(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const keyFor = (route, tier) => route + ':' + tier;
const allKeys = new Set(exports.SEASON_ROUTES.flatMap(r => r.stages.map((_, i) => keyFor(r.id, i + 1))));
function seasonWeek(now) { if (!integer(now, 0, Number.MAX_SAFE_INTEGER - MONDAY_SHIFT - exports.SEASON_WEEK_MS))
    return fail('INVALID_TIME'); return Math.floor((now + MONDAY_SHIFT) / exports.SEASON_WEEK_MS); }
const weekStart = (week) => week * exports.SEASON_WEEK_MS - MONDAY_SHIFT;
function reached(route, progress) { let n = 0; for (const stage of route.stages) {
    if (!Object.entries(stage.requires).every(([k, v]) => (progress[k] ?? 0) >= v))
        break;
    n++;
} return n; }
function checkEnrollment(raw) {
    if (!exact(raw, ['week', 'route', 'joinedAtMs', 'progress', 'achieved']) || !integer(raw.week) || !integer(raw.joinedAtMs) || seasonWeek(raw.joinedAtMs) !== raw.week || !plain(raw.progress) || !integer(raw.achieved, 0, 3))
        return fail('SEASON_INTEGRITY');
    const r = (0, exports.seasonRoute)(raw.route);
    if (!r)
        return fail('SEASON_INTEGRITY');
    const max = r.stages.at(-1).requires;
    for (const [k, v] of Object.entries(raw.progress)) {
        if (!Object.hasOwn(max, k) || !integer(v, 0, max[k]))
            return fail('SEASON_INTEGRITY');
    }
    if (reached(r, raw.progress) !== raw.achieved)
        return fail('SEASON_INTEGRITY');
    return raw;
}
function checkSeason(raw) {
    if (!exact(raw, ['active', 'history', 'earned', 'claimed']) || !Array.isArray(raw.history) || raw.history.length > exports.SEASON_HISTORY_LIMIT || !plain(raw.earned) || !plain(raw.claimed))
        return fail('SEASON_INTEGRITY');
    const current = checkEnrollment(raw.active);
    let last = -1;
    for (const row of raw.history) {
        const e = checkEnrollment(row);
        if (e.week <= last || e.week >= current.week)
            return fail('SEASON_INTEGRITY');
        last = e.week;
    }
    const earned = raw.earned, claimed = raw.claimed;
    for (const [k, v] of Object.entries(earned))
        if (!allKeys.has(k) || !integer(v, 1, current.week + 1))
            return fail('SEASON_INTEGRITY');
    for (const [k, v] of Object.entries(claimed))
        if (!allKeys.has(k) || !integer(v, 1, earned[k] ?? 0))
            return fail('SEASON_INTEGRITY');
    // Every observed enrollment must be reflected in the ledger; higher stages cannot outnumber lower stages.
    const known = {};
    for (const e of [...raw.history, current])
        for (let tier = 1; tier <= e.achieved; tier++) {
            const k = keyFor(e.route, tier);
            known[k] = (known[k] ?? 0) + 1;
        }
    for (const r of exports.SEASON_ROUTES)
        for (let tier = 1; tier <= r.stages.length; tier++) {
            const k = keyFor(r.id, tier), n = earned[k] ?? 0;
            if (n < (known[k] ?? 0) || (tier > 1 && n > (earned[keyFor(r.id, tier - 1)] ?? 0)))
                return fail('SEASON_INTEGRITY');
        }
    const totalStageOne = exports.SEASON_ROUTES.reduce((n, r) => n + (earned[keyFor(r.id, 1)] ?? 0), 0);
    if (!integer(totalStageOne, 0, current.week + 1))
        return fail('SEASON_INTEGRITY');
    return raw;
}
function validateSeasonCatalog() {
    const ids = new Set();
    for (const route of exports.SEASON_ROUTES) {
        if (ids.has(route.id) || !integer(route.castle, 1, 30) || route.stages.length !== 3)
            fail('SEASON_CATALOG');
        ids.add(route.id);
        let prev = {};
        for (const stage of route.stages) {
            if (Object.keys(stage.requires).length !== 2 || Object.keys(prev).some(k => !Object.hasOwn(stage.requires, k)) || Object.entries(stage.requires).some(([k, v]) => !integer(v, (prev[k] ?? 0) + 1, 1000000)))
                fail('SEASON_CATALOG');
            if (Object.values(stage.reward.resources).some(v => !integer(v, 0, 1000000)) || Object.entries(stage.reward.items).some(([k, v]) => !Object.hasOwn(catalog_1.ITEMS, k) || !integer(v, 1, 100)))
                fail('SEASON_CATALOG');
            prev = stage.requires;
        }
    }
}
function enrollSeason(s, id, week, now) {
    const r = (0, exports.seasonRoute)(id);
    if (!r)
        return fail('INVALID_SEASON_ROUTE');
    const actual = seasonWeek(now);
    if (week !== actual)
        return fail('SEASON_ROUND_CHANGED');
    if ((0, realm_1.realmLevelForState)(s) < exports.SEASON_REALM_LEVEL)
        return fail('REALM_LEVEL_REQUIRED');
    if (s.buildings.CASTLE < r.castle)
        return fail('CASTLE_LEVEL_REQUIRED');
    const a = s.activities;
    const old = a.season === undefined ? undefined : checkSeason(a.season);
    if (old && old.active.week >= actual)
        return fail('SEASON_ALREADY_ENROLLED');
    const e = { week: actual, route: r.id, joinedAtMs: now, progress: {}, achieved: 0 };
    a.season = { active: e, history: old ? [...old.history, old.active].slice(-exports.SEASON_HISTORY_LIMIT) : [], earned: old?.earned ?? {}, claimed: old?.claimed ?? {} };
}
function recordSeason(a, k, n, at) {
    if (!a.season)
        return;
    const ledger = checkSeason(a.season), e = ledger.active;
    if (at < e.joinedAtMs || seasonWeek(at) !== e.week || !integer(n, 1))
        return;
    const route = (0, exports.seasonRoute)(e.route), max = route.stages.at(-1).requires[k];
    if (max === undefined)
        return;
    // Saturate to final-stage target: no uncapped counters in a rotating event.
    e.progress[k] = Math.min(max, (e.progress[k] ?? 0) + Math.min(n, max));
    const hit = reached(route, e.progress);
    for (let tier = e.achieved + 1; tier <= hit; tier++) {
        const key = keyFor(e.route, tier);
        ledger.earned[key] = (ledger.earned[key] ?? 0) + 1;
    }
    e.achieved = hit;
}
function seasonGift(a, id, tier, claimNumber) {
    const r = (0, exports.seasonRoute)(id), stage = r?.stages[tier - 1];
    if (!stage || !a?.season)
        return fail('SEASON_REWARD_NOT_READY');
    const l = checkSeason(a.season), key = keyFor(id, tier), next = (l.claimed[key] ?? 0) + 1;
    if (claimNumber !== next)
        return fail('SEASON_CLAIM_CHANGED');
    if (next > (l.earned[key] ?? 0))
        return fail('SEASON_REWARD_NOT_READY');
    l.claimed[key] = next;
    return structuredClone(stage.reward);
}
function seasonView(s, now) {
    const week = seasonWeek(now), level = (0, realm_1.realmLevelForState)(s), l = s.activities?.season === undefined ? undefined : checkSeason(s.activities.season);
    const active = l?.active.week === week ? l.active : null;
    const history = l ? (active ? l.history : [...l.history, l.active].slice(-exports.SEASON_HISTORY_LIMIT)) : [];
    const routes = exports.SEASON_ROUTES.map(r => ({ id: r.id, castle: r.castle, eligible: level >= exports.SEASON_REALM_LEVEL && s.buildings.CASTLE >= r.castle && !active, selected: active?.route === r.id,
        stages: r.stages.map((stage, i) => ({ tier: i + 1, requirements: Object.entries(stage.requires).map(([counter, target]) => ({ counter, target, progress: active?.route === r.id ? active.progress[counter] ?? 0 : 0 })), achieved: active?.route === r.id && active.achieved >= i + 1, reward: stage.reward })) }));
    const rewards = exports.SEASON_ROUTES.flatMap(r => r.stages.map((stage, i) => { const k = keyFor(r.id, i + 1), earned = l?.earned[k] ?? 0, claimed = l?.claimed[k] ?? 0; return { route: r.id, tier: i + 1, earned, claimed, available: earned - claimed, claimNumber: claimed + 1, reward: stage.reward }; }));
    return { week, startAtMs: weekStart(week), endAtMs: weekStart(week + 1), realmLevel: level, requiredRealm: exports.SEASON_REALM_LEVEL, active, history: history.slice().reverse(), routes, rewards, available: rewards.reduce((n, r) => n + r.available, 0) };
}

},
"./practice":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPractice = exports.guild = exports.PROJECTS = void 0;
exports.guildView = guildView;
exports.practice = practice;
// Local preview only. Simulated alliance, never a multiplayer API.
const engine_1 = require("./engine");
exports.PROJECTS = [
    { id: 'GRANARY', castle: 2, resource: 'wheat', unit: 500, target: 5, reward: { wheat: 1000, iron: 1500, gold: 500 }, item: 'SPEED_BUILD_15M', count: 1 },
    { id: 'WORKSHOP', castle: 4, resource: 'iron', unit: 750, target: 6, reward: { wheat: 3000, iron: 1500, gold: 900 }, item: 'FORGE_MATERIAL', count: 2 },
    { id: 'LIBRARY', castle: 6, resource: 'wheat', unit: 1000, target: 8, reward: { wheat: 3000, iron: 3000, gold: 1800 }, item: 'HERO_XP_BOOK', count: 4 },
    { id: 'ROYAL_HALL', castle: 10, resource: 'iron', unit: 1500, target: 10, reward: { wheat: 8000, iron: 4000, gold: 4000 }, item: 'DEVELOPMENT_MEDAL', count: 2 },
];
const guild = (s) => s.practiceGuild ?? { joined: false, contribution: 0, claimed: false };
exports.guild = guild;
const isPractice = (raw) => typeof raw?.type === 'string' && raw.type.startsWith('PRACTICE_GUILD_');
exports.isPractice = isPractice;
function guildView(s) { const g = (0, exports.guild)(s); const projects = exports.PROJECTS.map((p, i) => { const progress = g.projects?.[p.id] ?? { donations: 0, claimed: false }; const unlocked = g.joined && s.buildings.CASTLE >= p.castle && (i === 0 || g.projects?.[exports.PROJECTS[i - 1].id]?.claimed === true); return { ...p, ...progress, unlocked }; }); return { ...g, level: 1 + projects.filter(p => p.claimed).length, projectList: projects }; }
function practice(state, raw, id = 'practice-local', now = state.production.atMs) {
    const projectAction = raw.type === 'PRACTICE_GUILD_PROJECT_DONATE' || raw.type === 'PRACTICE_GUILD_PROJECT_REWARD';
    if (Object.keys(raw).sort().join(',') !== (projectAction ? 'project,type' : 'type'))
        throw Error('INVALID_ACTION_FIELDS');
    const s = structuredClone(state);
    const g = s.practiceGuild = { ...(0, exports.guild)(s) };
    switch (raw.type) {
        case 'PRACTICE_GUILD_JOIN':
            if (g.joined)
                throw Error('ALREADY_JOINED');
            g.joined = true;
            break;
        case 'PRACTICE_GUILD_DONATE':
            if (!g.joined)
                throw Error('JOIN_REQUIRED');
            if (g.contribution >= 1000)
                throw Error('GOAL_COMPLETE');
            if (s.resources.wheat < 500)
                throw Error('INSUFFICIENT_RESOURCES');
            s.resources.wheat -= 500;
            g.contribution += 100;
            break;
        case 'PRACTICE_GUILD_REWARD':
            if (!g.joined || g.contribution < 1000)
                throw Error('GOAL_LOCKED');
            if (g.claimed)
                throw Error('ALREADY_CLAIMED');
            if (s.resources.gold + 1500 > 1e12)
                throw Error('BALANCE_LIMIT');
            g.claimed = true;
            s.resources.gold += 1500;
            s.inventory.SPEED_BUILD_15M += 2;
            break;
        case 'PRACTICE_GUILD_PROJECT_DONATE':
        case 'PRACTICE_GUILD_PROJECT_REWARD': {
            const p = guildView(s).projectList.find(x => x.id === raw.project);
            if (!p)
                throw Error('INVALID_PROJECT');
            if (!p.unlocked)
                throw Error('PROJECT_LOCKED');
            if (p.claimed)
                throw Error('ALREADY_CLAIMED');
            const record = { donations: p.donations, claimed: p.claimed };
            if (raw.type === 'PRACTICE_GUILD_PROJECT_DONATE') {
                if (record.donations >= p.target)
                    throw Error('GOAL_COMPLETE');
                if (s.resources[p.resource] < p.unit)
                    throw Error('INSUFFICIENT_RESOURCES');
                s.resources[p.resource] -= p.unit;
                record.donations++;
            }
            else {
                if (record.donations !== p.target)
                    throw Error('GOAL_LOCKED');
                for (const k of ['wheat', 'iron', 'gold']) {
                    if (s.resources[k] + p.reward[k] > 1e12)
                        throw Error('BALANCE_LIMIT');
                    s.resources[k] += p.reward[k];
                }
                if (!Number.isSafeInteger(s.inventory[p.item] + p.count))
                    throw Error('INVENTORY_LIMIT');
                s.inventory[p.item] += p.count;
                record.claimed = true;
            }
            (g.projects ?? (g.projects = {}))[p.id] = record;
            break;
        }
        default: throw Error('UNKNOWN_ACTION');
    }
    (0, engine_1.recordTreasury)(s, state.resources, id, raw.type, typeof raw.project === 'string' ? raw.project : '', now);
    s.revision = state.revision + 1;
    return s;
}

},
"./formations":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getFormation = exports.formationCapacity = void 0;
exports.formationSummary = formationSummary;
const strategy_1 = require("./strategy");
const formationCapacity = (s) => Math.min(10000, 200 + s.buildings.CASTLE * 100 + s.commander.level * 20 + s.research.TRAINING * 50);
exports.formationCapacity = formationCapacity;
const getFormation = (s, slot) => s.formations?.[String(slot)] ?? { hero: 0, units: {} };
exports.getFormation = getFormation;
function formationSummary(s, slot) { const f = (0, exports.getFormation)(s, slot); const units = Object.entries(f.units).map(([key, count]) => { const [troop, tier] = key.split(':'); return { key, troop, tier: Number(tier), count, available: s.troops[key]?.available ?? 0, power: (0, strategy_1.troopStats)(troop, Number(tier)).power * count }; }); const count = units.reduce((n, u) => n + u.count, 0), capacity = (0, exports.formationCapacity)(s); return { slot, hero: f.hero, units, count, capacity, power: units.reduce((n, u) => n + u.power, 0), ready: count > 0 && count <= capacity && units.every(u => u.count <= u.available) && (!f.hero || !!(0, strategy_1.heroStats)(s, f.hero)) }; }

},
"./royal":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHAPTERS = void 0;
exports.chapterById = chapterById;
exports.royalChapters = royalChapters;
const heritage_1 = require("./heritage");
exports.CHAPTERS = [
    { id: 'FOUNDATION', castle: 2, requirements: { build: 3, collect: 1000 }, resources: { wheat: 1800, iron: 1200, gold: 500 }, items: { HERO_XP_BOOK: 2 }, hero: 1, shards: 5 },
    { id: 'CRAFT', castle: 4, requirements: { build: 12, research: 3 }, resources: { wheat: 3500, iron: 2500, gold: 1000 }, items: { FORGE_MATERIAL: 2, REFINE_MATERIAL: 1 }, hero: 2, shards: 10 },
    { id: 'EXPLORATION', castle: 6, requirements: { explore: 10, collect: 10000 }, resources: { wheat: 7500, iron: 5000, gold: 2000 }, items: { SPEED_BUILD_15M: 2, HERO_XP_BOOK: 4 }, hero: 3, shards: 15 },
    { id: 'ACADEMY', castle: 10, requirements: { research: 12, hero: 10 }, resources: { wheat: 15000, iron: 12000, gold: 5000 }, items: { DEVELOPMENT_MEDAL: 2, REFINE_MATERIAL: 3 }, hero: 4, shards: 25 },
    { id: 'PROSPERITY', castle: 15, requirements: { build: 70, collect: 100000, explore: 30 }, resources: { wheat: 45000, iron: 35000, gold: 15000 }, items: { DEVELOPMENT_MEDAL: 3, HERO_XP_BOOK: 8 }, hero: 7, shards: 50 },
    { id: 'ROYAL_LEGACY', castle: 20, requirements: { build: 120, research: 30, hero: 40, explore: 60 }, resources: { wheat: 100000, iron: 85000, gold: 35000 }, items: { DEVELOPMENT_MEDAL: 5, REFINE_MATERIAL: 5 }, hero: 9, shards: 80 },
    { id: 'CIVILIZATION', castle: 22, requirements: { heritage: 12, academy: 15, deliveries: 12 }, resources: { wheat: 120000, iron: 95000, gold: 45000 }, items: { DEVELOPMENT_MEDAL: 5, FORGE_MATERIAL: 6 }, hero: 9, shards: 30 },
    { id: 'GOLDEN_AGE', castle: 26, requirements: { heritage: 22, academy: 25, deliveries: 25, skins: 1 }, resources: { wheat: 180000, iron: 150000, gold: 65000 }, items: { DEVELOPMENT_MEDAL: 6, HERO_XP_BOOK: 12 }, hero: 10, shards: 40 },
    { id: 'ETERNAL_KINGDOM', castle: 30, requirements: { heritage: 28, academy: 35, deliveries: 45, research: 60 }, resources: { wheat: 250000, iron: 200000, gold: 100000 }, items: { DEVELOPMENT_MEDAL: 8, REFINE_MATERIAL: 10 }, hero: 10, shards: 60 },
];
function chapterById(id) { return exports.CHAPTERS.find(c => c.id === id); }
function royalChapters(s) { const claimed = s.royalChapters ?? []; const counts = { ...s.activities?.counts, heritage: (0, heritage_1.basicHeritageTotal)(s), academy: Object.values(s.academy ?? {}).reduce((a, v) => a + v, 0), deliveries: Object.values(s.civic?.deliveries ?? {}).reduce((a, d) => a + (d.completed ?? (d.status === 'CLAIMED' ? 1 : 0)), 0), skins: s.skins.filter(k => k !== 'DEFAULT').length }; return exports.CHAPTERS.map((c, i) => { const requirements = Object.entries(c.requirements).map(([key, target]) => ({ key, target, progress: counts[key] ?? 0 })); const previous = i === 0 || claimed.includes(exports.CHAPTERS[i - 1].id); const done = claimed.includes(c.id); return { ...c, requirements, claimed: done, previous, ready: !done && previous && s.buildings.CASTLE >= c.castle && requirements.every(r => r.progress >= r.target) }; }); }

},
"./adventures":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.awayCount = exports.journeyLimit = exports.siteById = exports.adventureState = exports.SITES = void 0;
exports.journeyScore = journeyScore;
exports.adventureView = adventureView;
exports.launch = launch;
exports.finishJourney = finishJourney;
exports.cancelJourney = cancelJourney;
exports.letter = letter;
const landContests_1 = require("./landContests");
const wildlife_1 = require("./wildlife");
const frontier_1 = require("./frontier");
const trials_1 = require("./trials");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
exports.SITES = [
    { id: 'MOON_GARDEN', castle: 2, units: 25, score: 100, durationMs: 180000, reward: { resources: { wheat: 500, iron: 300, gold: 200 }, items: { HERO_XP_BOOK: 1 }, hero: 1, shards: 3 } },
    { id: 'CRYSTAL_CAVE', castle: 4, units: 60, score: 280, durationMs: 600000, reward: { resources: { wheat: 1200, iron: 1000, gold: 500 }, items: { FORGE_MATERIAL: 1 }, hero: 2, shards: 6 } },
    { id: 'PHOENIX_LIBRARY', castle: 6, units: 120, score: 650, durationMs: 1200000, reward: { resources: { wheat: 2400, iron: 1800, gold: 1000 }, items: { HERO_XP_BOOK: 3, REFINE_MATERIAL: 1 }, hero: 3, shards: 10 } },
    { id: 'DRAGON_SANCTUARY', castle: 9, units: 250, score: 1600, durationMs: 2400000, reward: { resources: { wheat: 5000, iron: 3500, gold: 2000 }, items: { FORGE_MATERIAL: 2, DEVELOPMENT_MEDAL: 1 }, hero: 4, shards: 15 } },
    { id: 'STAR_TEMPLE', castle: 13, units: 500, score: 4000, durationMs: 5400000, reward: { resources: { wheat: 10000, iron: 8000, gold: 4000 }, items: { REFINE_MATERIAL: 2, DEVELOPMENT_MEDAL: 1 }, hero: 7, shards: 20 } },
    { id: 'CROWN_ARCHIVE', castle: 18, units: 1000, score: 10000, durationMs: 10800000, reward: { resources: { wheat: 24000, iron: 20000, gold: 10000 }, items: { DEVELOPMENT_MEDAL: 3, HERO_XP_BOOK: 5 }, hero: 9, shards: 40 } },
    { id: 'CELESTIAL_GATE', castle: 24, units: 1800, score: 24000, durationMs: 21600000, reward: { resources: { wheat: 45000, iron: 40000, gold: 22000 }, items: { DEVELOPMENT_MEDAL: 5, REFINE_MATERIAL: 4 }, hero: 10, shards: 60 } },
    { id: 'ETERNAL_ATLAS', castle: 30, units: 3000, score: 45000, durationMs: 43200000, reward: { resources: { wheat: 100000, iron: 80000, gold: 50000 }, items: { DEVELOPMENT_MEDAL: 8, HERO_XP_BOOK: 10 }, hero: 10, shards: 100 } },
];
const adventureState = (s) => s.adventures ?? { active: [], completed: [], mail: [] };
exports.adventureState = adventureState;
const siteById = (id) => exports.SITES.find(s => s.id === id);
exports.siteById = siteById;
const journeyLimit = (s) => s.buildings.CASTLE >= 18 ? 3 : s.buildings.CASTLE >= 8 ? 2 : 1;
exports.journeyLimit = journeyLimit;
const awayCount = (s) => (0, exports.adventureState)(s).active.reduce((n, j) => n + Object.values(j.units).reduce((a, b) => a + b, 0), 0);
exports.awayCount = awayCount;
function journeyScore(s, slot) { const f = (0, formations_1.formationSummary)(s, slot); const h = (0, strategy_1.heroStats)(s, f.hero); const hero = h ? Math.floor((h.attack + h.defense + h.health / 10) / 5) + h.skill * 5 : 0; return f.power + hero; }
function adventureView(s) { const a = (0, exports.adventureState)(s); return { limit: (0, exports.journeyLimit)(s), away: (0, exports.awayCount)(s), active: a.active, mail: a.mail, unclaimed: a.mail.filter(m => !m.claimed).length, sites: exports.SITES.map(site => ({ ...site, open: s.buildings.CASTLE >= site.castle, completed: a.completed.includes(site.id), active: a.active.some(j => j.site === site.id), formations: [1, 2, 3].map(slot => { const f = (0, formations_1.formationSummary)(s, slot); const score = journeyScore(s, slot); return { slot, count: f.count, hero: f.hero, score, ready: s.buildings.CASTLE >= site.castle && !a.completed.includes(site.id) && !a.active.some(j => j.site === site.id) && a.active.length < (0, exports.journeyLimit)(s) && f.ready && f.hero > 0 && !!(0, strategy_1.heroStats)(s, f.hero) && f.count >= site.units && score >= site.score && !a.active.some(j => j.slot === slot || j.hero === f.hero) && !(0, trials_1.trialBusy)(s, slot, f.hero) && !(0, frontier_1.frontierBusy)(s, slot, f.hero) && !(0, wildlife_1.wildlifeBusy)(s, slot, f.hero) && !(0, landContests_1.dutyBusy)(s, slot, f.hero) }; }) })) }; }
function check(ok, error) { if (!ok)
    throw Error(error); }
function launch(s, siteId, slot, id, now) {
    const site = (0, exports.siteById)(siteId);
    check(site, 'INVALID_SITE');
    const a = s.adventures ?? (s.adventures = (0, exports.adventureState)(s));
    check(s.buildings.CASTLE >= site.castle, 'SITE_LOCKED');
    check(!a.completed.includes(site.id), 'SITE_COMPLETE');
    check(!a.active.some(j => j.site === site.id), 'SITE_ACTIVE');
    check(a.active.length < (0, exports.journeyLimit)(s), 'JOURNEY_LIMIT');
    const f = (0, formations_1.getFormation)(s, slot), view = (0, formations_1.formationSummary)(s, slot);
    check(view.ready && f.hero > 0 && !!(0, strategy_1.heroStats)(s, f.hero), 'FORMATION_NOT_READY');
    check(!a.active.some(j => j.slot === slot || j.hero === f.hero) && !(0, trials_1.trialBusy)(s, slot, f.hero) && !(0, frontier_1.frontierBusy)(s, slot, f.hero) && !(0, wildlife_1.wildlifeBusy)(s, slot, f.hero) && !(0, landContests_1.dutyBusy)(s, slot, f.hero), 'FORMATION_OR_HERO_AWAY');
    const score = journeyScore(s, slot);
    check(view.count >= site.units && score >= site.score, 'SITE_REQUIREMENTS');
    const units = { ...f.units };
    for (const [key, n] of Object.entries(units)) {
        check(s.troops[key]?.available >= n, 'NOT_ENOUGH_AVAILABLE');
        s.troops[key].available -= n;
    }
    const endsAtMs = now + site.durationMs;
    a.active.push({ id, site: site.id, slot, hero: f.hero, units, score, startsAtMs: now, endsAtMs });
    return { id, kind: 'ROYAL_JOURNEY', target: site.id, amount: 1, startsAtMs: now, endsAtMs, ruleset: s.ruleset, cost: { wheat: 0, iron: 0, gold: 0 } };
}
function release(s, id) { const a = s.adventures; const j = a?.active.find(j => j.id === id); check(a && j, 'JOURNEY_NOT_FOUND'); for (const [key, n] of Object.entries(j.units)) {
    const t = s.troops[key] ?? (s.troops[key] = { available: 0, wounded: 0 });
    t.available += n;
} a.active = a.active.filter(x => x.id !== id); return { a, j }; }
function finishJourney(s, id, now) { const { a, j } = release(s, id); const site = (0, exports.siteById)(j.site); check(site && !a.completed.includes(j.site), 'STATE_INCONSISTENT'); a.completed.push(j.site); a.mail.push({ id: j.site, site: j.site, atMs: now, reward: structuredClone(site.reward), claimed: false, score: j.score }); }
function cancelJourney(s, id) { release(s, id); }
function letter(s, id) { return (0, exports.adventureState)(s).mail.find(m => m.id === id); }

},
"./trials":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trialBusy = exports.trialAway = exports.trials = exports.trialStage = exports.TRIALS = void 0;
exports.trialView = trialView;
exports.startTrial = startTrial;
exports.finishTrial = finishTrial;
exports.cancelTrial = cancelTrial;
exports.trialGift = trialGift;
exports.checkTrials = checkTrials;
const landContests_1 = require("./landContests");
const wildlife_1 = require("./wildlife");
// Original abstract banner challenges. Fixed fictional game scores; no randomness or paid entry.
const frontier_1 = require("./frontier");
const formations_1 = require("./formations");
const adventures_1 = require("./adventures");
const strategy_1 = require("./strategy");
const res = (wheat, iron, gold) => ({ wheat, iron, gold });
const stage = (id, castle, realm, units, score, minutes, wheat, iron, gold, item) => ({ id, castle, realm, units, score, durationMs: minutes * 60000, cost: res(wheat, iron, 0), reward: { resources: res(wheat * 2, iron * 2, gold), items: item } });
exports.TRIALS = [
    stage('BANNER_01', 2, 1, 25, 125, 3, 100, 40, 200, { HERO_XP_BOOK: 1 }),
    stage('BANNER_02', 3, 1, 50, 280, 5, 250, 100, 350, { SPEED_TRAIN_15M: 1 }),
    stage('BANNER_03', 5, 2, 100, 550, 10, 500, 250, 650, { FORGE_MATERIAL: 1 }),
    stage('BANNER_04', 7, 3, 180, 1100, 15, 1000, 500, 1200, { HERO_XP_BOOK: 2 }),
    stage('BANNER_05', 9, 5, 300, 2200, 25, 1800, 900, 2200, { REFINE_MATERIAL: 1 }),
    stage('BANNER_06', 12, 7, 500, 4300, 40, 3000, 1600, 3500, { DEVELOPMENT_MEDAL: 1 }),
    stage('BANNER_07', 15, 10, 800, 7800, 60, 5500, 3000, 6000, { FORGE_MATERIAL: 2 }),
    stage('BANNER_08', 17, 12, 1100, 12000, 90, 8500, 5000, 10000, { REFINE_MATERIAL: 2 }),
    stage('BANNER_09', 20, 15, 1500, 18000, 120, 14000, 8000, 16000, { DEVELOPMENT_MEDAL: 2 }),
    stage('BANNER_10', 23, 20, 2000, 27000, 180, 22000, 13000, 25000, { HERO_XP_BOOK: 6 }),
    stage('BANNER_11', 26, 25, 2600, 39000, 240, 34000, 20000, 40000, { DEVELOPMENT_MEDAL: 3 }),
    stage('BANNER_12', 30, 30, 3400, 55000, 360, 50000, 30000, 60000, { DEVELOPMENT_MEDAL: 4, REFINE_MATERIAL: 4 }),
];
const trialStage = (id) => exports.TRIALS.find(s => s.id === id);
exports.trialStage = trialStage;
const RETRY_MS = 300000, HISTORY_LIMIT = 24;
const trials = (s) => s.trials ?? { earned: {}, history: [], retryAtMs: 0 };
exports.trials = trials;
const mutable = (s) => s.trials ?? (s.trials = (0, exports.trials)(s));
const trialAway = (s) => Object.values((0, exports.trials)(s).active?.units ?? {}).reduce((a, b) => a + b, 0);
exports.trialAway = trialAway;
const trialBusy = (s, slot, hero) => { const a = (0, exports.trials)(s).active; return !!a && (a.slot === slot || (hero > 0 && a.hero === hero)); };
exports.trialBusy = trialBusy;
const sum = (u) => Object.values(u).reduce((a, b) => a + b, 0);
const unitPower = (u) => Object.entries(u).reduce((p, [key, n]) => { const [t, tier] = key.split(':'); return p + (0, strategy_1.troopStats)(t, Number(tier)).power * n; }, 0);
const variety = (u) => Math.max(0, new Set(Object.keys(u).map(k => k.split(':')[0])).size - 1) * 5;
const scoreWith = (u, heroPower) => { const p = unitPower(u), v = variety(u); return { unitPower: p, heroPower, variety: v, score: Math.floor(p * (100 + v) / 100) + heroPower }; };
function terms(s, slot) { const f = (0, formations_1.getFormation)(s, slot), h = (0, strategy_1.heroStats)(s, f.hero); return scoreWith(f.units, h ? Math.floor((h.attack + h.defense + h.health / 10) / 5) + h.skill * 5 : 0); }
function previousClaimed(s, stage) { const i = exports.TRIALS.indexOf(stage); return i === 0 || (0, exports.trials)(s).earned[exports.TRIALS[i - 1].id]?.claimed === true; }
const realm_1 = require("./realm");
function need(ok, reason) { if (!ok)
    throw Error(reason); }
function choices(s, stage, slot, now) {
    const state = (0, exports.trials)(s), f = (0, formations_1.formationSummary)(s, slot), t = terms(s, slot), blockers = [];
    if (s.buildings.CASTLE < stage.castle)
        blockers.push('CASTLE_LEVEL_REQUIRED');
    if ((0, realm_1.realmLevelForState)(s) < stage.realm)
        blockers.push('REALM_LEVEL_REQUIRED');
    if (!previousClaimed(s, stage))
        blockers.push('TRIAL_PREVIOUS_REQUIRED');
    if (state.earned[stage.id])
        blockers.push('TRIAL_COMPLETE');
    if (state.active)
        blockers.push('TRIAL_ACTIVE');
    if (now < state.retryAtMs)
        blockers.push('TRIAL_COOLDOWN');
    if (!f.ready || !f.hero || f.count < stage.units)
        blockers.push('FORMATION_NOT_READY');
    if (((0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === f.hero) || (0, frontier_1.frontierBusy)(s, slot, f.hero) || (0, wildlife_1.wildlifeBusy)(s, slot, f.hero) || (0, landContests_1.dutyBusy)(s, slot, f.hero)))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => stage.cost[k] > s.resources[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { slot, count: f.count, hero: f.hero, ...t, expected: t.score >= stage.score ? 'SUCCESS' : 'RETRY', eligible: blockers.length === 0, blockers };
}
function trialView(s, now) {
    const a = (0, exports.trials)(s);
    return { active: a.active ?? null, history: a.history, completed: Object.keys(a.earned).length, unclaimed: Object.values(a.earned).filter(r => !r.claimed).length, retryAtMs: a.retryAtMs,
        stages: exports.TRIALS.map(st => ({ ...st, previous: previousClaimed(s, st), earned: a.earned[st.id] ?? null, formations: [1, 2, 3].map(slot => choices(s, st, slot, now)) })) };
}
function startTrial(s, stageId, slot, id, now) {
    const st = (0, exports.trialStage)(stageId);
    need(st, 'INVALID_TRIAL');
    const q = choices(s, st, slot, now);
    need(q.eligible, q.blockers[0] ?? 'TRIAL_NOT_READY');
    const f = (0, formations_1.getFormation)(s, slot), u = { ...f.units };
    for (const [k, n] of Object.entries(u)) {
        need(s.troops[k]?.available >= n, 'FORMATION_NOT_READY');
        s.troops[k].available -= n;
    }
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= st.cost[k];
    const active = { id, stage: st.id, slot, hero: f.hero, units: u, terms: terms(s, slot), startsAtMs: now, endsAtMs: now + st.durationMs };
    // Score is frozen. It uses the original formation counts, not availability after reservation.
    mutable(s).active = active;
    return { id, kind: 'BANNER_TRIAL', target: st.id, amount: 1, startsAtMs: now, endsAtMs: active.endsAtMs, ruleset: s.ruleset, cost: { ...st.cost } };
}
function release(s, a, percent) {
    let wounded = 0;
    for (const [key, n] of Object.entries(a.units)) {
        const w = Math.floor(n * percent / 100), stack = s.troops[key] ?? (s.troops[key] = { available: 0, wounded: 0 });
        stack.available += n - w;
        stack.wounded += w;
        wounded += w;
    }
    return wounded;
}
function log(s, result) { s.history = [...s.history, result].slice(-HISTORY_LIMIT); }
function finishTrial(s, j) {
    const state = mutable(s), a = state.active, st = (0, exports.trialStage)(j.target);
    need(a && st && a.id === j.id && a.stage === st.id && !state.earned[st.id], 'TRIAL_INTEGRITY');
    const success = a.terms.score >= st.score, wounded = release(s, a, success ? 5 : 15);
    const result = { id: a.id, stage: a.stage, score: a.terms.score, atMs: j.endsAtMs, status: success ? 'SUCCESS' : 'RETRY', wounded };
    if (success) {
        state.earned[st.id] = { id: a.id, score: a.terms.score, atMs: j.endsAtMs, wounded, claimed: false };
        state.retryAtMs = 0;
    }
    else
        state.retryAtMs = j.endsAtMs + RETRY_MS;
    log(state, result);
    delete state.active;
    return success;
}
function cancelTrial(s, id, now) {
    const state = mutable(s), a = state.active;
    need(a && a.id === id && now < a.endsAtMs, 'TRIAL_NOT_ACTIVE');
    release(s, a, 0);
    log(state, { id: a.id, stage: a.stage, score: a.terms.score, atMs: now, status: 'CANCELLED', wounded: 0 });
    state.retryAtMs = now + RETRY_MS;
    delete state.active;
}
function trialGift(s, id) {
    const st = (0, exports.trialStage)(id), a = mutable(s).earned[id];
    need(st && a && !a.claimed, 'TRIAL_REWARD_UNAVAILABLE');
    a.claimed = true;
    return structuredClone(st.reward);
}
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const check = (ok) => { if (!ok)
    throw Error('TRIAL_INTEGRITY'); };
const validId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128;
function checkTrials(s) {
    const a = s.trials, jobs = s.jobs.filter(j => j.kind === 'BANNER_TRIAL');
    if (a === undefined) {
        check(jobs.length === 0 && (s.activities?.counts.trial ?? 0) === 0);
        return;
    }
    need(map(a) && map(a.earned) && Array.isArray(a.history) && a.history.length <= HISTORY_LIMIT && int(a.retryAtMs), 'TRIAL_INTEGRITY');
    const ids = new Set();
    let previous = true;
    for (const st of exports.TRIALS) {
        const r = a.earned[st.id];
        if (r === undefined) {
            previous = false;
            continue;
        }
        need(previous && map(r) && validId(r.id) && !ids.has(r.id) && int(r.score, st.score) && int(r.atMs) && int(r.wounded, 0, 500) && typeof r.claimed === 'boolean', 'TRIAL_INTEGRITY');
        ids.add(r.id);
        previous = r.claimed;
    }
    check(Object.keys(a.earned).every(id => !!(0, exports.trialStage)(id)) && (s.activities?.counts.trial ?? 0) === Object.keys(a.earned).length);
    const logIds = new Set();
    let last = 0;
    for (const r of a.history) {
        need(map(r) && validId(r.id) && !logIds.has(r.id) && int(r.atMs, last) && int(r.score) && int(r.wounded, 0, 1500) && ['SUCCESS', 'RETRY', 'CANCELLED'].includes(r.status), 'TRIAL_INTEGRITY');
        const st = (0, exports.trialStage)(r.stage);
        need(st, 'TRIAL_INTEGRITY');
        if (r.status === 'SUCCESS') {
            const earned = a.earned[r.stage];
            check(earned && earned.id === r.id && earned.atMs === r.atMs && earned.score === r.score && earned.wounded === r.wounded);
        }
        else {
            check(!ids.has(r.id));
            if (r.status === 'RETRY')
                check(r.score < st.score);
            else
                check(r.wounded === 0);
        }
        logIds.add(r.id);
        last = r.atMs;
    }
    if (a.active === undefined) {
        check(jobs.length === 0);
        return;
    }
    const r = a.active;
    need(map(r), 'TRIAL_INTEGRITY');
    const st = (0, exports.trialStage)(r.stage);
    need(st && validId(r.id) && !ids.has(r.id) && !logIds.has(r.id) && !a.earned[r.stage] && previousClaimed(s, st) && int(r.slot, 1, 3) && int(r.hero, 1, 10) && s.heroes[String(r.hero)].unlocked && map(r.units) && map(r.terms) && int(r.startsAtMs) && int(r.endsAtMs) && r.endsAtMs === r.startsAtMs + st.durationMs, 'TRIAL_INTEGRITY');
    for (const [k, n] of Object.entries(r.units))
        check(/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) && int(n, 1, 10000));
    check(sum(r.units) >= st.units && sum(r.units) <= (0, formations_1.formationCapacity)(s));
    check(int(r.terms.heroPower, 0, 2000));
    const score = scoreWith(r.units, r.terms.heroPower);
    check(score.score === r.terms.score && score.unitPower === r.terms.unitPower && score.variety === r.terms.variety);
    check(!(0, adventures_1.adventureState)(s).active.some(j => j.slot === r.slot || j.hero === r.hero));
    const j = jobs[0];
    check(jobs.length === 1 && j.id === r.id && j.target === r.stage && j.amount === 1 && j.startsAtMs === r.startsAtMs && j.endsAtMs === r.endsAtMs && ['wheat', 'iron', 'gold'].every(k => j.cost[k] === st.cost[k]));
}

},
"./decoration":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_SKIN_LEVEL = void 0;
exports.skinLevel = skinLevel;
exports.skinUpgradeQuote = skinUpgradeQuote;
exports.skinValues = skinValues;
exports.decorations = decorations;
const characterProgress_1 = require("./characterProgress");
const catalog_1 = require("./catalog");
// Original provisional mastery table. Base prices and art remain unchanged.
exports.MAX_SKIN_LEVEL = 5;
function skinLevel(s, skin) { return skin === 'DEFAULT' ? 1 : (s.skinLevels?.[skin] ?? 1); }
function skinUpgradeQuote(s, skin) { const level = skinLevel(s, skin); if (skin === 'DEFAULT' || level >= exports.MAX_SKIN_LEVEL)
    return null; return { level: level + 1, castle: 5 * level, gold: Math.ceil(catalog_1.SKINS[skin][0] * 0.02 * level), material: 2 * level }; }
function skinValues(s, skin) { const [price, ...base] = catalog_1.SKINS[skin]; const level = skinLevel(s, skin); return { price, level, bonus: base.map(v => v > 0 ? v + level - 1 : 0) }; }
function decorations(s) { return Object.keys(catalog_1.SKINS).map(skin => ({ id: skin, ...skinValues(s, skin), owned: s.skins.includes(skin), active: s.activeSkin === skin, gate: (0, characterProgress_1.skinGate)(s, skin), canBuy: !s.skins.includes(skin) && (0, characterProgress_1.skinBuyReady)(s, skin), next: skinUpgradeQuote(s, skin) })); }

},
"./academy":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.studyLevel = exports.ACADEMY = void 0;
exports.studyQuote = studyQuote;
exports.academyView = academyView;
// Independent advanced paths; five levels each. Basic research retains original identifiers.
exports.ACADEMY = {
    AGRICULTURE: { branch: 'ECONOMY', castle: 4, base: 600, property: 'WHEAT', bonus: 2 },
    METALLURGY: { branch: 'ECONOMY', castle: 5, base: 850, property: 'IRON', bonus: 2 },
    TREASURY: { branch: 'ECONOMY', castle: 6, base: 1000, property: 'GOLD', bonus: 2 },
    ENGINEERING: { branch: 'CONSTRUCTION', castle: 7, base: 1200, property: 'BUILD', bonus: 2 },
    MEDICINE: { branch: 'TRAINING', castle: 8, base: 1300, property: 'HEAL', bonus: 3 },
    LOGISTICS: { branch: 'TRAINING', castle: 9, base: 1500, property: 'CAMP', bonus: 2 },
    SCHOLARSHIP: { branch: 'CONSTRUCTION', castle: 10, base: 1600, property: 'RESEARCH', bonus: 2 },
};
const studyLevel = (s, key) => s.academy?.[key] ?? 0;
exports.studyLevel = studyLevel;
function studyQuote(s, key) { const d = exports.ACADEMY[key], level = (0, exports.studyLevel)(s, key) + 1; if (level > 5)
    return null; return { level, castle: d.castle + (level - 1) * 3, branch: d.branch, basicLevel: level * 2, resources: { wheat: d.base * level * level, iron: Math.ceil(d.base * .8) * level * level, gold: Math.ceil(d.base * .3) * level * level }, durationMs: 300000 * level * level }; }
function academyView(s) { return Object.keys(exports.ACADEMY).map(id => { const d = exports.ACADEMY[id], level = (0, exports.studyLevel)(s, id), next = studyQuote(s, id); return { id, level, property: d.property, bonus: level * d.bonus, next, eligible: !!next && s.buildings.CASTLE >= next.castle && s.research[next.branch] >= next.basicLevel }; }); }

},
"./civic":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.campaignById = exports.offerById = exports.CAMPAIGNS = exports.OFFERS = void 0;
exports.startDelivery = startDelivery;
exports.finishDelivery = finishDelivery;
exports.cancelDelivery = cancelDelivery;
exports.deliveryGift = deliveryGift;
exports.enroll = enroll;
exports.campaignGift = campaignGift;
exports.civicView = civicView;
exports.checkCivic = checkCivic;
const heritage_1 = require("./heritage");
const res = (wheat, iron, gold) => ({ wheat, iron, gold });
const gift = (w, i, g, items = {}, hero, shards) => ({ resources: res(w, i, g), items, ...(hero === undefined ? {} : { hero, shards }) });
exports.OFFERS = [
    { id: 'GRAIN_ROAD', version: 1, castle: 2, cost: res(600, 0, 0), durationMs: 180000, reward: gift(0, 400, 200, { HERO_XP_BOOK: 1 }) },
    { id: 'IRON_GUILD', version: 1, castle: 4, previous: 'GRAIN_ROAD', cost: res(0, 1200, 0), durationMs: 600000, reward: gift(1200, 0, 500, { FORGE_MATERIAL: 1 }) },
    { id: 'ARTISAN_FAIR', version: 1, castle: 6, previous: 'GRAIN_ROAD', cost: res(2200, 1600, 0), durationMs: 1800000, reward: gift(0, 0, 1800, { REFINE_MATERIAL: 2 }) },
    { id: 'SCHOLAR_CARAVAN', version: 1, castle: 9, previous: 'IRON_GUILD', cost: res(5000, 4000, 1000), durationMs: 3600000, reward: gift(1000, 1000, 3500, { HERO_XP_BOOK: 5, DEVELOPMENT_MEDAL: 1 }, 4, 8) },
    { id: 'ROYAL_EXCHANGE', version: 1, castle: 14, previous: 'ARTISAN_FAIR', cost: res(14000, 12000, 3000), durationMs: 10800000, reward: gift(0, 0, 15000, { FORGE_MATERIAL: 4, REFINE_MATERIAL: 3, DEVELOPMENT_MEDAL: 2 }) },
    { id: 'CROWN_TREATY', version: 1, castle: 20, previous: 'ROYAL_EXCHANGE', cost: res(40000, 30000, 15000), durationMs: 21600000, reward: gift(10000, 10000, 40000, { DEVELOPMENT_MEDAL: 4, HERO_XP_BOOK: 10 }, 9, 25) },
    { id: 'HARVEST_CARAVAN', version: 1, castle: 3, previous: 'GRAIN_ROAD', cost: res(1200, 0, 0), durationMs: 600000, repeatMs: 21600000, reward: gift(0, 650, 300) },
    { id: 'FOUNDRY_ORDER', version: 1, castle: 7, previous: 'IRON_GUILD', cost: res(1400, 1800, 0), durationMs: 1800000, repeatMs: 43200000, reward: gift(0, 0, 1000, { FORGE_MATERIAL: 1 }) },
    { id: 'SCHOLAR_ORDER', version: 1, castle: 12, previous: 'SCHOLAR_CARAVAN', cost: res(3000, 2400, 1500), durationMs: 5400000, repeatMs: 86400000, reward: gift(0, 0, 0, { HERO_XP_BOOK: 3, REFINE_MATERIAL: 1 }) },
    { id: 'ROYAL_EXPORT', version: 1, castle: 22, previous: 'CROWN_TREATY', cost: res(25000, 22000, 8000), durationMs: 14400000, repeatMs: 172800000, reward: gift(0, 0, 18000, { FORGE_MATERIAL: 3, REFINE_MATERIAL: 2 }) },
];
exports.CAMPAIGNS = [
    { id: 'BUILDERS', version: 1, castle: 2, counter: 'build', milestones: [{ target: 3, reward: gift(500, 500, 200, { SPEED_BUILD_15M: 1 }) }, { target: 10, reward: gift(1800, 1500, 500, { SPEED_BUILD_15M: 2 }) }, { target: 25, reward: gift(4000, 3000, 1500, { DEVELOPMENT_MEDAL: 1 }) }] },
    { id: 'HARVEST', version: 1, castle: 2, counter: 'collect', milestones: [{ target: 3000, reward: gift(500, 400, 200) }, { target: 15000, reward: gift(1500, 1200, 800, { VIP_1H: 1 }) }, { target: 60000, reward: gift(5000, 4000, 2000, { FORGE_MATERIAL: 2 }) }] },
    { id: 'SCHOLARS', version: 1, castle: 4, counter: 'research', milestones: [{ target: 2, reward: gift(800, 600, 300, { SPEED_RESEARCH_15M: 1 }) }, { target: 6, reward: gift(2400, 2000, 1000, { REFINE_MATERIAL: 2 }) }, { target: 15, reward: gift(8000, 6500, 2500, { DEVELOPMENT_MEDAL: 2 }) }] },
    { id: 'HERO_SCHOOL', version: 1, castle: 4, counter: 'hero', milestones: [{ target: 3, reward: gift(500, 500, 300, { HERO_XP_BOOK: 2 }, 2, 5) }, { target: 10, reward: gift(1500, 1000, 800, { HERO_XP_BOOK: 4 }, 3, 10) }, { target: 25, reward: gift(5000, 4000, 2000, { HERO_XP_BOOK: 8 }, 7, 20) }] },
    { id: 'EXPLORERS', version: 1, castle: 6, counter: 'explore', milestones: [{ target: 3, reward: gift(1000, 800, 400, { FORGE_MATERIAL: 1 }) }, { target: 12, reward: gift(3000, 2500, 1200, { REFINE_MATERIAL: 2 }) }, { target: 30, reward: gift(9000, 8000, 3000, { DEVELOPMENT_MEDAL: 2 }, 8, 20) }] },
    { id: 'CAMP_SCHOOL', version: 1, castle: 6, counter: 'promote', milestones: [{ target: 100, reward: gift(1500, 1000, 400, { SPEED_PROMOTE_15M: 1 }) }, { target: 500, reward: gift(4000, 3000, 1200, { SPEED_PROMOTE_15M: 2 }) }, { target: 1500, reward: gift(12000, 10000, 4000, { DEVELOPMENT_MEDAL: 2 }) }] },
];
const empty = () => ({ deliveries: {}, enrollments: {} });
const get = (s) => s.civic ?? empty();
const mutable = (s) => s.civic ?? (s.civic = empty());
const offerById = (id) => exports.OFFERS.find(o => o.id === id);
exports.offerById = offerById;
const campaignById = (id) => exports.CAMPAIGNS.find(o => o.id === id);
exports.campaignById = campaignById;
const counter = (s, c) => s.activities?.counts[c] ?? 0;
const limit = (s) => s.buildings.CASTLE >= 14 ? 2 : 1;
const activeCount = (s) => Object.values(get(s).deliveries).filter(d => d.status === 'ACTIVE').length;
function requireRule(ok, msg) { if (!ok)
    throw Error(msg); }
function startDelivery(s, id, jobId, now) {
    const o = (0, exports.offerById)(id), c = mutable(s);
    requireRule(o, 'INVALID_OFFER');
    const prior = c.deliveries[id];
    requireRule(!prior || (prior.status === 'CLAIMED' && !!o.repeatMs), 'OFFER_ALREADY_ACCEPTED');
    requireRule(!prior || now >= (prior.lastClaimMs ?? 0) + (prior.offer.repeatMs ?? o.repeatMs ?? 0), 'DELIVERY_COOLDOWN');
    requireRule(s.buildings.CASTLE >= o.castle, 'OFFER_LOCKED');
    requireRule(!o.previous || c.deliveries[o.previous]?.status === 'CLAIMED', 'OFFER_PREVIOUS_REQUIRED');
    requireRule(activeCount(s) < limit(s), 'DELIVERY_LIMIT');
    for (const k of ['wheat', 'iron', 'gold'])
        requireRule(s.resources[k] >= o.cost[k], 'INSUFFICIENT_RESOURCES');
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= o.cost[k];
    c.deliveries[id] = { offer: structuredClone(o), jobId, status: 'ACTIVE', ...(prior ? { completed: prior.completed ?? 1, prior: { offer: structuredClone(prior.offer), jobId: prior.jobId, completed: prior.completed ?? 1, lastClaimMs: prior.lastClaimMs ?? 0 } } : {}) };
    return { id: jobId, kind: 'CIVIC_DELIVERY', target: id, amount: 1, startsAtMs: now, endsAtMs: now + (0, heritage_1.deliveryDuration)(s, o.durationMs), ruleset: s.ruleset, cost: structuredClone(o.cost) };
}
function finishDelivery(s, j) { const d = get(s).deliveries[j.target]; requireRule(d && d.jobId === j.id && d.status === 'ACTIVE', 'DELIVERY_STATE'); d.status = 'READY'; }
function cancelDelivery(s, id) { const d = get(s).deliveries[id]; requireRule(d?.status === 'ACTIVE', 'DELIVERY_NOT_ACTIVE'); const j = s.jobs.find(j => j.id === d.jobId && j.kind === 'CIVIC_DELIVERY'); requireRule(j, 'DELIVERY_STATE'); for (const k of ['wheat', 'iron', 'gold'])
    requireRule(s.resources[k] + j.cost[k] <= 1e12, 'BALANCE_LIMIT'); for (const k of ['wheat', 'iron', 'gold'])
    s.resources[k] += j.cost[k]; s.jobs = s.jobs.filter(x => x.id !== j.id); if (d.prior) {
    const p = d.prior;
    get(s).deliveries[id] = { ...p, status: 'CLAIMED' };
}
else
    delete get(s).deliveries[id]; }
function deliveryGift(s, id, now) { const d = get(s).deliveries[id]; requireRule(d?.status === 'READY', 'DELIVERY_NOT_READY'); d.status = 'CLAIMED'; d.completed = (d.completed ?? 0) + 1; d.lastClaimMs = now; delete d.prior; return d.offer.reward; }
function enroll(s, id) { const c = (0, exports.campaignById)(id); requireRule(c, 'INVALID_CAMPAIGN'); requireRule(s.buildings.CASTLE >= c.castle, 'CAMPAIGN_LOCKED'); const state = mutable(s); requireRule(!state.enrollments[id], 'CAMPAIGN_ALREADY_STARTED'); state.enrollments[id] = { campaign: structuredClone(c), baseline: counter(s, c.counter), claimed: [] }; }
function campaignGift(s, id, tier) { const e = get(s).enrollments[id]; requireRule(e, 'CAMPAIGN_NOT_STARTED'); const m = e.campaign.milestones[tier - 1]; requireRule(m, 'INVALID_TIER'); requireRule(!e.claimed.includes(tier), 'ALREADY_CLAIMED'); requireRule(tier === 1 || e.claimed.includes(tier - 1), 'CAMPAIGN_PREVIOUS_REQUIRED'); requireRule(counter(s, e.campaign.counter) - e.baseline >= m.target, 'CAMPAIGN_NOT_READY'); e.claimed.push(tier); return m.reward; }
function civicView(s, now) { const c = get(s); return { deliveryLimit: limit(s), activeDeliveries: activeCount(s), offers: [...exports.OFFERS, ...Object.values(c.deliveries).map(d => d.offer).filter(o => !(0, exports.offerById)(o.id))].map(o => { const d = c.deliveries[o.id], offer = d?.offer ?? o; const job = d && s.jobs.find(j => j.id === d.jobId && j.kind === 'CIVIC_DELIVERY'); const nextAt = d?.status === 'CLAIMED' && offer.repeatMs ? (d.lastClaimMs ?? 0) + offer.repeatMs : 0; const open = !d || (d.status === 'CLAIMED' && !!offer.repeatMs && now >= nextAt); const blockers = []; if (!open)
        blockers.push(d?.status === 'CLAIMED' && offer.repeatMs ? 'COOLDOWN' : 'NOT_OPEN'); if (s.buildings.CASTLE < o.castle)
        blockers.push('CASTLE'); if (o.previous && c.deliveries[o.previous]?.status !== 'CLAIMED')
        blockers.push('PREVIOUS'); if (activeCount(s) >= limit(s))
        blockers.push('QUEUE'); for (const k of ['wheat', 'iron', 'gold'])
        if (s.resources[k] < o.cost[k])
            blockers.push(k); return { ...offer, effectiveDurationMs: job ? job.endsAtMs - job.startsAtMs : (0, heritage_1.deliveryDuration)(s, offer.durationMs), blockers, affordable: ['wheat', 'iron', 'gold'].every(k => s.resources[k] >= o.cost[k]), status: open ? 'OPEN' : d?.status === 'CLAIMED' && offer.repeatMs ? 'COOLDOWN' : d?.status ?? 'OPEN', completed: d?.completed ?? (d?.status === 'CLAIMED' ? 1 : 0), nextAtMs: nextAt, eligible: open && s.buildings.CASTLE >= o.castle && (!o.previous || c.deliveries[o.previous]?.status === 'CLAIMED') && activeCount(s) < limit(s), endsAtMs: job?.endsAtMs ?? 0 }; }), campaigns: [...exports.CAMPAIGNS, ...Object.values(c.enrollments).map(e => e.campaign).filter(o => !(0, exports.campaignById)(o.id))].map(catalog => { const e = c.enrollments[catalog.id], campaign = e?.campaign ?? catalog; const progress = e ? Math.max(0, counter(s, campaign.counter) - e.baseline) : 0; return { ...campaign, started: !!e, eligible: !e && s.buildings.CASTLE >= campaign.castle, progress, milestones: campaign.milestones.map((m, i) => ({ ...m, tier: i + 1, claimed: !!e?.claimed.includes(i + 1), ready: !!e && !e.claimed.includes(i + 1) && (i === 0 || e.claimed.includes(i)) && progress >= m.target })) }; }) }; }
// Archive accepted definitions independently of the active offer list. Future versions must
// retain the old definitions rather than replacing them. These are snapshots, never client data.
const archivedOffers = structuredClone(exports.OFFERS);
const archivedCampaigns = structuredClone(exports.CAMPAIGNS);
// Validate the V1 catalog snapshots and their accounting links without rewriting legacy saves.
// Future versions must register an archived definition before accepting their persisted records.
const civicMap = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const civicInt = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
function sameCatalog(a, b) {
    if (a === b)
        return true;
    if (Array.isArray(a) || Array.isArray(b))
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameCatalog(v, b[i]));
    if (!civicMap(a) || !civicMap(b))
        return false;
    return Object.keys(a).length === Object.keys(b).length && Object.keys(b).every(k => Object.hasOwn(a, k) && sameCatalog(a[k], b[k]));
}
function checkCivic(s) {
    const c = s.civic, jobs = s.jobs.filter(j => j.kind === 'CIVIC_DELIVERY'), ids = new Set();
    const need = (ok) => { if (!ok)
        throw Error('CIVIC_INTEGRITY'); };
    if (c === undefined) {
        need(jobs.length === 0);
        return;
    }
    requireRule(civicMap(c) && Object.keys(c).length === 2 && civicMap(c.deliveries) && civicMap(c.enrollments), 'CIVIC_INTEGRITY');
    need(Object.keys(c.deliveries).length <= archivedOffers.length && Object.keys(c.enrollments).length <= archivedCampaigns.length);
    let active = 0;
    for (const [id, d] of Object.entries(c.deliveries)) {
        const o = archivedOffers.find(x => x.id === id && x.version === d?.offer?.version);
        requireRule(o && civicMap(d) && sameCatalog(d.offer, o) && typeof d.jobId === 'string' && d.jobId.length > 0 && d.jobId.length <= 128 && !ids.has(d.jobId) && ['ACTIVE', 'READY', 'CLAIMED'].includes(d.status), 'CIVIC_INTEGRITY');
        ids.add(d.jobId);
        need(s.buildings.CASTLE >= o.castle && (!o.previous || c.deliveries[o.previous]?.status === 'CLAIMED'));
        const completed = d.completed ?? (d.status === 'CLAIMED' ? 1 : 0);
        need(civicInt(completed, 0, o.repeatMs ? Number.MAX_SAFE_INTEGER : 1));
        const job = jobs.find(j => j.id === d.jobId);
        if (d.status === 'ACTIVE') {
            active++;
            requireRule(job && job.target === id && job.amount === 1 && sameCatalog(job.cost, o.cost), 'CIVIC_INTEGRITY');
            const ms = job.endsAtMs - job.startsAtMs;
            need(ms >= (0, heritage_1.deliveryDuration)(s, o.durationMs) && ms <= o.durationMs && ms % 1000 === 0);
        }
        else
            need(!job);
        if (d.status === 'CLAIMED') {
            need(completed >= 1 && d.prior === undefined && (d.lastClaimMs === undefined || civicInt(d.lastClaimMs)));
        }
        else {
            need(d.lastClaimMs === undefined);
            if (d.prior) {
                const prior = d.prior;
                need(!!o.repeatMs && sameCatalog(prior.offer, o) && typeof prior.jobId === 'string' && prior.jobId.length > 0 && prior.jobId !== d.jobId && civicInt(prior.completed, 1) && prior.completed === completed && civicInt(prior.lastClaimMs));
                if (job)
                    need(job.startsAtMs >= prior.lastClaimMs + o.repeatMs);
            }
            else
                need(completed === 0);
        }
        // Logs are bounded: a retained completion must correspond, but older legitimate mail can outlive logs.
        const log = s.completionLog.find(j => j.id === d.jobId);
        if (log)
            need(d.status !== 'ACTIVE' && log.kind === 'CIVIC_DELIVERY' && log.target === id && (d.lastClaimMs === undefined || d.lastClaimMs >= log.atMs));
    }
    need(active === jobs.length && active <= limit(s));
    for (const j of jobs)
        need(c.deliveries[j.target]?.jobId === j.id && c.deliveries[j.target].status === 'ACTIVE');
    for (const [id, e] of Object.entries(c.enrollments)) {
        const campaign = archivedCampaigns.find(x => x.id === id && x.version === e?.campaign?.version);
        requireRule(campaign && civicMap(e) && sameCatalog(e.campaign, campaign) && s.buildings.CASTLE >= campaign.castle && civicInt(e.baseline, 0, counter(s, campaign.counter)) && Array.isArray(e.claimed) && e.claimed.length <= campaign.milestones.length, 'CIVIC_INTEGRITY');
        for (const [i, tier] of e.claimed.entries())
            need(tier === i + 1 && counter(s, campaign.counter) - e.baseline >= campaign.milestones[i].target);
    }
}

},
"./heritage":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.heritageLevel = exports.basicHeritageTotal = exports.HERITAGE = exports.ADVANCED_HERITAGE = exports.BASIC_HERITAGE = void 0;
exports.heritageBonus = heritageBonus;
exports.heritageQuote = heritageQuote;
exports.heritageView = heritageView;
exports.storageCapacity = storageCapacity;
exports.deliveryDuration = deliveryDuration;
const realm_1 = require("./realm");
exports.BASIC_HERITAGE = {
    QANAT: { castle: 3, branch: 'ECONOMY', basic: 1, cost: { wheat: 900, iron: 700, gold: 300 }, seconds: 600, property: 'WHEAT', bonus: 3 },
    GRANARY: { castle: 4, branch: 'ECONOMY', basic: 2, cost: { wheat: 1000, iron: 900, gold: 400 }, seconds: 900, property: 'STORAGE', bonus: 10, requires: 'QANAT' },
    FOUNDRY: { castle: 5, branch: 'ECONOMY', basic: 2, cost: { wheat: 1200, iron: 1600, gold: 600 }, seconds: 1200, property: 'IRON', bonus: 3 },
    CARAVANSERAI: { castle: 7, branch: 'CONSTRUCTION', basic: 3, cost: { wheat: 2200, iron: 1800, gold: 900 }, seconds: 1800, property: 'TRADE', bonus: 4, requires: 'GRANARY' },
    MINT: { castle: 9, branch: 'ECONOMY', basic: 4, cost: { wheat: 2500, iron: 3000, gold: 1200 }, seconds: 2700, property: 'GOLD', bonus: 3, requires: 'FOUNDRY' },
    LIBRARY: { castle: 10, branch: 'CONSTRUCTION', basic: 4, cost: { wheat: 3200, iron: 2400, gold: 1500 }, seconds: 3600, property: 'RESEARCH', bonus: 3, requires: 'CARAVANSERAI' },
    BIMARISTAN: { castle: 12, branch: 'TRAINING', basic: 5, cost: { wheat: 4000, iron: 3200, gold: 1800 }, seconds: 5400, property: 'HEAL', bonus: 3, requires: 'LIBRARY' },
};
exports.ADVANCED_HERITAGE = {
    ROYAL_RESERVOIR: { castle: 15, realm: 15, branch: 'ECONOMY', basic: 10, cost: { wheat: 35000, iron: 28000, gold: 10000 }, seconds: 86400, property: 'STORAGE', bonus: 5, requires: 'GRANARY' },
    GRAND_BAZAAR: { castle: 17, realm: 20, branch: 'ECONOMY', basic: 12, cost: { wheat: 50000, iron: 42000, gold: 15000 }, seconds: 129600, property: 'TRADE', bonus: 2, requires: 'CARAVANSERAI' },
    OBSERVATORY: { castle: 18, realm: 25, branch: 'CONSTRUCTION', basic: 14, cost: { wheat: 65000, iron: 55000, gold: 22000 }, seconds: 172800, property: 'RESEARCH', bonus: 2, requires: 'LIBRARY' },
};
exports.HERITAGE = { ...exports.BASIC_HERITAGE, ...exports.ADVANCED_HERITAGE };
const basicHeritageTotal = (s) => Object.keys(exports.BASIC_HERITAGE).reduce((n, k) => n + (s.heritage?.[k] ?? 0), 0);
exports.basicHeritageTotal = basicHeritageTotal;
const heritageLevel = (s, id) => s.heritage?.[id] ?? 0;
exports.heritageLevel = heritageLevel;
function heritageBonus(s, property) { let value = 0; for (const id of Object.keys(exports.HERITAGE)) {
    const d = exports.HERITAGE[id];
    if (d.property === property)
        value += (0, exports.heritageLevel)(s, id) * d.bonus;
} return value; }
function heritageQuote(s, id) { const d = exports.HERITAGE[id], level = (0, exports.heritageLevel)(s, id) + 1; if (level > 4)
    return null; const n = level * level; return { level, requiredRealm: d.realm ? d.realm + (level - 1) * 2 : 0, castle: d.castle + (level - 1) * 4, branch: d.branch, basicLevel: d.basic + level - 1, requires: d.requires ?? null, requiresLevel: d.requires ? level : 0, resources: { wheat: d.cost.wheat * n, iron: d.cost.iron * n, gold: d.cost.gold * n }, durationMs: d.seconds * 1000 * n }; }
function heritageView(s) { const busy = s.jobs.some(j => j.kind === 'HERITAGE'), realm = (0, realm_1.realmLevelForState)(s); return Object.keys(exports.HERITAGE).map(id => { const d = exports.HERITAGE[id], level = (0, exports.heritageLevel)(s, id), next = heritageQuote(s, id); const job = s.jobs.find(j => j.kind === 'HERITAGE' && j.target === id); const blockers = []; if (next) {
    if (busy)
        blockers.push('QUEUE_BUSY');
    if (realm < next.requiredRealm)
        blockers.push('REALM_LEVEL_REQUIRED');
    if (s.buildings.CASTLE < next.castle)
        blockers.push('CASTLE_LEVEL_REQUIRED');
    if (s.research[next.branch] < next.basicLevel)
        blockers.push('RESEARCH_REQUIREMENTS');
    if (next.requires && (0, exports.heritageLevel)(s, next.requires) < next.requiresLevel)
        blockers.push('HERITAGE_REQUIREMENTS');
} const deficit = { wheat: 0, iron: 0, gold: 0 }; if (next) {
    for (const k of ['wheat', 'iron', 'gold'])
        deficit[k] = Math.max(0, next.resources[k] - s.resources[k]);
    if (Object.values(deficit).some(n => n > 0))
        blockers.push('INSUFFICIENT_RESOURCES');
} return { id, level, property: d.property, bonus: level * d.bonus, next, active: !!job, endsAtMs: job?.endsAtMs ?? 0, deficit, blockers, eligible: !!next && blockers.length === 0 }; }); }
function storageCapacity(s, level, building) { return Math.floor(level * 5000 * (100 + heritageBonus(s, 'STORAGE') + 8 * (building ? s.hazm?.[building] ?? 0 : 0)) / 100); }
function deliveryDuration(s, base) { return Math.max(1000, Math.ceil(base * 100 / (100 + heritageBonus(s, 'TRADE')) / 1000) * 1000); }

},
"./court":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TITLES = exports.REWARD_CLAIM_LIMIT = void 0;
exports.courtRewards = courtRewards;
exports.validRewardClaims = validRewardClaims;
exports.rewardClaimPlan = rewardClaimPlan;
exports.titleView = titleView;
exports.isTitle = isTitle;
const allianceCharters_1 = require("./allianceCharters");
const occasions_1 = require("./occasions");
const daily_1 = require("./daily");
const trials_1 = require("./trials");
const provinces_1 = require("./provinces");
const season_1 = require("./season");
const charters_1 = require("./charters");
const heritage_1 = require("./heritage");
const civic_1 = require("./civic");
const activities_1 = require("./activities");
const royal_1 = require("./royal");
const rewards_1 = require("./rewards");
const adventures_1 = require("./adventures");
const empty = () => ({ wheat: 0, iron: 0, gold: 0 });
function courtRewards(s, now) {
    const rows = [];
    for (const c of (0, charters_1.charterView)(s).entries)
        if (c.ready)
            rows.push({ id: 'charter:' + c.id, group: 'CHARTER', subject: c.id, available: 1, reward: c.reward, action: { type: 'CLAIM_CHARTER', charter: c.id } });
    const a = s.activities ?? (0, activities_1.freshActivities)();
    for (const task of (0, daily_1.dailyView)(a, now).tasks)
        if (task.available > 0)
            rows.push({ id: 'daily:' + task.id, group: 'DAILY', subject: task.id, available: task.available, reward: task.reward, action: { type: 'CLAIM_DAILY', task: task.id, claimNumber: task.claimNumber } });
    for (const stage of trials_1.TRIALS)
        if ((0, trials_1.trials)(s).earned[stage.id] && !(0, trials_1.trials)(s).earned[stage.id].claimed)
            rows.push({ id: 'banner:' + stage.id, group: 'BANNER', subject: stage.id, available: 1, reward: stage.reward, action: { type: 'CLAIM_BANNER_TRIAL', stage: stage.id } });
    if (s.home && s.sharedRealmPoints === undefined && s.province?.mode === 'PERSONAL') {
        const l = (0, provinces_1.localProvince)(s);
        for (const w of (0, provinces_1.provinceView)(s, l, now).works)
            for (const t of w.stages)
                if (t.canClaim)
                    rows.push({ id: 'province:' + w.id + ':' + t.tier, group: 'PROVINCE', subject: w.id, tier: t.tier, available: 1, reward: t.reward, action: { type: 'CLAIM_LOCAL_PROVINCE', work: w.id, tier: t.tier } });
    }
    for (const g of (0, activities_1.goals)(a))
        if (!g.claimed && g.progress >= g.target)
            rows.push({ id: 'goal:' + g.id, group: 'GOAL', subject: g.id, available: 1, reward: { resources: g.resources, items: { [g.item]: g.count } }, action: { type: 'CLAIM_GOAL', goal: g.id } });
    for (const g of (0, activities_1.weeklyGoals)(a, now).goals)
        if (g.available > 0)
            rows.push({ id: 'weekly:' + g.id, group: 'WEEKLY', subject: g.id, available: g.available, reward: { resources: g.resources, items: { [g.item]: g.count } }, action: { type: 'CLAIM_WEEKLY', goal: g.id } });
    for (const [id, m] of Object.entries(rewards_1.MILESTONES))
        if (s.buildings.CASTLE >= m.castle && !(s.claimedMilestones ?? []).includes(id))
            rows.push({ id: 'castle:' + id, group: 'CASTLE', subject: id, available: 1, reward: { resources: empty(), items: { [m.item]: m.count }, hero: m.hero, shards: m.shards }, action: { type: 'CLAIM_MILESTONE', milestone: id } });
    for (const c of (0, royal_1.royalChapters)(s))
        if (c.ready)
            rows.push({ id: 'chapter:' + c.id, group: 'CHAPTER', subject: c.id, available: 1, reward: { resources: c.resources, items: c.items, hero: c.hero, shards: c.shards }, action: { type: 'CLAIM_ROYAL_CHAPTER', chapter: c.id } });
    for (const reward of (0, season_1.seasonView)(s, now).rewards)
        if (reward.available > 0)
            rows.push({ id: "season:" + reward.route + ":" + reward.tier, group: "SEASON", subject: reward.route, tier: reward.tier, available: reward.available, reward: reward.reward, action: { type: "CLAIM_SEASON", season: reward.route, tier: reward.tier, claimNumber: reward.claimNumber } });
    for (const r of (0, occasions_1.occasionView)(s, now, []).rewards)
        if (r.available > 0)
            rows.push({ id: "occasion:" + r.template + ":" + r.tier, group: "OCCASION", subject: r.template, tier: r.tier, available: r.available, reward: r.reward, action: { type: "CLAIM_OCCASION", template: r.template, tier: r.tier, claimNumber: r.claimNumber } });
    const civic = (0, civic_1.civicView)(s, now);
    for (const o of civic.offers)
        if (o.status === 'READY')
            rows.push({ id: 'trade:' + o.id, group: 'TRADE', subject: o.id, available: 1, reward: o.reward, action: { type: 'CLAIM_DELIVERY', offer: o.id } });
    for (const c of civic.campaigns)
        for (const m of c.milestones)
            if (m.ready)
                rows.push({ id: 'campaign:' + c.id + ':' + m.tier, group: 'CAMPAIGN', subject: c.id, tier: m.tier, available: 1, reward: m.reward, action: { type: 'CLAIM_CAMPAIGN', campaign: c.id, tier: m.tier } });
    for (const m of (0, adventures_1.adventureState)(s).mail)
        if (!m.claimed)
            rows.push({ id: 'letter:' + m.id, group: 'LETTER', subject: m.site, available: 1, reward: m.reward, action: { type: 'CLAIM_ROYAL_LETTER', site: m.site } });
    return { entries: rows, count: rows.reduce((n, r) => n + r.available, 0) };
}
// An explicit set of earned entitlements, never a client-supplied grant.
// A bounded count allows old weekly/daily backlogs without unbounded processing.
exports.REWARD_CLAIM_LIMIT = 24;
function validRewardClaims(raw) {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > exports.REWARD_CLAIM_LIMIT)
        return false;
    const seen = new Set();
    let total = 0;
    for (const row of raw) {
        if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).length !== 2 || !Object.hasOwn(row, 'id') || !Object.hasOwn(row, 'count') || typeof row.id !== 'string' || !(/^[a-z]+:[A-Za-z0-9_:-]{1,120}$/).test(row.id) || !Number.isSafeInteger(row.count) || row.count < 1 || row.count > exports.REWARD_CLAIM_LIMIT || seen.has(row.id))
            return false;
        seen.add(row.id);
        total += row.count;
        if (total > exports.REWARD_CLAIM_LIMIT)
            return false;
    }
    return true;
}
function rewardClaimPlan(s, claims, now) {
    if (!validRewardClaims(claims))
        return null;
    const entries = new Map(courtRewards(s, now).entries.map(r => [r.id, r]));
    const rows = [];
    for (const c of claims) {
        const r = entries.get(c.id);
        if (!r || r.available < c.count)
            return null;
        const { id, group, subject, tier, reward } = r;
        rows.push({ id, group, subject, ...(tier === undefined ? {} : { tier }), count: c.count, reward });
    }
    return { totalClaims: claims.reduce((n, r) => n + r.count, 0), rows };
}
// Titles are earned only through permanent progression; cosmetic, no paid advantage.
exports.TITLES = [
    { id: 'FOUNDER', metric: 'CASTLE', target: 2 }, { id: 'ARCHITECT', metric: 'BUILD', target: 25 },
    { id: 'SCHOLAR', metric: 'RESEARCH', target: 20 }, { id: 'MERCHANT', metric: 'DELIVERY', target: 10 },
    { id: 'EXPLORER', metric: 'EXPLORE', target: 20 }, { id: 'PATRON', metric: 'HERO', target: 20 },
    { id: 'CIVIC_STEWARD', metric: 'HERITAGE', target: 14 }, { id: 'ACADEMIC', metric: 'ACADEMY', target: 25 },
    { id: 'CURATOR', metric: 'SKINS', target: 3 }, { id: 'CHRONICLER', metric: 'CHAPTERS', target: 6 },
    { id: 'SOVEREIGN', metric: 'CASTLE', target: 30 }, { id: 'LEGACY', metric: 'CHAPTERS', target: 9 },
    { id: 'ROYAL_HOST', metric: 'OCCASION_STAGES', target: 9 }, { id: 'FESTIVAL_STEWARD', metric: 'OCCASION_COMPLETED', target: 6 }, { id: 'CROWN_DIPLOMAT', metric: 'OCCASION_BREADTH', target: 6 },
    { id: 'PACT_STEWARD', metric: 'PACT_CLAIMS', target: 9 }, { id: 'ALLIANCE_LEGATE', metric: 'PACT_FINISHED', target: 5 }, { id: 'ROYAL_ENVOY', metric: 'PACT_BREADTH', target: 5 }
];
function titleView(s) {
    const counts = s.activities?.counts ?? {}, honors = (0, occasions_1.occasionHonors)(s.activities), pacts = (0, allianceCharters_1.charterHonors)(s.activities);
    const metrics = { PACT_CLAIMS: pacts.claims, PACT_FINISHED: pacts.finished, PACT_BREADTH: pacts.breadth, OCCASION_STAGES: honors.stages, OCCASION_COMPLETED: honors.completed, OCCASION_BREADTH: honors.breadth, CASTLE: s.buildings.CASTLE, BUILD: counts.build ?? 0, RESEARCH: counts.research ?? 0, DELIVERY: Object.values(s.civic?.deliveries ?? {}).reduce((n, d) => n + (d.completed ?? (d.status === 'CLAIMED' ? 1 : 0)), 0), EXPLORE: counts.explore ?? 0, HERO: counts.hero ?? 0, HERITAGE: (0, heritage_1.basicHeritageTotal)(s), ACADEMY: Object.values(s.academy ?? {}).reduce((n, v) => n + v, 0), SKINS: s.skins.filter(k => k !== 'DEFAULT').length, CHAPTERS: (s.royalChapters ?? []).length };
    const entries = exports.TITLES.map(t => ({ ...t, progress: metrics[t.metric], unlocked: metrics[t.metric] >= t.target }));
    const selected = entries.some(t => t.id === s.royalTitle && t.unlocked) ? s.royalTitle : 'NONE';
    return { selected, entries, unlocked: entries.filter(t => t.unlocked).length };
}
function isTitle(id) { return id === 'NONE' || exports.TITLES.some(t => t.id === id); }

},
"./realm":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TROOP_NORMAL_LEVELS = exports.REALM_GATES = exports.HAZM_MAX = exports.REALM_MAX = void 0;
exports.realmThreshold = realmThreshold;
exports.realmLevel = realmLevel;
exports.hazmLevel = hazmLevel;
exports.troopTierView = troopTierView;
exports.trainingTier = trainingTier;
exports.contributionBreakdown = contributionBreakdown;
exports.contribution = contribution;
exports.contributionDelta = contributionDelta;
exports.palaceWindow = palaceWindow;
exports.realmPointsForState = realmPointsForState;
exports.realmLevelForState = realmLevelForState;
exports.hazmQuote = hazmQuote;
exports.realmView = realmView;
exports.promotionTerms = promotionTerms;
const catalog_1 = require("./catalog");
// v0.5.28: deterministic preview rules. Never treat a device score as a shared realm score.
exports.REALM_MAX = 100, exports.HAZM_MAX = 10;
exports.REALM_GATES = [{ id: 'PALACE', level: 10 }, { id: 'NEW_CIVIC_BUILDINGS', level: 15 }, { id: 'ADVANCED_HEROES', level: 20 }, { id: 'SEASONAL_TASKS', level: 25 }, { id: 'ADVANCED_TROOPS', level: 30 }];
function realmThreshold(level) { if (!Number.isInteger(level) || level < 1 || level > exports.REALM_MAX)
    throw Error('INVALID_REALM_LEVEL'); return 100 * (level - 1) ** 2; }
function realmLevel(points) { if (!Number.isSafeInteger(points) || points < 0)
    throw Error('INVALID_REALM_POINTS'); return Math.min(exports.REALM_MAX, 1 + Math.floor(Math.sqrt(points / 100))); }
function hazmLevel(s, b) { return s.hazm?.[b] ?? 0; }
// One authoritative unlock schedule for quote, execution and Android rendering.
exports.TROOP_NORMAL_LEVELS = [1, 4, 7, 10, 13, 16, 19, 22, 25, 30];
const troopBuilding = { INFANTRY: 'BARRACKS_1', CAVALRY: 'BARRACKS_2', ARCHER: 'ARCHERY_RANGE', SIEGE: 'BARRACKS_2' };
function troopTierView(s, t, tier) { if (!Number.isInteger(tier) || tier < 1 || tier > 10)
    throw Error('INVALID_TROOPS'); const building = troopBuilding[t], requiredNormal = exports.TROOP_NORMAL_LEVELS[tier - 1], requiredHazm = tier === 10 ? 10 : 0; return { tier, building, requiredNormal, requiredHazm, unlocked: t !== 'SIEGE' && s.buildings[building] >= requiredNormal && hazmLevel(s, building) >= requiredHazm }; }
function trainingTier(s, t) { for (let tier = 10; tier >= 1; tier--)
    if (troopTierView(s, t, tier).unlocked)
        return tier; return 0; }
// Capped permanent achievements, not cash, inventory balances, or repeatedly cancelled jobs.
function contributionBreakdown(s) { return { buildings: Object.values(s.buildings).reduce((n, l) => n + 10 * (l * l - 1), 0), research: Object.values(s.research).reduce((n, l) => n + 200 * l, 0), hazm: Object.values(s.hazm ?? {}).reduce((n, l) => n + 1000 * l, 0), training: Math.min(100000, Math.floor((s.activities?.counts.train ?? 0) / 10)), promotion: Math.min(50000, Math.floor((s.activities?.counts.promote ?? 0) / 10)), provinces: Object.values(s.province?.entries ?? {}).filter(e => e.claimedAtMs !== null).length * 100, ...(s.regionalSeatHonors ? { regionalSeats: Math.min(24, s.regionalSeatHonors) * 25 } : {}) }; }
function contribution(s) { return Object.values(contributionBreakdown(s)).reduce((total, n) => total + n, 0); }
// High-water aggregation helper; called inside the authenticated emulator transaction.
function contributionDelta(previous, current) { if (![previous, current].every(n => Number.isSafeInteger(n) && n >= 0))
    throw Error('INVALID_REALM_POINTS'); const accepted = Math.max(previous, current); return { accepted, delta: accepted - previous }; }
function palaceWindow(now, level) { if (!Number.isSafeInteger(now) || now < 0)
    throw Error('INVALID_TIME'); const week = 604800000, monday = Math.floor((now + 259200000) / week) * week - 259200000; const start = monday + 5 * 86400000 + 15 * 3600000, end = start + 4 * 3600000; const phase = level < 10 ? 'LOCKED' : now < start ? 'SCHEDULED' : now < end ? 'OPEN' : 'CLOSED'; return { phase, requiredLevel: 10, startAtMs: start, endAtMs: end, nextStartAtMs: now >= end ? start + week : start, weekId: Math.floor((now + 259200000) / week) }; }
const support = { FARM_1: 'MINE_1', MINE_1: 'GOLD_1', GOLD_1: 'FARM_1', BARRACKS_1: 'HOSPITAL', BARRACKS_2: 'ROYAL_CAMP', ARCHERY_RANGE: 'BARRACKS_1', HOSPITAL: 'FARM_1', ROYAL_CAMP: 'BARRACKS_1' };
function realmPointsForState(s) { return s.sharedRealmPoints ?? contribution(s); }
function realmLevelForState(s) { return realmLevel(realmPointsForState(s)); }
function hazmQuote(s, b, level = realmLevelForState(s)) {
    const current = hazmLevel(s, b);
    if (current >= exports.HAZM_MAX)
        return null;
    const target = current + 1;
    const [w, i, g] = catalog_1.BUILDINGS[b];
    const factor = 1.30 ** 28 * 1.45 * 1.20 ** (target - 1);
    const cost = { wheat: Math.ceil(w * factor), iron: Math.ceil(i * factor), gold: Math.ceil(g * 1.28 ** 28 * 1.45 * 1.20 ** (target - 1)) };
    const durationMs = Math.ceil(86400 * (b === 'CASTLE' ? 24 : 10) * 1.14 ** (target - 1)) * 1000;
    const requiredRealm = 10 + 3 * target;
    const requirements = [];
    const add = (building, normal, hazm) => { const currentNormal = s.buildings[building], currentHazm = hazmLevel(s, building); requirements.push({ building, normal, hazm, currentNormal, currentHazm, met: currentNormal >= normal && currentHazm >= hazm }); };
    add(b, 30, current);
    if (b === 'CASTLE') {
        for (const key of Object.keys(catalog_1.BUILDINGS))
            if (key !== 'CASTLE')
                add(key, 30, target - 1);
    }
    else {
        add('CASTLE', 30, target);
        add(support[b], 30, target - 1);
    }
    const branch = b === 'CASTLE' || b === 'ROYAL_CAMP' ? 'CONSTRUCTION' : b === 'FARM_1' || b === 'MINE_1' || b === 'GOLD_1' ? 'ECONOMY' : 'TRAINING';
    const requiredResearch = 15 + Math.ceil(target / 2), research = { branch, required: requiredResearch, current: s.research[branch], met: s.research[branch] >= requiredResearch };
    const deficit = Object.fromEntries(Object.keys(cost).map(k => [k, Math.max(0, cost[k] - s.resources[k])]));
    const afterCollection = Object.fromEntries(Object.keys(cost).map(k => [k, Math.max(0, deficit[k] - s.production.pending[k])]));
    const blockers = [];
    if (requirements.some(r => !r.met))
        blockers.push('HAZM_REQUIREMENTS');
    if (!research.met)
        blockers.push('RESEARCH_REQUIREMENTS');
    if (level < requiredRealm)
        blockers.push('REALM_LEVEL_REQUIRED');
    if (s.jobs.some(j => j.kind === 'BUILD' || j.kind === 'HAZM' || j.kind === 'FORTIFICATION' || j.kind === 'FORTIFICATION_REPAIR'))
        blockers.push('QUEUE_BUSY');
    if (Object.keys(cost).some(k => s.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { building: b, current, target, cost, durationMs, requiredRealm, requirements, research, deficit, afterCollection, blockers, ready: blockers.length === 0, storageBonusPercent: ['FARM_1', 'MINE_1', 'GOLD_1'].includes(b) ? 8 * target : 0, bonusPercent: 2 * target };
}
function realmView(s, now) { const personalPoints = contribution(s), points = realmPointsForState(s), level = realmLevel(points); return { mode: s.sharedRealmPoints === undefined ? 'PERSONAL_PREVIEW' : 'SHARED_EMULATOR', level, points, personalPoints, contributions: contributionBreakdown(s), threshold: realmThreshold(level), nextThreshold: level === 100 ? null : realmThreshold(level + 1), gates: exports.REALM_GATES.map(g => ({ ...g, unlocked: level >= g.level, implemented: g.id === 'PALACE' || g.id === 'ADVANCED_HEROES' || g.id === 'NEW_CIVIC_BUILDINGS' || g.id === 'SEASONAL_TASKS' })), palace: palaceWindow(now, level), hazm: Object.keys(catalog_1.BUILDINGS).map(building => ({ building, current: hazmLevel(s, building), next: hazmQuote(s, building, level), job: s.jobs.find(j => j.kind === 'HAZM' && j.target === building) ?? null })) }; }
function promotionTerms(t, from, to, amount) { if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > 10 || to <= from || !Number.isInteger(amount) || amount < 1 || amount > 10000)
    throw Error('INVALID_TROOPS'); const [w, i, g, sec] = catalog_1.TROOPS[t]; let wheat = 0, iron = 0, gold = 0, seconds = 0; for (let tier = from; tier < to; tier++) {
    const delta = 1.24 ** tier - 1.24 ** (tier - 1);
    wheat += Math.ceil(w * delta);
    iron += Math.ceil(i * delta);
    gold += Math.ceil(g * delta);
    seconds += Math.ceil(sec * 1.16 ** tier * .5);
} return { cost: { wheat: wheat * amount, iron: iron * amount, gold: gold * amount }, durationMs: seconds * amount * 1000 }; }

},
"./characterProgress":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HERO_HONORS = void 0;
exports.progressionGate = progressionGate;
exports.heroGate = heroGate;
exports.heroLevelCap = heroLevelCap;
exports.starTerms = starTerms;
exports.skillTerms = skillTerms;
exports.gearGate = gearGate;
exports.gearForgeMaterials = gearForgeMaterials;
exports.gearLevelCap = gearLevelCap;
exports.gearRefineTerms = gearRefineTerms;
exports.skinGate = skinGate;
exports.skinBuyReady = skinBuyReady;
exports.honorView = honorView;
exports.heroHonors = heroHonors;
const catalog_1 = require("./catalog");
const realm_1 = require("./realm");
// Fixed progression thresholds for all players. Personal realm is preview-only.
const HERO_CASTLE = [1, 1, 1, 8, 12, 16, 22, 26, 18, 30];
const HERO_REALM = [1, 1, 1, 5, 8, 12, 20, 24, 15, 30];
const STAR_LEVEL = [1, 10, 20, 35, 50];
const STAR_CASTLE = [1, 5, 10, 15, 20];
const GEAR_CASTLE = [1, 5, 15, 20];
const GEAR_REALM = [1, 3, 10, 15];
const FORGE = [1, 2, 4, 6];
const SKIN_CASTLE = { DEFAULT: 1, AMETHYST: 1, EMERALD: 8, INFERNO: 12, LUNAR: 18, COSMIC: 25 };
const SKIN_REALM = { DEFAULT: 1, AMETHYST: 1, EMERALD: 5, INFERNO: 10, LUNAR: 15, COSMIC: 20 };
function progressionGate(s, castle, realm) { const currentCastle = s.buildings.CASTLE, currentRealm = (0, realm_1.realmLevelForState)(s); return { castle, realm, currentCastle, currentRealm, met: currentCastle >= castle && currentRealm >= realm }; }
function heroGate(s, id) { return progressionGate(s, HERO_CASTLE[id - 1], HERO_REALM[id - 1]); }
function heroLevelCap(s, id) { const h = s.heroes[String(id)]; return Math.min(100, Math.max(10, s.buildings.CASTLE * 4), 20 * Math.max(1, h.stars)); }
function starTerms(s, id) { const h = s.heroes[String(id)], index = h.stars - 1; if (index < 0 || index >= 5)
    return null; const level = STAR_LEVEL[index], castle = STAR_CASTLE[index], shards = catalog_1.HERO_SHARDS[id - 1] * h.stars; return { level, castle, shards, met: h.level >= level && s.buildings.CASTLE >= castle && h.shards >= shards }; }
function skillTerms(s, id) { const h = s.heroes[String(id)]; if (h.skill >= 10)
    return null; const level = 5 * (h.skill + 1), stars = Math.max(1, Math.ceil((h.skill + 1) / 2)), gold = 1000 * (h.skill + 1); return { level, stars, gold, met: h.level >= level && h.stars >= stars && s.resources.gold >= gold }; }
function gearGate(s, id) { return progressionGate(s, GEAR_CASTLE[id - 1], GEAR_REALM[id - 1]); }
function gearForgeMaterials(id) { return FORGE[id - 1]; }
function gearLevelCap(s) { return Math.min(100, Math.max(10, s.buildings.CASTLE * 4)); }
function gearRefineTerms(s, id) { const w = s.weapons[String(id)], r = w.refine ?? 0; if (r >= 10)
    return null; const level = 1 + r * 5, material = 1 + Math.floor(r / 2); return { level, material, met: w.level >= level && s.inventory.REFINE_MATERIAL >= material }; }
function skinGate(s, skin) { return progressionGate(s, SKIN_CASTLE[skin], SKIN_REALM[skin]); }
function skinBuyReady(s, skin) { return skinGate(s, skin).met && s.resources.gold >= catalog_1.SKINS[skin][0]; }
// Permanent, deterministic earned shard grants for heroes with no original castle milestone.
// No purchase, random draw, expiry, or client-defined reward amount.
exports.HERO_HONORS = {
    H9_I: { hero: 9, castle: 18, realm: 15, research: 8, branch: 'ECONOMY', hazm: 0, shards: 60, previous: null },
    H9_II: { hero: 9, castle: 20, realm: 17, research: 12, branch: 'ECONOMY', hazm: 0, shards: 80, previous: 'H9_I' },
    H9_III: { hero: 9, castle: 22, realm: 20, research: 15, branch: 'ECONOMY', hazm: 0, shards: 110, previous: 'H9_II' },
    H10_I: { hero: 10, castle: 26, realm: 23, research: 15, branch: 'CONSTRUCTION', hazm: 0, shards: 80, previous: null },
    H10_II: { hero: 10, castle: 30, realm: 30, research: 18, branch: 'CONSTRUCTION', hazm: 0, shards: 120, previous: 'H10_I' },
    H10_III: { hero: 10, castle: 30, realm: 30, research: 20, branch: 'CONSTRUCTION', hazm: 1, shards: 150, previous: 'H10_II' }
};
function honorView(s, id) { const h = exports.HERO_HONORS[id], gate = progressionGate(s, h.castle, h.realm), claimed = (s.heroHonors ?? []).includes(id), previousMet = h.previous === null || (s.heroHonors ?? []).includes(h.previous), currentResearch = s.research[h.branch], currentHazm = s.hazm?.CASTLE ?? 0; return { id, ...h, gate, claimed, previousMet, currentResearch, currentHazm, ready: !claimed && previousMet && gate.met && currentResearch >= h.research && currentHazm >= h.hazm }; }
function heroHonors(s, hero) { return Object.keys(exports.HERO_HONORS).filter(id => exports.HERO_HONORS[id].hero === hero).map(id => honorView(s, id)); }

},
"./characterCommand":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.heroCommitted = void 0;
exports.equipmentAssignments = equipmentAssignments;
exports.validEquipmentPlan = validEquipmentPlan;
exports.equipmentPlanError = equipmentPlanError;
exports.commitEquipmentPlan = commitEquipmentPlan;
exports.characterCommandView = characterCommandView;
exports.equipmentPlanPreview = equipmentPlanPreview;
exports.formationComparison = formationComparison;
const warProperties_1 = require("./warProperties");
const cityMarch_1 = require("./cityMarch");
const strategy_1 = require("./strategy");
const adventures_1 = require("./adventures");
const frontier_1 = require("./frontier");
const trials_1 = require("./trials");
const formations_1 = require("./formations");
const heroCommitted = (s, hero) => hero > 0 && (0, cityMarch_1.marchSlotBusy)(s, -1, hero);
exports.heroCommitted = heroCommitted;
function equipmentAssignments(s) {
    return Object.fromEntries(Array.from({ length: 10 }, (_, i) => i + 1).filter(id => s.heroes[String(id)].unlocked)
        .map(id => [String(id), id === s.equippedHero ? s.equippedWeapon : s.heroLoadouts?.[String(id)] ?? 0]));
}
function validEquipmentPlan(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return false;
    const pairs = Object.entries(raw);
    return pairs.length <= 10 && pairs.every(([k, v]) => /^(?:[1-9]|10)$/.test(k) && Number.isInteger(v) && v >= 0 && v <= 4);
}
// Validate the entire next roster before any mutation. Zero means unequipped, never an item.
function equipmentPlanError(s, next) {
    const current = equipmentAssignments(s), keys = Object.keys(current);
    if (Object.keys(next).length !== keys.length || keys.some(k => !Object.hasOwn(next, k)))
        return 'LOADOUT_ROSTER_CHANGED';
    const assigned = new Set();
    for (const k of keys) {
        const weapon = next[k];
        if (weapon && !s.weapons[String(weapon)]?.owned)
            return 'WEAPON_REQUIREMENTS';
        if (weapon && assigned.has(weapon))
            return 'WEAPON_ASSIGNED';
        if (weapon)
            assigned.add(weapon);
        if (weapon !== current[k] && (0, exports.heroCommitted)(s, Number(k)))
            return 'FORMATION_OR_HERO_AWAY';
    }
    return null;
}
function commitEquipmentPlan(s, next) {
    // Call only after validation. Preserve legacy loose city equipment unless reassigned.
    const loose = s.equippedHero === 0 && !Object.values(next).includes(s.equippedWeapon) ? s.equippedWeapon : 0;
    s.heroLoadouts = { ...next };
    s.equippedWeapon = s.equippedHero ? next[String(s.equippedHero)] ?? 0 : loose;
}
// Scores are from the immutable mission snapshot, never reconstructed from today's character stats.
function committedScore(s, d) {
    switch (d.kind) {
        case 'CITY': return (0, cityMarch_1.cityDuties)(s).find(t => t.id === d.id)?.score ?? null;
        case 'RALLY': return s.rallyDuty?.score ?? null;
        case 'SUPPORT': return s.supportDuty?.score ?? null;
        case 'FRONTIER': return (0, frontier_1.frontier)(s).active?.terms.score ?? null;
        case 'WILDLIFE': return s.wildlife?.active?.score ?? null;
        case 'PALACE': return s.palaceDuty?.attack ?? null;
        case 'CONTEST': return s.landDuty?.score ?? null;
        case 'JOURNEY': return (0, adventures_1.adventureState)(s).active.find(t => t.id === d.id)?.score ?? null;
        case 'TRIAL': return (0, trials_1.trials)(s).active?.terms.score ?? null;
        case 'GARRISON': return null; // live standing defence, not a dispatched battle
    }
}
function characterCommandView(s, command) {
    const assignments = equipmentAssignments(s);
    const heroes = Object.entries(assignments).map(([key, weapon]) => {
        const id = Number(key), base = (0, strategy_1.heroStats)(s, id, false), stats = (0, strategy_1.heroStats)(s, id);
        const duty = command.duties.find(d => d.hero === id && d.slot > 0);
        if ((0, exports.heroCommitted)(s, id) !== !!duty)
            throw Error('MILITARY_LEDGER_INTEGRITY');
        return { id, weapon, city: s.equippedHero === id, locked: (0, exports.heroCommitted)(s, id),
            presets: [1, 2, 3].filter(slot => (0, formations_1.getFormation)(s, slot).hero === id),
            duty: duty ? { id: duty.id, kind: duty.kind, slot: duty.slot, phase: duty.phase, deadlineMs: duty.deadlineMs, lockedScore: committedScore(s, duty) } : null,
            equipmentBonus: { health: stats.health - base.health, attack: stats.attack - base.attack, defense: stats.defense - base.defense } };
    });
    const weapons = Array.from({ length: 4 }, (_, i) => {
        const id = i + 1, owner = heroes.find(h => h.weapon === id);
        return { id, owned: s.weapons[String(id)].owned, owner: owner?.id ?? 0, locked: owner?.locked ?? false,
            looseCity: s.equippedHero === 0 && s.equippedWeapon === id };
    });
    return { assignments, heroes, weapons };
}
// Preview only changes to future corps templates. Existing duty scores are unaffected.
function equipmentPlanPreview(before, after, now) {
    const old = equipmentAssignments(before), next = equipmentAssignments(after);
    const changes = Object.keys(next).filter(k => old[k] !== next[k]).map(k => ({ hero: Number(k), before: old[k], after: next[k] }));
    const corps = [1, 2, 3].filter(slot => changes.some(c => c.hero === (0, formations_1.getFormation)(after, slot).hero)).map(slot => {
        const a = (0, warProperties_1.corpsTerms)(before, slot, now), b = (0, warProperties_1.corpsTerms)(after, slot, now);
        return { slot, hero: b.hero, attackBefore: a.attackScore, attackAfter: b.attackScore, defenseBefore: a.defenseScore, defenseAfter: b.defenseScore };
    });
    return { assignments: next, changes, corps };
}
// Both sides use one settlement time and the same combat calculations as dispatch.
function formationComparison(before, after, slot, now) {
    const stats = (s) => {
        const t = (0, warProperties_1.corpsTerms)(s, slot, now);
        return { count: t.count, attackScore: t.attackScore, fieldDefenseScore: t.fieldDefenseScore,
            health: t.health, load: t.load, speed: t.speed, doctrine: t.doctrine.doctrine,
            attackBonus: t.doctrine.attackBonus, defenseBonus: t.doctrine.defenseBonus,
            slowest: t.rows.filter(row => row.speed === t.speed).map(row => row.key) };
    };
    return { slot, before: stats(before), after: stats(after) };
}

},
"./personnelPlan":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validWorkJobId = exports.personnelChildId = exports.personnelTarget = exports.PLAN_TROOPS = void 0;
exports.validPersonnelPlan = validPersonnelPlan;
exports.personnelPlanJobs = personnelPlanJobs;
const realm_1 = require("./realm");
exports.PLAN_TROOPS = ['INFANTRY', 'CAVALRY', 'ARCHER'];
const integer = (v, min, max) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function validPersonnelPlan(barracks, treatment) {
    if (!map(barracks) || !map(treatment))
        return false;
    const orders = Object.entries(barracks), healing = Object.entries(treatment);
    if (orders.length > 3 || healing.length > 40 || orders.length + healing.length === 0)
        return false;
    if (!orders.every(([k, v]) => exports.PLAN_TROOPS.includes(k) && map(v) && Object.keys(v).length === 3 && ['kind', 'tier', 'amount'].every(x => Object.hasOwn(v, x)) &&
        (v.kind === 'TRAIN' || v.kind === 'PROMOTE') && integer(v.tier, 1, v.kind === 'PROMOTE' ? 9 : 10) && integer(v.amount, 1, 10000)))
        return false;
    return healing.every(([k, v]) => /^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/.test(k) && integer(v, 1, 10000)) && healing.reduce((n, [, v]) => n + v, 0) <= 10000;
}
const personnelTarget = (s, t) => (0, realm_1.trainingTier)(s, t);
exports.personnelTarget = personnelTarget;
// ':' is excluded from callable operation IDs, so child IDs cannot be another operation's ID.
// Keep hospital at the original ID to preserve existing alliance-help ticket contract.
const suffix = { INFANTRY: 'I', CAVALRY: 'C', ARCHER: 'A' };
const personnelChildId = (operationId, t) => operationId + ':' + suffix[t];
exports.personnelChildId = personnelChildId;
const validWorkJobId = (v) => typeof v === 'string' && v.length > 0 && (v.length <= 80 || /^[A-Za-z0-9_-]{80}:[ICA]$/.test(v) || /^[A-Za-z0-9_-]{79}:[ICA]$/.test(v) || /^[A-Za-z0-9_-]{78,80}:D[0-9]$/.test(v) || /^[A-Za-z0-9_-]{78,80}:V[1-3]$/.test(v));
exports.validWorkJobId = validWorkJobId;
function personnelPlanJobs(s, id) {
    const ids = new Set([id, ...exports.PLAN_TROOPS.map(t => (0, exports.personnelChildId)(id, t))]);
    return s.jobs.filter(j => ids.has(j.id));
}

},
"./charters":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHARTERS = void 0;
exports.charterById = charterById;
exports.charterMetrics = charterMetrics;
exports.charterView = charterView;
const realm_1 = require("./realm");
const gift = (wheat, iron, gold, items) => ({ resources: { wheat, iron, gold }, items });
// Permanent, fixed rewards. No enrolment clock, payment, random draws or repeated grants.
exports.CHARTERS = [
    { id: 'ECONOMY_1', track: 'ECONOMY', stage: 1, requirements: { castle: 5, farm: 4, mine: 4, economy: 3 }, reward: gift(3000, 2500, 800, { DEVELOPMENT_MEDAL: 1 }) },
    { id: 'ECONOMY_2', track: 'ECONOMY', stage: 2, requirements: { castle: 12, farm: 10, mine: 10, goldMine: 8, economy: 8 }, reward: gift(15000, 12000, 4000, { DEVELOPMENT_MEDAL: 2 }) },
    { id: 'ECONOMY_3', track: 'ECONOMY', stage: 3, requirements: { castle: 22, farm: 20, mine: 20, goldMine: 18, economy: 15, advancedWorks: 2 }, reward: gift(65000, 55000, 18000, { DEVELOPMENT_MEDAL: 3 }) },
    { id: 'KNOWLEDGE_1', track: 'KNOWLEDGE', stage: 1, requirements: { castle: 7, construction: 4, economy: 4, academy: 3 }, reward: gift(3000, 2500, 1200, { REFINE_MATERIAL: 2 }) },
    { id: 'KNOWLEDGE_2', track: 'KNOWLEDGE', stage: 2, requirements: { castle: 16, construction: 10, training: 10, academy: 12, heritage: 8 }, reward: gift(15000, 13000, 5000, { FORGE_MATERIAL: 3, REFINE_MATERIAL: 3 }) },
    { id: 'KNOWLEDGE_3', track: 'KNOWLEDGE', stage: 3, requirements: { castle: 28, construction: 20, economy: 20, training: 20, academy: 30, heritage: 22 }, reward: gift(80000, 65000, 25000, { REFINE_MATERIAL: 6, DEVELOPMENT_MEDAL: 4 }) },
    { id: 'EXPLORATION_1', track: 'EXPLORATION', stage: 1, requirements: { castle: 6, journeys: 5, deliveries: 2 }, reward: gift(3000, 3000, 1500, { HERO_XP_BOOK: 3 }) },
    { id: 'EXPLORATION_2', track: 'EXPLORATION', stage: 2, requirements: { castle: 14, journeys: 25, deliveries: 10, heroes: 3, heroLevel: 20 }, reward: gift(18000, 18000, 8000, { HERO_XP_BOOK: 6, FORGE_MATERIAL: 3 }) },
    { id: 'EXPLORATION_3', track: 'EXPLORATION', stage: 3, requirements: { castle: 25, realm: 25, journeys: 60, deliveries: 25, heroes: 5, heroLevel: 40 }, reward: gift(70000, 70000, 30000, { HERO_XP_BOOK: 10, FORGE_MATERIAL: 5 }) },
    { id: 'LEGACY_1', track: 'LEGACY', stage: 1, requirements: { castle: 15, heroes: 3, heroLevel: 20, equipment: 2, refinement: 2 }, reward: gift(18000, 16000, 6000, { REFINE_MATERIAL: 3 }) },
    { id: 'LEGACY_2', track: 'LEGACY', stage: 2, requirements: { castle: 30, buildings30: 9, hazmCastle: 1, realm: 30, heroes: 5 }, reward: gift(120000, 100000, 35000, { DEVELOPMENT_MEDAL: 5 }) },
    { id: 'LEGACY_3', track: 'LEGACY', stage: 3, requirements: { hazmCastle: 10, hazmTotal: 90, realm: 40, advancedWorks: 12, heroLevel: 60 }, reward: gift(400000, 350000, 100000, { DEVELOPMENT_MEDAL: 8, REFINE_MATERIAL: 10 }) },
];
function charterById(id) { return exports.CHARTERS.find(c => c.id === id); }
const sum = (values) => values.reduce((a, b) => a + b, 0);
function charterMetrics(s) { const heroes = Object.values(s.heroes).filter(h => h.unlocked), gear = Object.values(s.weapons).filter(w => w.owned); return { castle: s.buildings.CASTLE, realm: (0, realm_1.realmLevelForState)(s), farm: s.buildings.FARM_1, mine: s.buildings.MINE_1, goldMine: s.buildings.GOLD_1, economy: s.research.ECONOMY, construction: s.research.CONSTRUCTION, training: s.research.TRAINING, academy: sum(Object.values(s.academy ?? {})), heritage: sum(['QANAT', 'GRANARY', 'FOUNDRY', 'CARAVANSERAI', 'MINT', 'LIBRARY', 'BIMARISTAN'].map(k => s.heritage?.[k] ?? 0)), deliveries: sum(Object.values(s.civic?.deliveries ?? {}).map(d => d.completed ?? (d.status === 'CLAIMED' ? 1 : 0))), journeys: s.activities?.counts.explore ?? 0, heroes: heroes.length, heroLevel: Math.max(0, ...heroes.map(h => h.level)), equipment: gear.length, refinement: sum(gear.map(w => w.refine ?? 0)), hazmCastle: s.hazm?.CASTLE ?? 0, hazmTotal: sum(Object.values(s.hazm ?? {})), buildings30: Object.values(s.buildings).filter(l => l === 30).length, advancedWorks: sum([s.heritage?.ROYAL_RESERVOIR ?? 0, s.heritage?.GRAND_BAZAAR ?? 0, s.heritage?.OBSERVATORY ?? 0]) }; }
function charterView(s) { const metrics = charterMetrics(s), claimed = s.claimedCharters ?? []; const entries = exports.CHARTERS.map(c => { const previous = c.stage === 1 || claimed.includes(`${c.track}_${c.stage - 1}`); const done = claimed.includes(c.id); const requirements = Object.entries(c.requirements).map(([key, target]) => ({ key, target, current: metrics[key], met: metrics[key] >= target })); return { ...c, requirements, previous, claimed: done, ready: !done && previous && requirements.every(r => r.met) }; }); return { entries, claimed: entries.filter(c => c.claimed).length, ready: entries.filter(c => c.ready).length, total: entries.length }; }

},
"./strategy":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.commanderXpRequired = exports.heroXpRequired = exports.VIP_THRESHOLDS = exports.HERO_SPECIALTIES = exports.TROOP_BASE_STATS = exports.TROOP_BUILDING = exports.CASTLE_TIME_ANCHORS = void 0;
exports.castleSeconds = castleSeconds;
exports.normalBuildingTerms = normalBuildingTerms;
exports.prerequisites = prerequisites;
exports.troopBatchLimit = troopBatchLimit;
exports.troopWorkTerms = troopWorkTerms;
exports.jobQueueBusy = jobQueueBusy;
exports.troopStats = troopStats;
exports.vipLevel = vipLevel;
exports.vipBenefits = vipBenefits;
exports.vipView = vipView;
exports.supportsSpeedup = supportsSpeedup;
exports.speedupMatches = speedupMatches;
exports.speedupOptions = speedupOptions;
exports.heroStats = heroStats;
exports.heroUpgradeCost = heroUpgradeCost;
exports.weaponUpgradeCost = weaponUpgradeCost;
exports.heroDossiers = heroDossiers;
exports.weaponDossiers = weaponDossiers;
exports.modifiers = modifiers;
exports.camp = camp;
exports.commanderProgress = commanderProgress;
exports.derived = derived;
const caravanPlan_1 = require("./caravanPlan");
const commandPlanner_1 = require("./commandPlanner");
const workOrders_1 = require("./workOrders");
const modernization_1 = require("./modernization");
const characterCommand_1 = require("./characterCommand");
const garrison_1 = require("./garrison");
const combatDoctrine_1 = require("./combatDoctrine");
const reinforcements_1 = require("./reinforcements");
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const landContests_1 = require("./landContests");
const wildlife_1 = require("./wildlife");
const palaceCampaign_1 = require("./palaceCampaign");
const frontier_1 = require("./frontier");
const occasions_1 = require("./occasions");
const provinces_1 = require("./provinces");
const daily_1 = require("./daily");
const trials_1 = require("./trials");
const season_1 = require("./season");
const charters_1 = require("./charters");
const characterProgress_1 = require("./characterProgress");
const realm_1 = require("./realm");
const logistics_1 = require("./logistics");
const world_1 = require("./world");
const court_1 = require("./court");
const heritage_1 = require("./heritage");
const civic_1 = require("./civic");
const academy_1 = require("./academy");
const decoration_1 = require("./decoration");
const adventures_1 = require("./adventures");
const royal_1 = require("./royal");
const formations_1 = require("./formations");
const activities_1 = require("./activities");
const catalog_1 = require("./catalog");
// Provisional GDD 0.2 rules. Percentages are additive and capped per property.
exports.CASTLE_TIME_ANCHORS = [[2, 600], [3, 1200], [4, 2400], [5, 3600], [10, 21600], [15, 86400], [20, 259200], [25, 604800], [30, 1814400]];
exports.TROOP_BUILDING = { INFANTRY: 'BARRACKS_1', CAVALRY: 'BARRACKS_2', ARCHER: 'ARCHERY_RANGE', SIEGE: 'BARRACKS_2' };
exports.TROOP_BASE_STATS = { INFANTRY: [10, 13, 18, 8, 12], CAVALRY: [14, 9, 15, 14, 10], ARCHER: [15, 7, 12, 10, 10], SIEGE: [17, 6, 14, 5, 20] };
exports.HERO_SPECIALTIES = ['ECONOMY', 'INFANTRY', 'CAVALRY', 'ARCHER', 'CONSTRUCTION', 'HEAL', 'TRAINING', 'RESEARCH', 'CAMP', 'ECONOMY'];
exports.VIP_THRESHOLDS = [0, 100, 300, 600, 1000, 1600, 2400, 3400, 4700, 6300, 8200, 10500, 13200, 16300, 20000];
function castleSeconds(target) { for (let i = 1; i < exports.CASTLE_TIME_ANCHORS.length; i++) {
    const [a, x] = exports.CASTLE_TIME_ANCHORS[i - 1], [b, y] = exports.CASTLE_TIME_ANCHORS[i];
    if (target <= b)
        return Math.ceil(x * (y / x) ** ((target - a) / (b - a)));
} return 1814400; }
// Same normal-building terms for the action reducer and the non-spending dependency route.
function normalBuildingTerms(b, level) {
    const [w, i, g, t] = catalog_1.BUILDINGS[b], n = level - 1;
    return { cost: { wheat: Math.round(w * 1.30 ** n), iron: Math.round(i * 1.30 ** n), gold: Math.round(g * 1.28 ** n) }, durationMs: (b === 'CASTLE' ? castleSeconds(level + 1) : Math.min(Math.ceil(t * 1.43 ** n), Math.ceil(castleSeconds(level + 1) * 0.40))) * 1000 };
}
// All dependency edges descend in (level, castle-first order); no circular lock.
const BUILDING_SUPPORT = {
    FARM_1: ['MINE_1', 'ROYAL_CAMP'], MINE_1: ['FARM_1', 'GOLD_1'], GOLD_1: ['MINE_1', 'FARM_1'],
    BARRACKS_1: ['FARM_1', 'HOSPITAL'], BARRACKS_2: ['MINE_1', 'ROYAL_CAMP'],
    ARCHERY_RANGE: ['BARRACKS_1', 'MINE_1'], HOSPITAL: ['FARM_1', 'GOLD_1'], ROYAL_CAMP: ['BARRACKS_1', 'HOSPITAL']
};
function prerequisites(b, target) {
    const buildings = {};
    if (b !== 'CASTLE') {
        buildings.CASTLE = target;
        const [first, second] = BUILDING_SUPPORT[b];
        if (target >= 3)
            buildings[first] = target - 1;
        if (target >= 10)
            buildings[second] = target - 2;
        return { buildings, research: 0, medals: 0 };
    }
    // Fixed rotation shared by every player; the current castle level determines the same table.
    const order = ['FARM_1', 'MINE_1', 'GOLD_1', 'BARRACKS_1', 'HOSPITAL', 'ROYAL_CAMP', 'BARRACKS_2', 'ARCHERY_RANGE'];
    if (target >= 3) {
        const n = [5, 4, 5, 6, 4, 6, 5, 7][(target - 3) % 8];
        const start = ((target - 3) * 3) % order.length;
        for (let i = 0; i < n; i++)
            buildings[order[(start + i) % order.length]] = Math.max(1, target - (i < 2 ? 1 : 2));
    }
    return { buildings, research: target >= 10 ? Math.floor(target / 2) : 0, medals: target >= 15 ? 1 : 0 };
}
/** One authoritative batch limit and price calculation for both engine and read-only boards. */
function troopBatchLimit(s, t, kind) {
    const l = s.buildings[exports.TROOP_BUILDING[t]];
    return kind === 'HEAL' ? Math.min(10000, s.buildings.HOSPITAL * 500) : kind === 'PROMOTE' ? Math.min(10000, l * 500) : l < 5 ? 500 : l < 10 ? 1000 : l < 15 ? 2500 : l < 25 ? 5000 : 10000;
}
function troopWorkTerms(t, tier, n, healing) {
    const [w, i, g, sec] = catalog_1.TROOPS[t], factor = 1.24 ** (tier - 1), discount = healing ? 0.4 : 1;
    return { cost: { wheat: Math.ceil(w * factor * discount) * n, iron: Math.ceil(i * factor * discount) * n, gold: Math.ceil(g * factor * discount) * n }, durationMs: Math.ceil(sec * 1.16 ** (tier - 1) * discount) * n * 1000 };
}
function jobQueueBusy(s, kind, target) {
    const training = (k) => k === 'TRAIN' || k === 'PROMOTE', research = (k) => k === 'RESEARCH' || k === 'ACADEMY';
    return s.jobs.some(j => ((['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR'].includes(kind)) && (['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR'].includes(j.kind))) || (research(kind) && research(j.kind)) || (['HEAL', 'HEAL_GROUP'].includes(kind) && ['HEAL', 'HEAL_GROUP'].includes(j.kind)) || (training(kind) && training(j.kind) && j.target.split(':')[0] === target.split(':')[0]) || j.kind === kind && (kind === 'BUILD' || kind === 'HEAL' || kind === 'RESEARCH' || kind === 'HERITAGE' || kind === 'LOGISTICS' || j.target === target));
}
function troopStats(t, tier) { const [attack, defense, health, speed, load] = exports.TROOP_BASE_STATS[t], n = tier - 1; return { attack: Math.round(attack * 1.22 ** n), defense: Math.round(defense * 1.22 ** n), health: Math.round(health * 1.22 ** n), speed, load: Math.round(load * 1.12 ** n), power: Math.round(catalog_1.TROOPS[t][4] * 1.26 ** n) }; }
function vipLevel(points) { return exports.VIP_THRESHOLDS.filter(p => p <= points).length; }
// Read-only progression and tool eligibility. The reducer uses the same scope rules.
function vipBenefits(level) {
    const v = {};
    for (const k of ['WHEAT', 'IRON', 'GOLD'])
        v[k] = Math.min(level, 3) * 2;
    if (level >= 4)
        v.BUILD = Math.min(level - 3, 3) * 3;
    if (level >= 7) {
        v.TRAIN = Math.min(level - 6, 3) * 3;
        v.HEAL = Math.min(level - 6, 3) * 2;
    }
    if (level >= 10)
        v.CAMP = Math.min(level - 9, 6) * 2;
    return v;
}
function vipView(s, now) { const level = vipLevel(s.vip.points), next = exports.VIP_THRESHOLDS[level] ?? null; return { level, points: s.vip.points, threshold: exports.VIP_THRESHOLDS[Math.max(0, level - 1)], nextThreshold: next, remainingPoints: next === null ? 0 : Math.max(0, next - s.vip.points), active: s.vip.activeUntilMs > now, activeUntilMs: s.vip.activeUntilMs, benefits: vipBenefits(level), nextBenefits: next === null ? null : vipBenefits(level + 1), supplyAvailable: s.lastSupplyDay !== Math.floor(now / 86400000) }; }
function supportsSpeedup(kind) { return !['EXPLORE', 'ROYAL_JOURNEY', 'CIVIC_DELIVERY', 'BANNER_TRIAL', 'FRONTIER'].includes(kind); }
function speedupMatches(kind, item) { if (!item.startsWith('SPEED_') || !Object.hasOwn(catalog_1.ITEMS, item) || !supportsSpeedup(kind))
    return false; const scope = item.match(/^SPEED_(BUILD|TRAIN|HEAL|RESEARCH|PROMOTE)_/); return !scope || scope[1] === kind || (scope[1] === 'BUILD' && (kind === 'HAZM' || kind === 'LOGISTICS' || kind === 'FORTIFICATION' || kind === 'FORTIFICATION_REPAIR')) || (scope[1] === 'HEAL' && kind === 'HEAL_GROUP') || (scope[1] === 'RESEARCH' && kind === 'ACADEMY'); }
function speedupOptions(s, now) { return Object.fromEntries(s.jobs.filter(j => j.endsAtMs > now && supportsSpeedup(j.kind)).map(j => [j.id, Object.keys(catalog_1.ITEMS).filter(k => s.inventory[k] > 0 && speedupMatches(j.kind, k)).map(item => ({ item, count: s.inventory[item], durationMs: catalog_1.ITEMS[item], effectiveMs: Math.min(catalog_1.ITEMS[item], j.endsAtMs - now) }))])); }
function heroStats(s, id, includeEquipment = true) { const h = s.heroes[String(id)]; if (!h?.unlocked)
    return null; const rarity = [1, 1, 1, 1.2, 1.2, 1.2, 1.5, 1.5, 1.35, 1.65][id - 1]; const mult = rarity * (1 + (h.level - 1) * .035) * (1 + (h.stars - 1) * .18); const weaponId = includeEquipment ? (s.equippedHero === id ? s.equippedWeapon : (s.heroLoadouts?.[String(id)] ?? 0)) : 0; const w = weaponId ? s.weapons[String(weaponId)] : null; const weapon = w?.owned ? w.level + (w.refine ?? 0) * 5 : 0; return { specialty: exports.HERO_SPECIALTIES[id - 1], health: Math.round(1000 * mult + weapon * 12), attack: Math.round(100 * mult + weapon * 3), defense: Math.round(80 * mult + weapon * 2), skill: h.skill, weaponId }; }
// Shared read-only progression requirements; reducer uses the same cost and XP helpers.
const heroXpRequired = (level) => Math.round(80 * level ** 1.5);
exports.heroXpRequired = heroXpRequired;
function heroUpgradeCost(id, level) { return { gold: Math.ceil(5000 * level ** 1.8 * catalog_1.HERO_COST_MULT[id - 1]), durationMs: 180000 * level * catalog_1.HERO_TIME_MULT[id - 1] }; }
function weaponUpgradeCost(id, level) { return { iron: Math.ceil(25000 * level ** 1.9 * catalog_1.WEAPON_COST_MULT[id - 1]), gold: Math.ceil(8000 * level ** 1.7 * catalog_1.WEAPON_COST_MULT[id - 1]), durationMs: 90000 * level ** 2 * catalog_1.WEAPON_TIME_MULT[id - 1] }; }
function heroDossiers(s) {
    return Object.fromEntries(Object.entries(s.heroes).map(([key, h]) => {
        const id = Number(key), job = s.jobs.find(j => j.kind === 'HERO' && j.target === key), stats = heroStats(s, id), cost = heroUpgradeCost(id, h.level), gate = (0, characterProgress_1.heroGate)(s, id), levelCap = (0, characterProgress_1.heroLevelCap)(s, id), star = (0, characterProgress_1.starTerms)(s, id), skill = (0, characterProgress_1.skillTerms)(s, id), shards = h.unlocked ? (star?.shards ?? 0) : catalog_1.HERO_SHARDS[id - 1];
        const nextStats = h.unlocked && h.level < 100 ? heroStats({ ...s, heroes: { ...s.heroes, [key]: { ...h, level: h.level + 1 } } }, id) : null;
        return [key, { ...h, rarity: catalog_1.HERO_RARITIES[id - 1], specialty: exports.HERO_SPECIALTIES[id - 1], active: s.equippedHero === id, away: (0, characterCommand_1.heroCommitted)(s, id), stats, nextStats, job: job ?? null, gate, levelCap, honors: (0, characterProgress_1.heroHonors)(s, id), starRequirement: star, xpRequired: h.level < 100 ? (0, exports.heroXpRequired)(h.level) : 0, shardsRequired: shards, upgrade: h.unlocked && h.level < 100 ? cost : null, skillRequirement: skill, books: s.inventory.HERO_XP_BOOK, canRecruit: !h.unlocked && gate.met && h.shards >= shards, canXp: h.unlocked && h.level < levelCap && !job && s.inventory.HERO_XP_BOOK > 0, canUpgrade: h.unlocked && h.level < levelCap && !job && s.resources.gold >= cost.gold, canStar: h.unlocked && !!star?.met, canSkill: h.unlocked && !!skill?.met }];
    }));
}
function weaponDossiers(s) {
    return Object.fromEntries(Object.entries(s.weapons).map(([key, w]) => {
        const id = Number(key), refine = w.refine ?? 0, job = s.jobs.find(j => j.kind === 'WEAPON' && j.target === key), cost = weaponUpgradeCost(id, w.level), assigned = Object.keys(s.heroes).find(h => heroStats(s, Number(h))?.weaponId === id), gate = (0, characterProgress_1.gearGate)(s, id), forgeRequired = (0, characterProgress_1.gearForgeMaterials)(id), levelCap = (0, characterProgress_1.gearLevelCap)(s), refineTerms = (0, characterProgress_1.gearRefineTerms)(s, id);
        return [key, { ...w, refine, gate, forgeRequired, levelCap, refineMaterialRequired: refineTerms?.material ?? 0, assignedHero: assigned ? Number(assigned) : 0, active: s.equippedWeapon === id, job: job ?? null, upgrade: w.owned && w.level < 100 ? cost : null, refineRequirement: refineTerms?.level ?? 0, forgeMaterials: s.inventory.FORGE_MATERIAL, refineMaterials: s.inventory.REFINE_MATERIAL, canCraft: !w.owned && gate.met && s.inventory.FORGE_MATERIAL >= forgeRequired, canUpgrade: w.owned && w.level < levelCap && !job && s.resources.iron >= cost.iron && s.resources.gold >= cost.gold, canRefine: w.owned && !job && !!refineTerms?.met }];
    }));
}
function modifiers(s, now) {
    const sources = [];
    const add = (source, property, value) => { if (value > 0)
        sources.push({ source, property, value }); };
    const skin = [0, ...(0, decoration_1.skinValues)(s, s.activeSkin).bonus];
    add('SKIN', 'BUILD', skin[1]);
    add('SKIN', 'WHEAT', skin[2]);
    add('SKIN', 'IRON', skin[3]);
    add('SKIN', 'GOLD', skin[4]);
    add('SKIN', 'HEAL', skin[5]);
    add('SKIN', 'CAVALRY', skin[6]);
    for (const k of ['WHEAT', 'IRON', 'GOLD']) {
        add('RESEARCH', k, s.research.ECONOMY * 2);
        add('COMMANDER', k, s.commander.skills.ECONOMY);
    }
    add('RESEARCH', 'BUILD', s.research.CONSTRUCTION * 2);
    add('COMMANDER', 'BUILD', s.commander.skills.CONSTRUCTION);
    add('RESEARCH', 'TRAIN', s.research.TRAINING * 2);
    add('COMMANDER', 'TRAIN', s.commander.skills.TRAINING);
    add('RESEARCH', 'CAMP', s.research.TRAINING);
    const h = heroStats(s, s.equippedHero);
    if (h) {
        const v = Math.floor(s.heroes[String(s.equippedHero)].level / 5) + s.heroes[String(s.equippedHero)].stars * 2 + h.skill * 2;
        if (h.specialty === 'ECONOMY') {
            for (const k of ['WHEAT', 'IRON', 'GOLD'])
                add('HERO', k, v);
        }
        else
            add('HERO', { CONSTRUCTION: 'BUILD', TRAINING: 'TRAIN' }[h.specialty] ?? h.specialty, v);
        const w = s.weapons[String(s.equippedWeapon)];
        if (w?.owned) {
            const prop = ['INFANTRY', 'CAVALRY', 'INFANTRY', 'ARCHER'][s.equippedWeapon - 1];
            add('WEAPON', prop, Math.ceil(w.level / 2) + (w.refine ?? 0) * 2);
        }
    }
    if (s.vip.activeUntilMs > now) {
        for (const [k, v] of Object.entries(vipBenefits(vipLevel(s.vip.points))))
            add('VIP', k, v);
    }
    for (const key of Object.keys(academy_1.ACADEMY)) {
        const d = academy_1.ACADEMY[key];
        add('ACADEMY:' + key, d.property, (0, academy_1.studyLevel)(s, key) * d.bonus);
    }
    for (const key of Object.keys(heritage_1.HERITAGE)) {
        const d = heritage_1.HERITAGE[key];
        if (d.property !== 'STORAGE' && d.property !== 'TRADE')
            add('HERITAGE:' + key, d.property, (0, heritage_1.heritageLevel)(s, key) * d.bonus);
    }
    for (const [b, p] of Object.entries({ CASTLE: 'BUILD', FARM_1: 'WHEAT', MINE_1: 'IRON', GOLD_1: 'GOLD', ROYAL_CAMP: 'CAMP', HOSPITAL: 'HEAL', BARRACKS_1: 'TRAIN', BARRACKS_2: 'TRAIN', ARCHERY_RANGE: 'TRAIN' })) {
        add('HAZM:' + b, p, (0, realm_1.hazmLevel)(s, b) * 2);
    }
    for (const p of (0, provinces_1.provinceBonuses)(s))
        add(p.source, p.property, p.value);
    const totals = { BUILD: 0, TRAIN: 0, HEAL: 0, RESEARCH: 0, WHEAT: 0, IRON: 0, GOLD: 0, CAMP: 0, INFANTRY: 0, CAVALRY: 0, ARCHER: 0 };
    for (const x of sources)
        totals[x.property] = Math.min(100, totals[x.property] + x.value);
    return { sources, totals };
}
function camp(s, now) { const n = s.buildings.ROYAL_CAMP - 1; const capacity = Math.floor((1000 + 500 * n + 100 * n * n) * (100 + modifiers(s, now).totals.CAMP) / 100); let occupied = (0, adventures_1.awayCount)(s) + (0, trials_1.trialAway)(s) + (0, frontier_1.frontierAway)(s) + (0, wildlife_1.wildlifeAway)(s) + (0, landContests_1.dutyAway)(s) + (0, cityMarch_1.marchAway)(s) + (0, rallies_1.rallyAway)(s) + (0, reinforcements_1.supportAway)(s) + (0, garrison_1.stationedCount)(s), reserved = 0; for (const t of Object.values(s.troops))
    occupied += t.available + t.wounded; for (const j of s.jobs) {
    if (j.kind === 'TRAIN')
        reserved += j.amount;
    else if (j.kind === 'HEAL' || j.kind === 'HEAL_GROUP' || j.kind === 'PROMOTE')
        occupied += j.amount;
} return { capacity, occupied, reserved, free: Math.max(0, capacity - occupied - reserved) }; }
const commanderXpRequired = (level) => Math.round(100 * level ** 1.45);
exports.commanderXpRequired = commanderXpRequired;
function commanderProgress(s) {
    const { level, xp } = s.commander, required = level < 100 ? (0, exports.commanderXpRequired)(level) : null;
    return { level, xp, required, percent: required === null ? 100 : Math.min(100, Math.floor(100 * xp / required)) };
}
function derived(s, now) { const m = modifiers(s, now); let troopPower = 0; for (const [key, v] of Object.entries(s.troops)) {
    const [t, tier] = key.split(':');
    troopPower += troopStats(t, Number(tier)).power * (v.available + v.wounded);
} for (const j of s.jobs)
    if (j.kind === 'HEAL_GROUP') {
        for (const [key, n] of Object.entries(j.treatment)) {
            const [t, tier] = key.split(':');
            troopPower += troopStats(t, Number(tier)).power * n;
        }
    }
    else if (j.kind === 'PROMOTE') {
        for (const [key, n] of Object.entries((0, modernization_1.promotionSources)(j))) {
            const [t, tier] = key.split(':');
            troopPower += troopStats(t, Number(tier)).power * n;
        }
    }
    else if (j.kind === 'HEAL') {
        const [t, tier] = j.target.split(':');
        troopPower += troopStats(t, Number(tier)).power * j.amount;
    } for (const j of [...(0, adventures_1.adventureState)(s).active, ...((0, trials_1.trials)(s).active ? [(0, trials_1.trials)(s).active] : []), ...((0, frontier_1.frontier)(s).active ? [(0, frontier_1.frontier)(s).active] : []), ...(s.wildlife?.active ? [s.wildlife.active] : []), ...(s.landDuty ? [s.landDuty] : []), ...(s.palaceDuty ? [s.palaceDuty] : []), ...(0, cityMarch_1.cityDuties)(s), ...(s.rallyDuty ? [s.rallyDuty] : []), ...(s.supportDuty ? [s.supportDuty] : []), ...(s.standingGarrison ? [s.standingGarrison] : [])])
    for (const [key, n] of Object.entries(j.units)) {
        const [t, tier] = key.split(':');
        troopPower += troopStats(t, Number(tier)).power * n;
    } const components = { buildings: Object.values(s.buildings).reduce((a, l) => a + l * l * 50, 0) + Object.values(s.hazm ?? {}).reduce((a, l) => a + l * 5000, 0) + (0, combatDoctrine_1.fortificationLevel)(s) ** 2 * 90, troops: troopPower, commander: s.commander.level * 100, heroes: Object.keys(s.heroes).reduce((a, k) => { const h = heroStats(s, Number(k), false); return a + (h ? h.attack + h.defense + Math.floor(h.health / 10) : 0); }, 0), equipment: Object.values(s.weapons).reduce((a, w) => a + (w.owned ? w.level * 50 + (w.refine ?? 0) * 100 : 0), 0), research: Object.values(s.research).reduce((a, l) => a + l * 100, 0) + Object.values(s.academy ?? {}).reduce((a, l) => a + l * 150, 0), heritage: Object.values(s.heritage ?? {}).reduce((a, l) => a + l * 200, 0), skins: s.skins.reduce((n, k) => n + (0, decoration_1.skinLevel)(s, k) * 100, 0) }; return { commandPlanner: (0, commandPlanner_1.commandPlannerView)(s, now), workOrders: (0, workOrders_1.workOrdersView)(s, now), modernization: (0, modernization_1.modernizationView)(s, now), commanderProgress: commanderProgress(s), palaceScoreParts: (0, palaceCampaign_1.palaceScoreParts)(s), frontier: (0, frontier_1.frontierView)(s, now), logistics: (0, logistics_1.logisticsView)(s), provincePersonal: s.sharedRealmPoints === undefined && s.province?.mode !== 'SHARED' && s.home ? (0, provinces_1.provinceView)(s, (0, provinces_1.localProvince)(s), now) : null, daily: (0, daily_1.dailyView)(s.activities ?? (0, activities_1.freshActivities)(), now), trials: (0, trials_1.trialView)(s, now), season: (0, season_1.seasonView)(s, now), royalEvents: (0, occasions_1.occasionView)(s, now), charters: (0, charters_1.charterView)(s), realmProgress: (0, realm_1.realmView)(s, now), caravanFleet: (0, world_1.caravanFleetView)(s), caravanPlan: (0, caravanPlan_1.caravanPlanView)(s), caravans: (0, world_1.caravanOptions)(s.buildings.CASTLE, (0, heritage_1.heritageLevel)(s, 'CARAVANSERAI')), heroDossiers: heroDossiers(s), weaponDossiers: weaponDossiers(s), vipStatus: vipView(s, now), speedupOptions: speedupOptions(s, now), courtRewards: (0, court_1.courtRewards)(s, now), royalTitles: (0, court_1.titleView)(s), heritage: (0, heritage_1.heritageView)(s), heritageStorageBonus: (0, heritage_1.heritageBonus)(s, 'STORAGE'), heritageTradeBonus: (0, heritage_1.heritageBonus)(s, 'TRADE'), storage: { wheat: (0, heritage_1.storageCapacity)(s, s.buildings.FARM_1, 'FARM_1'), iron: (0, heritage_1.storageCapacity)(s, s.buildings.MINE_1, 'MINE_1'), gold: (0, heritage_1.storageCapacity)(s, s.buildings.GOLD_1, 'GOLD_1') }, civic: (0, civic_1.civicView)(s, now), academy: (0, academy_1.academyView)(s), decorations: (0, decoration_1.decorations)(s), adventures: (0, adventures_1.adventureView)(s), royalChapters: (0, royal_1.royalChapters)(s), formations: [1, 2, 3].map(slot => (0, formations_1.formationSummary)(s, slot)), weekly: (0, activities_1.weeklyGoals)(s.activities ?? (0, activities_1.freshActivities)(), now), buildingRequirements: Object.fromEntries(Object.entries(s.buildings).map(([b, l]) => [b, l >= 30 ? null : prerequisites(b, l + 1)])), goals: (0, activities_1.goals)(s.activities ?? (0, activities_1.freshActivities)()), troopCatalog: Object.fromEntries(Object.keys(catalog_1.TROOPS).filter(t => t !== 'SIEGE').map(t => [t, Array.from({ length: 10 }, (_, i) => ({ ...troopStats(t, i + 1), ...(0, realm_1.troopTierView)(s, t, i + 1) }))])), heroStats: Object.fromEntries(Object.keys(s.heroes).map(k => [k, heroStats(s, Number(k))])), camp: camp(s, now), modifiers: m, vipLevel: vipLevel(s.vip.points), vipActive: s.vip.activeUntilMs > now, shieldActive: s.shieldUntilMs > now, power: Object.values(components).reduce((a, v) => a + v, 0), components }; }

},
"./engine":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isBuilding = exports.GameError = exports.RULESET = exports.BUILDINGS = void 0;
exports.initialState = initialState;
exports.migrate = migrate;
exports.quote = quote;
exports.recordTreasury = recordTreasury;
exports.settle = settle;
exports.settlePersonal = settlePersonal;
exports.parseAction = parseAction;
exports.grantBoundedResources = grantBoundedResources;
exports.grantGift = grantGift;
exports.applyProvinceCommand = applyProvinceCommand;
exports.applyAction = applyAction;
exports.startUpgrade = startUpgrade;
exports.previewAction = previewAction;
exports.developmentChoices = developmentChoices;
exports.administrationView = administrationView;
const caravanPlan_1 = require("./caravanPlan");
const cityDevelopment_1 = require("./cityDevelopment");
const commandPlanner_1 = require("./commandPlanner");
const workOrders_1 = require("./workOrders");
const modernization_1 = require("./modernization");
const worldLand_1 = require("./worldLand");
const personnelPlan_1 = require("./personnelPlan");
const characterCommand_1 = require("./characterCommand");
const hospital_1 = require("./hospital");
const combatDoctrine_1 = require("./combatDoctrine");
const reinforcements_1 = require("./reinforcements");
const marchBoosts_1 = require("./marchBoosts");
const strategy_1 = require("./strategy");
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const palaceSiege_1 = require("./palaceSiege");
const landContests_1 = require("./landContests");
const provinces_1 = require("./provinces");
const wildlife_1 = require("./wildlife");
const kingdoms_1 = require("./kingdoms");
const exchange_1 = require("./exchange");
const palaceCampaign_1 = require("./palaceCampaign");
const frontier_1 = require("./frontier");
const logistics_1 = require("./logistics");
const occasions_1 = require("./occasions");
const provinces_2 = require("./provinces");
const daily_1 = require("./daily");
const trials_1 = require("./trials");
const season_1 = require("./season");
const charters_1 = require("./charters");
const characterProgress_1 = require("./characterProgress");
const realm_1 = require("./realm");
const court_1 = require("./court");
const heritage_1 = require("./heritage");
const civic_1 = require("./civic");
const academy_1 = require("./academy");
const decoration_1 = require("./decoration");
const adventures_1 = require("./adventures");
const royal_1 = require("./royal");
const formations_1 = require("./formations");
const activities_1 = require("./activities");
const strategy_2 = require("./strategy");
const world_1 = require("./world");
const rewards_1 = require("./rewards");
const catalog_1 = require("./catalog");
Object.defineProperty(exports, "BUILDINGS", { enumerable: true, get: function () { return catalog_1.BUILDINGS; } });
Object.defineProperty(exports, "RULESET", { enumerable: true, get: function () { return catalog_1.RULESET; } });
const KEYS = ['wheat', 'iron', 'gold'];
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
const MAX_BALANCE = 1_000_000_000_000;
function removeExpedition(s, id) { const remaining = (0, world_1.activeExpeditions)(s).filter(e => e.id !== id); if (remaining.length) {
    s.expedition = remaining[0];
    if (remaining.length > 1)
        s.extraExpeditions = remaining.slice(1);
    else
        delete s.extraExpeditions;
}
else {
    delete s.expedition;
    delete s.extraExpeditions;
} }
class GameError extends Error {
    reason;
    constructor(reason) {
        super(reason);
        this.reason = reason;
    }
}
exports.GameError = GameError;
function need(ok, reason) { if (!ok)
    throw new GameError(reason); }
const isBuilding = (v) => (0, catalog_1.has)(catalog_1.BUILDINGS, v);
exports.isBuilding = isBuilding;
const freshLevels = () => ({ ECONOMY: 0, CONSTRUCTION: 0, TRAINING: 0 });
function initialState(now = 0) { return { schemaVersion: 2, ruleset: catalog_1.RULESET, revision: 0, resources: { wheat: 10000, iron: 10000, gold: 5000 }, buildings: { CASTLE: 1, FARM_1: 1, MINE_1: 1, GOLD_1: 1, BARRACKS_1: 1, BARRACKS_2: 1, HOSPITAL: 1, ARCHERY_RANGE: 1, ROYAL_CAMP: 1 }, jobs: [], production: { atMs: now, pending: zero(), remainder: zero() }, troops: {}, commander: { level: 1, xp: 0, skills: freshLevels(), points: 0 }, heroes: Object.fromEntries(catalog_1.HERO_SHARDS.map((_, i) => [String(i + 1), { level: 1, stars: i === 0 ? 1 : 0, shards: 0, xp: 0, unlocked: i === 0, skill: 0 }])), weapons: Object.fromEntries([1, 2, 3, 4].map(i => [String(i), { level: 1, owned: false }])), equippedHero: 0, equippedWeapon: 0, skins: ['DEFAULT'], activeSkin: 'DEFAULT', research: freshLevels(), inventory: Object.fromEntries(Object.keys(catalog_1.ITEMS).map(k => [k, 0])), shieldUntilMs: 0, vip: { points: 0, activeUntilMs: 0 }, completionLog: [], activities: (0, activities_1.freshActivities)() }; }
// Only previous isolated demo snapshots can be migrated; never import Android or production balances.
function migrate(raw, now) { const old = raw; need(old && typeof old === 'object', 'INVALID_STATE'); if (old.schemaVersion === 2) {
    if (old.ruleset === catalog_1.RULESET) {
        if (Object.hasOwn(old, 'developmentTargets')) {
            const n = structuredClone(old);
            delete n.developmentTargets;
            return n;
        }
        return old;
    }
    need(old.ruleset === 'gdd-0.1-economy-demo', 'UNSUPPORTED_RULESET');
    const n = structuredClone(old);
    n.ruleset = catalog_1.RULESET;
    n.buildings.ARCHERY_RANGE = 1;
    n.buildings.ROYAL_CAMP = 1;
    n.vip = { points: 0, activeUntilMs: 0 };
    n.completionLog = [];
    n.inventory = { ...initialState(now).inventory, ...n.inventory };
    n.revision++;
    return n;
} need(old.schemaVersion === 1 && old.ruleset === 'gdd-0.1', 'UNSUPPORTED_SCHEMA'); const s = initialState(now); need(Number.isSafeInteger(old.revision) && old.revision >= 0, 'INVALID_REVISION'); s.revision = old.revision + 1; for (const k of KEYS) {
    need(Number.isSafeInteger(old.resources?.[k]) && old.resources[k] >= 0 && old.resources[k] <= MAX_BALANCE, 'INVALID_BALANCE');
    s.resources[k] = old.resources[k];
} for (const k of Object.keys(catalog_1.BUILDINGS)) {
    if (k === 'ARCHERY_RANGE' || k === 'ROYAL_CAMP')
        continue;
    need(Number.isInteger(old.buildings?.[k]) && old.buildings[k] >= 1 && old.buildings[k] <= 30, 'INVALID_BUILDING');
    s.buildings[k] = old.buildings[k];
} if (old.job) {
    const j = old.job;
    need((0, exports.isBuilding)(j.building) && j.fromLevel === s.buildings[j.building] && j.toLevel === j.fromLevel + 1 && j.toLevel <= 30 && Number.isSafeInteger(j.startsAtMs) && Number.isSafeInteger(j.endsAtMs) && j.endsAtMs >= j.startsAtMs && typeof j.id === 'string', 'INVALID_LEGACY_JOB');
    s.jobs.push({ id: j.id, kind: 'BUILD', target: j.building, amount: 1, startsAtMs: j.startsAtMs, endsAtMs: j.endsAtMs, ruleset: 'gdd-0.1', cost: j.cost });
} return s; }
function add(s, c) { for (const k of KEYS)
    need(Number.isSafeInteger(c[k]) && c[k] >= 0 && s.resources[k] + c[k] <= MAX_BALANCE, 'BALANCE_LIMIT'); for (const k of KEYS)
    s.resources[k] += c[k]; }
function pay(s, c) { for (const k of KEYS)
    need(Number.isSafeInteger(c[k]) && c[k] >= 0 && s.resources[k] >= c[k], 'INSUFFICIENT_RESOURCES'); for (const k of KEYS)
    s.resources[k] -= c[k]; }
function cost(wheat, iron, gold) { return { wheat, iron, gold }; }
function quote(b, level) { need((0, exports.isBuilding)(b) && Number.isInteger(level) && level >= 1 && level < 30, 'LEVEL_LIMIT'); return (0, strategy_2.normalBuildingTerms)(b, level); }
function researchQuote(level) { return { cost: cost(1000 * (level + 1), 800 * (level + 1), 250 * (level + 1)), durationMs: 60000 * (level + 1) }; }
function speed(s, kind, target, now) { const m = (0, strategy_2.modifiers)(s, now).totals; return 100 + ((kind === 'BUILD' || kind === 'HAZM' || kind === 'FORTIFICATION' || kind === 'FORTIFICATION_REPAIR') ? m.BUILD : kind === 'TRAIN' || kind === 'PROMOTE' ? m.TRAIN : (kind === 'HEAL' || kind === 'HEAL_GROUP') ? m.HEAL : (kind === 'RESEARCH' || kind === 'ACADEMY') ? m.RESEARCH : 0) + (kind === 'TRAIN' && target.startsWith('CAVALRY') ? Math.min(100 - m.TRAIN, m.CAVALRY) : 0); }
function addXp(s, xp) { s.commander.xp += xp; while (s.commander.level < 100) {
    const req = (0, strategy_1.commanderXpRequired)(s.commander.level);
    if (s.commander.xp < req)
        break;
    s.commander.xp -= req;
    s.commander.level++;
    s.commander.points++;
} if (s.commander.level === 100)
    s.commander.xp = 0; }
function production(s, until) { const p = s.production; const elapsed = Math.max(0, until - p.atMs); if (!elapsed)
    return; const levels = [s.buildings.FARM_1, s.buildings.MINE_1, s.buildings.GOLD_1]; const m = (0, strategy_2.modifiers)(s, p.atMs).totals; const den = 360000000; for (let i = 0; i < 3; i++) {
    const k = KEYS[i];
    const rate = (i === 2 ? 150 : 300) * levels[i] * (100 + m[['WHEAT', 'IRON', 'GOLD'][i]]);
    const cap = (0, heritage_1.storageCapacity)(s, levels[i], ['FARM_1', 'MINE_1', 'GOLD_1'][i]);
    const room = cap - p.pending[k];
    if (room <= 0 || elapsed >= Math.ceil((room * den - p.remainder[k]) / rate)) {
        p.pending[k] = cap;
        p.remainder[k] = 0;
    }
    else {
        const amount = elapsed * rate + p.remainder[k];
        p.pending[k] += Math.floor(amount / den);
        p.remainder[k] = amount % den;
    }
} p.atMs = until; }
function stack(s, target) { return s.troops[target] ?? (s.troops[target] = { available: 0, wounded: 0 }); }
function complete(s, j) { const a = s.activities ?? (s.activities = (0, activities_1.freshActivities)()); switch (j.kind) {
    case 'FORTIFICATION':
    case 'HAZM':
    case 'BUILD':
        (0, activities_1.count)(a, 'build', 1, j.endsAtMs);
        break;
    case 'TRAIN':
        (0, activities_1.count)(a, 'train', j.amount, j.endsAtMs);
        break;
    case 'PROMOTE':
        (0, activities_1.count)(a, 'promote', j.amount, j.endsAtMs);
        break;
    case 'RESEARCH':
    case 'ACADEMY':
        (0, activities_1.count)(a, 'research', 1, j.endsAtMs);
        break;
    case 'EXPLORE':
    case 'ROYAL_JOURNEY':
        (0, activities_1.count)(a, 'explore', 1, j.endsAtMs);
        break;
    case 'HERO':
        (0, activities_1.count)(a, 'hero', 1, j.endsAtMs);
        break;
} switch (j.kind) {
    case 'FORTIFICATION_REPAIR':
        (0, combatDoctrine_1.finishRepair)(s, j);
        break;
    case 'FORTIFICATION':
        need((0, combatDoctrine_1.fortificationLevel)(s) < 10, 'STATE_INCONSISTENT');
        s.fortificationLevel = (0, combatDoctrine_1.fortificationLevel)(s) + 1;
        addXp(s, 300 * s.fortificationLevel);
        break;
    case 'FRONTIER':
        if ((0, frontier_1.finishFrontier)(s, j)) {
            (0, activities_1.count)(a, 'explore', 1, j.endsAtMs);
            addXp(s, 200);
        }
        break;
    case 'LOGISTICS':
        (0, logistics_1.finishStation)(s, j);
        addXp(s, 200);
        break;
    case 'HAZM': {
        need((0, exports.isBuilding)(j.target) && s.buildings[j.target] === 30 && (0, realm_1.hazmLevel)(s, j.target) < 10, 'STATE_INCONSISTENT');
        (s.hazm ?? (s.hazm = {}))[j.target] = (0, realm_1.hazmLevel)(s, j.target) + 1;
        addXp(s, 1200);
        break;
    }
    case 'HERITAGE': {
        const k = j.target;
        need((0, catalog_1.has)(heritage_1.HERITAGE, k) && (0, heritage_1.heritageLevel)(s, k) < 4, 'STATE_INCONSISTENT');
        (s.heritage ?? (s.heritage = {}))[k] = (0, heritage_1.heritageLevel)(s, k) + 1;
        addXp(s, 200);
        break;
    }
    case 'CIVIC_DELIVERY':
        (0, civic_1.finishDelivery)(s, j);
        break;
    case 'BUILD':
        need((0, exports.isBuilding)(j.target) && s.buildings[j.target] < 30, 'STATE_INCONSISTENT');
        s.buildings[j.target]++;
        addXp(s, 400 * s.buildings[j.target]);
        s.vip.points += 20 * s.buildings[j.target];
        break;
    case 'HEAL_GROUP':
        for (const [k, n] of Object.entries(j.treatment))
            stack(s, k).available += n;
        addXp(s, Math.min(j.amount, 1000));
        break;
    case 'TRAIN':
    case 'PROMOTE':
    case 'HEAL':
        stack(s, j.target).available += j.amount;
        addXp(s, Math.min(j.amount, 1000));
        break;
    case 'HERO':
        s.heroes[j.target].level++;
        addXp(s, 100);
        break;
    case 'WEAPON':
        s.weapons[j.target].level++;
        addXp(s, 100);
        break;
    case 'ACADEMY': {
        const k = j.target;
        need((0, catalog_1.has)(academy_1.ACADEMY, k) && (0, academy_1.studyLevel)(s, k) < 5, 'STATE_INCONSISTENT');
        (s.academy ?? (s.academy = {}))[k] = (0, academy_1.studyLevel)(s, k) + 1;
        addXp(s, 150);
        break;
    }
    case 'RESEARCH':
        s.research[j.target]++;
        addXp(s, 100);
        break;
    case 'BANNER_TRIAL':
        if ((0, trials_1.finishTrial)(s, j)) {
            (0, activities_1.count)(a, 'trial', 1, j.endsAtMs);
            addXp(s, 150);
        }
        break;
    case 'ROYAL_JOURNEY':
        (0, adventures_1.finishJourney)(s, j.id, j.endsAtMs);
        addXp(s, 100);
        break;
    case 'EXPLORE': {
        const e = (0, world_1.activeExpeditions)(s).find(e => e.id === j.id);
        need(e, 'STATE_INCONSISTENT');
        const amount = Math.min(e.amount, MAX_BALANCE - s.resources[e.resource]);
        s.resources[e.resource] += amount;
        (0, logistics_1.recordDelivery)(s, e.x, e.y, e.resource, amount);
        s.lastExpedition = { id: e.id, resource: e.resource, amount, mode: e.mode ?? 'SMALL', endsAtMs: j.endsAtMs };
        s.expeditionHistory = [...(s.expeditionHistory ?? []), { id: e.id, nodeId: e.nodeId, x: e.x, y: e.y, resource: e.resource, amount, mode: e.mode ?? 'SMALL', ...(e.profile ? { profile: e.profile } : {}), atMs: j.endsAtMs, status: 'COMPLETE' }].slice(-24);
        removeExpedition(s, e.id);
        addXp(s, 20);
        break;
    }
} }
/** Bounded record of actual spendable balance movements, not passive stock production. */
function recordTreasury(s, before, id, kind, target, atMs) {
    const delta = zero();
    for (const k of KEYS)
        delta[k] = s.resources[k] - before[k];
    if (KEYS.some(k => delta[k] !== 0))
        s.treasuryLedger = [...(s.treasuryLedger ?? []), { id, kind, target, atMs, delta, balance: { ...s.resources } }].slice(-80);
}
function actionTarget(a) { for (const k of ['weekId', 'region', 'eventId', 'template', 'work', 'task', 'stage', 'season', 'charter', 'building', 'branch', 'resource', 'item', 'offer', 'campaign', 'site', 'goal', 'chapter', 'skin', 'milestone', 'nodeId', 'jobId', 'hero', 'weapon', 'project', 'troop']) {
    const v = a[k];
    if (typeof v === 'string' || typeof v === 'number')
        return String(v);
} return ''; }
function produceThrough(s, until) { const expiry = s.vip.activeUntilMs; if (expiry > s.production.atMs && expiry < until)
    production(s, expiry); production(s, until); }
function advance(s, now) { need(Number.isSafeInteger(now) && now >= 0, 'INVALID_TIME'); now = Math.max(now, s.production.atMs); (0, wildlife_1.expireWild)(s, now); (0, landContests_1.expireDuty)(s, now); (0, palaceSiege_1.releaseSiege)(s, now); (0, cityMarch_1.returnMarch)(s, now); (0, rallies_1.returnRally)(s, now); (0, reinforcements_1.returnSupport)(s, now); advancePersonal(s, now); }
// Personal work cannot release field reservations or settle another worker's battle.
function advancePersonal(s, now) { const due = s.jobs.filter(j => j.endsAtMs <= now).sort((a, b) => a.endsAtMs - b.endsAtMs || a.id.localeCompare(b.id)); for (const j of due) {
    produceThrough(s, Math.max(j.endsAtMs, s.production.atMs));
    const before = { ...s.resources };
    complete(s, j);
    (0, workOrders_1.recordWork)(s, j, j.endsAtMs, 'COMPLETE');
    recordTreasury(s, before, j.id, 'COMPLETE_' + j.kind, j.target, j.endsAtMs);
    s.completionLog.push({ id: j.id, kind: j.kind, target: j.target, atMs: j.endsAtMs });
    s.completionLog = s.completionLog.slice(-32);
} s.jobs = s.jobs.filter(j => j.endsAtMs > now); produceThrough(s, now); }
function settle(state, now) { if (!(state.supportDuty?.returnAtMs != null && now >= state.supportDuty.returnAtMs) && !(state.rallyDuty?.returnAtMs != null && now >= state.rallyDuty.returnAtMs) && !(0, cityMarch_1.cityDuties)(state).some(t => t.returnAtMs !== null && now >= t.returnAtMs) && !(state.palaceDuty && now >= state.palaceDuty.returnAtMs) && !(state.landDuty && now >= state.landDuty.endsAtMs) && !(state.wildlife?.active && state.wildlife.active.autoVersion !== 1 && state.wildlife.active.autoVersion !== 2 && now >= state.wildlife.active.expiresAtMs) && !state.jobs.some(j => j.endsAtMs <= now) && !(state.vip.activeUntilMs > state.production.atMs && state.vip.activeUntilMs <= now) && now - state.production.atMs < 60000)
    return state; const s = structuredClone(state); advance(s, now); s.revision++; return s; }
/** Only called by the private deadline worker; the common engine remains the sole source of job results. */
function settlePersonal(state, now) {
    need(Number.isSafeInteger(now) && now >= 0, 'INVALID_TIME');
    if (!state.jobs.some(j => j.endsAtMs <= now) && !(state.vip.activeUntilMs > state.production.atMs && state.vip.activeUntilMs <= now))
        return state;
    const s = structuredClone(state);
    advancePersonal(s, Math.max(now, s.production.atMs));
    s.revision++;
    return s;
}
const int = (v, min, max) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
function fields(a, names) { need(Object.keys(a).length === names.length + 1 && ['type', ...names].every(k => Object.hasOwn(a, k)), 'INVALID_ACTION_FIELDS'); }
function validFormationPlan(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return false;
    const entries = Object.entries(raw);
    return entries.length <= 30 && entries.every(([k, n]) => /^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) && int(n, 1, 10000));
}
function validGroupPlans(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return false;
    const rows = Object.entries(raw);
    return rows.length >= 2 && rows.length <= 3 && rows.every(([key, u]) => /^[123]$/.test(key) && validFormationPlan(u) && Object.keys(u).length > 0);
}
function parseAction(raw) { need(raw && typeof raw === 'object' && !Array.isArray(raw), 'INVALID_ACTION'); const a = raw; need(typeof a.type === 'string', 'INVALID_ACTION'); switch (a.type) {
    case 'CLAIM_REWARD_PLAN':
        fields(a, ['claims']);
        need((0, court_1.validRewardClaims)(a.claims), 'INVALID_REWARD_PLAN');
        break;
    case 'RECALL_PALACE_CORPS':
        fields(a, ['jobId']);
        need(typeof a.jobId === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(a.jobId), 'INVALID_PALACE_ACTION');
        break;
    case 'BOOST_PALACE_MARCH':
        fields(a, ['jobId', 'phase', 'item']);
        need(typeof a.jobId === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(a.jobId) && (0, marchBoosts_1.validTravelPhase)(a.phase) && (0, marchBoosts_1.validMarchBoostItem)(a.item), 'INVALID_PALACE_ACTION');
        break;
    case 'CLAIM_PALACE_SIEGE_PRIZE':
        fields(a, ['weekId']);
        need(int(a.weekId, 0, Number.MAX_SAFE_INTEGER), 'INVALID_PALACE_ACTION');
        break;
    case 'JOIN_PALACE_SIEGE':
        fields(a, ['weekId', 'slot', 'siegeRevision', 'tag']);
        need(int(a.weekId, 0, Number.MAX_SAFE_INTEGER) && int(a.slot, 1, 3) && int(a.siegeRevision, 0, 100) && typeof a.tag === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(a.tag), 'INVALID_PALACE_ACTION');
        break;
    case 'APPLY_TERRITORY_PLAN':
        fields(a, ['tag', 'allianceRevision', 'steps']);
        need(typeof a.tag === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(a.tag) && int(a.allianceRevision, 0, Number.MAX_SAFE_INTEGER) && (0, worldLand_1.validTerritoryPlan)(a.steps), 'LAND_INVALID_PLAN');
        break;
    case 'SET_GARRISON_PLAN':
        fields(a, ['slot', 'hero', 'units']);
        need(int(a.slot, 1, 3) && int(a.hero, 1, 10) && validFormationPlan(a.units), 'INVALID_GARRISON');
        break;
    case 'STATION_CITY_GARRISON':
        fields(a, ['slot']);
        need(int(a.slot, 1, 3), 'INVALID_GARRISON');
        break;
    case 'REPLENISH_CITY_GARRISON':
    case 'RELEASE_CITY_GARRISON':
        fields(a, []);
        break;
    case 'SET_WAR_DOCTRINE':
        fields(a, ['slot', 'doctrine']);
        need(int(a.slot, 1, 3) && (0, combatDoctrine_1.validDoctrine)(a.doctrine), 'INVALID_DOCTRINE');
        break;
    case 'REPAIR_FORTIFICATION':
    case 'UPGRADE_FORTIFICATION':
        fields(a, []);
        break;
    case 'STATION_REINFORCEMENT':
    case 'SEND_REINFORCEMENT':
        fields(a, ['x', 'y', 'slot', 'targetToken']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.slot, 1, 3) && typeof a.targetToken === 'string' && /^[a-f0-9]{64}$/.test(a.targetToken), 'INVALID_SUPPORT');
        break;
    case 'EXTEND_REINFORCEMENT':
    case 'RECALL_REINFORCEMENT':
    case 'DISMISS_REINFORCEMENT':
        fields(a, ['reinforcementId']);
        need(typeof a.reinforcementId === 'string' && /^[a-f0-9]{64}$/.test(a.reinforcementId), 'INVALID_SUPPORT');
        break;
    case 'BOOST_REINFORCEMENT':
        fields(a, ['reinforcementId', 'phase', 'item']);
        need(typeof a.reinforcementId === 'string' && /^[a-f0-9]{64}$/.test(a.reinforcementId) && (0, marchBoosts_1.validTravelPhase)(a.phase) && (0, marchBoosts_1.validMarchBoostItem)(a.item), 'INVALID_SUPPORT');
        break;
    case 'BOOST_CITY_MARCH':
    case 'BOOST_RALLY_MARCH':
        fields(a, [a.type === 'BOOST_CITY_MARCH' ? 'marchId' : 'rallyId', 'phase', 'item']);
        need(typeof a[a.type === 'BOOST_CITY_MARCH' ? 'marchId' : 'rallyId'] === 'string' && /^[a-f0-9]{64}$/.test(a[a.type === 'BOOST_CITY_MARCH' ? 'marchId' : 'rallyId']) && (0, marchBoosts_1.validTravelPhase)(a.phase) && (0, marchBoosts_1.validMarchBoostItem)(a.item), 'INVALID_MARCH_BOOST');
        break;
    case 'OPEN_RALLY':
        fields(a, ['x', 'y', 'slot', 'targetToken']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.slot, 1, 3) && typeof a.targetToken === 'string' && /^[a-f0-9]{64}$/.test(a.targetToken), 'INVALID_RALLY');
        break;
    case 'SWAP_RALLY_CORPS':
    case 'JOIN_RALLY':
    case 'LEAVE_RALLY':
    case 'CANCEL_RALLY':
    case 'LAUNCH_RALLY':
    case 'RECALL_RALLY':
        fields(a, (a.type === 'JOIN_RALLY' || a.type === 'SWAP_RALLY_CORPS') ? ['rallyId', 'rallyRevision', 'slot'] : ['rallyId', 'rallyRevision']);
        need(typeof a.rallyId === 'string' && /^[a-f0-9]{64}$/.test(a.rallyId) && int(a.rallyRevision, 1, Number.MAX_SAFE_INTEGER) && ((a.type !== 'JOIN_RALLY' && a.type !== 'SWAP_RALLY_CORPS') || int(a.slot, 1, 3)), 'INVALID_RALLY');
        break;
    case 'START_CITY_MARCH':
        fields(a, ['x', 'y', 'slot', 'targetToken']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.slot, 1, 3) && typeof a.targetToken === 'string' && /^[a-f0-9]{64}$/.test(a.targetToken), 'INVALID_MARCH');
        break;
    case 'RECALL_CITY_MARCH':
        fields(a, ['marchId']);
        need(typeof a.marchId === 'string' && /^[a-f0-9]{64}$/.test(a.marchId), 'INVALID_MARCH');
        break;
    case 'SET_CITY_GARRISON':
        fields(a, ['slot']);
        need(int(a.slot, 0, 3), 'INVALID_MARCH');
        break;
    case 'OPEN_LAND_CONTEST':
    case 'JOIN_LAND_CONTEST':
    case 'RESOLVE_LAND_CONTEST':
        fields(a, a.type === 'RESOLVE_LAND_CONTEST' ? ['x', 'y', 'landRevision', 'contestRevision'] : ['x', 'y', 'landRevision', 'contestRevision', 'slot']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.landRevision, 0, Number.MAX_SAFE_INTEGER) && int(a.contestRevision, 0, Number.MAX_SAFE_INTEGER) && (a.type === 'RESOLVE_LAND_CONTEST' || int(a.slot, 1, 3)), 'INVALID_CONTEST');
        break;
    case 'OPEN_SEAT_FUND':
    case 'CLAIM_SEAT_FUND':
    case 'CLOSE_SEAT_FUND':
    case 'SUPPORT_REGIONAL_SEAT':
    case 'CLAIM_REGIONAL_SEAT':
        fields(a, ['region', 'week', 'seatRevision']);
        need((0, provinces_1.validProvince)(a.region) && int(a.week, 1, Number.MAX_SAFE_INTEGER) && int(a.seatRevision, 0, 6000), 'INVALID_SEAT');
        break;
    case 'CLAIM_LAND':
    case 'PLANT_FLAG':
    case 'UPGRADE_FLAG':
    case 'DEVELOP_LAND':
    case 'RELEASE_LAND':
        fields(a, ['x', 'y', 'landRevision']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.landRevision, 0, Number.MAX_SAFE_INTEGER), 'INVALID_LAND');
        break;
    case 'BOOST_WILD_MARCH':
        fields(a, ['x', 'y', 'jobId', 'phase', 'item']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && typeof a.jobId === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(a.jobId) && (0, marchBoosts_1.validTravelPhase)(a.phase) && (0, marchBoosts_1.validMarchBoostItem)(a.item), 'INVALID_MARCH_BOOST');
        break;
    case 'START_WILD_ROUND_TRIP':
    case 'START_WILD_AUTO':
    case 'START_WILD':
        fields(a, ['x', 'y', 'spawnRevision', 'slot']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.spawnRevision, 0, Number.MAX_SAFE_INTEGER) && int(a.slot, 1, 3), 'INVALID_WILD');
        break;
    case 'FINISH_WILD':
    case 'CANCEL_WILD':
        fields(a, ['x', 'y', 'jobId']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && typeof a.jobId === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(a.jobId), 'INVALID_WILD');
        break;
    case 'TRANSFER_KINGDOM':
        fields(a, ['destination']);
        need((0, kingdoms_1.validKingdom)(a.destination), 'KINGDOM_DESTINATION');
        break;
    case 'RELOCATE_CITY':
        fields(a, ['x', 'y']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999), 'KINGDOM_DESTINATION');
        break;
    case 'POST_EXCHANGE':
        fields(a, ['give', 'tier']);
        need((0, exchange_1.validExchangeResource)(a.give) && int(a.tier, 1, 4), 'INVALID_EXCHANGE');
        break;
    case 'ACCEPT_EXCHANGE':
    case 'CANCEL_EXCHANGE':
        fields(a, ['offerId']);
        need((0, exchange_1.validExchangeId)(a.offerId), 'INVALID_EXCHANGE');
        break;
    case 'ACCEPT_TREATY_EXCHANGE':
        fields(a, ['offerId', 'partnerTag', 'pactRevision']);
        need((0, exchange_1.validExchangeId)(a.offerId) && typeof a.partnerTag === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(a.partnerTag) && int(a.pactRevision, 1, Number.MAX_SAFE_INTEGER), 'INVALID_EXCHANGE');
        break;
    case 'CLAIM_PALACE_PRIZE':
        fields(a, ['weekId', 'tier']);
        need(int(a.weekId, 0, Number.MAX_SAFE_INTEGER) && int(a.tier, 1, 4), 'INVALID_PALACE_PRIZE');
        break;
    case 'START_FRONTIER':
        fields(a, ['region', 'tier', 'slot']);
        need((0, logistics_1.validRegion)(a.region) && int(a.tier, 1, 3) && int(a.slot, 1, 3), 'INVALID_FRONTIER');
        break;
    case 'CANCEL_FRONTIER':
        fields(a, ['jobId']);
        need(typeof a.jobId === 'string' && a.jobId.length > 0 && a.jobId.length <= 80, 'INVALID_JOB');
        break;
    case 'CLAIM_FRONTIER':
    case 'CLAIM_FRONTIER_COMMUNITY':
        fields(a, ['region', 'tier']);
        need((0, logistics_1.validRegion)(a.region) && int(a.tier, 1, 3), 'INVALID_FRONTIER');
        break;
    case 'REPORT_FRONTIER':
        fields(a, ['region']);
        need((0, logistics_1.validRegion)(a.region), 'INVALID_FRONTIER');
        break;
    case 'UPGRADE_LOGISTICS_STATION':
        fields(a, ['region']);
        need((0, logistics_1.validRegion)(a.region), 'INVALID_REGION');
        break;
    case 'ENROLL_OCCASION':
    case 'REPORT_OCCASION':
        fields(a, ['eventId']);
        need((0, occasions_1.validEventId)(a.eventId), 'INVALID_OCCASION');
        break;
    case 'CLAIM_OCCASION':
        fields(a, ['template', 'tier', 'claimNumber']);
        need(!!(0, occasions_1.occasionTemplate)(a.template) && int(a.tier, 1, 3) && int(a.claimNumber, 1, Number.MAX_SAFE_INTEGER), 'INVALID_OCCASION_REWARD');
        break;
    case 'PLEDGE_LOCAL_PROVINCE':
    case 'CLAIM_LOCAL_PROVINCE':
        fields(a, ['work', 'tier']);
        need(!!(0, provinces_2.provinceWork)(a.work) && int(a.tier, 1, 4), 'INVALID_PROVINCE_COMMAND');
        break;
    case 'CLAIM_DAILY':
        fields(a, ['task', 'claimNumber']);
        need((0, daily_1.dailyId)(a.task) && int(a.claimNumber, 1, Number.MAX_SAFE_INTEGER), 'INVALID_DAILY_TASK');
        break;
    case 'START_BANNER_TRIAL':
        fields(a, ['stage', 'slot']);
        need(!!(0, trials_1.trialStage)(a.stage) && int(a.slot, 1, 3), 'INVALID_TRIAL');
        break;
    case 'CANCEL_BANNER_TRIAL':
        fields(a, ['jobId']);
        need(typeof a.jobId === 'string' && a.jobId.length > 0 && a.jobId.length <= 80, 'INVALID_JOB');
        break;
    case 'CLAIM_BANNER_TRIAL':
        fields(a, ['stage']);
        need(!!(0, trials_1.trialStage)(a.stage), 'INVALID_TRIAL');
        break;
    case 'ENROLL_SEASON':
        fields(a, ['season', 'week']);
        need(!!(0, season_1.seasonRoute)(a.season) && int(a.week, 0, Number.MAX_SAFE_INTEGER), 'INVALID_SEASON_ROUTE');
        break;
    case 'CLAIM_SEASON':
        fields(a, ['season', 'tier', 'claimNumber']);
        need(!!(0, season_1.seasonRoute)(a.season) && int(a.tier, 1, 3) && int(a.claimNumber, 1, Number.MAX_SAFE_INTEGER), 'INVALID_SEASON_REWARD');
        break;
    case 'CLAIM_CHARTER':
        fields(a, ['charter']);
        need(!!(0, charters_1.charterById)(a.charter), 'INVALID_CHARTER');
        break;
    case 'CLAIM_HERO_HONOR':
        fields(a, ['honor']);
        need((0, catalog_1.has)(characterProgress_1.HERO_HONORS, a.honor), 'INVALID_HERO_HONOR');
        break;
    case 'SET_ROYAL_TITLE':
        fields(a, ['title']);
        need((0, court_1.isTitle)(a.title), 'INVALID_TITLE');
        break;
    case 'BUILD_HERITAGE':
        fields(a, ['project']);
        need((0, catalog_1.has)(heritage_1.HERITAGE, a.project), 'INVALID_HERITAGE');
        break;
    case 'ACCEPT_DELIVERY':
        fields(a, ['offer']);
        need(!!(0, civic_1.offerById)(a.offer), 'INVALID_OFFER');
        break;
    case 'CANCEL_DELIVERY':
    case 'CLAIM_DELIVERY':
        fields(a, ['offer']);
        need(typeof a.offer === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(a.offer), 'INVALID_OFFER');
        break;
    case 'START_CAMPAIGN':
        fields(a, ['campaign']);
        need(!!(0, civic_1.campaignById)(a.campaign), 'INVALID_CAMPAIGN');
        break;
    case 'CLAIM_CAMPAIGN':
        fields(a, ['campaign', 'tier']);
        need(typeof a.campaign === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(a.campaign) && int(a.tier, 1, 3), 'INVALID_CAMPAIGN');
        break;
    case 'STUDY_ACADEMY':
        fields(a, ['study']);
        need((0, catalog_1.has)(academy_1.ACADEMY, a.study), 'INVALID_STUDY');
        break;
    case 'START_ROYAL_JOURNEY':
        fields(a, ['site', 'slot']);
        need(!!(0, adventures_1.siteById)(a.site) && int(a.slot, 1, 3), 'INVALID_JOURNEY');
        break;
    case 'CANCEL_ROYAL_JOURNEY':
        fields(a, ['jobId']);
        need(typeof a.jobId === 'string' && a.jobId.length <= 80, 'INVALID_JOB');
        break;
    case 'CLAIM_ROYAL_LETTER':
        fields(a, ['site']);
        need(!!(0, adventures_1.siteById)(a.site), 'INVALID_SITE');
        break;
    case 'UPGRADE_HAZM':
    case 'UPGRADE_BUILDING':
        fields(a, ['building']);
        need((0, exports.isBuilding)(a.building), 'INVALID_BUILDING');
        break;
    case 'COLLECT':
        fields(a, []);
        break;
    case 'COLLECT_RESOURCE':
        fields(a, ['resource']);
        need(KEYS.includes(a.resource), 'INVALID_RESOURCE');
        break;
    case 'SET_COMMAND_PLAN':
        fields(a, ['slots', 'loadouts', 'reserve']);
        need((0, commandPlanner_1.validCommandPlan)(a.slots, a.loadouts, a.reserve), 'INVALID_COMMAND_PLAN');
        break;
    case 'SET_CORPS_GROUP':
        fields(a, ['plans', 'reserve']);
        need(validGroupPlans(a.plans) && int(a.reserve, 0, 50) && [0, 10, 25, 50].includes(a.reserve), 'INVALID_FORMATION');
        break;
    case 'SET_FORMATION_PLAN':
        fields(a, ['slot', 'hero', 'units']);
        need(int(a.slot, 1, 3) && int(a.hero, 0, 10) && validFormationPlan(a.units), 'INVALID_FORMATION');
        break;
    case 'SET_FORMATION_UNIT':
        fields(a, ['slot', 'troop', 'tier', 'amount']);
        need(int(a.slot, 1, 3) && (0, catalog_1.has)(catalog_1.TROOPS, a.troop) && a.troop !== 'SIEGE' && int(a.tier, 1, 10) && int(a.amount, 0, 10000), 'INVALID_FORMATION');
        break;
    case 'SET_FORMATION_HERO':
        fields(a, ['slot', 'hero']);
        need(int(a.slot, 1, 3) && int(a.hero, 0, 10), 'INVALID_FORMATION');
        break;
    case 'CLEAR_FORMATION':
        fields(a, ['slot']);
        need(int(a.slot, 1, 3), 'INVALID_FORMATION');
        break;
    case 'CLAIM_WEEKLY':
        fields(a, ['goal']);
        need((0, catalog_1.has)(activities_1.WEEKLY, a.goal), 'INVALID_GOAL');
        break;
    case 'CLAIM_GOAL':
        fields(a, ['goal']);
        need((0, catalog_1.has)(activities_1.GOALS, a.goal), 'INVALID_GOAL');
        break;
    case 'START_MODERNIZATION':
        fields(a, ['groups', ...(Object.hasOwn(a, 'training') ? ['training'] : []), ...(Object.hasOwn(a, 'treatment') ? ['treatment'] : [])]);
        need((0, modernization_1.validReadinessPlan)(a.groups, a.training ?? {}, a.treatment ?? {}) && (!Object.hasOwn(a, 'training') || a.training !== null) && (!Object.hasOwn(a, 'treatment') || a.treatment !== null), 'INVALID_MODERNIZATION');
        break;
    case 'START_DEVELOPMENT_PLAN':
        fields(a, ['orders']);
        need((0, cityDevelopment_1.validDevelopmentPlan)(a.orders), 'INVALID_DEVELOPMENT_PLAN');
        for (const order of a.orders)
            parseAction(order);
        break;
    case 'START_PERSONNEL_PLAN':
        fields(a, ['barracks', 'treatment']);
        need((0, personnelPlan_1.validPersonnelPlan)(a.barracks, a.treatment), 'INVALID_PERSONNEL_PLAN');
        break;
    case 'HEAL_GROUP':
        fields(a, ['priority', 'amount']);
        need((0, hospital_1.validHospitalPriority)(a.priority) && int(a.amount, 1, 10000), 'INVALID_TREATMENT');
        break;
    case 'TRAIN':
    case 'HEAL':
        fields(a, ['troop', 'tier', 'amount']);
        need((0, catalog_1.has)(catalog_1.TROOPS, a.troop) && int(a.tier, 1, 10) && int(a.amount, 1, 10000), 'INVALID_TROOPS');
        break;
    case 'PROMOTE':
        fields(a, Object.hasOwn(a, 'toTier') ? ['troop', 'tier', 'amount', 'toTier'] : ['troop', 'tier', 'amount']);
        need((0, catalog_1.has)(catalog_1.TROOPS, a.troop) && int(a.tier, 1, 9) && int(a.amount, 1, 10000) && (!Object.hasOwn(a, 'toTier') || (int(a.toTier, 2, 10) && Number(a.toTier) > Number(a.tier))), 'INVALID_TROOPS');
        break;
    case 'VIP_ACTIVATE':
        fields(a, ['item']);
        need((0, catalog_1.has)(catalog_1.ITEMS, a.item) && a.item.startsWith('VIP_'), 'INVALID_VIP');
        break;
    case 'HERO_XP':
        fields(a, ['hero']);
        need(int(a.hero, 1, 10), 'INVALID_HERO');
        break;
    case 'CLAIM_SUPPLY':
        fields(a, []);
        break;
    case 'BUY_ITEM':
        fields(a, ['item', 'amount']);
        need((0, catalog_1.has)(catalog_1.GOLD_SHOP, a.item) && int(a.amount, 1, 100), 'INVALID_SHOP_ITEM');
        break;
    case 'SPEEDUP_WORK_PLAN':
        fields(a, ['orders']);
        need((0, workOrders_1.validSpeedPlan)(a.orders), 'INVALID_WORK_PLAN');
        break;
    case 'CANCEL_WORK_PLAN':
        fields(a, ['orders']);
        need((0, workOrders_1.validCancelPlan)(a.orders), 'INVALID_WORK_PLAN');
        break;
    case 'CANCEL_JOB':
        fields(a, ['jobId']);
        need((0, personnelPlan_1.validWorkJobId)(a.jobId), 'INVALID_JOB');
        break;
    case 'REFINE_WEAPON':
        fields(a, ['weapon']);
        need(int(a.weapon, 1, 4), 'INVALID_WEAPON');
        break;
    case 'UPGRADE_SKIN':
        fields(a, ['skin']);
        need((0, catalog_1.has)(catalog_1.SKINS, a.skin) && a.skin !== 'DEFAULT', 'INVALID_SKIN');
        break;
    case 'BUY_SKIN':
    case 'EQUIP_SKIN':
        fields(a, ['skin']);
        need((0, catalog_1.has)(catalog_1.SKINS, a.skin), 'INVALID_SKIN');
        break;
    case 'RECRUIT_HERO':
    case 'UPGRADE_HERO':
    case 'STAR_HERO':
    case 'HERO_SKILL':
    case 'EQUIP_HERO':
        fields(a, ['hero']);
        need(int(a.hero, a.type === 'EQUIP_HERO' ? 0 : 1, 10), 'INVALID_HERO');
        break;
    case 'SET_HERO_LOADOUTS':
        fields(a, ['loadouts']);
        need((0, characterCommand_1.validEquipmentPlan)(a.loadouts), 'INVALID_LOADOUT');
        break;
    case 'ASSIGN_WEAPON':
        fields(a, ['hero', 'weapon']);
        need(int(a.hero, 1, 10) && int(a.weapon, 0, 4), 'INVALID_ASSIGNMENT');
        break;
    case 'CRAFT_WEAPON':
    case 'UPGRADE_WEAPON':
    case 'EQUIP_WEAPON':
        fields(a, ['weapon']);
        need(int(a.weapon, a.type === 'EQUIP_WEAPON' ? 0 : 1, 4), 'INVALID_WEAPON');
        break;
    case 'RESEARCH':
    case 'COMMANDER_SKILL':
        fields(a, ['branch']);
        need(catalog_1.RESEARCH.includes(a.branch), 'INVALID_BRANCH');
        break;
    case 'SPEEDUP':
        fields(a, ['jobId', 'item']);
        need((0, personnelPlan_1.validWorkJobId)(a.jobId) && (0, catalog_1.has)(catalog_1.ITEMS, a.item) && a.item.startsWith('SPEED_'), 'INVALID_SPEEDUP');
        break;
    case 'SHIELD':
        fields(a, ['item']);
        need((0, catalog_1.has)(catalog_1.ITEMS, a.item) && a.item.startsWith('SHIELD_'), 'INVALID_SHIELD');
        break;
    case 'XP_BOOK':
        fields(a, []);
        break;
    case 'CLAIM_MILESTONE':
        fields(a, ['milestone']);
        need((0, catalog_1.has)(rewards_1.MILESTONES, a.milestone), 'INVALID_MILESTONE');
        break;
    case 'CLAIM_ROYAL_CHAPTER':
        fields(a, ['chapter']);
        need(!!(0, royal_1.chapterById)(a.chapter), 'INVALID_CHAPTER');
        break;
    case 'CANCEL_EXPEDITION':
        if (Object.hasOwn(a, 'jobId')) {
            fields(a, ['jobId']);
            need((0, personnelPlan_1.validWorkJobId)(a.jobId), 'INVALID_JOB');
        }
        else
            fields(a, []);
        break;
    case 'START_CARAVAN_PLAN':
        fields(a, ['orders']);
        need((0, caravanPlan_1.validCaravanPlan)(a.orders), 'INVALID_CARAVAN_PLAN');
        break;
    case 'EXPLORE_CARAVAN':
        need((0, world_1.caravanMode)(a.mode), 'INVALID_CARAVAN');
        fields(a, ['nodeId', 'mode']);
        need(typeof a.nodeId === 'string' && /^\d{1,2}_\d{1,2}_[0-2]$/.test(a.nodeId), 'INVALID_NODE');
        break;
    case 'EXPLORE':
        fields(a, ['nodeId']);
        need(typeof a.nodeId === 'string' && /^\d{1,2}_\d{1,2}_[0-2]$/.test(a.nodeId), 'INVALID_NODE');
        break;
    default: throw new GameError('UNKNOWN_ACTION');
} return a; }
function grantBoundedResources(s, c) { const actual = { ...c }; for (const k of KEYS) {
    need(Number.isSafeInteger(c[k]) && c[k] >= 0, 'INVALID_BALANCE');
    actual[k] = Math.min(c[k], MAX_BALANCE - s.resources[k]);
} add(s, actual); return actual; }
function grantGift(s, g) { add(s, g.resources); for (const [key, n] of Object.entries(g.items)) {
    const k = key;
    need(Number.isSafeInteger(s.inventory[k] + n), 'INVENTORY_LIMIT');
    s.inventory[k] += n;
} if (g.hero !== undefined) {
    const h = s.heroes[String(g.hero)];
    need(h && Number.isSafeInteger(h.shards + (g.shards ?? 0)), 'INVENTORY_LIMIT');
    h.shards += g.shards ?? 0;
} }
function civicAction(f) { try {
    f();
}
catch (e) {
    throw new GameError(e.message);
} }
function use(s, i) { need(s.inventory[i] > 0, 'ITEM_NOT_OWNED'); s.inventory[i]--; }
function job(s, id, kind, target, amount, c, ms, now, source) { need(!(0, strategy_2.jobQueueBusy)(s, kind, target), 'QUEUE_BUSY'); pay(s, c); s.jobs.push({ id, kind, target, amount, startsAtMs: now, endsAtMs: now + Math.max(1000, Math.ceil(ms * 100 / speed(s, kind, target, now) / 1000) * 1000), ruleset: catalog_1.RULESET, cost: c, ...(source ? { source } : {}) }); }
// Shared single/batch reducer. The outer transaction commits only after every order succeeds.
function queueTroop(s, id, t, tier, n, kind, now, toTier = tier + 1) {
    const key = `${t}:${tier}`;
    if (kind === 'PROMOTE') {
        need(t !== 'SIEGE', 'SIEGE_NOT_ENABLED');
        need(toTier > tier && (0, realm_1.troopTierView)(s, t, toTier).unlocked, 'TIER_LOCKED');
        need(n <= (0, strategy_2.troopBatchLimit)(s, t, kind), 'CAPACITY');
        need(stack(s, key).available >= n, 'NOT_ENOUGH_AVAILABLE');
        const q = (0, realm_1.promotionTerms)(t, tier, toTier, n);
        stack(s, key).available -= n;
        job(s, id, kind, `${t}:${toTier}`, n, q.cost, q.durationMs, now, key);
        return;
    }
    need(n <= (0, strategy_2.troopBatchLimit)(s, t, kind), 'CAPACITY');
    if (kind === 'TRAIN') {
        need(t !== 'SIEGE', 'SIEGE_NOT_ENABLED');
        need((0, realm_1.troopTierView)(s, t, tier).unlocked, 'TIER_LOCKED');
        need((0, strategy_2.camp)(s, now).free >= n, 'CAMP_CAPACITY');
    }
    else {
        need(stack(s, key).wounded >= n, 'NOT_ENOUGH_WOUNDED');
        stack(s, key).wounded -= n;
    }
    const q = (0, strategy_2.troopWorkTerms)(t, tier, n, kind === 'HEAL');
    job(s, id, kind, key, n, q.cost, q.durationMs, now);
}
function queueExactTreatment(s, id, units, now) {
    const n = Object.values(units).reduce((a, b) => a + b, 0);
    need(n > 0 && n <= Math.min((0, hospital_1.hospitalCapacity)(s), (0, strategy_2.troopBatchLimit)(s, 'INFANTRY', 'HEAL')), 'CAPACITY');
    need(!(0, strategy_2.jobQueueBusy)(s, 'HEAL_GROUP', 'HOSPITAL'), 'QUEUE_BUSY');
    for (const [key, amount] of Object.entries(units))
        need((s.troops[key]?.wounded ?? 0) >= amount, 'NOT_ENOUGH_WOUNDED');
    const q = (0, hospital_1.treatmentTerms)(units);
    for (const [key, amount] of Object.entries(units))
        stack(s, key).wounded -= amount;
    job(s, id, 'HEAL_GROUP', 'HOSPITAL', n, q.cost, q.durationMs, now);
    s.jobs.at(-1).treatment = { ...units };
}
// Only the dedicated server transaction may supply a SHARED province ledger.
function applyProvinceCommand(state, ledger, raw, id, now) {
    const s = structuredClone(state);
    advance(s, now);
    now = Math.max(now, s.production.atMs);
    const before = { ...s.resources }, result = applyProvinceMutation(s, ledger, raw, now);
    recordTreasury(s, before, id, 'PROVINCE_' + raw.type, raw.work, now);
    s.revision = state.revision + 1;
    return { state: s, ledger: result };
}
function applyProvinceMutation(s, ledger, raw, now) {
    let result;
    civicAction(() => { result = (0, provinces_2.provinceTransition)(s, ledger, raw, now); });
    const r = result;
    pay(s, r.cost);
    if (r.gift) {
        grantGift(s, r.gift);
        addXp(s, 100);
    }
    s.province = r.player;
    return r.ledger;
}
function cancelWork(s, j, now) {
    if (j.kind === 'PROMOTE')
        for (const [key, n] of Object.entries((0, modernization_1.promotionSources)(j)))
            stack(s, key).available += n;
    if (j.kind === 'HEAL')
        stack(s, j.target).wounded += j.amount;
    if (j.kind === 'HEAL_GROUP')
        for (const [key, n] of Object.entries(j.treatment))
            stack(s, key).wounded += n;
    add(s, (0, workOrders_1.refundFor)(j));
    (0, workOrders_1.recordWork)(s, j, now, 'CANCELLED');
    s.jobs = s.jobs.filter(x => x.id !== j.id);
}
function checkedSpeedPlan(s, orders, now) { try {
    return (0, workOrders_1.speedPlanQuote)(s, orders, now);
}
catch (e) {
    throw new GameError(e.message);
} }
function startCaravan(s, nodeId, mode, id, now) { need(s.home, 'JOIN_WORLD_REQUIRED'); const fleet = (0, world_1.activeExpeditions)(s); need(fleet.length < (0, world_1.caravanCapacity)(s), 'EXPEDITION_ACTIVE'); need(!fleet.some(e => e.nodeId === nodeId), 'EXPEDITION_SITE_BUSY'); const q = (0, world_1.playerCaravanQuote)(s, nodeId, mode); need(q, 'NODE_UNAVAILABLE'); need(q.unlocked, 'CARAVAN_REQUIREMENTS'); pay(s, q.cost); const n = q.node; const endsAtMs = now + q.roundTripMs; const e = { id, nodeId: n.id, startsAtMs: now, arrivesAtMs: now + q.travelMs, gatherEndsAtMs: now + q.travelMs + q.gatherMs, mode, ...(q.profile && (q.profile.homeLevel || q.profile.stationLevel || q.profile.roadLevels) ? { profile: q.profile } : {}), endsAtMs, x: n.x, y: n.y, resource: n.resource, amount: q.amount }; if (!s.expedition)
    s.expedition = e;
else
    (s.extraExpeditions ?? (s.extraExpeditions = [])).push(e); s.jobs.push({ id, kind: 'EXPLORE', target: n.id, amount: 1, startsAtMs: now, endsAtMs, ruleset: catalog_1.RULESET, cost: q.cost }); }
function applyAction(state, raw, id, now, calendar, frontierContext, prizeContext) {
    const a = parseAction(raw);
    let s = structuredClone(state);
    advance(s, now);
    now = Math.max(now, s.production.atMs);
    const balanceBefore = { ...s.resources };
    switch (a.type) {
        case 'SET_WAR_DOCTRINE': {
            const slot = a.slot;
            need(!(0, combatDoctrine_1.doctrineBusy)(s, slot), 'FORMATION_OR_HERO_AWAY');
            (s.warDoctrines ?? (s.warDoctrines = {}))[String(slot)] = a.doctrine;
            break;
        }
        case 'REPAIR_FORTIFICATION': {
            const q = (0, combatDoctrine_1.repairQuote)(s);
            need(q.eligible, q.blockers[0] ?? 'FORTIFICATION_REPAIR_UNNEEDED');
            job(s, id, 'FORTIFICATION_REPAIR', 'WALLS', q.damage, q.resources, q.durationMs, now);
            break;
        }
        case 'UPGRADE_FORTIFICATION': {
            const q = (0, combatDoctrine_1.fortificationQuote)(s);
            need(q.eligible, q.blockers[0] ?? 'FORTIFICATION_REQUIREMENTS');
            job(s, id, 'FORTIFICATION', 'WALLS', 1, q.resources, q.durationMs, now);
            break;
        }
        case 'RECALL_PALACE_CORPS':
        case 'BOOST_PALACE_MARCH':
        case 'CLAIM_PALACE_SIEGE_PRIZE':
        case 'JOIN_PALACE_SIEGE':
        case 'APPLY_TERRITORY_PLAN':
        case 'SET_GARRISON_PLAN':
        case 'STATION_CITY_GARRISON':
        case 'REPLENISH_CITY_GARRISON':
        case 'RELEASE_CITY_GARRISON':
        case 'STATION_REINFORCEMENT':
        case 'EXTEND_REINFORCEMENT':
        case 'SEND_REINFORCEMENT':
        case 'RECALL_REINFORCEMENT':
        case 'DISMISS_REINFORCEMENT':
        case 'BOOST_REINFORCEMENT':
        case 'BOOST_CITY_MARCH':
        case 'BOOST_RALLY_MARCH':
        case 'OPEN_RALLY':
        case 'SWAP_RALLY_CORPS':
        case 'JOIN_RALLY':
        case 'LEAVE_RALLY':
        case 'CANCEL_RALLY':
        case 'LAUNCH_RALLY':
        case 'RECALL_RALLY':
        case 'START_CITY_MARCH':
        case 'RECALL_CITY_MARCH':
        case 'SET_CITY_GARRISON':
        case 'OPEN_LAND_CONTEST':
        case 'JOIN_LAND_CONTEST':
        case 'RESOLVE_LAND_CONTEST':
        case 'OPEN_SEAT_FUND':
        case 'CLAIM_SEAT_FUND':
        case 'CLOSE_SEAT_FUND':
        case 'SUPPORT_REGIONAL_SEAT':
        case 'CLAIM_REGIONAL_SEAT':
        case 'CLAIM_LAND':
        case 'PLANT_FLAG':
        case 'UPGRADE_FLAG':
        case 'DEVELOP_LAND':
        case 'RELEASE_LAND':
        case 'BOOST_WILD_MARCH':
        case 'START_WILD_ROUND_TRIP':
        case 'START_WILD_AUTO':
        case 'START_WILD':
        case 'FINISH_WILD':
        case 'CANCEL_WILD': throw new GameError('WORLD_SHARED_ONLY');
        case 'TRANSFER_KINGDOM':
        case 'RELOCATE_CITY': throw new GameError('KINGDOM_SHARED_ONLY');
        case 'START_FRONTIER':
            civicAction(() => { s.jobs.push((0, frontier_1.startFrontier)(s, a.region, a.tier, a.slot, id, now)); });
            break;
        case 'CANCEL_FRONTIER': {
            const j = s.jobs.find(j => j.kind === 'FRONTIER' && j.id === a.jobId);
            need(j, 'FRONTIER_NOT_ACTIVE');
            civicAction(() => (0, frontier_1.cancelFrontier)(s, j.id, now));
            s.jobs = s.jobs.filter(x => x.id !== j.id);
            break;
        }
        case 'POST_EXCHANGE':
        case 'ACCEPT_EXCHANGE':
        case 'ACCEPT_TREATY_EXCHANGE':
        case 'CANCEL_EXCHANGE': throw new GameError('EXCHANGE_SHARED_ONLY');
        case 'CLAIM_PALACE_PRIZE':
            civicAction(() => grantGift(s, (0, palaceCampaign_1.palacePrize)(s, a.weekId, a.tier, prizeContext)));
            break;
        case 'CLAIM_FRONTIER':
            civicAction(() => grantGift(s, (0, frontier_1.frontierGift)(s, a.region, a.tier)));
            break;
        case 'REPORT_FRONTIER':
            need(s.sharedRealmPoints !== undefined && (0, frontier_1.frontierRegion)(s, a.region).earned.length > 0, 'FRONTIER_REPORT_UNAVAILABLE');
            break;
        case 'CLAIM_FRONTIER_COMMUNITY':
            civicAction(() => grantGift(s, (0, frontier_1.frontierCommunityGift)(s, a.region, a.tier, frontierContext)));
            break;
        case 'UPGRADE_LOGISTICS_STATION': {
            const region = a.region, q = (0, logistics_1.stationQuote)(s, region);
            need(q, 'LEVEL_LIMIT');
            need(q.met, 'LOGISTICS_REQUIREMENTS');
            job(s, id, 'LOGISTICS', String(region), q.level, q.cost, q.durationMs, now);
            break;
        }
        case 'ENROLL_OCCASION':
            civicAction(() => { s.activities ??= (0, activities_1.freshActivities)(); need(s.sharedRealmPoints === undefined || calendar !== undefined, 'OCCASION_SERVER_CALENDAR_REQUIRED'); (0, occasions_1.enrollOccasion)(s, a.eventId, now, calendar ?? (0, occasions_1.defaultCalendar)(now), s.sharedRealmPoints === undefined ? 'PERSONAL' : 'SHARED'); });
            break;
        case 'REPORT_OCCASION':
            need(s.sharedRealmPoints !== undefined && calendar !== undefined, 'OCCASION_SHARED_ONLY');
            need((0, occasions_1.checkOccasions)(s.activities, 'SHARED')?.active.id === a.eventId, 'OCCASION_NOT_ENROLLED');
            break;
        case 'CLAIM_OCCASION':
            civicAction(() => grantGift(s, (0, occasions_1.occasionGift)(s.activities, a.template, a.tier, a.claimNumber)));
            break;
        case 'PLEDGE_LOCAL_PROVINCE':
        case 'CLAIM_LOCAL_PROVINCE': {
            need(s.sharedRealmPoints === undefined && s.province?.mode !== 'SHARED', 'PROVINCE_LOCAL_ONLY');
            const l = (0, provinces_2.localProvince)(s);
            need(l, 'JOIN_WORLD_REQUIRED');
            applyProvinceMutation(s, l, { type: a.type === 'PLEDGE_LOCAL_PROVINCE' ? 'PLEDGE' : 'CLAIM', region: l.region, work: a.work, tier: a.tier }, now);
            break;
        }
        case 'CLAIM_REWARD_PLAN': {
            const claims = a.claims, plan = (0, court_1.rewardClaimPlan)(s, claims, now);
            need(plan, 'REWARD_PLAN_CHANGED');
            // Only rows already earned at the start of this plan are eligible. Subsequent
            // claims can advance ordinal counters, but cannot expand the selected grant.
            let i = 0;
            for (const selected of plan.rows) {
                for (let n = 0; n < selected.count; n++) {
                    const row = (0, court_1.courtRewards)(s, now).entries.find(r => r.id === selected.id);
                    need(row && JSON.stringify(row.reward) === JSON.stringify(selected.reward), 'REWARD_PLAN_CHANGED');
                    const next = applyAction(s, row.action, id + ':Q' + i++, now, calendar, frontierContext, prizeContext);
                    next.revision = s.revision;
                    s = next;
                }
            }
            break;
        }
        case 'CLAIM_DAILY':
            civicAction(() => grantGift(s, (0, daily_1.dailyGift)(s.activities ?? (s.activities = (0, activities_1.freshActivities)()), a.task, a.claimNumber)));
            break;
        case 'START_BANNER_TRIAL':
            civicAction(() => { s.jobs.push((0, trials_1.startTrial)(s, a.stage, a.slot, id, now)); });
            break;
        case 'CANCEL_BANNER_TRIAL': {
            const j = s.jobs.find(j => j.kind === 'BANNER_TRIAL' && j.id === a.jobId);
            need(j, 'TRIAL_NOT_ACTIVE');
            civicAction(() => (0, trials_1.cancelTrial)(s, j.id, now));
            s.jobs = s.jobs.filter(x => x.id !== j.id);
            break;
        }
        case 'CLAIM_BANNER_TRIAL':
            civicAction(() => grantGift(s, (0, trials_1.trialGift)(s, a.stage)));
            break;
        case 'ENROLL_SEASON':
            civicAction(() => { s.activities ??= (0, activities_1.freshActivities)(); (0, season_1.enrollSeason)(s, a.season, a.week, now); });
            break;
        case 'CLAIM_SEASON':
            civicAction(() => grantGift(s, (0, season_1.seasonGift)(s.activities, a.season, a.tier, a.claimNumber)));
            break;
        case 'SET_ROYAL_TITLE': {
            const title = a.title;
            need(title === 'NONE' || (0, court_1.titleView)(s).entries.some(t => t.id === title && t.unlocked), 'TITLE_LOCKED');
            s.royalTitle = title;
            break;
        }
        case 'CLAIM_CHARTER': {
            const c = (0, charters_1.charterView)(s).entries.find(c => c.id === a.charter);
            need(!c.claimed, 'ALREADY_CLAIMED');
            need(c.ready, 'CHARTER_LOCKED');
            grantGift(s, c.reward);
            (s.claimedCharters ?? (s.claimedCharters = [])).push(c.id);
            break;
        }
        case 'BUILD_HERITAGE': {
            const key = a.project, q = (0, heritage_1.heritageQuote)(s, key);
            need(q, 'LEVEL_LIMIT');
            need((0, realm_1.realmLevelForState)(s) >= q.requiredRealm, 'REALM_LEVEL_REQUIRED');
            need(s.buildings.CASTLE >= q.castle && s.research[q.branch] >= q.basicLevel && (!q.requires || (0, heritage_1.heritageLevel)(s, q.requires) >= q.requiresLevel), 'HERITAGE_REQUIREMENTS');
            job(s, id, 'HERITAGE', key, 1, q.resources, q.durationMs, now);
            break;
        }
        case 'ACCEPT_DELIVERY':
            civicAction(() => { s.jobs.push((0, civic_1.startDelivery)(s, a.offer, id, now)); });
            break;
        case 'CANCEL_DELIVERY':
            civicAction(() => (0, civic_1.cancelDelivery)(s, a.offer));
            break;
        case 'CLAIM_DELIVERY':
            civicAction(() => grantGift(s, (0, civic_1.deliveryGift)(s, a.offer, now)));
            break;
        case 'START_CAMPAIGN':
            civicAction(() => (0, civic_1.enroll)(s, a.campaign));
            break;
        case 'CLAIM_CAMPAIGN':
            civicAction(() => grantGift(s, (0, civic_1.campaignGift)(s, a.campaign, a.tier)));
            break;
        case 'STUDY_ACADEMY': {
            const key = a.study, q = (0, academy_1.studyQuote)(s, key);
            need(q, 'LEVEL_LIMIT');
            need(s.buildings.CASTLE >= q.castle && s.research[q.branch] >= q.basicLevel, 'RESEARCH_REQUIREMENTS');
            job(s, id, 'ACADEMY', key, 1, q.resources, q.durationMs, now);
            break;
        }
        case 'START_ROYAL_JOURNEY': {
            try {
                s.jobs.push((0, adventures_1.launch)(s, a.site, a.slot, id, now));
            }
            catch (e) {
                throw new GameError(e.message);
            }
            break;
        }
        case 'CANCEL_ROYAL_JOURNEY': {
            const j = s.jobs.find(j => j.id === a.jobId && j.kind === 'ROYAL_JOURNEY');
            need(j, 'JOURNEY_NOT_FOUND');
            (0, adventures_1.cancelJourney)(s, j.id);
            s.jobs = s.jobs.filter(x => x.id !== j.id);
            break;
        }
        case 'CLAIM_ROYAL_LETTER': {
            const m = (0, adventures_1.letter)(s, a.site);
            need(m && !m.claimed, 'MAIL_NOT_AVAILABLE');
            grantGift(s, m.reward);
            m.claimed = true;
            break;
        }
        case 'UPGRADE_HAZM': {
            const b = a.building, q = (0, realm_1.hazmQuote)(s, b);
            need(q, 'LEVEL_LIMIT');
            need(q.ready, q.blockers[0] ?? 'HAZM_REQUIREMENTS');
            job(s, id, 'HAZM', b, 1, q.cost, q.durationMs, now);
            break;
        }
        case 'UPGRADE_BUILDING': {
            const b = a.building, l = s.buildings[b];
            need(b === 'CASTLE' || l < s.buildings.CASTLE, 'CASTLE_LEVEL_REQUIRED');
            const q = quote(b, l), req = (0, strategy_2.prerequisites)(b, l + 1);
            for (const [key, level] of Object.entries(req.buildings))
                need(s.buildings[key] >= level, 'BUILDING_REQUIREMENT:' + key + ':' + level);
            need(s.research.CONSTRUCTION >= req.research, 'RESEARCH_REQUIREMENTS');
            if (req.medals) {
                need(s.inventory.DEVELOPMENT_MEDAL >= req.medals, 'MEDAL_REQUIRED');
                s.inventory.DEVELOPMENT_MEDAL -= req.medals;
            }
            job(s, id, 'BUILD', b, 1, q.cost, q.durationMs, now);
            break;
        }
        case 'CLAIM_ROYAL_CHAPTER': {
            const c = (0, royal_1.chapterById)(a.chapter);
            const view = (0, royal_1.royalChapters)(s).find(x => x.id === c.id);
            need(!view.claimed, 'ALREADY_CLAIMED');
            need(view.ready, 'CHAPTER_LOCKED');
            grantGift(s, { resources: c.resources, items: c.items, hero: c.hero, shards: c.shards });
            (s.royalChapters ?? (s.royalChapters = [])).push(c.id);
            break;
        }
        case 'CANCEL_EXPEDITION': {
            const fleet = (0, world_1.activeExpeditions)(s);
            need(a.jobId !== undefined || fleet.length <= 1, 'EXPEDITION_ID_REQUIRED');
            const e = a.jobId === undefined ? fleet[0] : fleet.find(e => e.id === a.jobId);
            const j = s.jobs.find(j => j.id === e?.id && j.kind === 'EXPLORE');
            need(e && j, 'EXPEDITION_NOT_FOUND');
            add(s, j.cost);
            s.jobs = s.jobs.filter(j => j.id !== e.id);
            s.expeditionHistory = [...(s.expeditionHistory ?? []), { id: e.id, nodeId: e.nodeId, x: e.x, y: e.y, resource: e.resource, amount: 0, mode: e.mode ?? 'SMALL', ...(e.profile ? { profile: e.profile } : {}), atMs: now, status: 'CANCELLED' }].slice(-24);
            removeExpedition(s, e.id);
            break;
        }
        case 'COLLECT':
        case 'COLLECT_RESOURCE': {
            const keys = a.type === 'COLLECT' ? KEYS : [a.resource];
            const collected = zero();
            for (const k of keys)
                collected[k] = s.production.pending[k];
            add(s, collected);
            (0, activities_1.count)(s.activities ?? (s.activities = (0, activities_1.freshActivities)()), 'collect', KEYS.reduce((n, k) => n + collected[k], 0), now);
            for (const k of keys)
                s.production.pending[k] = 0;
            break;
        }
        case 'SET_COMMAND_PLAN': {
            const slots = a.slots, loadouts = a.loadouts, error = (0, commandPlanner_1.commandPlanError)(s, slots, loadouts, Number(a.reserve));
            need(!error, error ?? 'INVALID_COMMAND_PLAN');
            (0, commandPlanner_1.commitCommandPlan)(s, slots, loadouts);
            break;
        }
        case 'SET_CORPS_GROUP': {
            const plans = a.plans;
            const totals = {}, heroes = new Set();
            for (const [key, units] of Object.entries(plans)) {
                const slot = Number(key), hero = (0, formations_1.getFormation)(s, slot).hero;
                need(!(0, cityMarch_1.marchSlotBusy)(s, slot, hero), 'FORMATION_OR_HERO_AWAY');
                need(!hero || !heroes.has(hero), 'DUPLICATE_COMMANDER');
                if (hero)
                    heroes.add(hero);
                need(Object.values(units).reduce((n, v) => n + v, 0) <= (0, formations_1.formationCapacity)(s), 'FORMATION_CAPACITY');
                for (const [k, n] of Object.entries(units))
                    totals[k] = (totals[k] ?? 0) + n;
            }
            for (const [k, n] of Object.entries(totals)) {
                const available = s.troops[k]?.available ?? 0;
                need(n <= available, 'NOT_ENOUGH_AVAILABLE');
                need(n <= Math.floor(available * (100 - Number(a.reserve)) / 100), 'RESERVE_TOO_LOW');
            }
            // No writes before validating every member. Preserve each preset's chosen commander.
            const next = { ...s.formations };
            for (const [key, units] of Object.entries(plans))
                next[key] = { hero: (0, formations_1.getFormation)(s, Number(key)).hero, units: { ...units } };
            s.formations = next;
            break;
        }
        case 'SET_FORMATION_PLAN': {
            const slot = a.slot, hero = a.hero, units = a.units;
            need(!(0, cityMarch_1.marchSlotBusy)(s, slot, 0), 'FORMATION_OR_HERO_AWAY');
            need(!hero || s.heroes[String(hero)]?.unlocked, 'HERO_REQUIREMENTS');
            need(Object.values(units).reduce((n, v) => n + v, 0) <= (0, formations_1.formationCapacity)(s), 'FORMATION_CAPACITY');
            for (const [k, n] of Object.entries(units))
                need(n <= (s.troops[k]?.available ?? 0), 'NOT_ENOUGH_AVAILABLE');
            (s.formations ?? (s.formations = {}))[String(slot)] = { hero, units: { ...units } };
            break;
        }
        case 'SET_FORMATION_UNIT': {
            need(!(0, cityMarch_1.marchSlotBusy)(s, a.slot, 0), 'FORMATION_OR_HERO_AWAY');
            const f = (0, formations_1.getFormation)(s, a.slot), key = `${a.troop}:${a.tier}`, n = a.amount;
            need(n <= (s.troops[key]?.available ?? 0), 'NOT_ENOUGH_AVAILABLE');
            if (n === 0)
                delete f.units[key];
            else
                f.units[key] = n;
            need(Object.values(f.units).reduce((total, v) => total + v, 0) <= (0, formations_1.formationCapacity)(s), 'FORMATION_CAPACITY');
            (s.formations ?? (s.formations = {}))[String(a.slot)] = f;
            break;
        }
        case 'SET_FORMATION_HERO': {
            need(!(0, cityMarch_1.marchSlotBusy)(s, a.slot, 0), 'FORMATION_OR_HERO_AWAY');
            const h = a.hero;
            need(!h || s.heroes[String(h)].unlocked, 'HERO_REQUIREMENTS');
            const f = (0, formations_1.getFormation)(s, a.slot);
            f.hero = h;
            (s.formations ?? (s.formations = {}))[String(a.slot)] = f;
            break;
        }
        case 'CLEAR_FORMATION':
            need(!(0, cityMarch_1.marchSlotBusy)(s, a.slot, 0), 'FORMATION_OR_HERO_AWAY');
            delete (s.formations ?? (s.formations = {}))[String(a.slot)];
            break;
        case 'CLAIM_WEEKLY': {
            const k = a.goal, g = activities_1.WEEKLY[k], activity = s.activities ?? (s.activities = (0, activities_1.freshActivities)()), w = activity.weekly = (0, activities_1.weeklyAt)(activity, now);
            need((w.earned[k] ?? 0) > (w.claimed[k] ?? 0), 'GOAL_LOCKED');
            grantGift(s, { resources: g.resources, items: { [g.item]: g.count } });
            w.claimed[k] = (w.claimed[k] ?? 0) + 1;
            break;
        }
        case 'CLAIM_GOAL': {
            const id = a.goal, g = activities_1.GOALS[id], activity = s.activities ?? (s.activities = (0, activities_1.freshActivities)());
            need(!activity.claimed.includes(id), 'ALREADY_CLAIMED');
            need((activity.counts[g.counter] ?? 0) >= g.target, 'GOAL_LOCKED');
            grantGift(s, { resources: g.resources, items: { [g.item]: g.count } });
            activity.claimed.push(id);
            break;
        }
        case 'HEAL_GROUP': {
            const q = (0, hospital_1.treatmentQuote)(s, a.priority, a.amount, now);
            need(q.eligible, q.blockers[0] ?? 'INVALID_TREATMENT');
            for (const [k, n] of Object.entries(q.units))
                stack(s, k).wounded -= n;
            job(s, id, 'HEAL_GROUP', 'HOSPITAL', q.requested, q.cost, q.durationMs, now);
            s.jobs.at(-1).treatment = q.units;
            break;
        }
        case 'TRAIN':
        case 'HEAL': {
            queueTroop(s, id, a.troop, a.tier, a.amount, a.type, now);
            break;
        }
        case 'PROMOTE': {
            queueTroop(s, id, a.troop, a.tier, a.amount, 'PROMOTE', now, (a.toTier ?? a.tier + 1));
            break;
        }
        case 'START_MODERNIZATION': {
            const groups = a.groups;
            for (const t of personnelPlan_1.PLAN_TROOPS) {
                const group = groups[t];
                if (!group)
                    continue;
                const target = (0, personnelPlan_1.personnelTarget)(s, t);
                need(group.targetTier === target, 'TIER_CHANGED');
                const child = (0, personnelPlan_1.personnelChildId)(id, t);
                need(!s.jobs.some(j => j.id === child) && !s.completionLog.some(j => j.id === child), 'JOB_ALREADY_EXISTS');
                const q = (0, modernization_1.groupTerms)(t, target, group.units);
                need(q.count <= (0, strategy_2.troopBatchLimit)(s, t, 'PROMOTE'), 'CAPACITY');
                need(!(0, strategy_2.jobQueueBusy)(s, 'PROMOTE', t + ':' + target), 'QUEUE_BUSY');
                for (const [key, n] of Object.entries(group.units))
                    need((s.troops[key]?.available ?? 0) >= n, 'NOT_ENOUGH_AVAILABLE');
                for (const [key, n] of Object.entries(group.units))
                    stack(s, key).available -= n;
                job(s, child, 'PROMOTE', t + ':' + target, q.count, q.cost, q.durationMs, now);
                s.jobs.at(-1).promotionSources = { ...group.units };
            }
            const training = (a.training ?? {}), treatment = (a.treatment ?? {});
            for (const t of personnelPlan_1.PLAN_TROOPS) {
                const order = training[t];
                if (!order)
                    continue;
                need(order.tier === (0, personnelPlan_1.personnelTarget)(s, t), 'TIER_CHANGED');
                const child = (0, personnelPlan_1.personnelChildId)(id, t);
                need(!s.jobs.some(j => j.id === child) && !s.completionLog.some(j => j.id === child), 'JOB_ALREADY_EXISTS');
                queueTroop(s, child, t, order.tier, order.amount, 'TRAIN', now);
            }
            if (Object.keys(treatment).length) {
                need(!s.jobs.some(j => j.id === id) && !s.completionLog.some(j => j.id === id), 'JOB_ALREADY_EXISTS');
                queueExactTreatment(s, id, treatment, now);
            }
            break;
        }
        case 'START_DEVELOPMENT_PLAN': {
            const orders = a.orders;
            // Child actions use the same reducers as standalone work. The outer result
            // is the only published state, and carries just one player revision.
            for (let i = 0; i < orders.length; i++) {
                const child = (0, cityDevelopment_1.developmentChildId)(id, i), order = orders[i];
                need(!s.jobs.some(j => j.id === child) && !s.completionLog.some(j => j.id === child) && !(s.workHistory ?? []).some(j => j.id === child), 'JOB_ALREADY_EXISTS');
                const next = applyAction(s, order, child, now, calendar, frontierContext, prizeContext);
                need(next.jobs.some(j => j.id === child), 'DEVELOPMENT_JOB_MISSING');
                next.revision = s.revision;
                s = next;
            }
            break;
        }
        case 'START_PERSONNEL_PLAN': {
            const barracks = a.barracks, treatment = a.treatment;
            // Child IDs are independent jobs. No partial plan is ever persisted if a later queue is invalid.
            for (const t of personnelPlan_1.PLAN_TROOPS) {
                const order = barracks[t];
                if (!order)
                    continue;
                const child = (0, personnelPlan_1.personnelChildId)(id, t);
                need(!s.jobs.some(j => j.id === child) && !s.completionLog.some(j => j.id === child), 'JOB_ALREADY_EXISTS');
                queueTroop(s, child, t, order.tier, order.amount, order.kind, now, order.kind === 'PROMOTE' ? (0, personnelPlan_1.personnelTarget)(s, t) : order.tier + 1);
            }
            if (Object.keys(treatment).length) {
                need(!s.jobs.some(j => j.id === id) && !s.completionLog.some(j => j.id === id), 'JOB_ALREADY_EXISTS');
                queueExactTreatment(s, id, treatment, now);
            }
            break;
        }
        case 'VIP_ACTIVATE': {
            const item = a.item;
            const until = Math.max(now, s.vip.activeUntilMs) + catalog_1.ITEMS[item];
            need(until <= now + 90 * 86400000, 'VIP_DURATION_LIMIT');
            use(s, item);
            s.vip.activeUntilMs = until;
            break;
        }
        case 'HERO_XP': {
            const h = s.heroes[String(a.hero)];
            need(h.unlocked && h.level < 100, 'HERO_REQUIREMENTS');
            need(h.level < (0, characterProgress_1.heroLevelCap)(s, a.hero), 'HERO_LEVEL_CAP');
            need(!s.jobs.some(j => j.kind === 'HERO' && j.target === String(a.hero)), 'QUEUE_BUSY');
            use(s, 'HERO_XP_BOOK');
            h.xp += catalog_1.ITEMS.HERO_XP_BOOK;
            while (h.level < (0, characterProgress_1.heroLevelCap)(s, a.hero) && h.xp >= (0, strategy_2.heroXpRequired)(h.level)) {
                h.xp -= (0, strategy_2.heroXpRequired)(h.level);
                h.level++;
                (0, activities_1.count)(s.activities ?? (s.activities = (0, activities_1.freshActivities)()), 'hero', 1, now);
            }
            if (h.level === 100)
                h.xp = 0;
            break;
        }
        case 'BUY_ITEM': {
            const item = a.item, n = a.amount;
            pay(s, cost(0, 0, catalog_1.GOLD_SHOP[item] * n));
            s.inventory[item] += n;
            break;
        }
        case 'CANCEL_JOB': {
            const j = s.jobs.find(j => j.id === a.jobId);
            need(j && (0, workOrders_1.canCancel)(j.kind), 'JOB_NOT_FOUND');
            cancelWork(s, j, now);
            break;
        }
        case 'CANCEL_WORK_PLAN': {
            const orders = a.orders;
            const selected = orders.map(r => { const j = s.jobs.find(j => j.id === r.jobId); need(j && j.endsAtMs === r.endsAtMs && (0, workOrders_1.canCancel)(j.kind), 'WORK_ORDER_CHANGED'); return j; });
            for (const j of selected)
                cancelWork(s, j, now);
            break;
        }
        case 'SPEEDUP_WORK_PLAN': {
            const q = checkedSpeedPlan(s, a.orders, now);
            for (const [k, n] of Object.entries(q.used))
                s.inventory[k] -= n;
            for (const r of q.rows)
                s.jobs.find(j => j.id === r.jobId).endsAtMs = r.newEndsAtMs;
            advance(s, now);
            break;
        }
        case 'REFINE_WEAPON': {
            const w = s.weapons[String(a.weapon)], r = w.refine ?? 0;
            const q = (0, characterProgress_1.gearRefineTerms)(s, a.weapon);
            need(w.owned && q && w.level >= q.level, 'WEAPON_REQUIREMENTS');
            need(!s.jobs.some(j => j.kind === 'WEAPON' && j.target === String(a.weapon)), 'QUEUE_BUSY');
            need(s.inventory.REFINE_MATERIAL >= q.material, 'ITEM_NOT_OWNED');
            s.inventory.REFINE_MATERIAL -= q.material;
            w.refine = r + 1;
            break;
        }
        case 'CLAIM_SUPPLY': {
            const day = Math.floor(now / 86400000);
            need(s.lastSupplyDay !== day, 'ALREADY_CLAIMED');
            s.lastSupplyDay = day;
            const l = s.buildings.CASTLE;
            grantGift(s, { resources: zero(), items: { HERO_XP_BOOK: 2, FORGE_MATERIAL: 1, REFINE_MATERIAL: 1, VIP_1H: 1, SPEED_5M: 1, SHIELD_8H: 1, ...(l >= 10 ? { DEVELOPMENT_MEDAL: 1 } : {}) } });
            for (const [key, h] of Object.entries(s.heroes))
                if (h.unlocked || (0, characterProgress_1.heroGate)(s, Number(key)).met) {
                    need(Number.isSafeInteger(h.shards + 1), 'INVENTORY_LIMIT');
                    h.shards += 1;
                }
            need(Number.isSafeInteger(s.vip.points + 25), 'INVENTORY_LIMIT');
            s.vip.points += 25;
            break;
        }
        case 'UPGRADE_SKIN': {
            const skin = a.skin;
            need(s.skins.includes(skin), 'SKIN_NOT_OWNED');
            const q = (0, decoration_1.skinUpgradeQuote)(s, skin);
            need(q, 'LEVEL_LIMIT');
            need(s.buildings.CASTLE >= q.castle, 'CASTLE_LEVEL_REQUIRED');
            need(s.inventory.FORGE_MATERIAL >= q.material, 'ITEM_NOT_OWNED');
            pay(s, cost(0, 0, q.gold));
            s.inventory.FORGE_MATERIAL -= q.material;
            (s.skinLevels ?? (s.skinLevels = {}))[skin] = q.level;
            break;
        }
        case 'BUY_SKIN':
        case 'EQUIP_SKIN': {
            const skin = a.skin;
            if (!s.skins.includes(skin)) {
                need(a.type === 'BUY_SKIN', 'SKIN_NOT_OWNED');
                need((0, characterProgress_1.skinGate)(s, skin).met, 'SKIN_GATE');
                pay(s, cost(0, 0, catalog_1.SKINS[skin][0]));
                s.skins.push(skin);
            }
            s.activeSkin = skin;
            break;
        }
        case 'CLAIM_HERO_HONOR': {
            const key = a.honor, q = (0, characterProgress_1.honorView)(s, key);
            need(!q.claimed, 'ALREADY_CLAIMED');
            need(q.ready, 'HERO_HONOR_LOCKED');
            const h = s.heroes[String(q.hero)];
            need(Number.isSafeInteger(h.shards + q.shards), 'INVENTORY_LIMIT');
            h.shards += q.shards;
            (s.heroHonors ?? (s.heroHonors = [])).push(key);
            break;
        }
        case 'RECRUIT_HERO': {
            const h = s.heroes[String(a.hero)], req = catalog_1.HERO_SHARDS[a.hero - 1];
            need(!h.unlocked && h.shards >= req, 'HERO_REQUIREMENTS');
            need((0, characterProgress_1.heroGate)(s, a.hero).met, 'HERO_GATE');
            h.shards -= req;
            h.unlocked = true;
            h.stars = 1;
            break;
        }
        case 'UPGRADE_HERO': {
            const h = s.heroes[String(a.hero)];
            need(h.unlocked && h.level < 100, 'HERO_REQUIREMENTS');
            need(h.level < (0, characterProgress_1.heroLevelCap)(s, a.hero), 'HERO_LEVEL_CAP');
            const q = (0, strategy_2.heroUpgradeCost)(a.hero, h.level);
            job(s, id, 'HERO', String(a.hero), 1, cost(0, 0, q.gold), q.durationMs, now);
            break;
        }
        case 'STAR_HERO': {
            const h = s.heroes[String(a.hero)], req = catalog_1.HERO_SHARDS[a.hero - 1] * h.stars;
            need(h.unlocked && h.stars < 6 && h.shards >= req, 'HERO_REQUIREMENTS');
            need((0, characterProgress_1.starTerms)(s, a.hero)?.met, 'HERO_STAR_REQUIREMENTS');
            h.shards -= req;
            h.stars++;
            break;
        }
        case 'HERO_SKILL': {
            const h = s.heroes[String(a.hero)];
            need(h.unlocked && h.skill < 10, 'HERO_REQUIREMENTS');
            const q = (0, characterProgress_1.skillTerms)(s, a.hero);
            need(h.level >= q.level && h.stars >= q.stars, 'HERO_SKILL_REQUIREMENTS');
            pay(s, cost(0, 0, q.gold));
            h.skill++;
            break;
        }
        case 'EQUIP_HERO': {
            need(a.hero === 0 || s.heroes[String(a.hero)].unlocked, 'HERO_REQUIREMENTS');
            const old = s.equippedHero;
            const load = s.heroLoadouts ?? (s.heroLoadouts = {});
            if (old)
                load[String(old)] = s.equippedWeapon;
            else if (s.equippedWeapon && a.hero && !Object.values(load).includes(s.equippedWeapon)) {
                need(!(0, characterCommand_1.heroCommitted)(s, a.hero), 'FORMATION_OR_HERO_AWAY');
                load[String(a.hero)] = s.equippedWeapon;
            }
            s.equippedHero = a.hero;
            s.equippedWeapon = load[String(a.hero)] ?? 0;
            break;
        }
        case 'CRAFT_WEAPON': {
            const w = s.weapons[String(a.weapon)];
            need(!w.owned, 'ALREADY_OWNED');
            need((0, characterProgress_1.gearGate)(s, a.weapon).met, 'GEAR_GATE');
            const material = (0, characterProgress_1.gearForgeMaterials)(a.weapon);
            need(s.inventory.FORGE_MATERIAL >= material, 'ITEM_NOT_OWNED');
            s.inventory.FORGE_MATERIAL -= material;
            w.owned = true;
            break;
        }
        case 'UPGRADE_WEAPON': {
            const w = s.weapons[String(a.weapon)];
            need(w.owned && w.level < 100, 'WEAPON_REQUIREMENTS');
            need(w.level < (0, characterProgress_1.gearLevelCap)(s), 'GEAR_LEVEL_CAP');
            const q = (0, strategy_2.weaponUpgradeCost)(a.weapon, w.level);
            job(s, id, 'WEAPON', String(a.weapon), 1, cost(0, q.iron, q.gold), q.durationMs, now);
            break;
        }
        case 'SET_HERO_LOADOUTS': {
            const next = a.loadouts, error = (0, characterCommand_1.equipmentPlanError)(s, next);
            need(!error, error ?? 'INVALID_LOADOUT');
            (0, characterCommand_1.commitEquipmentPlan)(s, next);
            break;
        }
        case 'ASSIGN_WEAPON': {
            const hero = a.hero, weapon = a.weapon;
            const committed = Array.from({ length: 10 }, (_, i) => i + 1).filter(h => (0, characterCommand_1.heroCommitted)(s, h));
            need(committed.every(h => hero !== h && (!weapon || (0, strategy_1.heroStats)(s, h)?.weaponId !== weapon)), 'FORMATION_OR_HERO_AWAY');
            need(s.heroes[String(hero)].unlocked, 'HERO_REQUIREMENTS');
            need(!weapon || s.weapons[String(weapon)].owned, 'WEAPON_REQUIREMENTS');
            const load = s.heroLoadouts ?? (s.heroLoadouts = {});
            if (s.equippedHero)
                load[String(s.equippedHero)] = s.equippedWeapon;
            if (weapon) {
                for (const key of Object.keys(load))
                    if (load[key] === weapon)
                        delete load[key];
                if (s.equippedWeapon === weapon)
                    s.equippedWeapon = 0;
            }
            load[String(hero)] = weapon;
            if (s.equippedHero)
                s.equippedWeapon = load[String(s.equippedHero)] ?? 0;
            break;
        }
        case 'EQUIP_WEAPON': {
            const committed = Array.from({ length: 10 }, (_, i) => i + 1).filter(h => (0, characterCommand_1.heroCommitted)(s, h));
            need(committed.every(h => s.equippedHero !== h && (!a.weapon || (0, strategy_1.heroStats)(s, h)?.weaponId !== a.weapon)), 'FORMATION_OR_HERO_AWAY');
            need(a.weapon === 0 || s.weapons[String(a.weapon)].owned, 'WEAPON_REQUIREMENTS');
            const load = s.heroLoadouts ?? (s.heroLoadouts = {});
            if (s.equippedHero) {
                for (const key of Object.keys(load))
                    if (a.weapon && load[key] === a.weapon)
                        delete load[key];
                load[String(s.equippedHero)] = a.weapon;
            }
            else
                need(!a.weapon || !Object.values(load).includes(a.weapon), 'WEAPON_ASSIGNED');
            s.equippedWeapon = a.weapon;
            break;
        }
        case 'RESEARCH': {
            const b = a.branch, l = s.research[b];
            need(l < 20 && s.buildings.CASTLE >= l + 1, 'RESEARCH_REQUIREMENTS');
            const q = researchQuote(l);
            job(s, id, 'RESEARCH', b, 1, q.cost, q.durationMs, now);
            break;
        }
        case 'COMMANDER_SKILL': {
            const b = a.branch;
            need(s.commander.points > 0 && s.commander.skills[b] < 20, 'SKILL_REQUIREMENTS');
            s.commander.points--;
            s.commander.skills[b]++;
            break;
        }
        case 'SPEEDUP': {
            const j = s.jobs.find(j => j.id === a.jobId);
            need(j, 'JOB_NOT_FOUND');
            need((0, strategy_2.supportsSpeedup)(j.kind), 'EXPEDITION_SPEEDUP_UNSUPPORTED');
            const item = a.item;
            need((0, strategy_2.speedupMatches)(j.kind, item), 'SPEEDUP_KIND_MISMATCH');
            use(s, item);
            j.endsAtMs = Math.max(now, j.endsAtMs - catalog_1.ITEMS[item]);
            advance(s, now);
            break;
        }
        case 'SHIELD': {
            need(!s.cityMarch && !s.rallyDuty && !s.supportDuty, 'MARCH_PARTY_BUSY');
            need(s.shieldUntilMs <= now, 'SHIELD_ACTIVE');
            need((0, world_1.activeExpeditions)(s).length === 0, 'ACTIVITY_ACTIVE');
            const item = a.item;
            use(s, item);
            s.shieldUntilMs = now + catalog_1.ITEMS[item];
            break;
        }
        case 'XP_BOOK':
            use(s, 'XP_BOOK');
            addXp(s, catalog_1.ITEMS.XP_BOOK);
            break;
        case 'CLAIM_MILESTONE': {
            const m = a.milestone, r = rewards_1.MILESTONES[m];
            const claimed = s.claimedMilestones ?? (s.claimedMilestones = []);
            need(!claimed.includes(m), 'ALREADY_CLAIMED');
            need(s.buildings.CASTLE >= r.castle, 'MILESTONE_LOCKED');
            grantGift(s, { resources: zero(), items: { [r.item]: r.count }, hero: r.hero, shards: r.shards });
            claimed.push(m);
            break;
        }
        case 'START_CARAVAN_PLAN': {
            const orders = a.orders;
            need(s.home, 'JOIN_WORLD_REQUIRED');
            need((0, world_1.activeExpeditions)(s).length + orders.length <= (0, world_1.caravanCapacity)(s), 'EXPEDITION_ACTIVE');
            // Validate every selected destination before reserving any work, then use the canonical single-caravan reducer.
            for (let i = 0; i < orders.length; i++) {
                const o = orders[i], child = (0, caravanPlan_1.caravanChildId)(id, i);
                need((0, world_1.visibleResource)(o.nodeId), 'WORLD_RESOURCE_RETIRED');
                need(!s.jobs.some(j => j.id === child) && !s.completionLog.some(j => j.id === child) && !(s.expeditionHistory ?? []).some(e => e.id === child), 'JOB_ALREADY_EXISTS');
            }
            for (let i = 0; i < orders.length; i++) {
                const o = orders[i];
                startCaravan(s, o.nodeId, o.mode, (0, caravanPlan_1.caravanChildId)(id, i), now);
            }
            break;
        }
        case 'EXPLORE':
        case 'EXPLORE_CARAVAN':
            startCaravan(s, a.nodeId, a.type === 'EXPLORE' ? 'SMALL' : a.mode, id, now);
            break;
    }
    if (a.type !== 'SPEEDUP' && a.type !== 'SPEEDUP_WORK_PLAN' && a.type !== 'START_DEVELOPMENT_PLAN' && a.type !== 'CLAIM_REWARD_PLAN')
        recordTreasury(s, balanceBefore, id, a.type, actionTarget(a), now);
    s.revision = state.revision + 1;
    return s;
}
function startUpgrade(s, b, id, now) { return applyAction(s, { type: 'UPGRADE_BUILDING', building: b }, id, now); }
// Preview uses the same reducer as execution; no persistence, grants or deductions.
function previewAction(state, raw, now, calendar, frontierContext, prizeContext) {
    const action = parseAction(raw), baseline = structuredClone(state);
    advance(baseline, now);
    const id = 'preview-only-no-persistence';
    const projected = applyAction(state, action, id, now, calendar, frontierContext, prizeContext);
    const balanceDelta = zero();
    for (const k of KEYS)
        balanceDelta[k] = projected.resources[k] - baseline.resources[k];
    const job = ['START_PERSONNEL_PLAN', 'START_MODERNIZATION', 'START_DEVELOPMENT_PLAN', 'START_CARAVAN_PLAN'].includes(action.type) ? undefined : projected.jobs.find(j => j.id === id);
    const itemDelta = Object.fromEntries(Object.keys(catalog_1.ITEMS).map(k => [k, projected.inventory[k] - baseline.inventory[k]]).filter(([, v]) => v !== 0));
    const heroShardDelta = Object.fromEntries(Object.keys(projected.heroes).map(k => [k, projected.heroes[k].shards - baseline.heroes[k].shards]).filter(([, v]) => v !== 0));
    const workPlan = action.type === 'SPEEDUP_WORK_PLAN' ? checkedSpeedPlan(baseline, action.orders, baseline.production.atMs) : null;
    const cancelled = action.type === 'CANCEL_WORK_PLAN' || action.type === 'CANCEL_JOB' ? baseline.jobs.filter(j => action.type === 'CANCEL_JOB' ? j.id === action.jobId : action.orders.some(r => r.jobId === j.id)).map(j => ({ id: j.id, kind: j.kind, target: j.target, amount: j.amount, refund: (0, workOrders_1.refundFor)(j), units: j.kind === 'PROMOTE' ? (0, modernization_1.promotionSources)(j) : j.kind === 'HEAL_GROUP' ? j.treatment : j.kind === 'HEAL' ? { [j.target]: j.amount } : null })) : null;
    return { revision: state.revision, balanceDelta, itemDelta, heroShardDelta, ...(action.type === 'CLAIM_REWARD_PLAN' ? { rewardPlan: (0, court_1.rewardClaimPlan)(baseline, action.claims, baseline.production.atMs) } : {}), ...(action.type === 'START_CARAVAN_PLAN' ? { caravanPlan: (0, caravanPlan_1.caravanPlanPreview)(projected, id, action.orders) } : {}), ...(workPlan ? { workPlan } : {}), ...(cancelled ? { cancelledWork: cancelled } : {}), ...(action.type === 'START_DEVELOPMENT_PLAN' ? { developmentPlan: { jobs: (0, cityDevelopment_1.developmentJobs)(projected, id, action.orders), campBefore: (0, strategy_2.camp)(baseline, now), campAfter: (0, strategy_2.camp)(projected, now), balanceAfter: projected.resources } } : {}), ...(action.type === 'SET_COMMAND_PLAN' ? { commandPlan: (0, commandPlanner_1.commandPlanPreview)(baseline, projected, action.slots, now, Number(action.reserve)) } : {}), ...(action.type === 'SET_CORPS_GROUP' ? { corpsGroup: Object.keys(action.plans).map(slot => (0, characterCommand_1.formationComparison)(baseline, projected, Number(slot), now)) } : {}), ...(action.type === 'SET_FORMATION_PLAN' ? { formationComparison: (0, characterCommand_1.formationComparison)(baseline, projected, Number(action.slot), now) } : {}), ...(['START_PERSONNEL_PLAN', 'START_MODERNIZATION'].includes(action.type) ? { personnelPlan: { jobs: (0, personnelPlan_1.personnelPlanJobs)(projected, id), campBefore: (0, strategy_2.camp)(baseline, now), campAfter: (0, strategy_2.camp)(projected, now) } } : {}), ...(action.type === 'START_MODERNIZATION' ? { modernizationPreview: (0, personnelPlan_1.personnelPlanJobs)(projected, id).filter(j => j.kind === 'PROMOTE' && j.promotionSources).map(j => ({ target: j.target, ...(0, modernization_1.groupTerms)(j.target.split(':')[0], Number(j.target.split(':')[1]), j.promotionSources) })) } : {}), ...(action.type === 'SET_HERO_LOADOUTS' ? { equipmentPreview: (0, characterCommand_1.equipmentPlanPreview)(baseline, projected, now) } : {}), ...(job?.kind === 'FRONTIER' ? { frontierMission: (0, frontier_1.frontier)(projected).active } : {}), expedition: job?.kind === 'EXPLORE' ? (0, world_1.activeExpeditions)(projected).find(e => e.id === id) ?? null : null, projected: (0, strategy_2.derived)(projected, now), job: job ? { kind: job.kind, target: job.target, startsAtMs: job.startsAtMs, endsAtMs: job.endsAtMs, cost: job.cost, ...(job.treatment ? { treatment: job.treatment } : {}) } : null };
}
function developmentChoices(s, now) {
    const rows = [];
    function offer(action, kind, target, terms, limit = 1, toLevel = null) {
        if ((0, strategy_2.jobQueueBusy)(s, kind, target) || limit < 1)
            return;
        const max = Math.floor(Math.min(limit, ...KEYS.map(k => terms.cost[k] > 0 ? s.resources[k] / terms.cost[k] : limit)));
        if (max < 1)
            return;
        rows.push({ group: (0, cityDevelopment_1.developmentGroup)(action), kind, target, action, cost: terms.cost,
            durationMs: Math.max(1000, Math.ceil(terms.durationMs * 100 / speed(s, kind, target, now) / 1000) * 1000), maxAmount: max, toLevel });
    }
    for (const b of Object.keys(catalog_1.BUILDINGS)) {
        const l = s.buildings[b];
        if (l < 30 && (b === 'CASTLE' || l < s.buildings.CASTLE)) {
            const req = (0, strategy_2.prerequisites)(b, l + 1);
            if (Object.entries(req.buildings).every(([k, n]) => s.buildings[k] >= n) && s.research.CONSTRUCTION >= req.research && s.inventory.DEVELOPMENT_MEDAL >= req.medals)
                offer({ type: 'UPGRADE_BUILDING', building: b }, 'BUILD', b, quote(b, l), 1, l + 1);
        }
        else if (l === 30) {
            const q = (0, realm_1.hazmQuote)(s, b);
            if (q?.ready)
                offer({ type: 'UPGRADE_HAZM', building: b }, 'HAZM', b, { cost: q.cost, durationMs: q.durationMs }, 1, (0, realm_1.hazmLevel)(s, b) + 1);
        }
    }
    const walls = (0, combatDoctrine_1.fortificationQuote)(s);
    if (walls.eligible)
        offer({ type: 'UPGRADE_FORTIFICATION' }, 'FORTIFICATION', 'WALLS', { cost: walls.resources, durationMs: walls.durationMs }, 1, walls.next);
    const repair = (0, combatDoctrine_1.repairQuote)(s);
    if (repair.eligible)
        offer({ type: 'REPAIR_FORTIFICATION' }, 'FORTIFICATION_REPAIR', 'WALLS', { cost: repair.resources, durationMs: repair.durationMs });
    for (const b of catalog_1.RESEARCH) {
        const l = s.research[b];
        if (l < 20 && s.buildings.CASTLE >= l + 1)
            offer({ type: 'RESEARCH', branch: b }, 'RESEARCH', b, researchQuote(l), 1, l + 1);
    }
    for (const key of Object.keys(academy_1.ACADEMY)) {
        const q = (0, academy_1.studyQuote)(s, key);
        if (q && s.buildings.CASTLE >= q.castle && s.research[q.branch] >= q.basicLevel)
            offer({ type: 'STUDY_ACADEMY', study: key }, 'ACADEMY', key, { cost: q.resources, durationMs: q.durationMs }, 1, (0, academy_1.studyLevel)(s, key) + 1);
    }
    for (const key of Object.keys(heritage_1.HERITAGE)) {
        const q = (0, heritage_1.heritageQuote)(s, key);
        if (q && (0, realm_1.realmLevelForState)(s) >= q.requiredRealm && s.buildings.CASTLE >= q.castle && s.research[q.branch] >= q.basicLevel && (!q.requires || (0, heritage_1.heritageLevel)(s, q.requires) >= q.requiresLevel))
            offer({ type: 'BUILD_HERITAGE', project: key }, 'HERITAGE', key, { cost: q.resources, durationMs: q.durationMs }, 1, (0, heritage_1.heritageLevel)(s, key) + 1);
    }
    for (let region = 0; region < 16; region++) {
        const q = (0, logistics_1.stationQuote)(s, region);
        if (q?.eligible)
            offer({ type: 'UPGRADE_LOGISTICS_STATION', region }, 'LOGISTICS', String(region), q, 1, q.level);
    }
    const free = (0, strategy_2.camp)(s, now).free;
    for (const t of personnelPlan_1.PLAN_TROOPS) {
        const tier = (0, personnelPlan_1.personnelTarget)(s, t);
        offer({ type: 'TRAIN', troop: t, tier, amount: 1 }, 'TRAIN', t + ':' + tier, (0, strategy_2.troopWorkTerms)(t, tier, 1, false), Math.min(free, (0, strategy_2.troopBatchLimit)(s, t, 'TRAIN')));
        for (let from = 1; from < tier; from++)
            offer({ type: 'PROMOTE', troop: t, tier: from, toTier: tier, amount: 1 }, 'PROMOTE', t + ':' + tier, (0, realm_1.promotionTerms)(t, from, tier, 1), Math.min(s.troops[t + ':' + from]?.available ?? 0, (0, strategy_2.troopBatchLimit)(s, t, 'PROMOTE')));
    }
    for (const [key, stack] of Object.entries(s.troops)) {
        if (stack.wounded <= 0)
            continue;
        const [t, tier] = key.split(':');
        offer({ type: 'HEAL', troop: t, tier: Number(tier), amount: 1 }, 'HEAL', key, (0, strategy_2.troopWorkTerms)(t, Number(tier), 1, true), Math.min(stack.wounded, (0, strategy_2.troopBatchLimit)(s, t, 'HEAL')));
    }
    // Full mixed treatment uses the same priority allocator as the hospital.
    const waiting = Object.values(s.troops).reduce((n, v) => n + v.wounded, 0), limit = Math.min(waiting, (0, hospital_1.hospitalCapacity)(s), (0, strategy_2.troopBatchLimit)(s, 'INFANTRY', 'HEAL'));
    if (limit > 0 && !(0, strategy_2.jobQueueBusy)(s, 'HEAL_GROUP', 'HOSPITAL'))
        for (const priority of ['FAST', 'ELITE']) {
            let q = (0, hospital_1.treatmentQuote)(s, priority, limit, now);
            if (q.max > 0 && q.max !== limit)
                q = (0, hospital_1.treatmentQuote)(s, priority, q.max, now);
            if (q.eligible)
                rows.push({ group: 'HOSPITAL', kind: 'HEAL_GROUP', target: 'HOSPITAL', action: { type: 'HEAL_GROUP', priority, amount: q.requested }, cost: q.cost, durationMs: q.effectiveMs, maxAmount: q.requested, toLevel: null });
        }
    for (const [id, h] of Object.entries(s.heroes)) {
        const n = Number(id);
        if (h.unlocked && h.level < 100 && h.level < (0, characterProgress_1.heroLevelCap)(s, n)) {
            const q = (0, strategy_2.heroUpgradeCost)(n, h.level);
            offer({ type: 'UPGRADE_HERO', hero: n }, 'HERO', id, { cost: cost(0, 0, q.gold), durationMs: q.durationMs }, 1, h.level + 1);
        }
    }
    for (const [id, w] of Object.entries(s.weapons)) {
        const n = Number(id);
        if (w.owned && w.level < 100 && w.level < (0, characterProgress_1.gearLevelCap)(s)) {
            const q = (0, strategy_2.weaponUpgradeCost)(n, w.level);
            offer({ type: 'UPGRADE_WEAPON', weapon: n }, 'WEAPON', id, { cost: cost(0, q.iron, q.gold), durationMs: q.durationMs }, 1, w.level + 1);
        }
    }
    return { groups: cityDevelopment_1.DEVELOPMENT_GROUPS.map(group => ({ group, choices: rows.filter(r => r.group === group) })), maxOrders: cityDevelopment_1.DEVELOPMENT_GROUPS.length };
}
/** Read-only council projections. All settlement is performed on disposable copies.
 * No automatic collection, spending, grants or changes to player state. */
function administrationView(state, now) {
    const base = structuredClone(state);
    advance(base, now);
    const time = base.production.atMs;
    const m = (0, strategy_2.modifiers)(base, time).totals;
    const production = KEYS.map((resource, i) => {
        const building = ['FARM_1', 'MINE_1', 'GOLD_1'][i], level = base.buildings[building];
        const bonus = m[['WHEAT', 'IRON', 'GOLD'][i]], rate = (i === 2 ? 150 : 300) * level * (100 + bonus);
        const capacity = (0, heritage_1.storageCapacity)(base, level, building), pending = base.production.pending[resource];
        const fullInMs = Math.max(0, Math.ceil(((capacity - pending) * 360000000 - base.production.remainder[resource]) / rate));
        return { resource, building, level, balance: base.resources[resource], pending, capacity, bonus, perHour: rate / 100, fullInMs };
    });
    const forecasts = [1, 6, 24].map(hours => { const future = structuredClone(base); advance(future, time + hours * 3600000); return { hours, atMs: future.production.atMs, balance: future.resources, pending: future.production.pending, completed: base.jobs.filter(j => j.endsAtMs <= future.production.atMs).length }; });
    const buildingJob = base.jobs.find(j => j.kind === 'BUILD' || j.kind === 'HAZM' || j.kind === 'FORTIFICATION' || j.kind === 'FORTIFICATION_REPAIR');
    const buildings = Object.keys(catalog_1.BUILDINGS).map(building => {
        const level = base.buildings[building], running = buildingJob?.target === building ? buildingJob : null;
        if (level >= 30)
            return { building, level, nextLevel: null, running, ready: false, blockers: ['LEVEL_LIMIT'] };
        const q = quote(building, level), req = (0, strategy_2.prerequisites)(building, level + 1), blockers = [];
        for (const [key, required] of Object.entries(req.buildings))
            if (base.buildings[key] < required)
                blockers.push('BUILDING_REQUIREMENT:' + key + ':' + required);
        if (base.research.CONSTRUCTION < req.research)
            blockers.push('RESEARCH_REQUIREMENTS');
        if (base.inventory.DEVELOPMENT_MEDAL < req.medals)
            blockers.push('MEDAL_REQUIRED');
        if (buildingJob)
            blockers.push('QUEUE_BUSY');
        const deficit = zero(), afterCollection = zero();
        for (const k of KEYS) {
            deficit[k] = Math.max(0, q.cost[k] - base.resources[k]);
            afterCollection[k] = Math.max(0, deficit[k] - base.production.pending[k]);
        }
        if (KEYS.some(k => deficit[k] > 0))
            blockers.push('INSUFFICIENT_RESOURCES');
        const durationMs = Math.max(1000, Math.ceil(q.durationMs * 100 / speed(base, 'BUILD', building, time) / 1000) * 1000);
        const requirementsStatus = Object.entries(req.buildings).map(([key, required]) => ({ building: key, required, current: base.buildings[key], met: base.buildings[key] >= required }));
        const unlocks = Object.keys(catalog_1.BUILDINGS).filter(key => key !== building && base.buildings[key] < 30).flatMap(key => {
            const needed = (0, strategy_2.prerequisites)(key, base.buildings[key] + 1).buildings[building];
            return needed === level + 1 ? [{ building: key, nextLevel: base.buildings[key] + 1 }] : [];
        });
        // Compare only the immediate level's permanent building effects, without spending or changing saved state.
        const effects = [{ key: 'POWER', current: level * level * 50, next: (level + 1) * (level + 1) * 50 }];
        const prod = production.find(p => p.building === building);
        if (prod) {
            effects.push({ key: 'PRODUCTION', current: prod.perHour, next: prod.perHour * (level + 1) / level }, { key: 'STORAGE', current: prod.capacity, next: (0, heritage_1.storageCapacity)(base, level + 1, building) });
        }
        if (building === 'ROYAL_CAMP') {
            const future = { ...base, buildings: { ...base.buildings, ROYAL_CAMP: level + 1 } };
            effects.push({ key: 'CAMP', current: (0, strategy_2.camp)(base, time).capacity, next: (0, strategy_2.camp)(future, time).capacity });
        }
        if (building === 'HOSPITAL')
            effects.push({ key: 'HEAL_BATCH', current: level * 500, next: (level + 1) * 500 });
        if (['BARRACKS_1', 'BARRACKS_2', 'ARCHERY_RANGE'].includes(building)) {
            const t = building === 'BARRACKS_1' ? 'INFANTRY' : building === 'BARRACKS_2' ? 'CAVALRY' : 'ARCHER';
            const future = { ...base, buildings: { ...base.buildings, [building]: level + 1 } };
            effects.push({ key: 'TROOP_TIER', current: Array.from({ length: 10 }, (_, i) => i + 1).filter(i => (0, realm_1.troopTierView)(base, t, i).unlocked).length, next: Array.from({ length: 10 }, (_, i) => i + 1).filter(i => (0, realm_1.troopTierView)(future, t, i).unlocked).length });
        }
        if (building === 'CASTLE')
            effects.push({ key: 'BUILDING_CAP', current: level, next: level + 1 });
        return { building, level, nextLevel: level + 1, cost: q.cost, requirements: req, requirementsStatus, unlocks, effects, deficit, afterCollection, durationMs, running, ready: blockers.length === 0, blockers };
    });
    const development = developmentChoices(base, time), roadmap = (0, cityDevelopment_1.castleRoadmap)(base, researchQuote);
    const available = development.groups.flatMap(g => g.choices).map(r => JSON.stringify(r.action));
    const roadmapSteps = roadmap.steps.map(step => ({ ...step, readyNow: step.status === 'REQUIRED' && step.from === (step.kind === 'BUILD' ? base.buildings[step.target] : base.research.CONSTRUCTION) && available.includes(JSON.stringify(step.action)) }));
    return { asOfMs: time, production, forecasts, buildings, castleRoadmap: { ...roadmap, steps: roadmapSteps }, development, activeJobs: base.jobs.length, constructionEndsAtMs: buildingJob?.endsAtMs ?? 0 };
}

},
"./protocol":function(module,exports,require){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.strategyCatalog = strategyCatalog;
const court_1 = require("./court");
const caravanPlan_1 = require("./caravanPlan");
const cityDevelopment_1 = require("./cityDevelopment");
const warLoot_1 = require("./warLoot");
const hospital_1 = require("./hospital");
const matchup_1 = require("./matchup");
const garrison_1 = require("./garrison");
const combatDoctrine_1 = require("./combatDoctrine");
const reinforcements_1 = require("./reinforcements");
const marchBoosts_1 = require("./marchBoosts");
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const diplomacy_1 = require("./diplomacy");
const landContests_1 = require("./landContests");
const seatFunds_1 = require("./seatFunds");
const regionalSeats_1 = require("./regionalSeats");
const worldLand_1 = require("./worldLand");
const wildlifeMap_1 = require("./wildlifeMap");
const kingdoms_1 = require("./kingdoms");
const exchange_1 = require("./exchange");
const palaceCampaign_1 = require("./palaceCampaign");
const allianceCharters_1 = require("./allianceCharters");
const occasions_1 = require("./occasions");
const frontier_1 = require("./frontier");
const logistics_1 = require("./logistics");
const provinces_1 = require("./provinces");
const daily_1 = require("./daily");
const trials_1 = require("./trials");
const season_1 = require("./season");
const commerce_1 = require("./commerce");
const strategy_1 = require("./strategy");
const world_1 = require("./world");
const rewards_1 = require("./rewards");
const catalog_1 = require("./catalog");
const realm_1 = require("./realm");
/** Versioned, identical catalog for offline preview and emulator transport. */
function strategyCatalog() { return { rewardPlan: { action: 'CLAIM_REWARD_PLAN', maxClaims: court_1.REWARD_CLAIM_LIMIT, atomic: true }, caravanPlan: { action: 'START_CARAVAN_PLAN', maxOrders: caravanPlan_1.CARAVAN_PLAN_LIMIT, sitesPerResource: caravanPlan_1.CARAVAN_SITE_PER_RESOURCE, atomic: true }, cityDevelopment: { groups: cityDevelopment_1.DEVELOPMENT_GROUPS, maxOrders: cityDevelopment_1.DEVELOPMENT_GROUPS.length, atomic: true, action: "START_DEVELOPMENT_PLAN" }, warLoot: warLoot_1.WAR_LOOT_RULES, hospital: { priorities: hospital_1.HOSPITAL_PRIORITIES, overflowPreserved: true }, matchup: matchup_1.MATCHUP_RULES, standingGarrison: { sharedOnly: true, actions: garrison_1.GARRISON_ACTIONS }, combatDoctrine: { doctrines: (0, combatDoctrine_1.doctrineCatalog)(), fortification: combatDoctrine_1.FORTIFICATION_RULES }, reinforcements: { sharedOnly: true, ...reinforcements_1.SUPPORT_RULES }, marchBoost: { sharedOnly: true, ...marchBoosts_1.MARCH_BOOST_RULES }, rally: { sharedOnly: true, ...rallies_1.RALLY_RULES }, cityMarch: { sharedOnly: true, ...cityMarch_1.MARCH_RULES }, diplomacy: { sharedOnly: true, kinds: diplomacy_1.PACT_KINDS, ...diplomacy_1.DIPLOMACY_RULES }, landContests: { sharedOnly: true, ...landContests_1.CONTEST_RULES }, regionalSeats: { sharedOnly: true, ...regionalSeats_1.SEAT_RULES, fund: seatFunds_1.FUND_RULES }, territory: { sharedOnly: true, flagTiers: worldLand_1.FLAG_TIERS, claimCost: worldLand_1.CLAIM_COST, developmentTiers: worldLand_1.LAND_DEVELOP_TIERS }, wildlife: { sharedOnly: true, automaticAction: 'START_WILD_ROUND_TRIP', legacyAutomaticAction: 'START_WILD_AUTO', legacyLaunchDemoOnly: true, roundTripAction: 'START_WILD_ROUND_TRIP', recallBeforeWorkEnd: true, settleAtReturn: true, boostAction: 'BOOST_WILD_MARCH', boostLegs: ['OUTBOUND', 'RETURN'], automaticSettlement: true, legacyManualSupported: true, levels: wildlifeMap_1.WILD_LEVELS, dailyLimit: wildlifeMap_1.WILD_LIMIT, range: wildlifeMap_1.WILD_RANGE }, kingdoms: (0, kingdoms_1.kingdomCatalog)(), ruleset: catalog_1.RULESET, regionalExchange: { sharedOnly: true, boardLimit: exchange_1.EXCHANGE_BOARD_LIMIT, ttlMs: exchange_1.EXCHANGE_TTL, lots: exchange_1.EXCHANGE_LOTS.map((l, i) => ({ ...l, tier: i + 1, fee: (0, exchange_1.exchangeFee)(l.amount) })) }, palaceCampaign: { basis: palaceCampaign_1.CAMPAIGN_BASIS, minimumTeamContributors: 2, maximumCounted: 5, frontierPoints: palaceCampaign_1.PALACE_FRONTIER_POINTS, logisticsPoints: palaceCampaign_1.PALACE_LOGISTICS_POINTS, trialPoints: palaceCampaign_1.PALACE_TRIAL_POINTS, prizes: palaceCampaign_1.PALACE_PRIZES, sharedOnly: true }, frontier: { stages: frontier_1.FRONTIER_STAGES, communityTargets: frontier_1.FRONTIER_TARGETS }, logistics: { regions: logistics_1.REGION_COUNT, levels: logistics_1.STATION_LEVELS, ranges: [0, 1, 2, 3, 4].map(logistics_1.routeRange) }, allianceCharters: { templates: allianceCharters_1.ALLIANCE_CHARTERS, weekMs: allianceCharters_1.CHARTER_WEEK_MS, maxParticipants: allianceCharters_1.CHARTER_ROUND_LIMIT }, royalOccasions: { templates: occasions_1.OCCASIONS, communityTargets: occasions_1.COMMUNITY_TARGETS }, provinces: { directory: (0, provinces_1.provinceDirectory)(), works: provinces_1.PROVINCE_WORKS }, bannerTrials: trials_1.TRIALS, dailyTasks: daily_1.DAILY, seasonal: { requiredRealm: season_1.SEASON_REALM_LEVEL, weekMs: season_1.SEASON_WEEK_MS, routes: season_1.SEASON_ROUTES }, buildings: catalog_1.BUILDINGS, troops: catalog_1.TROOPS, heroShards: catalog_1.HERO_SHARDS, heroRarities: catalog_1.HERO_RARITIES, heroCostMultipliers: catalog_1.HERO_COST_MULT, heroTimeMultipliers: catalog_1.HERO_TIME_MULT, weaponCostMultipliers: catalog_1.WEAPON_COST_MULT, weaponTimeMultipliers: catalog_1.WEAPON_TIME_MULT, skins: catalog_1.SKINS, items: catalog_1.ITEMS, goldShop: catalog_1.GOLD_SHOP, commerce: commerce_1.COMMERCE, research: catalog_1.RESEARCH, milestones: rewards_1.MILESTONES, strategy: { castleTimes: strategy_1.CASTLE_TIME_ANCHORS, troopBuildings: strategy_1.TROOP_BUILDING, troopBaseStats: strategy_1.TROOP_BASE_STATS, heroSpecialties: strategy_1.HERO_SPECIALTIES, vipThresholds: strategy_1.VIP_THRESHOLDS, buildingRequirements: Object.fromEntries(Object.keys(catalog_1.BUILDINGS).map(b => [b, Array.from({ length: 29 }, (_, i) => (0, strategy_1.prerequisites)(b, i + 2))])), troopTiers: Object.fromEntries(Object.keys(catalog_1.TROOPS).map(t => [t, Array.from({ length: 10 }, (_, i) => (0, strategy_1.troopStats)(t, i + 1))])) }, world: { realm: world_1.REALM, size: world_1.WORLD_SIZE, chunkSize: world_1.CHUNK_SIZE, caravans: world_1.CARAVANS }, realmProgress: { maxLevel: realm_1.REALM_MAX, gates: realm_1.REALM_GATES, thresholds: Array.from({ length: realm_1.REALM_MAX }, (_, i) => (0, realm_1.realmThreshold)(i + 1)), troopNormalLevels: realm_1.TROOP_NORMAL_LEVELS, maxHazm: realm_1.HAZM_MAX } }; }

}}, cache={};
function req(k){if(cache[k])return cache[k].exports;if(!mods[k])throw Error('MODULE_NOT_ALLOWED');const m={exports:{}};cache[k]=m;mods[k](m,m.exports,req);return m.exports;}
const e=req('./engine'), s=req('./strategy'), c=req('./catalog'), w=req('./world'), p=req('./practice');
g.bttOffline=function(raw){try{const q=JSON.parse(raw), now=q.now; if(!Number.isSafeInteger(now)||now<0)throw Error('INVALID_TIME');
if(q.method==='catalog')return {ok:true,result:req('./protocol').strategyCatalog()};
let state=q.state===null?e.initialState(now):e.migrate(q.state,now);delete state.sharedRealmPoints;if(!state.home)state={...state,home:{realm:w.REALM,x:500,y:500}};const t=Math.max(now,state.production.atMs);
if((q.method==='preview'||q.method==='execute')&&['EXPLORE','EXPLORE_CARAVAN'].includes(q.action?.type)&&!w.visibleResource(q.action.nodeId))throw Error('WORLD_RESOURCE_RETIRED');
if(q.method==='preview'){if(p.isPractice(q.action)){const base=e.settle(state,t), next=p.practice(base,q.action);const balanceDelta=Object.fromEntries(['wheat','iron','gold'].map(k=>[k,next.resources[k]-base.resources[k]]));const itemDelta=Object.fromEntries(Object.keys(next.inventory).map(k=>[k,next.inventory[k]-base.inventory[k]]).filter(([,v])=>v!==0));return {ok:true,result:{balanceDelta,itemDelta,projected:s.derived(next,t),job:null}};}return {ok:true,result:e.previewAction(state,q.action,t)};}
if(q.method==='execute'){if(state.revision!==q.revision)throw Error('REVISION_CONFLICT');state=p.isPractice(q.action)?p.practice(e.settle(state,t),q.action,q.id,t):e.applyAction(state,q.action,q.id,t);}
else if(q.method==='sync')state=e.settle(state,t);else throw Error('INVALID_METHOD');
const command=req('./corpsCommand').corpsCommandView(state,t);
return {ok:true,result:{state,serverTimeMs:t,derived:{...s.derived(state,t),military:{command,defense:req('./defenseReadiness').defenseReadiness(state,t)},cityOperations:req('./cityOperations').cityOperations(state,t,command),hospital:req('./hospital').hospitalView(state,t),administration:e.administrationView(state,t),practiceGuild:p.guildView(state),localNodes:(()=>{const list=[],radius=Math.ceil(req('./logistics').routeRange(req('./logistics').homeLevel(state))/32);for(let y=Math.max(0,Math.floor(state.home.y/32)-radius);y<=Math.min(31,Math.floor(state.home.y/32)+radius);y++)for(let x=Math.max(0,Math.floor(state.home.x/32)-radius);x<=Math.min(31,Math.floor(state.home.x/32)+radius);x++)for(const n of w.visibleNodes(x,y)){const q=w.playerResourceSite(state,n);if(q.roundTripMs!==null)list.push(q);}return list.sort((a,b)=>a.roundTripMs-b.roundTripMs);})()}}};
}catch(err){return {ok:false,error:String(err.reason||err.message||err)};}};
})(typeof globalThis==='undefined'?window:globalThis);