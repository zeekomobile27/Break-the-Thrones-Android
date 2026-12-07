from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
R=Path(__file__).resolve().parents[1]; out=R/'art/source/phase1/previews/city_rebuild_2026_12_07';out.mkdir(parents=True,exist_ok=True)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',26)
items=[
 ('ROYAL KEEP • EXISTING TIER ART','app/src/main/res/drawable-nodpi/city_castle_base_tier_1.webp'),
 ('FARM • EXISTING BUILDING ART','app/src/main/res/drawable-nodpi/city_farm.webp'),
 ('MINER • EXISTING WORK ATLAS','app/src/main/assets/scene/miner/miner_frames.webp'),
 ('FARMER • EXISTING WORK ATLAS','app/src/main/assets/scene/farm/farmer_frames.webp'),
 ('NEW CITY HUD RAIL','app/src/main/res/drawable-nodpi/city_hud_rail.webp'),
 ('NEW PARCHMENT DIALOG FRAME','app/src/main/res/drawable-nodpi/city_dialog_paper.9.png')]
W,H=1440,1050; sheet=Image.new('RGB',(W,H),(24,27,27));d=ImageDraw.Draw(sheet)
for i,(label,path) in enumerate(items):
 x=28+(i%2)*706;y=28+(i//2)*338
 d.rounded_rectangle((x,y,x+680,y+304),radius=16,fill=(37,39,36),outline=(166,132,74),width=2)
 d.text((x+18,y+14),label,font=font,fill=(239,219,169))
 im=Image.open(R/path).convert('RGBA'); im.thumbnail((640,230),Image.Resampling.LANCZOS)
 plate=Image.new('RGBA',(640,230),(44,44,40,255));plate.alpha_composite(im,((640-im.width)//2,(230-im.height)//2))
 sheet.paste(plate.convert('RGB'),(x+20,y+56))
d.text((28,1012),'EXTERNAL ASSET DETAIL SHEET — NOT A RUNNING GAME CAPTURE',font=font,fill=(232,186,111))
sheet.save(out/'city_detail_assets_not_gameplay.png')
