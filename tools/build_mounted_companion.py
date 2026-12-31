"""Create a review-only mounted companion from the pinned existing project art.
Uses the original CC0 anatomical clothing helper and rig, not a rotated
standing resident. Existing GLBs are read-only. No internet/Blender required.
Output is deliberately NOT a production asset until actual rendered review.
Requires NumPy; run after the normal generated horse/resident assets exist.
"""
import argparse, copy, hashlib, json, math, struct
from pathlib import Path
import numpy as np
from mounted_rig_math import (Gltf, COMPONENTS, deform, rest_from_pose, pose_rider,
    saddle_reference, attachment, envelope_penetration, matrixq, unit)

HORSE_SCALE=.86
SAMPLES=41
TRI_BUDGET=55000
HUMAN_KEEP={'Exposed_face_neck_hands','Iris_L','Iris_R','Pupil_L','Pupil_R','Sclera_L','Sclera_R',
    'Layered_sole_L','Layered_sole_R','Leather_boot_toe_L','Leather_boot_toe_R','Stitched_leather_boot_L','Stitched_leather_boot_R',
    'Outfit01_Folded_headwrap','Outfit01_Folded_linen_cuff_L','Outfit01_Folded_linen_cuff_R','Outfit01_Forged_bronze_clasp',
    'Outfit01_Handmade_leather_pouch','Outfit01_Headwrap_tail','Outfit01_Long_linen_tunic_and_sleeves','Outfit01_Wide_fabric_sash'}
BOOT_NAMES=['Stitched_leather_boot_L','Stitched_leather_boot_R','Leather_boot_toe_L','Leather_boot_toe_R','Layered_sole_L','Layered_sole_R']

def verify_source(src):
    pins=json.loads((src/'SOURCE.json').read_text())
    used={'base.obj','default_weights.mhw','adult-male.target','adult-age.target','head-square.target','chin-shape.target','brow-lower.target'}
    for row in pins['files']:
        if row['name'] not in used:continue
        raw=(src/row['name']).read_bytes()
        git_sha=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
        if len(raw)!=row['bytes'] or git_sha!=row['sha']:raise ValueError('source integrity: '+row['name'])
        used.remove(row['name'])
    if used:raise ValueError(('missing pinned source files',used))
    return pins['commit']

def parse_source(src):
    verts=[];uvs=[];faces={};group=''
    for line in (src/'base.obj').open():
        if line.startswith('v '):verts.append(tuple(map(float,line.split()[1:4])))
        elif line.startswith('vt '):uvs.append(tuple(map(float,line.split()[1:3])))
        elif line.startswith('g '):group=line.split(maxsplit=1)[1].strip()
        elif line.startswith('f '):faces.setdefault(group,[]).append([tuple(int(i)-1 for i in x.split('/')[:2]) for x in line.split()[1:]])
    v=np.asarray(verts,float)
    def delta(name):
        d=np.zeros_like(v)
        for line in (src/name).open():
            t=line.split()
            if len(t)==4 and t[0].isdigit():d[int(t[0])]=list(map(float,t[1:]))
        return d
    adult=delta('adult-male.target');v+=adult
    face_y=v[:,1].copy();head_blend=np.clip((face_y-14.9)/.65,0,1)*.29
    v+=(delta('adult-age.target')-adult)*head_blend[:,None]
    v+=.21*delta('head-square.target')+.24*delta('chin-shape.target')+.20*delta('brow-lower.target')
    ground=min(v[i][1] for f in faces['body'] for i,_ in f)
    # Same original builder dimensions, then Blender Z-up -> glTF Y-up.
    v=np.column_stack((v[:,0]*.1,(v[:,1]-ground)*.1,v[:,2]*.1))
    return v,np.asarray(uvs,float),faces

def normals(pos,indices):
    out=np.zeros_like(pos,float);tri=np.asarray(indices).reshape(-1,3)
    face=np.cross(pos[tri[:,1]]-pos[tri[:,0]],pos[tri[:,2]]-pos[tri[:,0]])
    for corner in range(3):np.add.at(out,tri[:,corner],face)
    lengths=np.linalg.norm(out,axis=1)
    good=lengths>1e-10;out[good]/=lengths[good,None];out[~good]=[0,1,0]
    return out

