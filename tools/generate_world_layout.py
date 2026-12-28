import json, hashlib, pathlib
# Unity metres: z increases north. Compound local entrance is towards -z.
bounds={"xMin":-24,"xMax":24,"zMin":-23,"zMax":22}
houses=[];blocked=[];doors=[];spawns=[]
def rect(x0,x1,z0,z1):return {"xMin":round(x0,3),"xMax":round(x1,3),"zMin":round(z0,3),"zMax":round(z1,3)}
def transform_rect(r,cx,cz,rot):
    if rot==0:return rect(cx+r['xMin'],cx+r['xMax'],cz+r['zMin'],cz+r['zMax'])
    return rect(cx-r['xMax'],cx-r['xMin'],cz-r['zMax'],cz-r['zMin'])
def point(x,z,cx,cz,rot):return {"x":cx+(x if rot==0 else -x),"z":cz+(z if rot==0 else -z)}
# Four family properties: two facing each side of the central market street.
for seat,(cx,cz,rot) in enumerate([(-13,10,0),(13,10,0),(-13,-10,180),(13,-10,180)]):
    houses.append({"seat":seat,"x":cx,"z":cz,"yaw":rot})
    local=[rect(-3.07,-2.73,-2.60,2.60),rect(2.73,3.07,-2.60,2.60),
           rect(-2.90,2.90,2.43,2.77),
           rect(-2.90,-.61,-2.77,-2.43),rect(.61,2.90,-2.77,-2.43),
           rect(-3.14,-2.76,-6.48,-2.64),rect(2.76,3.14,-6.48,-2.64),
           rect(-2.95,-.99,-6.54,-6.14),rect(.99,2.95,-6.54,-6.14),
           # low shelves and rear furnishing; physical walkable gap maintained.
           rect(-2.67,-2.12,.08,1.56),rect(1.17,2.73,1.16,1.74),rect(2.20,2.65,-1.75,-1.25),
           rect(-2.75,-2.55,-4.35,-4.15),rect(-1.25,-1.05,-4.35,-4.15),
           rect(-2.75,-2.55,-2.78,-2.58),rect(-1.25,-1.05,-2.78,-2.58),
           rect(-2.46,-1.36,-5.51,-4.99)]
    blocked.extend(transform_rect(r,cx,cz,rot) for r in local)
    doors.append({"seat":seat,"rect":transform_rect(rect(-.65,.65,-2.77,-2.43),cx,cz,rot),
                  "openRect":transform_rect(rect(-.62,-.50,-2.73,-1.63),cx,cz,rot),
                  "point":point(0,-2.60,cx,cz,rot)})
    spawns.append(point(0,-4.15,cx,cz,rot))
# Market tables centered around the shared well; field and canal remain physical.
for x,z in [(-5.5,2.5),(5.5,2.5),(-5.5,-3.0),(5.5,-3.0)]:
    blocked.append(rect(x-1.13,x+1.13,z-.60,z+.20))
    for sx in [-1.30,1.30]:
        for sz in [-1.12,1.12]:blocked.append(rect(x+sx-.09,x+sx+.09,z+sz-.09,z+sz+.09))
blocked.append(rect(-1.06,1.06,-1.06,1.06))
blocked.extend([rect(20.0,20.9,-21,-1.4),rect(20.0,20.9,1.4,20)])
# Palm trunks, farm boundaries and gate path.
palms=[(-20,-18),(-20,-8),(-20,8),(-20,18),(-8,17),(8,17),(-8,-17),(8,-17),(18,17),(18,-17),(18,5),(18,-5)]
for x,z in palms:blocked.append(rect(x-.32,x+.32,z-.32,z+.32))
scene={"schemaVersion":1,"bounds":bounds,"spawns":spawns,"blocked":blocked,"doors":doors,"houses":houses,
       "merchant":{"x":-5.5,"z":1.43,"radius":2.1},"market":[{"x":x,"z":z} for x,z in [(-5.5,2.5),(5.5,2.5),(-5.5,-3.0),(5.5,-3.0)]],
       "palms":[{"x":x,"z":z} for x,z in palms],"well":{"x":0,"z":0}}
# Digest prevents accidental edits under the same scene revision.
scene["sceneRevision"]="lotv-village-001-"+hashlib.sha256(json.dumps(scene,sort_keys=True,separators=(',',':')).encode()).hexdigest()[:12]
p=pathlib.Path('backend/world/village-001.json');p.parent.mkdir(exist_ok=True);p.write_text(json.dumps(scene,indent=2)+"\n")
print(scene['sceneRevision'])
