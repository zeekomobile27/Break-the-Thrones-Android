#!/usr/bin/env python3
"""Rebuild the single original home-city environment plate and its runtime tiles.
The source city illustration is authored at the exact 9:16 world-core ratio. The
surrounding buffer is a noninteractive limestone/desert margin for camera panning.
"""
import json, math, random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'art/source/phase1/generated/city_environment_original.png'
OUT=ROOT/'art/source/phase1/generated/city_environment_master.png'
TILES=ROOT/'app/src/main/assets/scene/city/tiles'
LAYOUT=ROOT/'app/src/main/assets/scene/city_layout.json'
RUNTIME=ROOT/'app/src/main/res/drawable-nodpi/city_terrain_base.webp'
SIZE=(2200,2000); CORE=(650,200,1550,1800); TILE=512; GUTTER=2

def desert_plate(size):
    w,h=size
    # Soft, seeded low-frequency limestone variation, with no visible tile repeats.
    rng=random.Random(3072026)
    base=Image.new('RGB',(w,h),(119,105,78))
    broad=Image.new('RGB',(96,88),(0,0,0)); px=broad.load()
    for y in range(broad.height):
        for x in range(broad.width):
            d=rng.randint(-14,14)
            px[x,y]=(max(0,min(255,119+d)),max(0,min(255,105+d)),max(0,min(255,78+d)))
    broad=broad.resize(size,Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(18))
    base=Image.blend(base,broad,.58)
    texture=Image.new('RGB',size); tp=texture.load()
    for y in range(h):
        for x in range(w):
            n=rng.randint(-4,4)
            r,g,b=base.getpixel((x,y)); tp[x,y]=(max(0,min(255,r+n)),max(0,min(255,g+n)),max(0,min(255,b+n)))
    return texture

src=Image.open(SRC).convert('RGB')
core_size=(CORE[2]-CORE[0],CORE[3]-CORE[1])
# Preserve the authored ratio. A sub-pixel aspect correction is avoided by fitting and centering.
scale=min(core_size[0]/src.width,core_size[1]/src.height)
fit=src.resize((round(src.width*scale),round(src.height*scale)),Image.Resampling.LANCZOS)
plate=desert_plate(SIZE)
plate.paste(fit,(CORE[0]+(core_size[0]-fit.width)//2,CORE[1]+(core_size[1]-fit.height)//2))
# Add a subtle dust haze in the exterior buffer, leaving the authored city untouched.
veil=Image.new('RGBA',SIZE,(0,0,0,0)); vd=ImageDraw.Draw(veil)
vd.rectangle((0,0,SIZE[0],CORE[1]-1),fill=(206,177,122,22))
vd.rectangle((0,CORE[3],SIZE[0],SIZE[1]),fill=(206,177,122,18))
plate=Image.alpha_composite(plate.convert('RGBA'),veil).convert('RGB')
OUT.parent.mkdir(parents=True,exist_ok=True); plate.save(OUT,quality=96,subsampling=0)
RUNTIME.parent.mkdir(parents=True,exist_ok=True); plate.save(RUNTIME,'WEBP',quality=91,method=6)
TILES.mkdir(parents=True,exist_ok=True)
for old in TILES.glob('city_*.webp'): old.unlink()
columns=math.ceil(SIZE[0]/TILE); rows=math.ceil(SIZE[1]/TILE); entries=[]
for row in range(rows):
  for col in range(columns):
    x=col*TILE; y=row*TILE; cw=min(TILE,SIZE[0]-x); ch=min(TILE,SIZE[1]-y)
    crop=plate.crop((max(0,x-GUTTER),max(0,y-GUTTER),min(SIZE[0],x+cw+GUTTER),min(SIZE[1],y+ch+GUTTER)))
    # At outer edges, mirror the edge pixels into the two-pixel gutter as well.
    if crop.width < cw+2*GUTTER or crop.height < ch+2*GUTTER:
      padded=Image.new('RGB',(cw+2*GUTTER,ch+2*GUTTER))
      padded.paste(crop,(max(0,GUTTER-x),max(0,GUTTER-y)))
      for gx in range(padded.width):
        if gx<GUTTER: padded.paste(padded.crop((GUTTER,0,GUTTER+1,padded.height)).resize((GUTTER,padded.height)),(0,0))
        elif gx>=GUTTER+cw: padded.paste(padded.crop((GUTTER+cw-1,0,GUTTER+cw,padded.height)).resize((GUTTER,padded.height)),(GUTTER+cw,0))
      if y==0: padded.paste(padded.crop((0,GUTTER,padded.width,GUTTER+1)).resize((padded.width,GUTTER)),(0,0))
      if y+ch==SIZE[1]: padded.paste(padded.crop((0,GUTTER+ch-1,padded.width,GUTTER+ch)).resize((padded.width,GUTTER)),(0,GUTTER+ch))
      crop=padded
    path=f'scene/city/tiles/city_{col}_{row}.webp'; crop.save(ROOT/'app/src/main/assets'/path,'WEBP',quality=94,method=6)
    entries.append({'column':col,'row':row,'x':x,'y':y,'width':cw,'height':ch,'gutter_px':GUTTER,'path':path,'level':0})
manifest={'schema_version':1,'master_source':'art/source/phase1/generated/city_environment_master.png','master_width_px':SIZE[0],'master_height_px':SIZE[1],'world_bounds':[-650,-200,1550,1800],'tile_size_px':TILE,'grid':[columns,rows],'projection':{'type':'orthographic_2.5d','elevation_above_ground_degrees':30,'azimuth_degrees':45,'light':'upper_left'},'color_space':'sRGB','edge_policy':'shared two pixel crop gutter from the same master; draw uses only tile interior','tiles':entries}
(ROOT/'app/src/main/assets/scene/city/tiles_manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
# Update runtime geometry to the single master-sheet bounds and core window.
d=json.loads(LAYOUT.read_text()); d['terrain']['source_size']=list(SIZE); d['terrain']['core_bounds']=list(CORE); d['terrain']['world_bounds']=[-650,-200,1550,1800]; d['terrain']['master_plate']='scene/city/tiles_manifest.json'; d['terrain']['tile_size_px']=TILE; LAYOUT.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
print(f'Built {OUT} and {len(entries)} seamless tiles ({columns}x{rows}), master={SIZE[0]}x{SIZE[1]}')
