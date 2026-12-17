// Read-only atlas for isolated APK. Export from the same canonical sector generator as getSector.
const fs=require('node:fs'),path=require('node:path');
const w=require('../lib/world.js');
const sectors=[];
for(let cy=0;cy<w.CHUNK_COUNT;cy++)for(let cx=0;cx<w.CHUNK_COUNT;cx++){
  sectors.push({cx,cy,nodes:w.visibleNodes(cx,cy).map(({id,x,y,resource})=>({id,x,y,resource}))});
}
const atlas={version:2,realm:w.REALM,size:w.WORLD_SIZE,chunkSize:w.CHUNK_SIZE,sectors};
const out=path.resolve(__dirname,'../../../app/src/main/assets/btt/world-atlas.json');
fs.writeFileSync(out,JSON.stringify(atlas));
console.log(`Exported ${sectors.length} sectors and ${sectors.reduce((n,s)=>n+s.nodes.length,0)} read-only sites`);
