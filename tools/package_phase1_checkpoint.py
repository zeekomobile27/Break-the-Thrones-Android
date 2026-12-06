#!/usr/bin/env python3
"""Build a cumulative Phase 1 recovery ZIP from a working tree and original baseline."""
import argparse, hashlib, os, stat, zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
DEFAULT_BASE=ROOT.parent/'base'/'Break-the-Thrones-Android'
LISTS={'UPLOAD_PATHS.txt','MODIFIED_FILES.txt','NEW_FILES.txt','DELETE_FILES.txt'}
SKIP_DIRS={'.git','.gradle','.idea','build','.kotlin','__pycache__'}

def files(root):
    out={}
    for base,dirs,names in os.walk(root):
        dirs[:]=sorted(d for d in dirs if d not in SKIP_DIRS)
        for name in names:
            p=Path(base)/name; rel=p.relative_to(root).as_posix()
            if name in {'.DS_Store','Thumbs.db'}: continue
            out[rel]=p
    return out

def digest(path):
    h=hashlib.sha256()
    with open(path,'rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
    return h.digest()

def classify(base,work):
    b=files(base); w=files(work)
    new=sorted(set(w)-set(b)); deleted=sorted(set(b)-set(w))
    modified=sorted(p for p in set(w)&set(b) if digest(b[p])!=digest(w[p]))
    return b,w,modified,new,deleted

def put_text(path,lines):
    Path(path).write_text(('\n'.join(lines)+'\n') if lines else 'لا توجد ملفات.\n',encoding='utf-8')

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--base',type=Path,default=DEFAULT_BASE);ap.add_argument('--output',type=Path,default=ROOT.parent.parent/'Phase1-Checkpoint-04.zip');a=ap.parse_args()
    base=a.base.resolve();work=ROOT.resolve();out=a.output.resolve()
    if not base.is_dir():raise SystemExit(f'Original baseline folder not found: {base}')
    # First pass identifies list-file existence/status; content does not affect those classifications.
    _,_,modified,new,deleted=classify(base,work)
    put_text(work/'MODIFIED_FILES.txt',modified)
    put_text(work/'NEW_FILES.txt',new)
    put_text(work/'DELETE_FILES.txt',deleted)
    put_text(work/'UPLOAD_PATHS.txt',sorted(set(modified+new)))
    b,w,modified,new,deleted=classify(base,work)
    # The path sets are stable after writing their contents; regenerate to ensure exact sorted records.
    put_text(work/'MODIFIED_FILES.txt',modified)
    put_text(work/'NEW_FILES.txt',new)
    put_text(work/'DELETE_FILES.txt',deleted)
    put_text(work/'UPLOAD_PATHS.txt',sorted(set(modified+new)))
    b,w,modified,new,deleted=classify(base,work)
    included=sorted(set(modified+new))
    out.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(out,'w',allowZip64=True,compresslevel=6) as z:
        for rel in included:
            p=w[rel]; info=zipfile.ZipInfo.from_file(p,arcname=rel)
            info.compress_type=zipfile.ZIP_STORED if p.suffix.lower() in {'.png','.webp','.jpg','.jpeg','.blend','.zip','.mp4','.ogg','.mp3','.ttf','.otf'} else zipfile.ZIP_DEFLATED
            with open(p,'rb') as src,z.open(info,'w',force_zip64=True) as dst:
                for chunk in iter(lambda:src.read(1024*1024),b''):dst.write(chunk)
    with zipfile.ZipFile(out,'r') as z:
        bad=z.testzip()
        if bad:raise SystemExit('ZIP CRC error: '+bad)
        names=set(z.namelist())
        if names!=set(included):raise SystemExit('ZIP file set differs from UPLOAD_PATHS')
        missing={'PHASE1_STATUS_AR.md','RESUME_NEXT_AR.md','ASSET_MANIFEST.md','ASSET_LICENSES.md','ART_STYLE_GUIDE.md'}-names
        if missing:raise SystemExit('Required checkpoint documents missing: '+', '.join(sorted(missing)))
    print(f'ZIP: {out}')
    print(f'Included changed/new files: {len(included)} (modified {len(modified)}, new {len(new)}); deleted paths: {len(deleted)}')
    print(f'ZIP bytes: {out.stat().st_size}; CRC and exact path list verified.')
if __name__=='__main__':main()
