const fs=require('node:fs'),path=require('node:path');
const names=['catalog','world','rewards','strategy','engine'];
const modules=names.map(n=>`${JSON.stringify('./'+n)}:function(module,exports,require){\n${fs.readFileSync(path.join(__dirname,'../lib',n+'.js'),'utf8')}\n}`).join(',\n');
const code=`(function(g){'use strict';
if(!g.structuredClone)g.structuredClone=x=>JSON.parse(JSON.stringify(x));
if(!Object.fromEntries)Object.fromEntries=xs=>{const o={};for(const [k,v] of xs)o[k]=v;return o;};
const mods={${modules}}, cache={};
function req(k){if(cache[k])return cache[k].exports;if(!mods[k])throw Error('MODULE_NOT_ALLOWED');const m={exports:{}};cache[k]=m;mods[k](m,m.exports,req);return m.exports;}
const e=req('./engine'), s=req('./strategy'), c=req('./catalog');
g.bttOffline=function(raw){try{const q=JSON.parse(raw), now=q.now; if(!Number.isSafeInteger(now)||now<0)throw Error('INVALID_TIME');
if(q.method==='catalog')return {ok:true,result:{goldShop:c.GOLD_SHOP}};
let state=q.state===null?e.initialState(now):e.migrate(q.state,now);const t=Math.max(now,state.production.atMs);
if(q.method==='preview')return {ok:true,result:e.previewAction(state,q.action,t)};
if(q.method==='execute'){if(state.revision!==q.revision)throw Error('REVISION_CONFLICT');state=e.applyAction(state,q.action,q.id,t);}
else if(q.method==='sync')state=e.settle(state,t);else throw Error('INVALID_METHOD');
return {ok:true,result:{state,serverTimeMs:t,derived:s.derived(state,t)}};
}catch(err){return {ok:false,error:String(err.reason||err.message||err)};}};
})(typeof globalThis==='undefined'?window:globalThis);`;
const out=path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,code);
