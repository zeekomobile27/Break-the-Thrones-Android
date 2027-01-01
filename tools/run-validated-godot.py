#!/usr/bin/env python3
"""Fail closed on Godot engine diagnostics; stop definite failures promptly."""
import os
import re
import selectors
import signal
import subprocess
import sys
import time
from pathlib import Path

FATAL = rb"SCRIPT\s+ERROR|PARSER?\s+ERROR|ASSERTION\s+FAILED|SHADER\s+ERROR|FAILED\s+TO\s+COMPILE\s+SHADER|SHADER\s+COMPILATION\s+FAILED"
ANY_FATAL = re.compile(FATAL, re.I)
# Only unambiguous beginning-of-line diagnostics trigger early termination.
LIVE_FATAL = re.compile(rb"^\s*(?:(?:ERROR:\s*)?(?:" + FATAL + rb"))\b", re.I)

def main(argv):
    if len(argv) < 2:
        print("usage: run-validated-godot.sh LOG_PATH COMMAND [ARGUMENTS...]", file=sys.stderr)
        return 2
    log_path, *command = argv
    proc = None
    cancelled = 0
    early_fatal = False
    fatal_seen = False
    terminate_at = None
    pending = b""
    def stop(sig):
        if proc is not None:
            try:
                os.killpg(proc.pid, sig)
            except ProcessLookupError:
                pass
    def handle(sig, _frame):
        nonlocal cancelled, terminate_at
        cancelled = sig
        stop(signal.SIGTERM)
        terminate_at = time.monotonic() + 1.0
    def inspect(line):
        nonlocal fatal_seen, early_fatal, terminate_at
        if ANY_FATAL.search(line):
            fatal_seen = True
        if not early_fatal and LIVE_FATAL.search(line):
            early_fatal = True
            stop(signal.SIGTERM)
            terminate_at = time.monotonic() + 1.0
    try:
        Path(log_path).parent.mkdir(parents=True, exist_ok=True)
        with open(log_path, "wb") as log:
            proc = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                    start_new_session=True)
            signal.signal(signal.SIGTERM, handle)
            signal.signal(signal.SIGINT, handle)
            with selectors.DefaultSelector() as sel:
                sel.register(proc.stdout, selectors.EVENT_READ)
                while sel.get_map():
                    if terminate_at is not None and time.monotonic() >= terminate_at:
                        stop(signal.SIGKILL)
                        terminate_at = None
                    events = sel.select(timeout=0.1)
                    for key, _ in events:
                        data = os.read(key.fd, 65536)
                        if not data:
                            sel.unregister(key.fileobj)
                            break
                        log.write(data); log.flush()
                        sys.stdout.buffer.write(data); sys.stdout.buffer.flush()
                        pending += data
                        lines = pending.split(b"\n")
                        pending = lines.pop()
                        for line in lines:
                            inspect(line)
                if pending:
                    inspect(pending)
            if terminate_at is not None:
                try:
                    proc.wait(timeout=max(0.0, terminate_at-time.monotonic()))
                except subprocess.TimeoutExpired:
                    stop(signal.SIGKILL)
            result = proc.wait()
    except (OSError, BrokenPipeError) as exc:
        stop(signal.SIGKILL)
        if proc is not None:
            proc.wait()
        print(f"Godot validation could not execute or record the complete log: {exc}", file=sys.stderr)
        return 1
    if cancelled:
        return 128 + cancelled
    if early_fatal or fatal_seen:
        print(f"Godot reported an engine/test error: {log_path}", file=sys.stderr)
        return 1
    if result:
        status = 128 - result if result < 0 else result
        print(f"Godot validation command failed (exit {status}): {log_path}", file=sys.stderr)
        return status
    return 0

if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
