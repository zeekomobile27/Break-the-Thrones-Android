#!/usr/bin/env python3
# Compatibility for documented 114 commands; now uses the safe 115 validation.
import runpy
from pathlib import Path
runpy.run_path(str(Path(__file__).with_name('live-preflight115.py')),run_name='__main__')
