#!/usr/bin/env python3
"""External composite previews sourced from the app layout JSON and runtime sprites.
These are calibration/composite images, never screenshots of the Android app.
"""
import json, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parents[1]
DATA=json.load(open(ROOT/'app/src/main/assets/scene/city_layout.json',encoding='utf-8'))
TERRAIN=ROOT/'app/src/main/res/drawable-nodpi/city_terrain_base.webp'
OUT=ROOT/'art/source/phase1/previews/city_rebuild_2026_12_07';OUT.mkdir(parents=True,exist_ok=True)
ASSETS={
'FARM_1':'city_farm.webp','BARRACKS_1':'city_infantry_barracks.webp','MINE_1':'city_iron_mine.webp','CASTLE':'city_castle_base_tier_1.webp','HOSPITAL':'city_healing_house.webp','GOLD_1':'city_gold_mine.webp','BARRACKS_2':'city_cavalry_barracks.webp'}

def font(size,bold=False):
    candidates=['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf']
    for p in candidates:
        if Path(p).exists():return ImageFont.truetype(p,size)
    return ImageFont.load_default()
def build(w,h,engineering=False):
    bg=Image.new('RGBA',(w,h),(21,23,23,255)); d=ImageDraw.Draw(bg,'RGBA')
    scale=min(w/DATA['world']['width'],h/DATA['world']['height']); ox=(w-DATA['world']['width']*scale)/2; oy=(h-DATA['world']['height']*scale)/2
    def p(pt):return (ox+pt[0]*scale,oy+pt[1]*scale)
    def rect(r):return (ox+r[0]*scale,oy+r[1]*scale,ox+(r[0]+r[2])*scale,oy+(r[1]+r[3])*scale)
    terrain=Image.open(TERRAIN).convert('RGBA')
    tb=DATA['terrain']['world_bounds']; terrain=terrain.resize((round((tb[2]-tb[0])*scale),round((tb[3]-tb[1])*scale)),Image.Resampling.LANCZOS)
    bg.alpha_composite(terrain,(round(ox+tb[0]*scale),round(oy+tb[1]*scale)))
    d=ImageDraw.Draw(bg,'RGBA')
    # Doors align to the shared approaches; draw road in the debug overlay for tracing.
    overlay=Image.new('RGBA',(w,h),(0,0,0,0)) if engineering else None
    od=ImageDraw.Draw(overlay,'RGBA') if overlay else None
    if engineering:
        for r in DATA['roads']:
            pts=[p(q) for q in r['points']];od.line(pts,fill=(255,220,135,110),width=max(1,round(r['width']*scale)),joint='curve')
        for c in DATA['canals']:
            od.line([p(q) for q in c['points']],fill=(68,206,194,150),width=max(1,round(c['width']*scale)),joint='curve')
        for pl in DATA['plazas']:
            pts=[p(q) for q in pl['polygon']];od.polygon(pts,fill=(240,218,166,35),outline=(255,236,188,180))
    nodes=sorted(DATA['buildings'],key=lambda b:(b['ground_anchor'][1],b['ground_anchor'][0]))
    for b in nodes:
        image=Image.open(ROOT/'app/src/main/res/drawable-nodpi'/ASSETS[b['id']]).convert('RGBA')
        sb=b['sprite_bounds']; box_w=max(1,round(sb[2]*scale)); box_h=max(1,round(sb[3]*scale))
        image.thumbnail((box_w,box_h),Image.Resampling.LANCZOS)
        gx,gy=p(b['ground_anchor']); bg.alpha_composite(image,(round(gx-image.width/2),round(gy-image.height)))
        d=od if engineering else ImageDraw.Draw(bg,'RGBA')
        if engineering:
            foot=[p(pt) for pt in b['ground_footprint']]
            d.polygon(foot,fill=(44,234,177,26),outline=(83,255,205,255),width=max(2,round(2*scale)))
            d.rectangle(rect(b['hit_area']),outline=(255,73,83,230),width=max(1,round(2*scale)))
            d.rectangle(rect(b['sprite_bounds']),outline=(255,225,86,220),width=max(1,round(2*scale)))
            d.ellipse((gx-4,gy-4,gx+4,gy+4),fill=(255,255,255,255),outline=(0,0,0,255))
            ep=p(b['entrance']['position']);d.ellipse((ep[0]-4,ep[1]-4,ep[0]+4,ep[1]+4),fill=(255,131,34,255),outline=(255,255,255,255))
            label=b['id'];d.text((gx+6,gy+3),label,font=font(12,True),fill=(255,255,255,255),stroke_width=2,stroke_fill=(0,0,0,220))
    if engineering:
        # Route nodes from JSON source make walkable corridors reviewable.
        # Route nodes are junctions/waypoints, not one continuous path: connect them only by named road segments.
        road_by_id={r['id']:r for r in DATA['roads']}
        for entry in DATA['navigation']['walkable_paths']:
            line=road_by_id.get(entry['road'])
            if line:d.line([p(q) for q in line['points']],fill=(70,210,255,230),width=max(1,round(3*scale)),joint='curve')
        for q in DATA['navigation']['route_nodes']:
            x,y=p(q);d.ellipse((x-3,y-3,x+3,y+3),fill=(70,210,255,255))
    if overlay: bg.alpha_composite(overlay)
    return bg.convert('RGB')

