"""Review-only mathematics for a genuine skinned mounted companion.
NumPy only; no downloads, no scene changes, no writes when imported.
All coordinates use glTF Y-up, +Z forward, meters.
"""
import hashlib, json, struct
from pathlib import Path
import numpy as np

DTYPES={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
COMPONENTS={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
EPS=1e-9

def unit(v):
    v=np.asarray(v,dtype=float);n=float(np.linalg.norm(v))
    if n<EPS:raise ValueError('zero vector')
    return v/n

def qmatrix(q):
    x,y,z,w=unit(q)
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
                     [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
                     [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])

def matrixq(m):
    """Stable orthonormal rotation → glTF quaternion xyzw."""
    m=np.asarray(m,dtype=float)
    if not np.allclose(m.T@m,np.eye(3),atol=1e-4) or np.linalg.det(m)<.999:
        raise ValueError('non-rotation matrix')
    tr=float(np.trace(m))
    if tr>0:
        s=2*np.sqrt(tr+1);q=[(m[2,1]-m[1,2])/s,(m[0,2]-m[2,0])/s,(m[1,0]-m[0,1])/s,s/4]
    else:
        i=int(np.argmax(np.diag(m)));j=(i+1)%3;k=(i+2)%3
        s=2*np.sqrt(max(EPS,1+m[i,i]-m[j,j]-m[k,k]))
        q=[0.,0.,0.,(m[k,j]-m[j,k])/s]
        q[i]=s/4;q[j]=(m[j,i]+m[i,j])/s;q[k]=(m[k,i]+m[i,k])/s
    return unit(q)

def slerp(q0,q1,t):
    a,b=unit(q0),unit(q1);dot=float(a@b)
    if dot<0:b=-b;dot=-dot
    dot=np.clip(dot,-1.,1.)
    if dot>.9995:return unit(a+(b-a)*t)
    theta=np.arccos(dot);return (np.sin((1-t)*theta)*a+np.sin(t*theta)*b)/np.sin(theta)

def rotation(axis,angle):
    a=unit(axis);return qmatrix(np.r_[a*np.sin(angle/2),np.cos(angle/2)])

def aim_rotation(a,b):
    a,b=unit(a),unit(b);v=np.cross(a,b);n=float(np.linalg.norm(v));c=float(np.clip(a@b,-1.,1.))
    if n<EPS:
        if c>0:return np.eye(3)
        return rotation(np.cross(a,[1,0,0] if abs(a[0])<.8 else [0,1,0]),np.pi)
    return rotation(v/n,np.arctan2(n,c))

def two_link(start,target,l1,l2,pole):
    """Exact two-link bend with a pole; fail instead of stretching anatomy."""
    start,target=np.asarray(start,float),np.asarray(target,float)
    v=target-start;d=float(np.linalg.norm(v))
    if not abs(l1-l2)+.001<d<l1+l2-.001:raise ValueError(('unreachable limb',d,l1,l2))
    axis=unit(v);p=np.asarray(pole,float);bend=unit(p-axis*(p@axis))
    along=(l1*l1+d*d-l2*l2)/(2*d)
    return start+axis*along+bend*np.sqrt(max(0,l1*l1-along*along))

def transform(n):
    if 'matrix' in n:return np.asarray(n['matrix'],float).reshape(4,4).T
    m=np.eye(4);m[:3,:3]=qmatrix(n.get('rotation',[0,0,0,1]))@np.diag(n.get('scale',[1,1,1]));m[:3,3]=n.get('translation',[0,0,0]);return m

class Gltf:
    def __init__(self,path):
        self.path=Path(path);raw=self.path.read_bytes();self.sha=hashlib.sha256(raw).hexdigest()
        assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw))
        n,typ=struct.unpack_from('<I4s',raw,12);assert typ==b'JSON'
        self.doc=json.loads(raw[20:20+n]);b,typ=struct.unpack_from('<I4s',raw,20+n);assert typ==b'BIN\0'
        self.bin=bytearray(raw[28+n:28+n+b])
        self.nodes=self.doc['nodes'];self.parents={c:i for i,no in enumerate(self.nodes) for c in no.get('children',[])}
        self.names={no.get('name'):i for i,no in enumerate(self.nodes)}
        self.local=[transform(no) for no in self.nodes];self.rest=self.global_matrices(self.local)
    def global_matrices(self,local):
        g={}
        def find(i):
            if i not in g:g[i]=find(self.parents[i])@local[i] if i in self.parents else local[i]
            return g[i]
        return np.asarray([find(i) for i in range(len(local))])
    def acc(self,index):
        a=self.doc['accessors'][index]
        if 'sparse' in a:raise ValueError('sparse accessors not supported in sealed input')
        v=self.doc['bufferViews'][a['bufferView']];dt=np.dtype(DTYPES[a['componentType']]);num=COMPONENTS[a['type']]
        arr=np.ndarray((a['count'],num),dt,buffer=self.bin,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',dt.itemsize*num),dt.itemsize))
        return arr.astype(float)/np.iinfo(dt).max if a.get('normalized') else arr.copy()
    def node(self,name):
        if name not in self.names:raise ValueError('missing pinned asset node '+name)
        return self.nodes[self.names[name]]
    def mesh(self,name):return self.doc['meshes'][self.node(name)['mesh']]
    def positions(self,name,primitive=0):return self.acc(self.mesh(name)['primitives'][primitive]['attributes']['POSITION']).astype(float)
    def skin_matrices(self,name,globals):
        n=self.node(name);skin=self.doc['skins'][n['skin']]
        ibm=self.acc(skin['inverseBindMatrices']).reshape((-1,4,4)).transpose(0,2,1)
        return globals[skin['joints']]@ibm
    def skin_points(self,name,globals,primitive=None):
        mats=self.skin_matrices(name,globals);p=self.mesh(name)['primitives']
        out=[]
        for i,v in enumerate(p):
            if primitive is not None and i!=primitive:continue
            a=v['attributes'];out.append(deform(self.acc(a['POSITION']),self.acc(a['JOINTS_0']),self.acc(a['WEIGHTS_0']),mats))
        return np.concatenate(out)
    def animation(self,name):
        found=[a for a in self.doc.get('animations',[]) if a['name']==name]
        if len(found)!=1:raise ValueError('expected exactly one animation: '+name)
        return found[0]
    def anim_range(self,anim):
        times=np.concatenate([self.acc(s['input']).ravel() for s in anim['samplers']])
        return float(times.min()),float(times.max())
    def anim_pose(self,anim,t):
        attrs=[{'translation':n.get('translation',[0,0,0]),'rotation':n.get('rotation',[0,0,0,1]),'scale':n.get('scale',[1,1,1])} for n in self.nodes]
        for c in anim['channels']:
            ns=c['target']['node'];path=c['target']['path'];s=anim['samplers'][c['sampler']]
            if path not in attrs[ns]:continue
            times=self.acc(s['input']).ravel();values=self.acc(s['output'])
            j=int(np.clip(np.searchsorted(times,t,side='right')-1,0,len(times)-1))
            mode=s.get('interpolation','LINEAR')
            if mode not in ['LINEAR','STEP']:raise ValueError('unexpected animation interpolation '+mode)
            if j==len(times)-1 or mode=='STEP':val=values[j]
            else:
                ratio=float(np.clip((t-times[j])/(times[j+1]-times[j]),0.,1.))
                val=slerp(values[j],values[j+1],ratio) if path=='rotation' else values[j]*(1-ratio)+values[j+1]*ratio
            attrs[ns][path]=val.tolist()
        return self.global_matrices([self.local[i] if 'matrix' in self.nodes[i] else transform(a) for i,a in enumerate(attrs)])

def deform(pos,joints,weights,mats):
    vec=np.c_[np.asarray(pos,float),np.ones(len(pos))]
    return np.einsum('nkij,nj,nk->ni',mats[np.asarray(joints,int)],vec,np.asarray(weights,float))[:,:3]

def rest_from_pose(point,joints,weights,mats):
    """Inverse weighted skinning for a garment tailored in the seated pose."""
    mix=np.einsum('k,kij->ij',np.asarray(weights,float),mats[np.asarray(joints,int)])
    if abs(np.linalg.det(mix))<1e-6:raise ValueError('singular garment binding')
    return (np.linalg.inv(mix)@np.r_[point,1.])[:3]

def pose_rider(human,feet,hands,torso_roll=0.):
    local=[m.copy() for m in human.local]
    def globals():return human.global_matrices(local)
    def point(name):return globals()[human.names[name],:3,3]
    def apply_world_rotation(name,rot):
        i=human.names[name];g=globals();m=g[i].copy();m[:3,:3]=rot@m[:3,:3]
        local[i]=np.linalg.inv(g[human.parents[i]])@m
    def aim(a,b,target):
        apply_world_rotation(a,aim_rotation(point(b)-point(a),np.asarray(target)-point(a)))
    def chain(a,b,c,d,end,target,pole):
        start=point(a);l1=np.linalg.norm(point(b)-start)+np.linalg.norm(point(c)-point(b));l2=np.linalg.norm(point(d)-point(c))+np.linalg.norm(point(end)-point(d))
        bend=two_link(start,target,l1,l2,pole)
        aim(a,b,bend);aim(b,c,bend);aim(c,d,target);aim(d,end,target)
        error=float(np.linalg.norm(point(end)-target))
        if error>.001:raise ValueError(('limb fit',a,error))
        return error,point(c)
    if torso_roll:
        apply_world_rotation('spine04',rotation([0,0,1],torso_roll))
        apply_world_rotation('head',rotation([0,0,1],-torso_roll*.45))
    metrics={}
    for sign,L in [(1,'L'),(-1,'R')]:
        error,knee=chain(*[n+'.'+L for n in ['upperleg01','upperleg02','lowerleg01','lowerleg02','foot']],feet[L],[sign*.85,0,1])
        metrics['ankle_'+L]=error;metrics['knee_'+L]=knee
        foot=point('foot.'+L);aim('foot.'+L,'toe2-1.'+L,foot+[sign*.04,-.07,.18])
        error,elbow=chain(*[n+'.'+L for n in ['upperarm01','upperarm02','lowerarm01','lowerarm02','wrist']],hands[L],[sign*.40,-.75,-.08])
        wrist=point('wrist.'+L)
        # A loose riding grip: knuckles forward and down, with fingers
        # curling back toward the palm rather than an open reaching hand.
        aim('wrist.'+L,'metacarpal1.'+L,wrist+[sign*.015,-.065,.12])
        for finger in range(2,6):
            for joint,angle in ((1,.23),(2,.30)):
                a=f'finger{finger}-{joint}.{L}'
                b=f'finger{finger}-{joint+1}.{L}'
                direction=unit(point(b)-point(a))
                inward=unit(wrist-point(a))
                axis=np.cross(direction,inward)
                if np.linalg.norm(axis)>1e-5:
                    apply_world_rotation(a,rotation(axis,angle))
        metrics['wrist_'+L]=error;metrics['elbow_'+L]=elbow
    for a,b in zip(local,human.local):
        if np.max(np.abs(a[:3,3]-b[:3,3]))>1e-6:raise ValueError('bone positions changed')
    return local,globals(),metrics

def saddle_reference(horse,scale=.86):
    p=horse.positions('Bay_Horse_Body')
    back=p[(np.abs(p[:,0])<.10)&(np.abs(p[:,2]+.15)<.07)]
    if len(back)<8:raise ValueError('insufficient actual back vertices')
    y=float(np.max(back[:,1]))
    return np.array([0,y+.13/scale,-.15]),y,len(back)

def attachment(rest_spine,pose_spine,seat_reference,scale,root):
    """Current wrapper-local rider transform; rotation delta keeps scale 1."""
    anchor=np.linalg.inv(rest_spine)@np.r_[seat_reference,1.]
    seat=(pose_spine@anchor)[:3]*scale
    delta=pose_spine[:3,:3]@np.linalg.inv(rest_spine[:3,:3])
    u,_,v=np.linalg.svd(delta);delta=u@v
    if np.linalg.det(delta)<0:raise ValueError('invalid saddle orientation')
    return delta,seat-delta@root

def envelope_penetration(vertices,torso,margin=.012):
    """Conservative cross-section elliptic torso envelope; NOT exact collisions.
    Bins actual posed horse vertices along longitudinal slices, then reports
    penetration beyond margin. Actual engine mesh review remains mandatory.
    """
    vertices,torso=np.asarray(vertices,float),np.asarray(torso,float)
    if len(torso)<100:raise ValueError('insufficient torso samples')
    edges=np.linspace(torso[:,2].min(),torso[:,2].max(),25);depth=np.zeros(len(vertices))
    for lo,hi in zip(edges[:-1],edges[1:]):
        sample=torso[(torso[:,2]>=lo-.018)&(torso[:,2]<hi+.018)]
        mask=(vertices[:,2]>=lo)&(vertices[:,2]<hi)
        if len(sample)<8 or not np.any(mask):continue
        xx,yy=sample[:,0],sample[:,1]
        center=np.array([(xx.min()+xx.max())/2,(yy.min()+yy.max())/2])
        radius=np.array([(xx.max()-xx.min())/2,(yy.max()-yy.min())/2])
        if min(radius)<.02:continue
        q=(vertices[mask,:2]-center)/radius
        radial=np.sqrt(np.sum(q*q,axis=1))
        depth[mask]=np.maximum(0.,(1.-radial)*min(radius)-margin)
    return {'count':int(np.count_nonzero(depth)),'vertices':len(vertices),'deep_count':int(np.count_nonzero(depth>.018)),'max_depth_m':float(depth.max(initial=0.))}
