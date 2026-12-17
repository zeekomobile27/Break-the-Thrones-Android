// Static check only; prevents methods silently falling outside the Android transport allowlist.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../..'),code=fs.readFileSync(path.join(root,'app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt'),'utf8');
const match=code.match(/check\(name in setOf\(([^\n]+)\)\)/);assert(match);
const allowed=new Set([...match[1].matchAll(/"([A-Za-z]+)"/g)].map(x=>x[1]));
const used=new Set([...code.matchAll(/(?:call|enqueue)\("([A-Za-z]+)"/g)].map(x=>x[1]));
for(const name of used)assert(allowed.has(name),'Android callable missing from allowlist: '+name);
const source=fs.readFileSync(path.join(__dirname,'../src/index.ts'),'utf8');for(const name of allowed)assert(source.includes('export const '+name+'='),'Unknown backend callable: '+name);
console.log('PASS Android transport callable coverage: '+used.size+' methods, including frontier and palace archive');
