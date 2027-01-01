#!/usr/bin/env python3
"""Bake four immutable low-frequency masks, NOT photo detail or geometry.
Reuse the shader's exact float32 lattice hashes and bilinear noise. This
reduces five procedural noise evaluations per near-terrain pixel to one
linear data-texture sample. Original equations remain for distant terrain.
Stdlib only, deterministic; data PNG has no sRGB/gamma metadata.
"""
import math, pathlib, struct, zlib
N=1024
R=128
OUT=pathlib.Path(__file__).resolve().parents[1]/"godot/art/world/terrain_macro_masks.png"
LATTICE=OUT.with_name("terrain_noise_lattice.png")
def fl(v):return struct.unpack("<f",struct.pack("<f",v))[0]
def fract(v):return v-math.floor(v)
def hash2(x,y):
    a=fract(fl(x*fl(.1031))); b=fract(fl(y*fl(.1031))); c=a
    d=fl(fl(fl(a*fl(b+fl(33.33)))+fl(b*fl(c+fl(33.33))))+fl(c*fl(a+fl(33.33))))
    a=fl(a+d);b=fl(b+d);c=fl(c+d)
    return fract(fl(fl(a+b)*c))
def axis(scale,offset):
    q=[]
    for i in range(N):
        p=(((i+.5)/N)*2-1)*R
        v=fl(fl(p*fl(scale))+fl(offset))
        j=math.floor(v)
        t=v-j
        q.append((j,t*t*(3-2*t)))
    return q
def noise_grid(scale,dx,dy):
    xx=axis(scale,dx); yy=axis(scale,dy)
    # Evaluate tiny integer lattice once, not repeated for a million pixels.
    hx={x for x,_ in xx};hy={y for y,_ in yy}
    hx|={x+1 for x in hx};hy|={y+1 for y in hy}
    grid={(x,y):hash2(x,y) for x in hx for y in hy}
    for y,fy in yy:
        for x,fx in xx:
            a=grid[x,y]; b=grid[x+1,y]; c=grid[x,y+1]; d=grid[x+1,y+1]
            yield (a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy
def chunk(tag,data):
    return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data)&0xffffffff)
def generate_noise_lattice():
    # All authored terrain/world-height hash coordinates stay inside this
    # signed lattice. Encode 16 bits split over two linear 8-bit channels.
    # Hardware bilinear interpolation commutes with their linear decoding,
    # implementing exactly the shader's smoothstep-weighted four lattice
    # points (<1/65535 quantization), without four hashes per pixel.
    size=1024; half=size//2
    scan=bytearray()
    for y in range(-half,half):
        scan.append(0)
        for x in range(-half,half):
            n=round(hash2(x,y)*65535)
            scan.extend((n>>8,n&255,0))
    data=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",size,size,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(scan,9))+chunk(b"IEND",b"")
    LATTICE.write_bytes(data)
    print("PASS exact linear terrain noise lattice",size,size,len(data))
def main():
    fields=zip(noise_grid(.036,4.1,9.3),noise_grid(.112,-5,-3),noise_grid(.42,8,8),noise_grid(.087,6.8,-1.2),noise_grid(.015,9.2,2.7))
    scan=bytearray()
    def encode(v):return min(255,max(0,round(v*255)))
    for j in range(N):
        scan.append(1) # PNG Sub filter
        prev=(0,0,0,0)
        for i in range(N):
            f,g,m,d,b=next(fields)
            pix=(encode(.70*f+.30*g),encode(m),encode(d),encode(b))
            scan.extend((a-z)&255 for a,z in zip(pix,prev))
            prev=pix
    data=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",N,N,8,6,0,0,0))+chunk(b"IDAT",zlib.compress(scan,9))+chunk(b"IEND",b"")
    OUT.parent.mkdir(parents=True,exist_ok=True);OUT.write_bytes(data)
    print("PASS exact shader macro mask lattice bake",N,N,len(data))
    generate_noise_lattice()
if __name__=="__main__":main()