def full_trousers(human,src):
    v,uv,faces=parse_source(src)
    source_weights=json.loads((src/'default_weights.mhw').read_text())['weights']
    joint_ids={human.nodes[n]['name']:j for j,n in enumerate(human.doc['skins'][0]['joints'])}
    weights={}
    for bone,rows in source_weights.items():
        if bone in joint_ids:
            for i,w in rows:weights.setdefault(i,[]).append((joint_ids[bone],w))
    selected=[]
    for face in faces['helper-tights']:
        p=np.asarray([v[i] for i,_ in face])
        if p[:,1].min()>.10 and p[:,1].max()<1.035 and np.abs(p[:,0]).max()<.36:selected.append(face)
    if not selected:raise ValueError('missing continuous leg clothing geometry')
    keys={};pos=[];uv_out=[];joints=[];wts=[];ix=[]
    for face in selected:
        fi=[]
        for i,u in face:
            key=(i,u)
            if key not in keys:
                keys[key]=len(pos)
                p=v[i].copy();p[0]*=1.032;p[2]*=1.04
                # Woven fabric drape close to the anatomical helper, with
                # a small fold around knee; no replacement mannequin shape.
                fold=.003*np.sin(17*p[1]+math.atan2(p[2],p[0])*7)
                p[0]+=fold*np.sign(p[0]);p[2]+=fold*np.sign(p[2])
                pos.append(p);uv_out.append([uv[u][0],1.-uv[u][1]])
                w=sorted(weights.get(i,[]),key=lambda x:-x[1])[:4]
                if not w or sum(x[1] for x in w)<=0:raise ValueError(('unbound clothing vertex',i))
                total=sum(x[1] for x in w)
                j=[x[0] for x in w];a=[x[1]/total for x in w]
                joints.append(j+[0]*(4-len(j)));wts.append(a+[0.]*(4-len(a)))
            fi.append(keys[key])
        for k in range(1,len(fi)-1):ix.extend([fi[0],fi[k],fi[k+1]])
    p=np.asarray(pos,float)
    if p[:,1].min()>.15 or p[:,1].max()<.98:raise ValueError('riding pants must cover full lower body to tunic')
    return {'positions':p,'uv':np.array(uv_out),'indices':np.array(ix),'normals':normals(p,ix),'joints':np.array(joints),'weights':np.array(wts)}

def material_id(g,name,primitive=0):
    return g.mesh(name)['primitives'][primitive].get('material',0)

def append_accessor(g,values,component,kind,target=None,bounds=False):
    dt={5126:'<f4',5125:'<u4',5123:'<u2'}[component]
    a=np.asarray(values,dtype=dt).reshape(-1,COMPONENTS[kind])
    g.bin.extend(b'\0'*(-len(g.bin)%4));offset=len(g.bin);raw=a.tobytes()
    g.bin.extend(raw)
    view={'buffer':0,'byteOffset':offset,'byteLength':len(raw)}
    if target is not None:view['target']=target
    g.doc.setdefault('bufferViews',[]).append(view)
    acc={'bufferView':len(g.doc['bufferViews'])-1,'componentType':component,'count':len(a),'type':kind}
    if bounds:acc.update(min=a.min(0).astype(float).tolist(),max=a.max(0).astype(float).tolist())
    g.doc.setdefault('accessors',[]).append(acc)
    return len(g.doc['accessors'])-1

def add_mesh(g,name,data,material,skinned,parent):
    attrs={'POSITION':append_accessor(g,data['positions'],5126,'VEC3',34962,True),
           'NORMAL':append_accessor(g,data['normals'],5126,'VEC3',34962),
           'TEXCOORD_0':append_accessor(g,data['uv'],5126,'VEC2',34962)}
    if skinned:
        attrs['JOINTS_0']=append_accessor(g,data['joints'],5123,'VEC4',34962)
        attrs['WEIGHTS_0']=append_accessor(g,data['weights'],5126,'VEC4',34962)
    primitive={'attributes':attrs,'indices':append_accessor(g,data['indices'],5125,'SCALAR',34963),'material':material,'mode':4}
    g.doc['meshes'].append({'name':name,'primitives':[primitive]})
    node={'name':name,'mesh':len(g.doc['meshes'])-1}
    if skinned:node['skin']=0
    g.doc['nodes'].append(node);g.doc['nodes'][parent].setdefault('children',[]).append(len(g.doc['nodes'])-1)

