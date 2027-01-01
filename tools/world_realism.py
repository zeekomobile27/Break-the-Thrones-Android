"""Deterministic desert landscape & foliage mesh generation; no third-party geometry.
Position frame matches the original authoritative LOTV source pack (Y up, metres).
All texture maps below are public-domain CC0 from Poly Haven and individually pinned.
"""
from pathlib import Path
import concurrent.futures
import hashlib
import math
import random
import subprocess

# SHA-256 pins of the retrieved source images, independently compared with the official API MD5.
# Fetch only these public textures; no account or dependency installation.
TEXTURE_ASSETS = {
    'marble_01': ('b10dabea976d68baa976a0d4e8dac58789df8d26a1b50697f320106f1b00a229','77c2a9b549a6a408659f8197be91945aeb0abc33e697f1dd2ce24ee8dc7c2bc0','a3e9f373d22aebc449af73f6a18c9817e2146f17e567a083609ba8fbb62a72f5'),
    'white_plaster_02': ('a1ebbe091bd1ae93d2abd5de8d69f9003a8d0ee6532bcf9a87c2492c97051f23', 'eb572ca3630d5bfde72e2601b1f02412da23ca005cd19384dced8690be4cb783', '4ff1fe957cd161b07f721fe6c28a9459c8c2e8ec65627a26c16e483a07c80d85'),
    'leafy_grass': ('cfa40bc9d9417d1852db8753a8d5917f110c40101179f63543c382e39bc05e4a', '832328216adc0a7e1f70a31d5ee48c9ab7f2152d83816122736cf42ac4b2ebd6', '0c2a1d91aacb8e54a496051b59854e51e456fe858abeade778e308359ef16463'),
    'plaster_stone_wall_01': ('53f220d923dca17a209b64695c1edbdb7e3fa945a4e1965263dabeef75fa36e1', '21a9eda84881c603773bc856d9ed709551a8e55c0527ce3c30b208e1d92a3a45', '4156e5d34e86b9cd0640ea5b4f4033da46a3016e5044f5f9267dca9b32c169bc'),
    'rustic_stone_wall': ('6e9ab9ab9a406f9d47efcf9224d09f06b3b22e88053d8eb6d0e8a78cf4ec66d9', 'c5af47086405e28c6979a88b23b46533d6eec33323560ed4dcabfe3bed50cf41', 'ccad2bc01491ef275fdfe2496f1a1da15612ce2746e42c12b92f298bad3bfc8d'),
    'palm_tree_bark': ('38da1d987ea88af120cedd66ad7d2f26ea3351d23c061e7d22bebc37ed22d9ef', '37fb300d7db0b3c6de701d533c6fdf0ec7a1028f244813eee63c9a63a867257d', '60e84bf7bdd366509d9176fdce72abfdf50da0975bf1d01b5469d20468e8232a'),

    'sand_01': ('a73b90eaa6d675ef57e7d48a8cf23e1f412e353ab2e29cf73930b8ecd4e76875', '73984aecdc35b1ffbc322d64b7f8d8165b06970d11f37dd47010609fcb532704', 'ccb179b12c56a9032d60e4f4e2da690b3612a58e1784eb14576372690cdcd1cb'),
    'rough_plaster_03': ('0d4eb2248bbef9637e6a9e6a636e93e3d533f5c434103eaa35f023f51444b81f', 'cac1933d0f981325eb8035c9d0df6a056de6fd4e60cc1a52eff42c47fedd6463', '91eab98aa1dd5efd311dd21f633a0bdf1f115ba5e631a7b1c209b5ba6dd34754'),
    'sandstone_blocks_04': ('a1399a26a60b5024a832c8dd0f1a27bc7ad6c4d06fd60143d803ff6d93b778ed', '4acdd23064d6fc7e31a5512d96adb21880f58899d100a01fd9fd62af61efe6d0', 'cc6f9dcf548074bb96680188f2714f66f43b94963c1d16292b2d477a92427eb2'),
    'cliff_side': ('5c6858541108fc34e5726ecf4d8d942d6301155c489e7341619260f2909570c5', '28583860810a7d6d8ffddeaaff463408fc580338fd5a92c67b058207e75375a3', '9d62079c5fc52d1a0dc659d2ad7f807e489dea18b5cb1a130bcea276fdc9f550'),
    'bark_brown_02': ('920fa0bed0c9d78c1d530e99795113afd532d7db746de440f4a85d7c83ed0f1a', '0d5e691e8ad8bcd093a3587887fda2a6b4a948b5708a4f256f7919584c6eb857', '68125592de36e15bae7aa6db85c4d135aeb7e5653199ba226483a70f6d69837d'),
    'worn_rock_natural_01': ('ef6c74732c61974c5df7f0f7185e7d6a97308198bf10aec7a0e95e953a617d9e', '77a5d3f833aa9613581a5c6ef11422923c04b529f893a16d25704529be7386dc', '6a96e1a9a86942d3a19fc332e1c0050390a34e7814ce20865a44c3916bd9b428'),
    'wood_planks_dirt': ('230bb4aabaebde24ead3ae593a48f8f45e93705aaf3cfdc438589bb49c2a7af3', '877bf561c0bc83a583238c5133c221026ff25052f8f567174c6b285af4b74f0e', 'f9b706729bb727d3eeab4794f18d3c4df43760d580342bf28fe8f3f09a68c5e9'),
    'hessian_230': ('ef9ac1a0129b6d0f44b6d5beb68db7be7a0adf11e09fe52fd2cdc9370b27d4ba', '6d5a6d23c880dbaae98477ed33dbd5d7c0eeda910a39319aec2d0014892974aa', '469ea3c219147ba83d7a650d7769cc43f25b5e3d8ea8ae4e5e89e7226a32658a'),
    'dirt_aerial_03': ('963ae022dcc8af3e2c3c7ba0e055b761e3855ecd7a224e0bbd9434bc22532b58', 'eba2aec73ace64160fe51f23b299fed7d619e600d1c0241c42d464dffb010c86', '1399513b2983430914225ba3a63368952f7e1bdb8962f06c29a5817fd4ef808e'),
}
MAP_KINDS = ('diff','nor_gl','rough')
def fetch_maps(cache: Path):
    cache.mkdir(parents=True, exist_ok=True)
    def fetch(task):
        a,k,h=task
        path=cache/f'{a}_{k}_1k.jpg'
        def valid():
            return path.exists() and hashlib.sha256(path.read_bytes()).hexdigest()==h
        if not valid():
            url=f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{a}/{a}_{k}_1k.jpg'
            tmp=path.with_suffix('.download')
            subprocess.run(['curl','-fLsS','--retry','3','--connect-timeout','15','--max-time','90','-o',str(tmp),url],check=True)
            if hashlib.sha256(tmp.read_bytes()).hexdigest()!=h:
                tmp.unlink(missing_ok=True)
                raise RuntimeError('CC0 asset checksum mismatch: '+a+' '+k)
            tmp.replace(path)
        return (a,k),path.read_bytes()
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as e:
        return dict(e.map(fetch, [(a,k,h) for a,hs in TEXTURE_ASSETS.items() for k,h in zip(MAP_KINDS,hs)]))

