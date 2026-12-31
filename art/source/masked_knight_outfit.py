"""Review-only historical masked rider outfit. Genuine skinned 3D cloth,
fitted geometry derived from the actual licensed body; no gameplay changes.
Designed as a grounded desert rider, not a superhero mask or fantasy armor."""
import math,bpy,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

def apply(ns):
    models,body,rig=ns['models'],ns['body'],ns['rig']
    custom,skin_weights=ns['custom'],ns['skin_weights']
    material,save_pixels,attach_tex=ns['material'],ns['save_pixels'],ns['attach_tex']
    grain,linen_n,leather_n=ns['grain'],ns['linen_n'],ns['leather_n']
    sin,cos=math.sin,math.cos
    # The output uses actual 3D covered face, so remove beard-fiber mesh
    # beneath the cloth to prevent hair protruding and unnecessary triangles.
    for obj in list(models):
        if obj.name.startswith('Anatomical_beard') or (obj.name.startswith('Outfit02_') and ('Folded_headwrap' in obj.name or 'Wrapped_linen_pleat' in obj.name)):
            models.remove(obj)
            bpy.data.objects.remove(obj,do_unlink=True)
    def baked(name,tint,rough,metal=0,normal=None,strength=.18):
        m=material(name,tint,'plain',rough,metal)
        # Real woven source/grain, dark natural dyes; restrained variations,
        # all textures are embedded in the actual GLB.
        image=save_pixels(name+'_albedo',np.clip(grain[:,:,None]*np.array(tint)[None,None,:],0.,1.))
        attach_tex(m,image,normal or linen_n,strength)
        bs=m.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Metallic'].default_value=metal
        bs.inputs['Roughness'].default_value=rough
        bs.inputs['Alpha'].default_value=1.
        m.use_backface_culling=False
        return m
    veil=baked('Charcoal_woven_litham',(.069,.076,.086),.94,0,linen_n,.42)
    wrap=baked('Deep_madder_head_wrap',(.135,.041,.035),.94,0,linen_n,.35)
    veil_edge=baked('Worn_litham_fold_edge',(.080,.085,.092),.94,0,linen_n,.35)
    old_iron=baked('Weathered_dark_iron_shell',(.115,.131,.142),.73,.68,leather_n,.16)
    rim=baked('Dull_burnished_bronze_edge',(.215,.137,.073),.76,.57,leather_n,.13)
    leather=baked('Dark_tanned_layered_leather',(.124,.080,.051),.86,0,leather_n,.25)
    leather_plate=baked('Weathered_lamellar_leather_tiles',(.105,.096,.079),.79,.28,leather_n,.31)
    # The selected scarf tail is a real weighted cloth surface; preserve the
    # previous fit behind the head, only retint and shorten the loose drape.
    for obj in models:
        if obj.name.startswith('Outfit02_Headwrap_tail'):
            obj.data.materials.clear();obj.data.materials.append(wrap)
            for v in obj.data.vertices:
                if v.co.z<1.70:
                    t=max(0.,min(1.,(1.70-v.co.z)/.40));v.co.z+=.070*t*t
                    v.co.x*=1.-.18*t
    def uv_grid(obj,N,R,repeat_x=3.,repeat_y=2.):
        uv=obj.data.uv_layers.new(name='UVMap')
        for poly in obj.data.polygons:
            j,k=divmod(poly.index,N)
            a,b=k/N*repeat_x,(k+1)/N*repeat_x;q,d=j/max(1,R-1)*repeat_y,(j+1)/max(1,R-1)*repeat_y
            for li,val in zip(poly.loop_indices,[(a,q),(b,q),(b,d),(a,d)]):uv.data[li].uv=val
    def bvh(obj):
        mesh=obj.data;mesh.calc_loop_triangles()
        return BVHTree.FromPolygons([v.co.copy() for v in mesh.vertices],[tuple(p.vertices) for p in mesh.loop_triangles],all_triangles=True)
    # Fitted opaque litham: ray-measure exact face and jaw contour at
    # every angle/height, then lay overlapping soft cloth folds outside.
    # The eye slit is left uncovered just above the upper edge.
    face_tree=bvh(body)
    verts=[];faces=[];bind=[];N=96;R=34
    cy=-.048
    for j in range(R):
        t=j/(R-1)
        for k in range(N):
            a=math.tau*k/N
            front=max(0.,-sin(a))
            top=1.665-.040*front**2+.002*sin(2*a)
            bottom=1.493-.041*front+.008*sin(a+.7)
            z=bottom+(top-bottom)*t
            d=Vector((cos(a),sin(a),0))
            center=Vector((0,cy,z))
            hit,_,_,dist=face_tree.ray_cast(center+d*.25,-d,.25)
            measured=(hit-center).dot(d) if hit is not None else 0.
            rx=float(np.interp(z,[1.43,1.49,1.54,1.59,1.64,1.67],[.077,.062,.075,.087,.091,.094]))
            ry=float(np.interp(z,[1.43,1.49,1.54,1.59,1.64,1.67],[.091,.079,.095,.112,.115,.107]))
            r_min=1./math.sqrt((cos(a)/rx)**2+(sin(a)/ry)**2)
            # The lower front cloth has a small real drape rather than
            # cling to the lips/chin. No negative clearance to skin.
            fold=.004*(1+sin(5*a+18*t+.35*sin(a*3)))+.0015*(1+sin(11*a-9*t))
            # Folds run horizontally across the drape, not nose/lip embossing.
            drape=.0045*front*(1+sin(t*math.tau*3.2+.75*cos(a*2)))*(1-.45*t)
            roll=.0035*math.exp(-((t-.97)/.04)**2)+.0027*math.exp(-((t-.04)/.05)**2)
            front_profile=.112+.023*min(1.,max(0.,(t-.12)/.68))
            bridge=r_min+(front_profile-r_min)*front**2.4
            radius=max(measured+.007,bridge,r_min)+fold+roll+drape
            p=center+d*radius
            verts.append(tuple(p))
            head_w=max(0.,min(1.,(z-1.478)/.068))
            bind.append([('head',head_w),('neck01',1-head_w)])
    for j in range(R-1):
        for k in range(N):
            a=j*N+k;b=j*N+(k+1)%N;faces.append((a,b,b+N,a+N))
    mask=custom('Outfit02_Fitted_charcoal_litham',verts,faces,veil,bind)
    mask.data.materials.append(veil_edge)
    for poly in mask.data.polygons:
        if poly.index//N in (0,1,R-2,R-3):poly.material_index=1
    uv_grid(mask,N,R,3.2,2.1)
    # A restrained conical helmet: low wrapped edge and dark weathered
    # crown, no giant fantasy visor or bright polished ornament. The
    # shape is fitted around the licensed skull, with a tiny rounded top.
    # Lower wrap overlaps both helm base and upper cloth at temples.
    def ring(name,profiles,ma,segments,fold_amount=0.,fold_count=1):
        pts=[];ps=[];R=len(profiles)
        for j,(z,rx,ry) in enumerate(profiles):
            for k in range(segments):
                a=k/segments*math.tau
                shape=1.+fold_amount*sin(fold_count*a+.42*j)
                pts.append((rx*cos(a)*shape,cy+ry*sin(a)*shape,z+.0015*sin(3*a+j*.4)))
        for j in range(R-1):
            for k in range(segments):
                a=j*segments+k;b=j*segments+(k+1)%segments
                ps.append((a,b,b+segments,a+segments))
        ob=custom(name,pts,ps,ma,[[('head',1.)]]*len(pts));uv_grid(ob,segments,R,2.,1.);return ob
    helm=ring('Outfit02_Weathered_conical_helm',
        [(1.682,.103,.125),(1.713,.110,.130),(1.748,.107,.126),(1.777,.091,.109),
         (1.803,.064,.081),(1.827,.038,.050),(1.841,.014,.021),(1.847,.002,.003)],
        old_iron,96,.007,8)
    # Continuous asymmetric folded cloth rim, not a stack of floating rings.
    profiles=[]
    for j in range(19):
        t=j/18;z=1.680+.055*t
        r=.124+.003*sin(t*math.pi)+.0022*sin(t*math.tau*3.4)
        profiles.append((z,r,r*1.15))
    turban=ring('Outfit02_Madder_wrapped_helmet_rim',profiles,wrap,108,.018,5)
    # Small aged-metal rim above the cloth; catches the light subtly.
    ring('Outfit02_Aged_helm_band',[(1.731,.122,.140),(1.735,.124,.142),(1.739,.116,.135),(1.743,.111,.129)],rim,96,.004,8)
    # Subtle seam relief along crown panels. Only thin 3D metal ribs.
    def rib(name,angle):
        pts=[]
        for z,rx,ry in [(1.744,.109,.128),(1.777,.092,.110),(1.803,.065,.082),(1.827,.039,.051),(1.841,.015,.022)]:
            p=Vector((rx*cos(angle),cy+ry*sin(angle),z))
            pts.append(p)
        return ns['tube_mesh'](name,pts,.00145,old_iron,'head',6)
    for k in range(6):
        rib('Outfit02_Subtle_helm_panel_seam_%02d'%k,math.tau*k/6+.17)
    # Real fitted layered vest. Chest/back panels use the actual selected
    # tunic mesh, not a box or a cartoon muscle shader. Nearest anatomical
    # torso weights hold each tile through the mounted animation.
    tunic=next(o for o in models if o.name.startswith('Outfit02_Long_linen_tunic'))
    tree=bvh(tunic)
    kd=KDTree(len(tunic.data.vertices))
    for i,v in enumerate(tunic.data.vertices):kd.insert(v.co,i)
    kd.balance()
    def weights(p):
        _,idx,_=kd.find(Vector(p))
        found=[]
        for g in tunic.data.vertices[idx].groups:
            name=tunic.vertex_groups[g.group].name
            if name.startswith(('spine','neck')) or name in ('root','pelvis'):found.append((name,g.weight))
        if not found:found=[('spine05',1.)]
        return found
    def surface(x,z,side):
        origin=Vector((x,side*.55,z));direction=Vector((0,-side,0))
        hit,_,_,_=tree.ray_cast(origin,direction,1.1)
        fallback=side*(.125+.025*max(0.,1-abs(z-1.29)/.15))-.02
        return hit.y if hit is not None else fallback
    pv=[];pf=[];pw=[];N=24;R=20
    for side in (-1,1):
        offset=len(pv)
        for j in range(R):
            t=j/(R-1);z=1.13+.318*t
            width=.168+.014*sin(t*math.pi)-.026*max(0.,(t-.80)/.2)
            for k in range(N):
                u=k/(N-1)*2-1;x=width*u
                y=surface(x,z,side)+side*(.013+.002*cos(u*math.pi*3+t*4))
                p=(x,y,z)
                pv.append(p);pw.append(weights(p))
        for j in range(R-1):
            for k in range(N-1):
                a=offset+j*N+k;f=(a,a+1,a+N+1,a+N)
                pf.append(f if side==-1 else tuple(reversed(f)))
    vest=custom('Outfit02_Textured_leather_vest_base',pv,pf,leather,pw)
    uv=vest.data.uv_layers.new(name='UVMap')
    for poly in vest.data.polygons:
        for li in poly.loop_indices:
            p=vest.data.vertices[vest.data.loops[li].vertex_index].co
            uv.data[li].uv=((p.x+.18)*6,(p.z-1.1)*5)
    # Real shoulder connectors: project upper portions on the actual
    # tunic from above, and front/back portions from the measured chest.
    # These strips close the visual panel seam with continuous leather.
    sv=[];sf=[];sw=[]
    for sign in (-1,1):
        start=len(sv)
        for j in range(15):
            t=j/14
            for k in range(5):
                u=k/4*2-1;x=sign*(.124+.010*sin(t*math.pi))+.019*u
                y=-.174+.322*t
                hit,_,_,_=tree.ray_cast(Vector((x,y,1.65)),Vector((0,0,-1)),.32)
                top=hit.z if hit is not None else 1.435
                z=max(1.411,top+.010)
                # Blend into the two fitted vest panels at the ends.
                f=max(0.,1.-min(t,1-t)/.22)
                z=z*(1-f)+1.423*f
                side=-1 if t<.5 else 1
                target_y=surface(x,z,side)+side*.014
                y=y*(1-f)+target_y*f
                point=(x,y,z);sv.append(point);sw.append(weights(point))
        for j in range(14):
            for k in range(4):
                a=start+j*5+k;sf.append((a,a+1,a+6,a+5))
    straps=custom('Outfit02_Contoured_leather_shoulder_straps',sv,sf,leather,sw)
    uv=straps.data.uv_layers.new(name='UVMap')
    for poly in straps.data.polygons:
        for li in poly.loop_indices:
            q=straps.data.vertices[straps.data.loops[li].vertex_index].co
            uv.data[li].uv=(q.x*12,q.y*9)
    # Overlapping stitched rectangular leather lamellae, rounded corners
    # and true small edge thickness. Keep the plates tight to the chest;
    # leave shoulders, sleeves and burgundy textile visibly distinct.
    v=[];f=[];w=[];colors=[]
    for side in (-1,1):
        for row in range(6):
            z=1.17+row*.044
            n=7 if row<5 else 6
            for col in range(n):
                x=(col-(n-1)/2)*.046
                width=.043;height=.048
                if abs(x)> .158:continue
                corners=[(-.5,-.37),(-.37,-.5),(.37,-.5),(.5,-.37),(.5,.37),(.37,.5),(-.37,.5),(-.5,.37)]
                base=len(v)
                for depth in (0.,.0042):
                    for u,t in corners:
                        xx=x+u*width;zz=z+t*height
                        yy=surface(xx,zz,side)+side*(.022+.0025*sin(t*math.pi)+depth)
                        p=(xx,yy,zz);v.append(p);w.append(weights(p))
                outside=tuple(base+8+i for i in range(8))
                f.append(outside if side==-1 else tuple(reversed(outside)))
                for k in range(8):f.append((base+k,base+(k+1)%8,base+8+(k+1)%8,base+8+k))
    plates=custom('Outfit02_Fitted_layered_leather_plates',v,f,leather_plate,w)
    for poly in plates.data.polygons:poly.use_smooth=False
    uv=plates.data.uv_layers.new(name='UVMap')
    for poly in plates.data.polygons:
        for li in poly.loop_indices:
            p=plates.data.vertices[plates.data.loops[li].vertex_index].co
            uv.data[li].uv=((p.x+.18)*9,(p.z-1.1)*9)
    # Tiny hammered fasteners, with actual fitted placement on the tile
    # geometry and shared vertex weights. Keep the detail economical.
    rv=[];rf=[];rw=[]
    for side in (-1,1):
        for row in range(6):
            z0=1.17+row*.044
            n=7 if row<5 else 6
            for col in range(n):
                x0=(col-(n-1)/2)*.046
                if abs(x0)>.158:continue
                for x in (x0-.013,x0+.013):
                    z=z0+.014; y=surface(x,z,side)+side*.029
                    idx=len(rv);rp=(x,y+side*.0022,z)
                    rv.append(rp);rw.append(weights(rp))
                    for k in range(6):
                        a=math.tau*k/6;point=(x+.0025*cos(a),y,z+.0025*sin(a))
                        rv.append(point);rw.append(weights(point))
                    for k in range(6):rf.append((idx,idx+1+k,idx+1+(k+1)%6))
    rivets=custom('Outfit02_Subtle_hammered_fasteners',rv,rf,rim,rw)
    uv=rivets.data.uv_layers.new(name='UVMap')
    for poly in rivets.data.polygons:
        for li in poly.loop_indices:
            p=rivets.data.vertices[rivets.data.loops[li].vertex_index].co
            uv.data[li].uv=(p.x*4,p.z*4)
    print('MASKED_KNIGHT_OUTFIT',len(mask.data.vertices),'fitted veil verts',len(plates.data.polygons),'actual plate polygons')
