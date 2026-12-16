#!/usr/bin/env python3
"""Narrow source preflight for the literal/else compiler regression in v0.5.42.
This does not substitute for Gradle/Kotlin compilation.
"""
from pathlib import Path
import re
import sys

pattern = re.compile(r'["\x27]else\b|\belse["\x27]')
assert pattern.search('val action=if(joined)"RECORD"else"JOIN"')
assert pattern.search('(if(done)" ✓"else "")')
assert not pattern.search('val action = if (joined) "RECORD" else "JOIN"')
assert not pattern.search('(if (done) " ✓" else "")')
root = Path(__file__).resolve().parents[2] / "app" / "src"
files = sorted(root.rglob("*.kt"))
if not files:
    sys.exit("No Kotlin source files found")
bad = []
for file in files:
    for line, text in enumerate(file.read_text(encoding="utf-8").splitlines(), 1):
        if pattern.search(text):
            bad.append(f"{file.relative_to(root)}:{line}: separate else from adjacent string or character literal")
if bad:
    sys.exit("\n".join(bad))
print(f"PASS Kotlin literal/else regression scan ({len(files)} files; not a compiler)")