# map key, texture repeat in metres, linear albedo tint, normal strength
MATERIALS={
    'LOTV_RefMarble': ('marble_01', 1.5, (.98,.97,.94), 0.12),
    'LOTV_RefStone': ('sandstone_blocks_04', 1.85, (.87,.82,.73), 0.12),
    'LOTV_RefMortar': ('rustic_stone_wall', 1.48, (.78,.74,.65), 0.13),
    'LOTV_RefLime': ('white_plaster_02', 1.6, (1.,.99,.95), 0.045),
    'LOTV_RefRoof': ('sandstone_blocks_04', 2.7, (.90,.86,.78), 0.12),
    'LOTV_RefEarth': ('dirt_aerial_03', 3.7, (1.,.93,.82), 0.05),
    'LOTV_RefGrass': ('leafy_grass', 4., (.94,.99,.87), 0.18),
    'LOTV_RefMountain': ('worn_rock_natural_01', 4.8, (.96,.96,.96), 0.42),
    'LOTV_RefCanvas': ('hessian_230', 1.0, (.98,.84,.65), 0.11),
    'LOTV_StrategyMud': ('rough_plaster_03', 3.1, (0.83,0.72,0.58), 0.28),
    'LOTV_StrategyMudPale': ('rough_plaster_03', 2.6, (0.95,0.87,0.70), 0.24),
    'LOTV_StrategyRoof': ('sand_01', 2.7, (0.83,0.77,0.64), 0.24),
    'LOTV_StrategyEarth': ('sand_01', 3.2, (0.88,0.80,0.67), 0.27),
    'LOTV_Compacted_Earth': ('sand_01', 1.5, (0.92,0.88,0.78), 0.85),
    'LOTv_Adobe_Sand': ('plaster_stone_wall_01', 2.1, (0.78,0.72,0.61), 0.46),
    'LOTv_Adobe_Sunlit': ('plaster_stone_wall_01', 2.1, (0.86,0.79,0.68), 0.43),
    'LOTV_Ceiling_Reed': ('hessian_230', 0.7, (0.48,0.37,0.22), 0.42),
    'LOTV_Foundation_Stone': ('rustic_stone_wall', 1.0, (0.76,0.70,0.60), 0.6),
    'LOTV_Limestone': ('sandstone_blocks_04', 1.6, (0.91,0.87,0.80), 0.7),
    'LOTV_WeatheredLimestone': ('worn_rock_natural_01', 0.75, (0.88,0.83,0.76), 0.9),
    'LOTV_Distant_sandstone': ('cliff_side', 6.0, (0.85,0.81,0.74), 1.0),
    'LOTV_Aged_Acacia': ('wood_planks_dirt', 0.9, (0.68,0.51,0.38), 0.75),
    'LOTV_Aged_Acacia_Light': ('wood_planks_dirt', 0.9, (0.93,0.80,0.61), 0.65),
    'LOTV_Date_Bark': ('palm_tree_bark', 0.9, (0.72,0.65,0.50), 0.8),
    'LOTV_Sackcloth': ('hessian_230',0.30,(0.95,0.88,0.76),0.6),
    'LOTV_Irrigated_soil': ('dirt_aerial_03',1.4, (0.7,0.55,0.35),0.7),
}
def add(a,b):return tuple(x+y for x,y in zip(a,b))
def sub(a,b):return tuple(x-y for x,y in zip(a,b))
def mul(a,x):return tuple(v*x for v in a)
def cross(a,b):return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def unit(a):
    d=math.sqrt(sum(v*v for v in a))
    return tuple(v/d for v in a) if d>1e-12 else (0,1,0)
