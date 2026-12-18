import {MARCH_BOOST_RULES} from './marchBoosts';
import {RALLY_RULES} from './rallies';
import {MARCH_RULES} from './cityMarch';
import {DIPLOMACY_RULES,PACT_KINDS} from './diplomacy';
import {CONTEST_RULES} from './landContests';
import {FUND_RULES} from './seatFunds';
import {SEAT_RULES} from './regionalSeats';
import {FLAG_TIERS,CLAIM_COST,LAND_DEVELOP_TIERS} from './worldLand';
import {WILD_LEVELS,WILD_LIMIT,WILD_RANGE} from './wildlifeMap';
import {kingdomCatalog} from './kingdoms';
import {EXCHANGE_LOTS,EXCHANGE_TTL,EXCHANGE_BOARD_LIMIT,exchangeFee} from './exchange';
import {CAMPAIGN_BASIS,PALACE_PRIZES,PALACE_FRONTIER_POINTS,PALACE_LOGISTICS_POINTS,PALACE_TRIAL_POINTS} from './palaceCampaign';
import {ALLIANCE_CHARTERS,CHARTER_WEEK_MS,CHARTER_ROUND_LIMIT} from './allianceCharters';
import {OCCASIONS,COMMUNITY_TARGETS} from './occasions';
import {FRONTIER_STAGES,FRONTIER_TARGETS} from './frontier';
import {STATION_LEVELS,REGION_COUNT,routeRange} from './logistics';
import {PROVINCE_WORKS,provinceDirectory} from './provinces';
import {DAILY} from './daily';
import {TRIALS} from './trials';
import {SEASON_ROUTES,SEASON_REALM_LEVEL,SEASON_WEEK_MS} from './season';
import {COMMERCE} from './commerce';
import {CASTLE_TIME_ANCHORS,TROOP_BUILDING,TROOP_BASE_STATS,HERO_SPECIALTIES,VIP_THRESHOLDS,prerequisites,troopStats} from './strategy';
import {REALM,WORLD_SIZE,CHUNK_SIZE,CARAVANS} from './world';
import {MILESTONES} from './rewards';
import {BUILDINGS,TROOPS,HERO_SHARDS,SKINS,ITEMS,RESEARCH,RULESET,HERO_RARITIES,HERO_COST_MULT,HERO_TIME_MULT,WEAPON_COST_MULT,WEAPON_TIME_MULT,GOLD_SHOP} from './catalog';
import {REALM_MAX,REALM_GATES,realmThreshold,TROOP_NORMAL_LEVELS,HAZM_MAX} from './realm';
/** Versioned, identical catalog for offline preview and emulator transport. */
export function strategyCatalog(){return {marchBoost:{sharedOnly:true,...MARCH_BOOST_RULES},rally:{sharedOnly:true,...RALLY_RULES},cityMarch:{sharedOnly:true,...MARCH_RULES},diplomacy:{sharedOnly:true,kinds:PACT_KINDS,...DIPLOMACY_RULES},landContests:{sharedOnly:true,...CONTEST_RULES},regionalSeats:{sharedOnly:true,...SEAT_RULES,fund:FUND_RULES},territory:{sharedOnly:true,flagTiers:FLAG_TIERS,claimCost:CLAIM_COST,developmentTiers:LAND_DEVELOP_TIERS},wildlife:{sharedOnly:true,levels:WILD_LEVELS,dailyLimit:WILD_LIMIT,range:WILD_RANGE},kingdoms:kingdomCatalog(),ruleset:RULESET,regionalExchange:{sharedOnly:true,boardLimit:EXCHANGE_BOARD_LIMIT,ttlMs:EXCHANGE_TTL,lots:EXCHANGE_LOTS.map((l,i)=>({...l,tier:i+1,fee:exchangeFee(l.amount)}))},palaceCampaign:{basis:CAMPAIGN_BASIS,minimumTeamContributors:2,maximumCounted:5,frontierPoints:PALACE_FRONTIER_POINTS,logisticsPoints:PALACE_LOGISTICS_POINTS,trialPoints:PALACE_TRIAL_POINTS,prizes:PALACE_PRIZES,sharedOnly:true},frontier:{stages:FRONTIER_STAGES,communityTargets:FRONTIER_TARGETS},logistics:{regions:REGION_COUNT,levels:STATION_LEVELS,ranges:[0,1,2,3,4].map(routeRange)},allianceCharters:{templates:ALLIANCE_CHARTERS,weekMs:CHARTER_WEEK_MS,maxParticipants:CHARTER_ROUND_LIMIT},royalOccasions:{templates:OCCASIONS,communityTargets:COMMUNITY_TARGETS},provinces:{directory:provinceDirectory(),works:PROVINCE_WORKS},bannerTrials:TRIALS,dailyTasks:DAILY,seasonal:{requiredRealm:SEASON_REALM_LEVEL,weekMs:SEASON_WEEK_MS,routes:SEASON_ROUTES},buildings:BUILDINGS,troops:TROOPS,heroShards:HERO_SHARDS,heroRarities:HERO_RARITIES,heroCostMultipliers:HERO_COST_MULT,heroTimeMultipliers:HERO_TIME_MULT,weaponCostMultipliers:WEAPON_COST_MULT,weaponTimeMultipliers:WEAPON_TIME_MULT,skins:SKINS,items:ITEMS,goldShop:GOLD_SHOP,commerce:COMMERCE,research:RESEARCH,milestones:MILESTONES,strategy:{castleTimes:CASTLE_TIME_ANCHORS,troopBuildings:TROOP_BUILDING,troopBaseStats:TROOP_BASE_STATS,heroSpecialties:HERO_SPECIALTIES,vipThresholds:VIP_THRESHOLDS,buildingRequirements:Object.fromEntries(Object.keys(BUILDINGS).map(b=>[b,Array.from({length:29},(_,i)=>prerequisites(b as keyof typeof BUILDINGS,i+2))])),troopTiers:Object.fromEntries(Object.keys(TROOPS).map(t=>[t,Array.from({length:10},(_,i)=>troopStats(t as keyof typeof TROOPS,i+1))]))},world:{realm:REALM,size:WORLD_SIZE,chunkSize:CHUNK_SIZE,caravans:CARAVANS},realmProgress:{maxLevel:REALM_MAX,gates:REALM_GATES,thresholds:Array.from({length:REALM_MAX},(_,i)=>realmThreshold(i+1)),troopNormalLevels:TROOP_NORMAL_LEVELS,maxHazm:HAZM_MAX}};}
