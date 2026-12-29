"""Pinned CC0 source downloads, only temporary build inputs.
Sources from the Poly Haven official model API, 1K texture editions.
"""
import hashlib, json, os, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
CACHE=Path(os.environ.get('RUNNER_TEMP','/tmp'))/'lotv-vegetation-src'
def fetch():
    pins=json.loads((ROOT/'art/STRATEGY-VEGETATION-PINS.json').read_text())
    def action(item):
        name,pin=item;out=CACHE/name;out.parent.mkdir(parents=True,exist_ok=True)
        def valid(p):
            if not p.is_file() or p.stat().st_size!=pin['size']:return False
            raw=p.read_bytes()
            return hashlib.md5(raw).hexdigest()==pin['md5'] and ('sha256' not in pin or hashlib.sha256(raw).hexdigest()==pin['sha256'])
        if not valid(out):
            tmp=out.with_suffix(out.suffix+'.download')
            subprocess.run(['curl','-fsSL','--retry','3','--max-time','100','-o',str(tmp),pin['url']],check=True)
            if not valid(tmp):raise ValueError('Vegetation asset integrity failure '+name)
            tmp.replace(out)
    with ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(action,pins.items()))
    return CACHE
if __name__=='__main__':print(fetch())
