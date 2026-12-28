"""Fetch the exact CC0 source data referenced by SOURCE.json; no program code.
Files are placed in this external art workbench, never Unity/Assets."""
import hashlib,json,pathlib,urllib.request
root=pathlib.Path(__file__).resolve().parent
source=json.loads((root/'SOURCE.json').read_text())
for item in source['files']:
    name=item['name']; p=root/name
    def validate(content):
        return len(content)==item['bytes'] and hashlib.sha1(
            b'blob '+str(len(content)).encode()+b'\0'+content).hexdigest()==item['sha']
    if p.exists() and validate(p.read_bytes()):
        print(name, 'verified');continue
    url='https://raw.githubusercontent.com/'+source['repository']+'/'+source['commit']+'/'+item['path']
    with urllib.request.urlopen(url,timeout=60) as response:
        content=response.read(item['bytes']+1)
    if not validate(content):raise RuntimeError('Source integrity check failed: '+name)
    p.write_bytes(content)
    print(name, 'verified')
