const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const w=require('../lib/world.js');
const data=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/world-atlas.json'),'utf8'));
assert.equal(data.realm,w.REALM);assert.equal(data.size,w.WORLD_SIZE);assert.equal(data.chunkSize,w.CHUNK_SIZE);assert.equal(data.version,2);
assert.equal(data.sectors.length,w.CHUNK_COUNT**2);
const ids=new Set(),coords=new Set(),home={realm:w.REALM,x:500,y:500};let near=0,far=0;
for(let i=0;i<data.sectors.length;i++){
 const sector=data.sectors[i],cx=i%w.CHUNK_COUNT,cy=Math.floor(i/w.CHUNK_COUNT);
 assert.equal(sector.cx,cx);assert.equal(sector.cy,cy);
 assert.deepEqual(sector.nodes,w.visibleNodes(cx,cy).map(({id,x,y,resource})=>({id,x,y,resource})));
 for(const n of sector.nodes){
  assert(!ids.has(n.id));ids.add(n.id);const key=`${n.x},${n.y}`;assert(!coords.has(key));coords.add(key);
  const canonical=w.nodeById(n.id);assert(canonical);assert.equal(canonical.x,n.x);assert.equal(canonical.y,n.y);
  assert.deepEqual(Object.keys(n).sort(),['id','resource','x','y']);
  const site=w.resourceSite(home,canonical,30,4);
  if(w.distance(home,n)>64){assert.equal(w.expeditionQuote(home,n.id),undefined);assert.equal(site.roundTripMs,null);assert.equal(site.caravans.length,0);far++;}
  else{assert(site.roundTripMs>0);assert.equal(site.caravans.length,3);near++;}
 }
}
assert.equal(ids.size,1242);assert.equal(near+far,1242);console.log(`PASS canonical atlas: ${ids.size} nodes, ${near} reachable, ${far} read-only, no grants or prices embedded`);
