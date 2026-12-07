#!/usr/bin/env python3
"""Generate original ornamental home-city HUD, button and parchment textures."""
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'app/src/main/res/drawable-nodpi'; OUT.mkdir(parents=True,exist_ok=True)
random.seed(30712)
def grain(w,h,c1,c2,base):
    im=Image.new('RGBA',(w,h)); p=im.load()
    for y in range(h):
      t=y/max(1,h-1)
      for x in range(w):
        n=random.randint(-5,5); vals=[round(c1[i]*(1-t)+c2[i]*t)+n for i in range(3)]
        p[x,y]=(*[max(0,min(255,v)) for v in vals],base)
    # sparse fine engraving marks
    d=ImageDraw.Draw(im,'RGBA')
    for _ in range(w*h//180):
      x=random.randrange(w);y=random.randrange(h);a=random.randrange(4,14)
      d.point((x,y),fill=(231,197,122,a))
    return im

def ornaments(im, dark=(24,37,38), gold=(194,155,82)):
    d=ImageDraw.Draw(im,'RGBA');w,h=im.size
    # Four small engraved corner rosettes and curling stems, kept inside the fixed 9-patch corners.
    for sx in (10,w-11):
      for sy in (10,h-11):
        d.ellipse((sx-3,sy-3,sx+3,sy+3),outline=(*gold,230),width=1)
        d.ellipse((sx-1,sy-1,sx+1,sy+1),fill=(*gold,230))
        dx=1 if sx<w/2 else -1;dy=1 if sy<h/2 else -1
        d.arc((sx-9 if dx>0 else sx-3,sy-9 if dy>0 else sy-3,sx+9 if dx>0 else sx+3,sy+9 if dy>0 else sy+3),0,180,fill=(*gold,180),width=1)
        d.line((sx+dx*4,sy, sx+dx*8,sy+dy*4),fill=(*gold,185),width=1)

def ninepatch(name, w,h, kind, pressed=False, disabled=False):
    # 1px Android stretch/padding guide around the artwork.
    canvas=Image.new('RGBA',(w+2,h+2),(0,0,0,0))
    if kind=='button':
      top=(66,86,78) if pressed else ((80,78,70) if disabled else (67,74,64))
      bot=(29,44,43) if pressed else ((48,47,43) if disabled else (28,41,41))
      art=grain(w,h,top,bot,255); d=ImageDraw.Draw(art,'RGBA')
      gold=(125,107,71) if disabled else ((226,190,115) if pressed else (197,158,86))
      d.rounded_rectangle((2,2,w-3,h-3),radius=10,outline=(*gold,255),width=2)
      d.rounded_rectangle((6,6,w-7,h-7),radius=7,outline=(224,202,150,150),width=1)
      ornaments(art,gold=gold)
      # subdued center medallion for an embossed, non-flat surface
      d.arc((w//2-14,h//2-12,w//2+14,h//2+12),195,345,fill=(*gold,70),width=1)
    else:
      art=grain(w,h,(238,222,183),(204,181,137),255);d=ImageDraw.Draw(art,'RGBA')
      d.rounded_rectangle((2,2,w-3,h-3),radius=16,outline=(87,61,35,255),width=3)
      d.rounded_rectangle((6,6,w-7,h-7),radius=13,outline=(155,115,61,255),width=2)
      d.rounded_rectangle((10,10,w-11,h-11),radius=10,outline=(190,156,94,190),width=1)
      ornaments(art,gold=(129,91,45))
      for _ in range(w*h//850):
        x=random.randrange(16,w-16);y=random.randrange(16,h-16);r=random.randrange(1,3)
        d.ellipse((x-r,y-r,x+r,y+r),fill=(119,82,44,random.randrange(10,28)))
    canvas.alpha_composite(art,(1,1));d=ImageDraw.Draw(canvas)
    # Android 9-patch stretch markers on top/left and content padding on bottom/right.
    d.line((22,0,w-22,0),fill=(0,0,0,255),width=1)
    d.line((0,18,0,h-18),fill=(0,0,0,255),width=1)
    d.line((18,h+1,w-18,h+1),fill=(0,0,0,255),width=1)
    d.line((w+1,16,w+1,h-16),fill=(0,0,0,255),width=1)
    canvas.save(OUT/f'{name}.9.png')

# Wide shared top/bottom brass-bound, dark teal leather rail.
w,h=1024,180
hud=grain(w,h,(47,54,49),(17,27,28),255); d=ImageDraw.Draw(hud,'RGBA')
d.rounded_rectangle((3,3,w-4,h-4),radius=28,outline=(180,142,71,255),width=4)
d.rounded_rectangle((11,11,w-12,h-12),radius=23,outline=(226,197,126,170),width=2)
d.line((25,29,w-26,29),fill=(236,204,131,110),width=1)
d.line((25,h-30,w-26,h-30),fill=(5,12,13,210),width=2)
for x in (26,w-27):
  d.ellipse((x-7,h//2-7,x+7,h//2+7),fill=(117,77,37,255),outline=(226,193,116,255),width=2)
  d.ellipse((x-2,h//2-2,x+2,h//2+2),fill=(239,218,164,255))
for x in range(55,w-54,58):
  d.arc((x-9,37,x+9,55),205,335,fill=(223,184,108,55),width=1)
hud.save(OUT/'city_hud_rail.webp','WEBP',quality=93,method=6)
# Small inner panels use the same engraved material vocabulary.
panel=grain(160,90,(57,57,48),(27,35,34),255);d=ImageDraw.Draw(panel,'RGBA')
d.rounded_rectangle((2,2,157,87),radius=12,outline=(172,139,82,225),width=2)
d.rounded_rectangle((6,6,153,83),radius=9,outline=(210,185,128,100),width=1)
for x in (12,148):
 for y in (12,78):d.ellipse((x-2,y-2,x+2,y+2),fill=(224,191,124,220))
panel.save(OUT/'city_inner_panel.webp','WEBP',quality=93,method=6)
ninepatch('city_action_normal',128,60,'button')
ninepatch('city_action_pressed',128,60,'button',pressed=True)
ninepatch('city_action_disabled',128,60,'button',disabled=True)
ninepatch('city_dialog_paper',256,256,'paper')
