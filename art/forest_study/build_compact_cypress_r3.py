"""Original compact 3D cypress-inspired evergreen for a new forest region.
No changes to approved village trees or live scenes. Real detached branchlet
geometry, textured trunk, three distance bands, shared material sources."""
import bpy,sys,pathlib,math,random,json,hashlib,struct
from mathutils import Vector
from math import pi,sin,cos
args=sys.argv[sys.argv.index('--')+1:];cache,out=map(pathlib.Path,args[:2]);out.mkdir(parents=True,exist_ok=True)
pins=json.loads((pathlib.Path(__file__).resolve().parent/'PINE-BARK-PINS.json').read_text())
for n,p in pins['files'].items():
 raw=(cache/n).read_bytes();assert len(raw)==p['size'] and hashlib.md5(raw).hexdigest()==p['md5'] and hashlib.sha256(raw).hexdigest()==p['sha256']
def make_materials():
 bark=bpy.data.materials.new('Wood_Bark_CC0');bark.use_nodes=True
 bs=bark.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.86
 def tex(filename,noncolor=False):
  n=bark.node_tree.nodes.new('ShaderNodeTexImage');n.image=bpy.data.images.load(str(cache/filename),check_existing=True)
  if noncolor:n.image.colorspace_settings.name='Non-Color'
  return n
 diff=tex('pine_bark_diff_1k.jpg');norm=tex('pine_bark_nor_gl_1k.jpg',True);rough=tex('pine_bark_rough_1k.jpg',True)
 normal=bark.node_tree.nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.78
 bark.node_tree.links.new(diff.outputs['Color'],bs.inputs['Base Color']);bark.node_tree.links.new(norm.outputs['Color'],normal.inputs['Color']);bark.node_tree.links.new(normal.outputs['Normal'],bs.inputs['Normal']);bark.node_tree.links.new(rough.outputs['Color'],bs.inputs['Roughness'])
 leaves=bpy.data.materials.new('Evergreen_Scale_Sprays');leaves.use_nodes=True
 bs=leaves.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.88
 vc=leaves.node_tree.nodes.new('ShaderNodeVertexColor');vc.layer_name='NeedleTint';leaves.node_tree.links.new(vc.outputs[0],bs.inputs['Base Color'])
 leaves.diffuse_color=(.065,.15,.045,1)
 return bark,leaves
class Builder:
 def __init__(self):self.v=[];self.f=[];self.uv=[];self.cl=[]
 def add(self,p,uv=(0.,0.),color=(1.,1.,1.,1.)):
  n=len(self.v);self.v.append(tuple(p));self.uv.append(uv);self.cl.append(color);return n
 def face(self,*idx):self.f.append(tuple(idx))
 def obj(self,name,mat,leaf=False):
  mesh=bpy.data.meshes.new(name);mesh.from_pydata(self.v,[],self.f);mesh.update()
  obj=bpy.data.objects.new(name,mesh);bpy.context.scene.collection.objects.link(obj);mesh.materials.append(mat)
  uv=mesh.uv_layers.new(name='UVMap')
  for p in mesh.polygons:
   p.use_smooth=True  # leaves are disconnected, preserving actual folded geometry
   for li in p.loop_indices:uv.data[li].uv=self.uv[mesh.loops[li].vertex_index]
  if leaf:
   c=mesh.color_attributes.new(name='NeedleTint',type='FLOAT_COLOR',domain='POINT')
   for i,val in enumerate(self.cl):c.data[i].color=val
  return obj
def basis(d):
 d=d.normalized();u=d.cross(Vector((0,0,1)))
 if u.length<1e-6:u=d.cross(Vector((0,1,0)))
 u.normalize();v=d.cross(u).normalized();return d,u,v
def tube(b,pts,radii,sides,seed):
 r=random.Random(seed);u_offset=r.random()
 rows=[];length=0.
 for i,(p,rad) in enumerate(zip(pts,radii)):
  if i:length+=(p-pts[i-1]).length
  d=(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)])
  d,u,v=basis(d)
  row=[]
  for j in range(sides+1):
   a=2*pi*j/sides;shape=1+.055*sin(j*4.73+seed)
   q=p+(u*cos(a)+v*sin(a))*rad*shape
   row.append(b.add(q,(u_offset+j/sides,length/.72)))
  rows.append(row)
 for a,z in zip(rows,rows[1:]):
  for j in range(sides):b.face(a[j],a[j+1],z[j+1],z[j])
