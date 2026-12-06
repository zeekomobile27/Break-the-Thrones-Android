"""Compose a non-runtime preview from the same scene anchors and app sprites.

This is a documentation image only; it does not pretend to be a device capture.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT=Path(__file__).resolve().parents[1]
RES=ROOT/'app/src/main/res/drawable-nodpi'
OUT=ROOT/'art/source/phase1/previews/city_castle_tier_scene_comparison.png'
W,H=900,1600
SLOTS={
 'CASTLE':(.50,.88,.56,.26,'city_castle_base_tier_{tier}.webp'),
 'FARM_1':(.20,.16,.30,.18,'city_farm.webp'),
 'MINE_1':(.056,.561,.28,.18,'city_iron_mine.webp'),
 'GOLD_1':(.077,.805,.28,.18,'city_gold_mine.webp'),
 'BARRACKS_1':(.894,.16,.30,.18,'city_infantry_barracks.webp'),
 'BARRACKS_2':(.917,.805,.28,.18,'city_cavalry_barracks.webp'),
 'HOSPITAL':(.917,.561,.28,.18,'city_healing_house.webp'),
}

def draw_scene(tier:int)->Image.Image:
    scene=Image.open(RES/'city_terrain_base.webp').convert('RGBA').resize((W,H),Image.Resampling.LANCZOS)
    nodes=[]
    for bid,(bx,by,bw,bh,fmt) in SLOTS.items():
        cx=bx+(0.5-bx)*bw; cy=by+(0.5-by)*bh
        sw=W*bw; sh=H*bh
        ground=H*cy+sh/2
        file=fmt.format(tier=tier) if bid=='CASTLE' else fmt
        art=Image.open(RES/file).convert('RGBA')
        aspect=art.width/art.height; fitw=sw; fith=sh
        if fitw/fith>aspect: dh=fith; dw=dh*aspect
        else: dw=fitw; dh=dw/aspect
        art=art.resize((round(dw),round(dh)),Image.Resampling.LANCZOS)
        nodes.append((ground,cx*W,ground,art))
    for _,x,ground,art in sorted(nodes,key=lambda n:n[0]):
        scene.alpha_composite(art,(round(x-art.width/2),round(ground-art.height)))
    return scene.convert('RGB')

font_path='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
font=ImageFont.truetype(font_path,30) if Path(font_path).exists() else ImageFont.load_default()
out=Image.new('RGB',(W*2,H+70),(33,29,25))
d=ImageDraw.Draw(out)
d.text((20,18),'BASE CASTLE · TIER 1',font=font,fill=(235,218,184))
d.text((W+20,18),'BASE CASTLE · TIER 4',font=font,fill=(235,218,184))
out.paste(draw_scene(1),(0,70)); out.paste(draw_scene(4),(W,70))
OUT.parent.mkdir(parents=True,exist_ok=True); out.save(OUT,optimize=True)
print(OUT)
