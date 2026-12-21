const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'../../..');
const ui=fs.readFileSync(path.join(root,'app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt'),'utf8');
for(const key of ['mobilityClearance(k)','mobilityReceipt','"suggestions"','"transferReceipt"','"relocateReceipt"','"effects"','"archived"','"availableTroops"','"woundedTroops"','workSection=5;operationSection=0','workSection=3;armySection=8','castle level 6','KingdomMobilityPolicy.sameQuote','g.execute(JSONObject(quotedAction))'])assert(ui.includes(key),key);
const rules=fs.readFileSync(path.join(root,'backend/firestore.rules'),'utf8');assert(rules.includes('allow read, write: if false'));
assert(fs.readFileSync(path.join(root,'.github/workflows/android-offline-preview.yml'),'utf8').includes('*KingdomMobilityPolicyTest'));
console.log('PASS 104 Android source contracts: clearance, candidate map navigation, exact quote revision, receipts and castle expiry warning; private documents default-denied');