def needle(b,p,d,l,w,col):
 # A microscopic actual folded scale leaf. No billboards or opaque
 # placeholder canopy spheres; paired branchlets make the crown volume.
 d,u,v=basis(d);tip=p+d*l;mid=p+d*l*.52;left=mid+u*w;right=mid-u*w;ridge=mid+v*w*.27
 a,z,x,y,k=[b.add(q,color=col if i!=4 else tuple(min(1,t*1.14) for t in col[:3])+(1.,)) for i,q in enumerate([p,tip,left,right,ridge])]
 b.face(a,x,k);b.face(x,z,k);b.face(a,k,y);b.face(k,z,y)
def externalize(path):
    # The original and lower-detail tree share exact texture bytes, not
    # duplicate images hidden inside separate GLBs. Keep buffer-view indices
    # stable; compact BIN payload around the externalized, unused image views.
    data=path.read_bytes()
    size,tag=struct.unpack_from('<II',data,12)
    assert tag==0x4E4F534A
    doc=json.loads(data[20:20+size])
    cursor=20+size
    bin_size,bin_tag=struct.unpack_from('<II',data,cursor)
    assert bin_tag==0x004E4942
    src=data[cursor+8:cursor+8+bin_size]
    views=doc['bufferViews']
    excluded=set()
    shared=path.parent/'shared_textures'
    shared.mkdir(exist_ok=True)
    for im in doc.get('images',[]):
        if 'bufferView' not in im:continue
        index=im.pop('bufferView')
        view=views[index]
        offset=view.get('byteOffset',0)
        payload=src[offset:offset+view['byteLength']]
        mime=im.get('mimeType','')
        suffix='.png' if mime=='image/png' else '.jpg' if mime=='image/jpeg' else None
        if suffix is None:raise RuntimeError('Unexpected embedded texture '+mime)
        target=shared/(hashlib.sha256(payload).hexdigest()+suffix)
        if not target.exists():target.write_bytes(payload)
        assert target.read_bytes()==payload
        im['uri']='shared_textures/'+target.name
        excluded.add(index)
    if not excluded:return
    rebuilt=bytearray()
    for i,v in enumerate(views):
        assert v.get('buffer',0)==0
        if i in excluded:
            # Original texture-only view is now unused. Leave a valid four
            # byte buffer span so all actual geometry accessor indices stay.
            v['byteOffset']=0;v['byteLength']=4
            continue
        old=v.get('byteOffset',0)
        raw=src[old:old+v['byteLength']]
        rebuilt.extend(b'\x00'*(-len(rebuilt)%4))
        v['byteOffset']=len(rebuilt)
        rebuilt.extend(raw)
    rebuilt.extend(b'\x00'*(-len(rebuilt)%4))
    assert len(rebuilt)>=4
    doc['buffers'][0]['byteLength']=len(rebuilt)
    j=json.dumps(doc,separators=(',',':')).encode()
    j+=b' '*(-len(j)%4)
    result=struct.pack('<III',0x46546C67,2,12+8+len(j)+8+len(rebuilt))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(rebuilt),0x004E4942)+rebuilt
    path.write_bytes(result)
    print('Shared original texture bytes:',path.name,len(excluded),'images; GLB',len(result),'bytes',flush=True)