def garment_panel(human,pose,glob,pants,side):
    """Tailored short independent folded panel covering OUTSIDE a thigh.
    Designed in genuine seated space, inverse-skinned to the same bind rig.
    It never bridges the centerline between the legs like the old standing robe.
    """
    L='L' if side==1 else 'R';hip=glob[human.names['upperleg01.'+L],:3,3];knee=glob[human.names['lowerleg01.'+L],:3,3]
    axis=unit(knee-hip);outward=unit(np.array([side,0.,0.])-axis*(np.array([side,0.,0.])@axis));tangent=unit(np.cross(axis,outward))
    mats=human.skin_matrices('Woven_trousers',glob);posed=deform(pants['positions'],pants['joints'],pants['weights'],mats)
    jid={human.nodes[n]['name']:j for j,n in enumerate(human.doc['skins'][0]['joints'])}
    bone=jid['upperleg01.'+L];pelvis=jid['spine05'];positions=[];uv=[];joints=[];weights=[];indices=[]
    rows,cols=15,25
    for row,t in enumerate(np.linspace(.03,.81,rows)):
        center=hip+(knee-hip)*t
        along=(posed-hip)@axis
        same=(np.abs(along-np.linalg.norm(knee-hip)*t)<.07)&(posed[:,0]*side>.055)
        points=posed[same]
        radial=np.linalg.norm(points-center-np.outer((points-center)@axis,axis),axis=1) if len(points) else np.array([.10])
        radius=np.clip(np.percentile(radial,82),.08,.16)+.020
        blend=max(0.,1.-t*4.)*.45
        j=[bone,pelvis,0,0];w=[1.-blend,blend,0.,0.]
        for col,angle in enumerate(np.linspace(-1.10,1.10,cols)):
            # Open split sides, embroidered short hem to be reviewed in 3D.
            r=radius+.006*np.cos(angle*9+.8*t)
            target=center+r*(np.cos(angle)*outward+np.sin(angle)*tangent)
            target+=.008*np.sin(angle*4)*axis*t
            rest=rest_from_pose(target,j,w,mats)
            positions.append(rest);uv.append([col/(cols-1)*2,row/(rows-1)*2]);joints.append(j);weights.append(w)
    for r in range(rows-1):
        for c in range(cols-1):
            a=r*cols+c;b=a+1;d=a+cols;e=d+1
            indices.extend([a,b,d,b,e,d])
    p=np.array(positions)
    return {'positions':p,'uv':np.array(uv),'indices':np.array(indices),'normals':normals(p,indices),'joints':np.array(joints),'weights':np.array(weights)}

def grid_mesh(points,uv,rows,cols):
    ix=[]
    for r in range(rows-1):
        for c in range(cols-1):
            a=r*cols+c;b=a+1;d=a+cols;e=d+1
            ix.extend([a,d,b,b,d,e])
    p=np.array(points,float)
    return {'positions':p,'uv':np.array(uv,float),'indices':np.array(ix),'normals':normals(p,ix)}

def saddle_seat(horse,offset):
    """Contoured leather saddle seat and raised front/rear edges from actual
    samples of the upper horse torso, not a cube or flat sprite."""
    body=horse.positions('Bay_Horse_Body')*HORSE_SCALE
    points=[];uv=[];rows,cols=25,23
    for i,t in enumerate(np.linspace(0,1,rows)):
        z=-.43+.62*t
        for j,u in enumerate(np.linspace(-1,1,cols)):
            x=u*(.174+.018*np.sin(np.pi*t))
            close=body[(np.abs(body[:,0]-x)<.055)&(np.abs(body[:,2]-z)<.06)&(body[:,1]>.92)]
            if len(close)<4:close=body[(np.abs(body[:,0]-x)<.10)&(np.abs(body[:,2]-z)<.10)&(body[:,1]>.92)]
            if len(close)<4:raise ValueError('no authored saddle surface near selected sample')
            # Use actual upper torso; lift seat rather than sinking fabric.
            y=float(np.max(close[:,1]))+.030+.044*(np.exp(-((t-.08)/.13)**2)+np.exp(-((t-.92)/.13)**2))
            points.append(np.array([x,y,z])-offset);uv.append([j/(cols-1),t*2])
    top=grid_mesh(points,uv,rows,cols)
    # Close the surface with a leather underside and continuous stitched edge.
    p=top['positions'];bottom=p-np.array([0,.020,0]);n=len(p)
    faces=list(top['indices'])+[int(x)+n for tri in top['indices'].reshape(-1,3) for x in tri[::-1]]
    edge=list(range(cols))+[r*cols+cols-1 for r in range(1,rows)]+list(range((rows-1)*cols+cols-2,(rows-1)*cols-1,-1))+[r*cols for r in range(rows-2,0,-1)]
    for i,a in enumerate(edge):
        b=edge[(i+1)%len(edge)];faces.extend([a,b,a+n,b,b+n,a+n])
    p=np.concatenate([p,bottom])
    return {'positions':p,'uv':np.tile(top['uv'],(2,1)),'indices':np.array(faces),'normals':normals(p,faces)}

