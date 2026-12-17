const fs=require('node:fs'),path=require('node:path');
// Include only compiled project-owned modules; dependencies are replaced by the local runtime.
const root=path.resolve(__dirname,'..');
const names=fs.readdirSync(path.join(root,'src')).filter(n=>/^[A-Za-z][A-Za-z0-9]*\.ts$/.test(n)).map(n=>n.slice(0,-3)).sort();
const modules=names.map(n=>JSON.stringify('./'+n)+':function(module,exports,require,process){\n'+fs.readFileSync(path.join(root,'lib',n+'.js'),'utf8')+'\n}').join(',\n');
const code='(function(){\n'+fs.readFileSync(path.join(__dirname,'council-runtime.js'),'utf8')+'\ninstallCouncil(globalThis,{'+modules+'});\n})();\n';
const out=path.resolve(root,'../../app/src/debug/assets/btt/council.js');
if(process.argv.includes('--check')){
 if(!fs.existsSync(out)||fs.readFileSync(out,'utf8')!==code)throw Error('STALE_COUNCIL_BUNDLE: rebuild and commit the debug asset');
}else{fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,code);}
console.log('Bundled isolated shared council: '+names.length+' modules, '+Buffer.byteLength(code)+' bytes');
