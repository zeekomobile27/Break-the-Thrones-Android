#!/usr/bin/env python3
"""Protect the owner's 30 December approval: camera, shadow and palace.

The manifest is based on verified source 240. Change it only on renewed
explicit owner approval of the relevant camera, shadow or palace design.
Region centers, landscape dressings and other game features remain editable.
"""
import hashlib, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / 'docs' / 'approved-visual-lock.json'

def extract(source, spec):
    parts = {}
    if spec.get('whole'):
        parts['entire original palace generator'] = source
    for name in spec.get('constants', []):
        match = re.search(r'^const\s+' + re.escape(name) + r'\b[^\n]*', source, re.M)
        if not match: raise ValueError(f'missing constant {name}')
        parts['constant ' + name] = match.group()
    for name in spec.get('functions', []):
        match = re.search(r'^func\s+' + re.escape(name) + r'\(.*?(?=^func\s|\Z)', source, re.M | re.S)
        if not match: raise ValueError(f'missing function {name}')
        parts['function ' + name] = match.group().rstrip()
    for start, end in spec.get('segments', []):
        left = source.index(start); right = source.index(end, left) + len(end)
        parts['setup ' + start] = source[left:right]
    return {name: hashlib.sha256(text.encode('utf-8')).hexdigest() for name, text in parts.items()}

def main():
    manifest = json.loads(MANIFEST.read_text())
    for path, spec in manifest['files'].items():
        current = extract((ROOT / path).read_text(), spec)
        for section, original in spec['sha256'].items():
            if current.get(section) != original:
                raise SystemExit(f'APPROVED VISUAL LOCK: {path}, {section} changed. Restore approved camera/lighting/palace or obtain explicit owner approval.')
    print('PASS owner-approved camera, perspective, shadow configuration and royal palace generator unchanged')

if __name__ == '__main__': main()