def build(level):
 bpy.ops.wm.read_factory_settings(use_empty=True)
 bark,fol=make_materials();wood=Builder();leaf=Builder();rng=random.Random(73259)
 h=4.22
 pts=[Vector((.055*sin(i*.8),.037*sin(i*.57),h*i/16)) for i in range(17)]
 radii=[.085*(1-i/16)**1.1+.007 for i in range(17)]
 tube(wood,pts,radii,12 if level==0 else 8 if level==1 else 6,322)
 # Branches follow a continuous irregular narrow silhouette, with
 # considerable nonuniformity at edges and staggered vertical growth.
 count=[88,60,44,26][level];sprigs=[9,7,5,3][level];scales=[6,5,4,3][level]
 for sample in range(count):
  j=min(87,int((sample+.5)*88/count))
  # Same deterministic quasi-spiral crown distribution at every LOD.
  rr=random.Random(91005+j*313)
  t=(j+.5)/88
  angle=j*2.399963+rr.uniform(-.32,.32);d=Vector((cos(angle),sin(angle),0));side=Vector((-d.y,d.x,0))
  z=.37+3.77*t+rr.uniform(-.065,.065)
  envelope=.70*(max(.01,sin(pi*t))**.42)*(1.10-.47*t)
  reach=envelope*rr.uniform(.70,1.05)
  origin=Vector((.055*sin(z*3),.037*sin(z*2),z))
  joint=origin+d*reach*.47+Vector((0,0,rr.uniform(.025,.12)))
  end=origin+d*reach+Vector((0,0,rr.uniform(.06,.20)))+side*rr.uniform(-.07,.07)
  tube(wood,[origin,joint,end],[.019*(1-t)+.006,.011,.004],5 if level<2 else 4,j+12)
  for sp in range(sprigs):
   f=.13+.86*(sp+.5)/sprigs
   center=origin.lerp(end,f)
   tangent=side*(1 if sp%2 else -1)*rr.uniform(.28,.82)+d*rr.uniform(.12,.53)+Vector((0,0,rr.uniform(.75,1.75)))
   tangent.normalize()
   length=rr.uniform(.20,.39)*(1+.19*level)*(1-.27*t)
   finish=center+tangent*length
   if sp%3==0:tube(wood,[center,finish],[.003,.001],4,j*31+sp)
   # Several staggered tiny needle pairs in alternating planes, making
   # a cypress-like flattened scaly spray rather than broad leaf flags.
   _,u,v=basis(tangent)
   for k in range(scales):
    f=(k+.35)/scales;start=center.lerp(finish,f)
    cblend=rr.random();tint=1.0 if level<2 else .84
    base=((.034+.045*cblend)*tint,(.089+.080*cblend)*tint,(.025+.028*cblend)*tint,1.)
    for sign in (-1,1):
     vec=tangent*rr.uniform(.58,.94)+u*sign*rr.uniform(.28,.7)+v*rr.uniform(-.28,.28);vec.normalize()
     nl=rr.uniform(.063,.098)*(1+.25*level)*(1-.25*f)
     nw=rr.uniform(.014,.021)*(1+.30*level)
     needle(leaf,start,vec,nl,nw,base)
 # Irregular top twig, no abrupt bald flat end.
 for j in range(12 if level==0 else 7):
  ang=j*2.399963;d=Vector((cos(ang),sin(ang),.8)).normalized();p=Vector((0,0,h-.16+.10*j/12))
  needle(leaf,p,d,.105,.014,(.06,.13,.04,1.))
 w=wood.obj('Cypress_Trunk_and_Twigs',bark);f=leaf.obj('Cypress_Three_Dimensional_Scales',fol,True)
 for o in [w,f]:o.select_set(True)
 bpy.context.view_layer.objects.active=w
 filename=out/['cypress_near.glb','cypress_mid.glb','cypress_far.glb','cypress_overview.glb'][level]
 bpy.ops.export_scene.gltf(filepath=str(filename),export_format='GLB',export_animations=False,export_attributes=True,export_vertex_color='ACTIVE')
 total=0
 for o in [w,f]:o.data.calc_loop_triangles();total+=len(o.data.loop_triangles)
 externalize(filename)
 print('CYPRESS_LOD',level,total,filename.stat().st_size,flush=True)
 return {'level':level,'triangles':total,'bytes':filename.stat().st_size}
rows=[]
for level in range(4):rows.append(build(level))
(out/'cypress-review.json').write_text(json.dumps({'review_only':True,'source_bark':'Poly Haven CC0 pine_bark','geometry':'original procedural scale foliage','levels':rows},indent=2))
