"""CMU captured gait normalization; only the fitted game character is exported.
CMU: https://mocap.cs.cmu.edu/ (free commercial-product use, no standalone data resale).
"""
import math,re
from pathlib import Path
import numpy as np

def rotation(axis,rad):
    c,s=math.cos(rad),math.sin(rad)
    if axis=="X":return np.array([[1.,0,0],[0,c,-s],[0,s,c]])
    if axis=="Y":return np.array([[c,0,s],[0,1.,0],[-s,0,c]])
    return np.array([[c,-s,0],[s,c,0],[0,0,1.]])

def read_bvh(path):
    data=Path(path).read_text();header,motion=data.split("MOTION",1)
    tok=re.findall(r"\{|\}|[^\s{}]+",header);joints=[];channels=0;i=0
    def joint(parent):
        nonlocal i,channels
        tag=tok[i];i+=1
        if tag=="End":
            i+=1;assert tok[i]=="{";i+=1
            while tok[i]!="}":i+=1
            i+=1;return
        name=tok[i];i+=1;assert tok[i]=="{";i+=1
        assert tok[i]=="OFFSET";i+=1;off=np.array(list(map(float,tok[i:i+3])));i+=3
        assert tok[i]=="CHANNELS";n=int(tok[i+1]);i+=2;ch=tok[i:i+n];i+=n
        idx=len(joints);joints.append((name,parent,off,ch,channels));channels+=n
        while tok[i]!="}":joint(idx)
        i+=1
    assert tok[0]=="HIERARCHY";i=1;joint(-1)
    lines=[l.strip() for l in motion.splitlines() if l.strip()]
    frames=int(lines[0].split(":")[1]);dt=float(lines[1].split(":")[1])
    values=np.array([list(map(float,l.split())) for l in lines[2:]])
    assert values.shape==(frames,channels)
    pts=np.zeros((frames,len(joints),3));rot=np.zeros((frames,len(joints),3,3))
    for f,row in enumerate(values):
        for j,(n,p,off,chs,k) in enumerate(joints):
            r=np.eye(3);t=off.copy()
            for ch,x in zip(chs,row[k:k+len(chs)]):
                if ch.endswith('position'):t['XYZ'.index(ch[0])]+=x
                elif ch.endswith('rotation'):r=r@rotation(ch[0],math.radians(x))
            if p<0:pts[f,j]=t;rot[f,j]=r
            else:pts[f,j]=pts[f,p]+rot[f,p]@t;rot[f,j]=rot[f,p]@r
    return {n:pts[:,j] for j,(n,*_) in enumerate(joints)},dt

def extract(path,running):
    joints,dt=read_bvh(path);hip=joints['Hips']
    left=(joints['LeftUpLeg']-joints['RightUpLeg']).mean(axis=0)
    left[1]=0;left/=np.linalg.norm(left);front=np.cross(left,[0,1,0])
    displacement=hip[-10:].mean(axis=0)-hip[:10].mean(axis=0)
    if float(front@displacement)<0:front=-front
    transform=np.stack([left,-front,[0,1,0]],axis=0);shift=hip.copy();shift[:,1]=0
    leg=np.linalg.norm(joints['LeftLeg']-joints['LeftUpLeg'],axis=1).mean()+np.linalg.norm(joints['LeftFoot']-joints['LeftLeg'],axis=1).mean()
    scale=.79/leg
    values={name:(p-shift)@transform.T*scale for name,p in joints.items()}
    foot=values['LeftFoot'];count=len(foot)
    minima=[i for i in range(3,count-3) if foot[i,1]==min(foot[i-3:i+4,1]) and foot[i,2]<np.median(foot[:,2])]
    choices=[]
    for a in minima:
        for b in minima:
            T=(b-a)*dt
            if not ((.48<T<1.0) if running else (.75<T<1.6)):continue
            error=sum(float(np.linalg.norm(values[n][a]-values[n][b])) for n in ('LeftFoot','RightFoot','LeftHand','RightHand'))
            choices.append((error+.0002*abs((a+b)/2-count/2),a,b))
    if not choices:raise ValueError('No steady gait cycle in pinned take')
    error,a,b=min(choices);cycle={}
    for name,seq in values.items():
        sub=seq[a:b+1].copy()
        sub-=np.linspace(0,1,len(sub))[:,None]*(sub[-1]-sub[0]);cycle[name]=sub
    lowest=min(cycle['LeftFoot'][:,2].min(),cycle['RightFoot'][:,2].min())
    for seq in cycle.values():seq[:,2]+=.061-lowest
    print("CMU",Path(path).name,"steady frames",a,b,"seconds",(b-a)*dt,"closure error",error)
    return cycle,(b-a)*dt

def sample(cycle,name,t):
    p=cycle[name];t=min(1,max(0,t))*(len(p)-1);a=min(len(p)-2,int(t));return p[a]*(1-(t-a))+p[a+1]*(t-a)
