"""Pack the 576 independently rendered RGBA frames, preserving the common ground pivot.
python docs/art/render-world-legion-atlases.py /tmp/btt-legion-frames app/src/main/res/drawable-nodpi
"""
import sys,hashlib
from pathlib import Path
from PIL import Image
src=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
cell=128
for role in range(4):
    sheet=Image.new('RGBA',(cell*9,cell*16));hashes=set()
    for d in range(16):
        for f in range(9):
            im=Image.open(src/f'{role}-{d:02d}-{f}.png').convert('RGBA')
            assert im.size==(144,144)
            bbox=im.getchannel('A').getbbox()
            assert bbox and 0<bbox[0]<bbox[2]<144 and 0<bbox[1]<bbox[3]<144,(role,d,f,bbox)
            im=im.resize((cell,cell),Image.Resampling.LANCZOS)
            h=hashlib.sha256(im.tobytes()).hexdigest();assert h not in hashes,(role,d,f);hashes.add(h)
            sheet.paste(im,(f*cell,d*cell))
    sheet.save(out/f'btt_world_legion_{role}.webp',lossless=True,method=5)
    print('role',role,'unique frames',len(hashes),'bytes',(out/f'btt_world_legion_{role}.webp').stat().st_size)
