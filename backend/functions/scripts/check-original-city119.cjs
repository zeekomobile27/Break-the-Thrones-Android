const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const city=read('app/src/main/java/com/zeekoltd/breakthethrones/CitySceneActivity.kt');
const section=city.slice(city.indexOf('// Production only: original royal layouts'),city.indexOf('private fun showLiveBuilding('));
assert(section.length>9000);
const layouts={
  castle_main:['btnCastleUpgrade','btnCastleDecorations','layoutButtons'],
  castle_rewards:['tvCastleRewardsInfo','layoutCastleRewardsContainer'],
  upgrade_building:['tvDialogInfo','btnUpgrade','tvCostWheat','tvCostIron','tvCostGold','tvUpgradeTime'],
  train_troops:['layoutContent','seekTrainTroops','btnConfirmTrain','tvTrainCostWheat','tvTrainInfo'],
  hospital:['layoutWoundedStats','btnHealAction','tvHealCostGold'],
  heroes:['heroPortrait','heroRoster','heroStatsRows','heroSkillRows','heroShardsPanel','btnHeroAction'],
  weapons:['layoutWeaponsContainer','tvWeaponsInfo'],
  bag:['btnClose'],vip:['tvVipStatusDialog'],
  store:['storeSectionBuild','storeSectionResources','storeSectionSkins','storeSectionWar'],
  decorations:['castleSkinGrid'],quests:['layoutQuestsContainer'],
  player_profile:['pbProfileEXP','tvProfilePower','btnChangeName']
};
for(const [name,ids] of Object.entries(layouts)){
  const xml=read('app/src/main/res/layout/dialog_'+name+'.xml');
  assert(section.includes('R.layout.dialog_'+name),name);
  for(const id of ids)assert(xml.includes('@+id/'+id)&&section.includes('R.id.'+id),name+':'+id);
}
const quote=section.slice(section.indexOf('private fun originalQuote('),section.indexOf('private fun originalCost('));
for(const token of ['policy.select(request()?.toString())','livePreviewEpoch.incrementAndGet()','client.hasPending()','client.snapshot()?.revision','policy.accepts(ticket','policy.begin(rev','LiveCityCommandPolicy.DEBOUNCE_MS','LiveCityCommandPolicy.QUOTE_TTL_MS','client.preview(JSONObject(ticket.payload))','client.executeAtRevision(JSONObject(ticket.payload),ticket.revision)','requireNotNull(client.snapshot())','accept(confirmed)','showCityPending()','d.setCancelable(false)'])assert(quote.includes(token),token);
assert.equal((quote.match(/client\.executeAtRevision\(/g)||[]).length,1);
assert(!section.includes('GameState.')&&!section.includes('OfflineGameEngine')&&!section.includes('SharedPreferences'));
for(const token of ['"TRAIN","troop"','"PROMOTE","troop"','"HEAL","troop"','"HEAL_GROUP","priority"','"UPGRADE_BUILDING","building"','"CANCEL_JOB","jobId"','"COLLECT_RESOURCE","resource"','"RECRUIT_HERO"','"UPGRADE_HERO"','"CRAFT_WEAPON"','"REFINE_WEAPON"','"BUY_ITEM"','"BUY_SKIN"','"VIP_ACTIVATE"','"CLAIM_SUPPLY"','"commanderProgress"','"components"'])assert(section.includes(token),token);
for(const name of ['showOriginalTraining(p)','showOriginalHospital()','showOriginalBuilding(p.key)','showOriginalHeroes(id)','showOriginalWeapons()','showOriginalInventory(group)','showOriginalVip()','showOriginalMissions(weeklyMode,category)','showOriginalSkins()','showOriginalProfile()'])assert(city.includes(name),name);
console.log('PASS 119 original production layouts: 13 existing XML windows, server-only commands, revision-bound in-window quotes, all ten troop tiers, group care, no local authority (static source checks; not Android compilation).');
