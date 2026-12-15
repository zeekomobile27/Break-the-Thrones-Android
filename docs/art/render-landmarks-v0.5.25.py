"""Extract historical landmark sprites from the supplied 4x2 RGBA source sheet.
Usage: python render-landmarks-v0.5.25.py SOURCE.png DRAWABLE_DIR [PREVIEW.jpg]
Requires Pillow, numpy, scipy only for offline art preparation, not Android builds.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import numpy as np
from scipy.ndimage import label, binary_dilation
import sys
names=['moon_garden','crystal_cave','phoenix_library','dragon_sanctuary','star_temple','crown_archive','celestial_gate','eternal_atlas']
source=Image.open(sys.argv[1]).convert('RGBA')
out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
W,H=source.size
preview=Image.new('RGB',(1440,760),'#b9a27b');draw=ImageDraw.Draw(preview)
for i,name in enumerate(names):
    col,row=i%4,i//4
    cell=source.crop((round(col*W/4),round(row*H/2),round((col+1)*W/4),round((row+1)*H/2)))
    a=np.array(cell)
    labs,n=label(a[:,:,3]>24); counts=np.bincount(labs.ravel()); counts[0]=0
    assert n and counts.max()>10000, name
    mask=binary_dilation(labs==counts.argmax(),iterations=2)
    a[:,:,3]=np.where(mask,np.clip(np.round(a[:,:,3].astype(float)*255/252),0,255),0).astype('uint8')
    a[a[:,:,3]==0,:3]=0
    im=Image.fromarray(a,'RGBA'); im=im.crop(im.getchannel('A').getbbox())
    # Uniform square runtime canvas; same ground alignment and aspect-preserving sizing.
    im.thumbnail((416,420),Image.Resampling.LANCZOS)
    canvas=Image.new('RGBA',(512,512));canvas.paste(im,((512-im.width)//2,477-im.height))
    path=out/f'btt_landmark_{name}.webp';canvas.save(path,lossless=True,method=6)
    check=Image.open(path);assert check.size==(512,512) and check.mode=='RGBA'
    assert check.getchannel('A').getbbox()[3]==477
    tile=canvas.resize((350,350),Image.Resampling.LANCZOS);x=col*360;y=row*380
    preview.paste(tile,(x+5,y),tile);draw.text((x+15,y+352),name.replace('_',' ').title(),fill='#352918')
    print(name,check.getchannel('A').getbbox())
if len(sys.argv)>3:preview.save(sys.argv[3],quality=94)
