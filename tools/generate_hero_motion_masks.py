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
# Protected regions deliberately include hands/forearm, neck/face, bow/arrow,
# armor, boots. Broad feathers keep folds continuous at attached seams.
entries={
'road-companion': (
 [[(-.04,.03),(.22,.00),(.37,.08),(.41,.16),(.32,.21),(.28,.27),(.19,.37),(.22,.47),(.15,.54),(.16,.64),(.10,.79),(-.04,.86)],
  [(.18,-.05),(.45,-.05),(.51,.07),(.48,.18),(.37,.13),(.31,.06)]],
 [[(.30,-.06),(.42,-.06),(.49,.03),(.47,.13),(.40,.11),(.34,.04)]],
 [el((.50,.466),(.12,.10))],
 [el((.60,.22),(.17,.16)),el((.41,.31),(.16,.10)),el((.87,.38),(.17,.10)),[(.46,.26),(1.03,.32),(1.03,.40),(.46,.35)],[(.80,-.02),(.99,-.02),(.98,.46),(.89,.68),(.77,.72),(.74,.64),(.83,.45)],el((.60,.74),(.24,.23)),el((.27,.89),(.18,.12))]),
'royal-warrior': (
 [[(.65,.40),(.75,.43),(.80,.54),(.88,.59),(.94,.72),(.91,.82),(.72,.92),(.67,.87),(.69,.74),(.66,.60)],
  [(.09,.48),(.18,.46),(.23,.61),(.20,.72),(.14,.80),(.09,.77)]],
 [[(.07,.13),(.20,.09),(.30,.11),(.31,.17),(.24,.23),(.23,.30),(.17,.39),(.15,.48),(.07,.49),(.02,.35),(.04,.24)]],
 [el((.379,.36),(.14,.085))],
 [el((.38,.195),(.16,.12)),[(.13,.20),(.93,.20),(.99,.29),(.14,.33)],[(.72,-.03),(.91,-.03),(.91,.50),(.80,.56),(.73,.57)],el((.225,.94),(.10,.12)),el((.57,.94),(.12,.12)),el((.39,.69),(.17,.18))]),
'wolf-knight': (
 [[(.63,.43),(.79,.43),(.92,.40),(1.04,.44),(1.05,.81),(.80,.89),(.74,.78),(.72,.64),(.70,.53)],
  [(.09,.39),(.17,.40),(.20,.50),(.13,.57),(.08,.54)]],
 [[(.24,.13),(.31,.12),(.35,.15),(.35,.18),(.27,.19)]],
 [el((.40,.37),(.19,.11))],
 [el((.35,.20),(.16,.13)),[(.05,.20),(1.03,.22),(1.03,.32),(.05,.34)],[(.60,-.03),(.91,-.03),(.91,.38),(.69,.55),(.59,.56)],el((.13,.94),(.12,.13)),el((.65,.94),(.13,.13)),el((.37,.70),(.18,.18))]),
'sun-knight': (
 [[(.58,.43),(.71,.48),(.82,.47),(.99,.55),(1.04,.66),(.91,.82),(.74,.91),(.59,.92),(.55,.84),(.59,.75),(.65,.64),(.61,.53)]],
 [[(.43,.13),(.53,.12),(.63,.12),(.72,.16),(.74,.20),(.61,.21),(.55,.19),(.47,.18)]],
 [el((.34,.345),(.135,.085))],
 [el((.36,.186),(.16,.105)),[(.04,.19),(1.03,.19),(1.03,.28),(.05,.29)],[(.31,.24),(.88,.24),(.91,.34),(.38,.36)],[(.63,-.02),(.90,-.02),(.90,.43),(.78,.52),(.65,.56)],el((.15,.93),(.13,.12)),el((.51,.94),(.15,.12)),el((.34,.71),(.16,.16))]),
}

base=Path('godot/assets/ui/showroom/living')
for name,(cape,hair,chest,protect) in entries.items():
 safe=ImageChops.invert(ImageChops.lighter(feathered(protect,.018), feathered(protect,0)))
 # taper breath at the fixed neck, shoulders, breastplate and gripping hands
 c=ImageChops.multiply(feathered(cape,.035),safe)
 h=ImageChops.multiply(feathered(hair,.023),safe)
 b=ImageChops.multiply(feathered(chest,.04),safe)
 out=Image.merge('RGB',(c,h,b))
 out.save(base/(name+'-motion.png'),optimize=True)
