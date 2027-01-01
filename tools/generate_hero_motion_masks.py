#!/usr/bin/env python3
"""Author per-reference movement channels. Coordinates normalized in exact PNG space.
Red: free cape; green: hair/headscarf/tassel; blue: breathing area.
No artwork is regenerated; mask only controls local inverse deformation.
"""
from PIL import Image, ImageDraw, ImageFilter, ImageChops
from pathlib import Path
N=512
def feathered(polys, radius):
 im=Image.new('L',(N,N))
 d=ImageDraw.Draw(im)
 for poly in polys:
  d.polygon([(round(x*N),round(y*N)) for x,y in poly],fill=255)
 return im.filter(ImageFilter.GaussianBlur(radius*N))
def el(c,r):
 import math
 return [(c[0]+r[0]*math.cos(i*math.tau/64),c[1]+r[1]*math.sin(i*math.tau/64)) for i in range(64)]
# Masks include the transparent margin outside fabric tips: moving the silhouette
# needs the same local displacement on both sides of its alpha edge.
# Protected regions deliberately include hands/forearm, neck/face, blade,
# armor, boots. Broad feathers keep folds continuous at attached seams.
entries={
'road-companion': (
 [[(-.09,.03),(.17,.015),(.29,.08),(.37,.14),(.30,.23),(.25,.31),(.19,.38),(.20,.47),(.145,.55),(.158,.63),(.12,.70),(.06,.84),(-.07,.88)],
  [(.18,-.09),(.44,-.09),(.47,.085),(.46,.17),(.38,.14),(.38,.09),(.30,.05),(.23,.07)]],
 [[(.29,-.05),(.45,-.06),(.49,.08),(.47,.18),(.43,.16),(.40,.07),(.34,.005)]],
 [el((.515,.371),(.14,.106))],
 [el((.60,.175),(.17,.15)),el((.36,.49),(.12,.09)),el((.855,.449),(.16,.095)),[(.37,.50),(.99,.59),(1.03,.69),(.36,.61)],el((.60,.72),(.18,.24)),el((.27,.85),(.18,.14))]),
'royal-warrior': (
 [[(.72,.26),(.86,.33),(.99,.48),(1.05,.59),(1.05,.85),(.69,.84),(.68,.76),(.72,.62),(.72,.47),(.69,.39)],
  [(.44,.73),(.48,.78),(.49,.83),(.55,.85),(.55,.88),(.46,.88)]],
 [[(.11,.08),(.27,.04),(.36,.07),(.33,.15),(.29,.23),(.28,.32),(.23,.36),(.22,.43),(.10,.45),(.08,.32),(.12,.24),(.11,.17)]],
 [el((.503,.252),(.151,.10))],
 [el((.46,.11),(.145,.135)),el((.56,.37),(.15,.075)),el((.25,.48),(.10,.10)),[(.19,.50),(.27,.54),(.03,.87),(-.03,.87)],el((.302,.94),(.10,.10)),el((.63,.94),(.10,.11))]),
'wolf-knight': (
 [[(.69,.28),(.84,.30),(.91,.27),(1.05,.28),(1.06,.70),(.91,.80),(.80,.75),(.77,.64),(.82,.52),(.80,.43),(.73,.38)],
  [(.18,.35),(.25,.42),(.26,.49),(.19,.47)]],
 [[(.35,-.04),(.51,-.03),(.51,.035),(.45,.08),(.36,.07)]],
 [el((.49,.25),(.17,.12))],
 [el((.43,.10),(.145,.13)),el((.76,.46),(.13,.12)),el((.14,.47),(.13,.13)),[(.10,.50),(.215,.49),(.608,.99),(.50,1.04)],el((.19,.9),(.18,.15)),el((.71,.91),(.13,.15))]),
'sun-knight': (
 [[(.67,.28),(.88,.31),(1.05,.42),(1.05,.64),(.83,.79),(.69,.90),(.62,.91),(.56,.82),(.63,.73),(.70,.62),(.69,.48),(.63,.38)],
  [(.04,.20),(.14,.18),(.18,.23),(.12,.26),(.035,.30)]],
 [[(.43,.092),(.54,.067),(.64,.05),(.75,.075),(.82,.14),(.85,.20),(.66,.22),(.58,.16),(.49,.14)]],
 [el((.37,.305),(.135,.10))],
 [el((.33,.13),(.14,.14)),el((.17,.44),(.13,.095)),el((.56,.42),(.23,.17)),[(.12,.44),(.75,.48),(.75,.52),(.12,.49)],el((.16,.93),(.13,.12)),el((.51,.94),(.15,.12))]),
}
base=Path('godot/assets/ui/showroom/living')
for name,(cape,hair,chest,protect) in entries.items():
 safe=ImageChops.invert(feathered(protect,.018))
 # taper breath at the fixed neck, shoulders, breastplate and gripping hands
 c=ImageChops.multiply(feathered(cape,.035),safe)
 h=ImageChops.multiply(feathered(hair,.023),safe)
 b=ImageChops.multiply(feathered(chest,.04),safe)
 out=Image.merge('RGB',(c,h,b))
 out.save(base/(name+'-motion.png'),optimize=True)
