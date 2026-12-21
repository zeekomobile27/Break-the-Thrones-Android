const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
for(const [source,start,end] of [
 ['app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt','private fun showWorkDesk','private fun showOperationDetail'],
 ['app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt','private fun workDesk','private fun operationBoard']
]){
 const ui=read(source),desk=ui.slice(ui.indexOf(start),ui.indexOf(end));
 for(const token of ['workOrders','SPEEDUP_WORK_PLAN','CANCEL_WORK_PLAN','setMultiChoiceItems','horizons','history','refundable','quote('])assert(desk.includes(token),source+':'+token);
 assert(!desk.includes('.execute('),source);assert(ui.includes('workPlan')&&ui.includes('cancelledWork')&&ui.includes('wastedMs'),source);
}
for(const p of ['app/src/debug/assets/btt/council.js','app/src/main/assets/btt/strategy.js'])assert(read(p).includes('SPEEDUP_WORK_PLAN')&&read(p).includes('CANCEL_WORK_PLAN'),p);
assert(JSON.parse(read('backend/functions/package.json')).scripts['check:personnel-plan'].includes('check-work-orders99.cjs'));
console.log('PASS 99 Android source contracts: both work desks, explicit preview, selected cancellation, receipt and forecast display; bundles present (not Android compilation)');