# Calibrated reference ratios: 9:16 phone, 4:3 tablet and near-square foldable.
labels=[('Phone portrait 9:16',720,1280),('Tablet 4:3',1120,840),('Foldable near-square',960,960)]
thumbs=[]
for label,w,h in labels:
    im=build(w,h,False); thumbs.append((label,im))
    im.save(OUT/(label.lower().replace(' ','_').replace(':','-')+'.png'))
header=78; gap=26; panelw=720; panelh=1280
sheet=Image.new('RGB',(panelw*3+gap*4,panelh+header+gap*2),(24,26,27));d=ImageDraw.Draw(sheet)
for i,(label,im) in enumerate(thumbs):
    x=gap+i*(panelw+gap); y=gap+header
    d.text((x,y-header+18),label,font=font(25,True),fill=(245,225,183))
    im.thumbnail((panelw,panelh),Image.Resampling.LANCZOS);sheet.paste(im,(x+(panelw-im.width)//2,y+(panelh-im.height)//2))
d.text((gap,24),'EXTERNAL COMPOSITE PREVIEW — NOT AN ANDROID APP CAPTURE',font=font(22,True),fill=(255,205,130))
sheet.save(OUT/'city_clean_device_aspects.png')
tech=[]
for label,w,h in labels:
    im=build(w,h,True);tech.append((label,im))
    im.save(OUT/(label.lower().replace(' ','_').replace(':','-')+'_geometry.png'))
cal=tech[0][1]
cal.save(OUT/'city_geometry_calibration_phone.png')
tech_sheet=Image.new('RGB',(panelw*3+gap*4,panelh+header+gap*2),(24,26,27));td=ImageDraw.Draw(tech_sheet)
for i,(label,im) in enumerate(tech):
    x=gap+i*(panelw+gap);y=gap+header
    td.text((x,y-header+18),label,font=font(25,True),fill=(245,225,183))
    im.thumbnail((panelw,panelh),Image.Resampling.LANCZOS);tech_sheet.paste(im,(x+(panelw-im.width)//2,y+(panelh-im.height)//2))
td.text((gap,24),'EXTERNAL GEOMETRY OVERLAY — NOT AN ANDROID APP CAPTURE',font=font(22,True),fill=(255,205,130))
tech_sheet.save(OUT/'city_geometry_calibration_device_aspects.png')
# Legend is separate and not baked into the scene itself.
legend=Image.new('RGB',(1150,160),(29,31,32));d=ImageDraw.Draw(legend)
d.text((20,14),'Geometry overlay legend (data-driven from city_layout.json)',font=font(22,True),fill='white')
for i,(color,label) in enumerate([((83,255,205),'Ground footprint'),((255,225,86),'Sprite bounds'),((255,73,83),'Hit area'),((255,255,255),'Ground anchor'),((255,131,34),'Entrance'),((70,210,255),'Walk route'),((255,220,135),'Road centerline'),((68,206,194),'Canal')]):
 x=20+(i%4)*280;y=58+(i//4)*48;d.line((x,y+10,x+36,y+10),fill=color,width=5);d.text((x+48,y),label,font=font(18),fill=(238,238,232))
legend.save(OUT/'geometry_overlay_legend.png')
print('Wrote external composites to',OUT)