def stirrup_ring(foot_world,side,offset):
    """Solid oval metal stirrup with flattened lower tread; foot anchor is
    an animation landmark, not a game mechanic or real equipment instruction."""
    center=foot_world+np.array([0,-.020,.055]);points=[];uv=[];n,m=32,10
    for i,t in enumerate(np.linspace(0,2*np.pi,n,endpoint=False)):
        y=.098*np.cos(t);z=.107*np.sin(t)
        if y<-.070:y=-.070+(y+.070)*.35
        c=center+np.array([0,y,z])
        for j,q in enumerate(np.linspace(0,2*np.pi,m,endpoint=False)):
            p=c+np.array([side*.012*np.cos(q),.012*np.sin(q)*np.cos(t),.012*np.sin(q)*np.sin(t)])
            points.append(p-offset);uv.append([i/n,j/m])
    ix=[]
    for i in range(n):
        for j in range(m):
            a=i*m+j;b=i*m+(j+1)%m;d=((i+1)%n)*m+j;e=((i+1)%n)*m+(j+1)%m
            ix.extend([a,b,d,b,e,d] if side>0 else [a,d,b,b,d,e])
    p=np.array(points);return {'positions':p,'uv':np.array(uv),'indices':np.array(ix),'normals':normals(p,ix)}

def stirrup_leather(foot_world,side,offset,horse):
    body=horse.positions('Bay_Horse_Body')*HORSE_SCALE;points=[];uv=[];rows=24
    z0=.065
    near=body[(np.abs(body[:,2]-z0)<.08)&(body[:,1]>1.05)]
    if len(near)<10:raise ValueError('missing actual stirrup strap surface')
    top=np.array([side*.205,float(near[:,1].max())+.02,z0])
    end=foot_world+np.array([0,.070,.055])
    for r,t in enumerate(np.linspace(0,1,rows)):
        p=top*(1-t)+end*t
        # Follow actual side of the horse to avoid routing strap through belly.
        local=body[(np.abs(body[:,1]-p[1])<.06)&(np.abs(body[:,2]-p[2])<.10)]
        if len(local):p[0]=side*max(abs(p[0]),float(np.max(np.abs(local[:,0])))+.024)
        for c in range(2):points.append(p+np.array([0,0,(c-.5)*.050])-offset);uv.append([c,t*4])
    # Real strap thickness, closed sides; no one-sided invisible ribbon.
    outside=grid_mesh(points,uv,rows,2);p=outside['positions'];n=len(p)
    inside=p-np.array([side*.008,0,0]);outer=outside['indices'].reshape(-1,3)
    if side>0:outer=outer[:,::-1]
    faces=outer.ravel().tolist()+[(int(k)+n) for tri in outer for k in tri[::-1]]
    border=[0,1]+[i*2+1 for i in range(1,rows)]+[(rows-1)*2]+[i*2 for i in range(rows-2,0,-1)]
    for k,a in enumerate(border):
        b=border[(k+1)%len(border)];faces.extend([a,b,a+n,b,b+n,a+n] if side<0 else [a,a+n,b,b,a+n,b+n])
    p=np.concatenate([p,inside]);return {'positions':p,'uv':np.tile(outside['uv'],(2,1)),'indices':np.array(faces),'normals':normals(p,faces)}

