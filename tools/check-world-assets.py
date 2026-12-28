import gzip,hashlib,json,math,struct,zipfile,pathlib
root=pathlib.Path(__file__).resolve().parent.parent
assets=root/'unity/Assets/Art/SourcePacks'
server=(root/'backend/world/village-001.json').read_bytes();client=(assets/'VillageLayout.json').read_bytes()
assert client==server, 'Authoritative layout must be byte-identical'
layout=json.loads(server);assert len(layout['houses'])==len(layout['doors'])==len(layout['spawns'])==4
with zipfile.ZipFile(assets/'VillageGeometry.lotvpack') as z:
 assert z.testzip() is None
 p=json.loads(z.read('manifest.json'));assert p['sceneRevision']==layout['sceneRevision']
 modules={c['module'] for c in p['chunks']};assert modules=={'House','Door','Well','Stall','PalmA','PalmB','Landscape'}
 tris=0
 for c in p['chunks']:
  b=z.read(c['path']);v,n=struct.unpack_from('<II',b)
  assert v==c['vertices'] and n==c['triangles']*3 and len(b)==8+32*v+4*n
  for row in struct.iter_unpack('<8f',b[8:8+32*v]):assert all(math.isfinite(f) for f in row)
  assert all(i[0]<v for i in struct.iter_unpack('<I',b[8+32*v:]))
  tris+=n//3
 textures=0
 for m in p['materials']:
  for k in ('albedo','normal'):
   if m.get(k):assert z.read(m[k])[:8]==b'\x89PNG\r\n\x1a\n';textures+=1
 print(f'Actual mesh pack: {len(p["chunks"])} batches, {tris} unique triangles, {len(p["materials"])} materials, {textures} textures; scene {layout["sceneRevision"]}')
# LOD batches must be derived for the same authoritative source/materials.
from collections import Counter
base_counts=Counter()
for c in p['chunks']:base_counts[c['module']]+=c['triangles']
with zipfile.ZipFile(assets/'VillageLod.lotvpack') as z:
 assert z.testzip() is None
 lod=json.loads(z.read('manifest.json'));assert lod['sceneRevision']==layout['sceneRevision']
 expected={(m+'_'+str(l),c['material']) for m in ('House','Stall','Well','PalmA','PalmB') for l in ('LOD1','LOD2') for c in p['chunks'] if c['module']==m}
 assert {(c['module'],c['material']) for c in lod['chunks']}==expected
 counts=Counter()
 for c in lod['chunks']:
  b=z.read(c['path']);v,n=struct.unpack_from('<II',b)
  assert v==c['vertices'] and n==c['triangles']*3 and len(b)==8+32*v+4*n
  assert all(all(math.isfinite(f) for f in row) for row in struct.iter_unpack('<8f',b[8:8+32*v]))
  assert all(i[0]<v for i in struct.iter_unpack('<I',b[8+32*v:]))
  counts[c['module']]+=n//3
 for m in ('House','Stall','Well','PalmA','PalmB'):
  assert 0<counts[m+'_LOD2']<counts[m+'_LOD1']<base_counts[m]
  assert counts[m+'_LOD1']<base_counts[m]*.55 and counts[m+'_LOD2']<base_counts[m]*.26
 print('Original geometry LOD verified:',dict(counts))
with gzip.open(assets/'HistoricalTraveler.fbx.gz') as f:
 b=f.read()
 assert b.startswith(b'Kaydara FBX Binary') and len(b)>1000000
 print('Rigged avatar FBX binary bytes:',len(b))
font=(root/'unity/Assets/Art/Fonts/LOTV-UI.ttf').read_bytes();assert font[:4]==b'\x00\x01\x00\x00'
assert (root/'unity/Assets/Audio/ValleyAmbience.ogg').read_bytes()[:4]==b'OggS'
print('Font and ambience container valid')