def fade(t): return t*t*(3-2*t)
def lerp(a,b,t):return a*(1-t)+b*t
def noise(x,z,seed=0):
    ix=math.floor(x); iz=math.floor(z); u=fade(x-ix); v=fade(z-iz)
    def h(i,j):
        n=(i*374761393+j*668265263+seed*1442695041)&0xffffffff
        n=((n^(n>>13))*1274126177)&0xffffffff
        return ((n^(n>>16))&65535)/32767.5-1
    return lerp(lerp(h(ix,iz),h(ix+1,iz),u),lerp(h(ix,iz+1),h(ix+1,iz+1),u),v)
def fbm(x,z,seed=0,n=5):
    val=0.;amp=0.5
    for i in range(n):
        val+=amp*noise(x,z,seed+i*9)
        x,z=x*1.97+12.37,z*2.03-7.49;amp*=0.5
    return val

def terrain_mesh():
    # Undulating sandstone ridges formed in two terrain belts, rather than planar triangular silhouettes.
    # Surface remains outside server walking area; a flat inset below the original terrain avoids gaps.
    N=145; extent=108.; step=extent*2/(N-1)
    def height(x,z):
        dist=math.hypot(x,z)
        # distance to rectangular village, so no visual elevation beneath any authoritative playable surface
        d=max(abs(x)-25,abs(z+0.5)-24,0)
        if d<=0:return -0.20
        skirt=fade(min(d/15,1.))
        # directional peaks form spurs and winding gullies
        a=math.atan2(z,x)
        radial=59.+4.5*math.sin(a*4+.5)+5.8*math.sin(a*7-2.6)+3.2*math.sin(a*13+1.1)
        crest=math.exp(-((dist-radial)/17.5)**2)
        rear=math.exp(-((dist-(91+7*math.sin(a*5+1)))/27.)**2)
        mask=0.45+0.30*math.sin(a*3-1)+0.19*math.sin(a*9+2.0)+0.10*math.sin(a*17+1.)
        shape=(20+8*fbm(x*.06,z*.06,17))*crest*max(.25,mask)+(22+10*fbm(x*.05,z*.05,13))*rear
        erosion=2.8*fbm(x*.23,z*.18,55)+1.6*fbm(x*.55,z*.55,13)
        return -0.2+skirt*max(-.05,shape+erosion*(.25+.75*max(crest,rear)))
    verts=[]; colors=[]; heights=[]
    for j in range(N):
        z=-extent+j*step
        for i in range(N):
            x=-extent+i*step;y=height(x,z)
            n=unit((height(x-.28,z)-height(x+.28,z),.56,height(x,z-.28)-height(x,z+.28)))
            # UV follows real ground metres; cliff sides receive naturally stretched strata
            verts.append((x,y,z,*n,x/8,z/8))
            g=fbm(x*.19,z*.19,3)
            shade=max(.48,min(1.05,.83+g*.29))
            colors.append((shade*1.02,shade,shade*.90,1.))
            heights.append(y)
    indices=[]
    for j in range(N-1):
        for i in range(N-1):
            a=j*N+i;b=a+1;c=a+N;d=c+1
            # Ensure original ground plane in the village is the visible surface.
            if max(heights[k] for k in (a,b,c,d))<-.14:continue
            indices.extend((a,c,b,b,c,d))
    # apron: textured sand extends continuously underneath hinterlands
    apron=[(-108.,-.19,-108.,0.,1.,0.,-72.,-72.),(-108.,-.19,108.,0.,1.,0.,-72.,72.),
           (108.,-.19,-108.,0.,1.,0.,72.,-72.),(108.,-.19,108.,0.,1.,0.,72.,72.)]
    # Subdivide the original walkable plane for broad compacted-earth variation. This is a
    # visual replacement only: the authoritative collider remains an unchanged flat surface.
    ground=[]; ground_color=[]; ground_index=[]
    GX,GZ=89,83
    for j in range(GZ):
        z=-23+45*j/(GZ-1)
        for i in range(GX):
            x=-24+48*i/(GX-1)
            f=fbm(x*.105,z*.105,165,n=4)
            # Slightly lighter and more worn paths through courtyard and market.
            traffic=max(math.exp(-(z/2.6)**2), math.exp(-(x/2.8)**2))
            g=max(.72,min(1.0,.91+.19*f+.035*traffic))
            ground.append((x,-.026,z,0.,1.,0.,x/1.5,z/1.5))
            ground_color.append((g,g*.99,g*.96,1.))
    for j in range(GZ-1):
        for i in range(GX-1):
            a=j*GX+i;b=a+1;c=a+GX;d=c+1
            ground_index.extend((a,c,b,b,c,d))
    # Eroded outcrops and rubble at the exterior only, outside the authoritative
    # [-24,24] x [-23,22] control area. Sink feet into computed terrain (no floating props).
    # These small true rocks have non-spherical silhouettes and scanned weathered rock PBR.
    rock_mesh=Mesh(); rng=random.Random(301)
    for i in range(34):
        side=i%4;along=rng.uniform(-19.5,19.5)
        x=(26.4+rng.uniform(0,2.7))*(1 if side==0 else -1) if side<2 else along
        z=(25.0+rng.uniform(0,2.6))*(1 if side==2 else -1) if side>=2 else along
        y=height(x,z)-.10; radius=rng.uniform(.17,.53);rh=radius*rng.uniform(.55,.95)
        rings=[]
        for k,(frac,rr) in enumerate([(0,.64),(.27,.98),(.61,.82),(1,.25)]):
            pts=[]
            for j in range(11):
                a=math.tau*j/11
                r=rr*radius*(.88+.28*rng.random())
                pts.append((x+r*math.cos(a),y+rh*frac+rng.uniform(-.04,.04),z+r*.75*math.sin(a)))
            rings.append(pts)
        shade=rng.uniform(.70,.98)
        for k in range(3):
            for j in range(11):
                j2=(j+1)%11
                rock_mesh.quad(rings[k][j],rings[k+1][j],rings[k+1][j2],rings[k][j2],
                               (shade,shade*.97,shade*.88,1))
        for j in range(1,10):
            rock_mesh.triangle((rings[3][0],rings[3][j+1],rings[3][j]),((0,0),(1,1),(1,0)),
                               (shade,shade*.97,shade*.88,1))
    # Sparse arid bunchgrass between rocks, only beyond the village bounds.
    # Individual bent leaves rather than billboards; lightweight and weathered seasonal palette.
    scrub=Mesh()
    for i in range(30):
        x=(-26.1 if i%2==0 else 26.1)+rng.uniform(-.32,.32)
        z=-20.5+41*(i//2)/14+rng.uniform(-.35,.35)
        y=height(x,z)
        for j in range(13):
            a=j*2.39996+rng.uniform(-.2,.2)
            h=rng.uniform(.12,.34);w=rng.uniform(.008,.016)
            vx,vz=math.cos(a),math.sin(a)
            root=(x+vx*.025,y-.015,z+vz*.025)
            m=(x+vx*h*.22,y+h*.66,z+vz*h*.22)
            tip=(x+vx*h*.75,y+h*.86,z+vz*h*.75)
            col=(rng.uniform(.70,.95),rng.uniform(.64,.85),rng.uniform(.46,.70),1)
            ml=add(m,(-vz*w,0,vx*w));mr=add(m,(vz*w,0,-vx*w))
            scrub.triangle((root,ml,mr),((.5,0),(0,.65),(1,.65)),col)
            scrub.triangle((ml,tip,mr),((0,.65),(.5,1),(1,.65)),col)
    return [("LOTV_Distant_sandstone",verts,indices,colors),
            ("LOTV_Compacted_Earth",apron,[0,1,2,2,1,3],None),
            ("LOTV_Compacted_Earth",ground,ground_index,ground_color),
            ("LOTV_WeatheredLimestone",rock_mesh.v,rock_mesh.i,rock_mesh.c),
            ("LOTV_Dry_Grass",scrub.v,scrub.i,scrub.c)]

class Mesh:
    def __init__(self): self.v=[];self.i=[];self.c=[]
    def triangle(self,ps,uvs,col):
        n=unit(cross(sub(ps[1],ps[0]),sub(ps[2],ps[0])))
        k=len(self.v)
        self.v.extend((*p,*n,*uv) for p,uv in zip(ps,uvs))
        self.i.extend((k,k+1,k+2));self.c.extend([col]*3)
    def quad(self,a,b,c,d,col,uvs=None):
        uv=uvs or ((0,0),(1,0),(1,1),(0,1))
        self.triangle((a,b,c),uv[:3],col)
        self.triangle((a,c,d),(uv[0],uv[2],uv[3]),col)
    def tube(self,center_fn,radius_fn,rings,sides,col,seed):
        rng=random.Random(seed)
        # Quads smooth radially using individual vertex normals, except ring facets intentionally approximate bark plates.
        base=len(self.v)
        for j in range(rings+1):
            t=j/rings;p=center_fn(t);r=radius_fn(t)
            for k in range(sides+1):
                a=k*math.tau/sides;nv=(math.cos(a),0.,math.sin(a))
                q=add(p,mul(nv,r*(1+0.025*math.sin(5*a+4*t))))
                self.v.append((*q,*nv,k/sides*2,t*7))
                v=1+rng.uniform(-.08,.06);self.c.append(tuple(v*x for x in col[:3])+(1.,))
        for j in range(rings):
            for k in range(sides):
                a=base+j*(sides+1)+k;b=a+1;c=a+sides+1;d=c+1
                self.i.extend((a,c,b,b,c,d))
    def box(self,p,size,col,seed=0):
        x,y,z=p;w,h,d=[v*.5 for v in size]
        # angular chipped basalt/sandstone geometry, tiny bevels rather than visible cubes.
        rng=random.Random(seed)
        bevel=min(w,h,d)*.20
        ring=[(-w+bevel,-d), (w-bevel,-d), (w,-d+bevel),(w,d-bevel),
              (w-bevel,d),(-w+bevel,d),(-w,d-bevel),(-w,-d+bevel)]
        lo=[(x+a,y-h+rng.uniform(-bevel*.3,bevel*.3),z+b) for a,b in ring]
        hi=[(x+a*.99,y+h+rng.uniform(-bevel*.25,bevel*.25),z+b*.99) for a,b in ring]
        for j in range(8): self.quad(lo[j],hi[j],hi[(j+1)%8],lo[(j+1)%8],col)
        for j in range(1,7): self.triangle((hi[0],hi[j+1],hi[j]),((0,0),(1,1),(1,0)),col)

    def compact_architectural_box(self,p,size,col,seed=0):
        # Five exposed faces, with no bottom (same as authored box).
        # Preserve the exact footprint and hand-built seeded height
        # variation; retire only the four microscopic corner facets.
        x,y,z=p;w,h,d=[v*.5 for v in size]
        rng=random.Random(seed);bevel=min(w,h,d)*.20
        ring=[(-w,-d),(w,-d),(w,d),(-w,d)]
        lo=[(x+a,y-h+rng.uniform(-bevel*.3,bevel*.3),z+b) for a,b in ring]
        hi=[(x+a*.99,y+h+rng.uniform(-bevel*.25,bevel*.25),z+b*.99) for a,b in ring]
        for j in range(4):self.quad(lo[j],hi[j],hi[(j+1)%4],lo[(j+1)%4],col)
        self.quad(hi[0],hi[3],hi[2],hi[1],col)

def palm_mesh(seed, distant=False):
    rng=random.Random(seed); trunk=Mesh(); leaves=Mesh()
    H=rng.uniform(5.3,5.7)
    sway=rng.uniform(-.28,.27); offset=rng.uniform(-.15,.15)
    trunk.tube(lambda t:(sway*t*t,.02+t*H,offset*t*t),
               lambda t:(.23-.065*t+.04*math.exp(-t*18))*(1+.10*math.sin(t*math.pi*52)),(32 if distant else 84),(8 if distant else 12),(.96,.91,.84,1),seed)
    crown=(sway,H+.01,offset)
    # Husks and cut petiole roots at the base of the living crown.
    for j in range(12 if distant else 38):
        a=j*2.39996
        p=(crown[0]+.18*math.cos(a),H-.52+(j%9)*.065,crown[2]+.18*math.sin(a))
        trunk.box(p,(.15,.13,.17),(.83,.70,.51,1),seed+j)
    # Date-palm fronds: curved stems, lanceolate independent pinnae in graduated rows.
    # Older lower fronds droop, green new fronds rise. Fine modeled leaves rather than flat silhouettes.
    for j in range(22 if distant else 27):
        a=j*2.39996+rng.uniform(-.14,.14)
        direction=(math.cos(a),0.,math.sin(a));side=(-math.sin(a),0.,math.cos(a))
        L=rng.uniform(2.1,3.1)*(1-.017*max(j-11,0))
        rising=(j%3)*.27+.46
        arch=rng.uniform(.9,1.45)
        drop=rng.uniform(.7,1.35) if j<13 else rng.uniform(.05,.6)
        def spine(t):
            return add(crown,(direction[0]*L*t, rising*t+arch*math.sin(math.pi*t)-drop*t*t,direction[2]*L*t))
        col=(.28,.34,.14,1.) if j<7 else (.22,.38,.14,1.)
        last=None
        spine_count=10 if distant else 18
        for k in range(spine_count):
            t=k/(spine_count-1);p=spine(t);rad=.027*(1-t)+.004
            a0=add(p,mul(side,rad));b0=add(p,mul(side,-rad))
            if last: leaves.quad(last[0],last[1],b0,a0,(.39,.48,.19,1))
            last=(a0,b0)
        leaf_count=22 if distant else 34
        for k in range(leaf_count):
            t=.07+.88*k/(leaf_count-1)
            p=spine(t);tang=unit(sub(spine(min(1,t+.02)),spine(max(0,t-.02))))
            leaf_len=(.60+.24*rng.random())*(math.sin(math.pi*t)**.62+.12)*(1-.36*t)
            w=(.061 if distant else .036)*(.7+.3*math.sin(math.pi*t))
            for s in (-1,1):
                q=add(p,add(mul(side,s*leaf_len*.56),mul(tang,leaf_len*.35)))
                tip=add(p,add(mul(side,s*leaf_len*.92),add(mul(tang,leaf_len*.56),(0.,-leaf_len*.20,0.))))
                ridge=add(q,(0,.022,0))
                ql=add(q,mul(tang,w));qr=add(q,mul(tang,-w))
                sh=rng.uniform(.78,1.18)
                tint=(col[0]*sh,col[1]*sh,col[2]*sh,1)
                leaves.triangle((p,ql,ridge),((.5,0),(0,.5),(.5,.5)),tint)
                leaves.triangle((p,ridge,qr),((.5,0),(.5,.5),(1,.5)),tint)
                leaves.triangle((ql,tip,ridge),((0,.5),(.5,1),(.5,.5)),tint)
                leaves.triangle((ridge,tip,qr),((.5,.5),(.5,1),(1,.5)),tint)
    return [("LOTV_Date_Bark",trunk.v,trunk.i,trunk.c),("LOTV_Date_Palm",leaves.v,leaves.i,leaves.c)]

def masonry_details():
    rng=random.Random(233); mesh=Mesh()
    # Stone socle is placed within existing side/rear wall thickness, never occludes doors or walkable floor.
    for row in range(2):
        step=.43
        for side in (-1,1):
            for j in range(12):
                z=-2.52+j*step+(row*.10)
                if z>2.55:continue
                h=.13+rng.uniform(-.022,.025)
                m=rng.uniform(.78,1.08)
                mesh.box((side*2.905,.24+row*.15,z),(.16,h,step*.96),(m,m*.98,m*.94,1.),1000+j+row*50+side*400)
        for j in range(13):
            x=-2.71+j*step+row*.09
            m=rng.uniform(.78,1.05)
            mesh.box((x,.24+row*.15,2.635),(step*.94,.135,.16),(m,m*.98,m*.91,1),600+j+row*50)
    # Small raised plaster band details under roof edges and wooden beams visually supporting thick walls.
    return [("LOTV_WeatheredLimestone",mesh.v,mesh.i,mesh.c)]

def photo_uv(v,name):
    """Project planar masonry/cliff/soil detail in metres; retain authored wood & cloth grain UV."""
    if name not in MATERIALS:return v
    scale=MATERIALS[name][1]; x,y,z,nx,ny,nz,u,w=v
    if name in ('LOTV_Aged_Acacia','LOTV_Aged_Acacia_Light','LOTV_Date_Bark'):return v
    if abs(ny)>=max(abs(nx),abs(nz)):u,w=x/scale,z/scale
    elif abs(nx)>abs(nz):u,w=z/scale,y/scale
    else:u,w=x/scale,y/scale
    return (x,y,z,nx,ny,nz,u,w)

def weather_color(v,name):
    x,y,z,*_=v
    f=fbm(x*.66+y*.23,z*.66-y*.31,11,n=3)
    shade=.95+f*.20
    if name.startswith('LOTv_Adobe'):
        # Earth splashes and abrasion at the floor line; warmer sun-worn plaster above.
        splash=1-.25*math.exp(-max(0,y)*2.9)
        shade*=splash
    return (shade,shade*.99,shade*.95,1.)