def compact(g,keep_nodes):
    """Keep only one outfit, used material images, referenced bytes and
    mounted animation data. No changes to shared original GLBs."""
    doc=g.doc
    for n in doc['nodes']:
        if 'mesh' in n and n['name'] not in keep_nodes:
            n.pop('mesh',None);n.pop('skin',None);n.pop('weights',None)
    used=sorted({n['mesh'] for n in doc['nodes'] if 'mesh' in n});remap={x:i for i,x in enumerate(used)}
    doc['meshes']=[doc['meshes'][x] for x in used]
    for n in doc['nodes']:
        if 'mesh' in n:n['mesh']=remap[n['mesh']]
    primitives=[p for m in doc['meshes'] for p in m['primitives']]
    used=sorted({p['material'] for p in primitives if 'material' in p});remap={x:i for i,x in enumerate(used)}
    doc['materials']=[doc['materials'][x] for x in used]
    for p in primitives:
        if 'material' in p:p['material']=remap[p['material']]
    texture_refs=[]
    def texture_walk(o):
        if not isinstance(o,dict):return
        for k,v in o.items():
            if isinstance(v,dict):
                if k.lower().endswith('texture') and 'index' in v:texture_refs.append(v)
                texture_walk(v)
    for m in doc['materials']:texture_walk(m)
    used=sorted({v['index'] for v in texture_refs});remap={x:i for i,x in enumerate(used)}
    doc['textures']=[doc['textures'][x] for x in used]
    for v in texture_refs:v['index']=remap[v['index']]
    for field,collection in [('source','images'),('sampler','samplers')]:
        rows=[t for t in doc['textures'] if field in t]
        if field=='source' and any('extensions' in t for t in doc['textures']):raise ValueError('unhandled image extension')
        used=sorted({t[field] for t in rows});remap={x:i for i,x in enumerate(used)}
        doc[collection]=[doc.get(collection,[])[x] for x in used]
        for t in rows:t[field]=remap[t[field]]
    acc_refs=[]
    for p in primitives:
        if p.get('targets'):raise ValueError('unexpected morph dependence in mounted asset')
        acc_refs.extend((p['attributes'],k) for k in p['attributes'])
        if 'indices' in p:acc_refs.append((p,'indices'))
    for sk in doc['skins']:acc_refs.append((sk,'inverseBindMatrices'))
    for a in doc['animations']:
        for sa in a['samplers']:acc_refs.extend([(sa,'input'),(sa,'output')])
    used=sorted({obj[k] for obj,k in acc_refs});remap={x:i for i,x in enumerate(used)}
    doc['accessors']=[doc['accessors'][x] for x in used]
    for obj,k in acc_refs:obj[k]=remap[obj[k]]
    view_refs=[(a,'bufferView') for a in doc['accessors'] if 'bufferView' in a]
    view_refs.extend((i,'bufferView') for i in doc['images'] if 'bufferView' in i)
    used=sorted({obj[k] for obj,k in view_refs});remap={x:i for i,x in enumerate(used)}
    old=doc['bufferViews'];buf=bytearray();views=[]
    for index in used:
        row=old[index].copy();start=row.get('byteOffset',0);size=row['byteLength']
        buf.extend(b'\0'*(-len(buf)%4));row['byteOffset']=len(buf);buf.extend(g.bin[start:start+size]);views.append(row)
    for obj,k in view_refs:obj[k]=remap[obj[k]]
    doc['bufferViews']=views;buf.extend(b'\0'*(-len(buf)%4));doc['buffers']=[{'byteLength':len(buf)}]
    g.bin=buf
    return sum(doc['accessors'][p['indices']]['count']//3 for p in primitives)

def output_glb(g,path):
    js=json.dumps(g.doc,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
    b=g.bin;b.extend(b'\0'*(-len(b)%4))
    raw=struct.pack('<4sII',b'glTF',2,12+8+len(js)+8+len(b))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(b),b'BIN\0')+b
    path.write_bytes(raw)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--horse',type=Path,required=True);ap.add_argument('--resident',type=Path,required=True)
    ap.add_argument('--makehuman',type=Path,required=True);ap.add_argument('--out-dir',type=Path,required=True)
    args=ap.parse_args();args.out_dir.mkdir(parents=True,exist_ok=True)
    model=args.out_dir/'mounted_companion_review.glb';audit=args.out_dir/'mounted_companion_review.json'
    if model.exists() or audit.exists():raise ValueError('review output exists; choose a new review directory')
    source_commit=verify_source(args.makehuman);horse=Gltf(args.horse);human=Gltf(args.resident)
    pants=full_trousers(human,args.makehuman)
    seat,back_y,back_count=saddle_reference(horse,HORSE_SCALE)
    root=human.rest[human.names['root'],:3,3];offset=seat*HORSE_SCALE-root
    rest_spine=horse.rest[horse.names['Spine']]
    original=horse.positions('Bay_Horse_Body');torso_mask=(original[:,2]>-.58)&(original[:,2]<.43)&(original[:,1]>.78)
    torso=original[torso_mask]*HORSE_SCALE
    candidates=[]
    for width in [.365,.390,.415,.425,.435]:
        for height in [.73,.76,.79]:
            feet_world={L:np.array([sign*width,height,.10]) for sign,L in [(1,'L'),(-1,'R')]}
            feet={L:x-offset for L,x in feet_world.items()};hands={L:np.array([sign*.15,1.72,.32])-offset for sign,L in [(1,'L'),(-1,'R')]}
            try:pose,glob,metrics=pose_rider(human,feet,hands)
            except ValueError:continue
            mat=human.skin_matrices('Woven_trousers',glob)
            p=deform(pants['positions'],pants['joints'],pants['weights'],mat)+offset
            fit=envelope_penetration(p,torso)
            boots=[envelope_penetration(human.skin_points(n,glob)+offset,torso) for n in BOOT_NAMES]
            score=17*sum(x['deep_count'] for x in boots)+5*fit['deep_count']+sum(x['count'] for x in boots)+fit['count']
            candidates.append((score,width,height,feet_world,feet,hands,pose,glob,metrics,fit,boots))
    if not candidates:raise ValueError('no reachable seated anatomical pose; no asset generated')
    score,width,height,feet_world,feet,hands,pose,glob,metrics,initial_fit,initial_boots=min(candidates,key=lambda row:(row[0],row[1],row[2]))
    panels={L:garment_panel(human,pose,glob,pants,sign) for sign,L in [(1,'L'),(-1,'R')]}
    clips=[];clearance={};head_motion={}
    # Generate true mounted clips from actual authored horse gait length and
    # measured saddle rotation; feet/hands stay fitted in rider coordinates.
    for name in ['Idle','Walk']:
        anim=horse.animation(name);t0,t1=horse.anim_range(anim);duration=t1-t0
        times=np.linspace(t0,t1,SAMPLES);frames=[];frame_stats=[];seat_points=[]
        for t in times:
            hg=horse.anim_pose(anim,t);spine=hg[horse.names['Spine']]
            orient,rider_origin=attachment(rest_spine,spine,seat,HORSE_SCALE,root)
            # Counter-turn very modestly against measured lateral saddle roll,
            # and solve actual arms again; no independent fake gait frequency.
            roll=-np.arctan2(orient[1,0],orient[0,0])*.35
            lp,rp,err=pose_rider(human,feet,hands,roll);frames.append(lp)
            mat=human.skin_matrices('Woven_trousers',rp)
            body=horse.skin_points('Bay_Horse_Body',hg,primitive=0)[torso_mask]*HORSE_SCALE
            def world(p):return (orient@p.T).T+rider_origin
            parts={'trousers':envelope_penetration(world(deform(pants['positions'],pants['joints'],pants['weights'],mat)),body)}
            for L,p in panels.items():parts['flap_'+L]=envelope_penetration(world(deform(p['positions'],p['joints'],p['weights'],mat)),body)
            for boot in BOOT_NAMES:parts[boot]=envelope_penetration(world(human.skin_points(boot,rp)),body)
            frame_stats.append(parts);seat_points.append(rider_origin+orient@root)
        # Use exact periodic endpoint pose (horse cycle itself has minor measured
        # endpoint variation). Export local rotations only, never change bone lengths.
        frames[-1]=frames[0]
        changed=[i for i in human.doc['skins'][0]['joints'] if any(np.max(np.abs(fr[i][:3,:3]-human.local[i][:3,:3]))>1e-6 for fr in frames)]
        ti=append_accessor(human,np.linspace(0,duration,SAMPLES),5126,'SCALAR',bounds=True)
        channels=[];samplers=[]
        for i in changed:
            qs=[]
            for fr in frames:
                q=matrixq(fr[i][:3,:3])
                if qs and qs[-1]@q<0:q=-q
                qs.append(q)
            out=append_accessor(human,np.array(qs),5126,'VEC4')
            samplers.append({'input':ti,'output':out,'interpolation':'LINEAR'})
            channels.append({'sampler':len(samplers)-1,'target':{'node':i,'path':'rotation'}})
        clips.append({'name':'Mounted_'+name,'channels':channels,'samplers':samplers})
        clearance[name]={part:{'max_penetration_count':max(f[part]['count'] for f in frame_stats),'max_deep_count':max(f[part]['deep_count'] for f in frame_stats),'max_depth_m':max(f[part]['max_depth_m'] for f in frame_stats),'vertices':frame_stats[0][part]['vertices']} for part in frame_stats[0]}
        seat_points=np.asarray(seat_points)
        head_motion[name]={'duration_seconds':duration,'samples':SAMPLES,'seat_excursion_m':np.ptp(seat_points,axis=0).tolist(),'seat_loop_delta_m':float(np.linalg.norm(seat_points[0]-seat_points[-1])),'bone_rotation_channels':len(channels)}
    # Preserve original materials, texels and skin; do not duplicate any horse,
    # alternate outfit, heavy beard fibers or unrelated standing animation.
    leather=material_id(human,'Woven_trousers');linen=material_id(human,'Outfit01_Long_folded_robe');metal=material_id(human,'Outfit01_Forged_bronze_clasp')
    parent=human.names['LOTV_human_rig'];keep=set(HUMAN_KEEP)
    for name in HUMAN_KEEP:
        if name not in human.names:raise ValueError('missing selected authored mesh '+name)
    add_mesh(human,'Mounted_Full_woven_trousers',pants,leather,True,parent);keep.add('Mounted_Full_woven_trousers')
    for L,p in panels.items():
        name='Mounted_split_robe_'+L;add_mesh(human,name,p,linen,True,parent);keep.add(name)
    add_mesh(human,'Mounted_contoured_leather_saddle',saddle_seat(horse,offset),leather,False,parent);keep.add('Mounted_contoured_leather_saddle')
    for sign,L in [(1,'L'),(-1,'R')]:
        name='Mounted_stirrup_'+L;add_mesh(human,name,stirrup_ring(feet_world[L],sign,offset),metal,False,parent);keep.add(name)
        name='Mounted_stirrup_strap_'+L;add_mesh(human,name,stirrup_leather(feet_world[L],sign,offset,horse),leather,False,parent);keep.add(name)
    human.doc['animations']=clips
    tris=compact(human,keep)
    if tris>TRI_BUDGET:raise ValueError(('mounted review triangle budget exceeded',tris))
    # Conservative estimates are not permission to ship. Any deep penetration
    # marks a HARD numeric failure, and art/actual engine review remains separate.
    severe=[(clip,part,stat['max_deep_count']) for clip,parts in clearance.items() for part,stat in parts.items() if stat['max_deep_count']>0]
    data={'review_only':True,'visual_approved':False,'numeric_clearance_pass':not severe,'numeric_failures':severe,
      'source_sha256':{'horse':horse.sha,'resident':human.sha},'source_makehuman_commit':source_commit,
      'seat_reference_horse_unscaled':seat.tolist(),'horse_scale':HORSE_SCALE,'rider_root_rest':root.tolist(),'horse_back_y_unscaled':back_y,'horse_back_samples':back_count,
      'stirrup_targets_horse_scaled':{k:v.tolist() for k,v in feet_world.items()},'candidate_stances':len(candidates),'selected_width_m':width,'selected_height_m':height,
      'initial_trousers_fit':initial_fit,'initial_boots_fit':initial_boots,'initial_max_joint_error_m':max(metrics[k] for k in ['ankle_L','ankle_R','wrist_L','wrist_R']),
      'gait':head_motion,'clearance':clearance,'clearance_method':'Conservative cross-section envelope; review-only, not exact mesh collision proof','triangles':tris,
      'mesh_count':len(human.doc['meshes']),'bone_count':len(human.doc['skins'][0]['joints']),'no_horse_mesh_in_rider':True}
    output_glb(human,model);data['output_sha256']=hashlib.sha256(model.read_bytes()).hexdigest();data['output_bytes']=model.stat().st_size
    audit.write_text(json.dumps(data,indent=2))
    print(json.dumps({'review_asset':str(model),'triangles':tris,'numeric_clearance_pass':not severe,'visual_approved':False,'audit':str(audit)},indent=2))
    if severe:
        print('REVIEW ONLY: deep envelope overlap detected; revise garment or stance before integration.')
        raise SystemExit(2)

if __name__=='__main__':main()
