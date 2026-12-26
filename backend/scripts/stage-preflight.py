#!/usr/bin/env python3
"""Validate isolated Stage config. No cloud operations; never prints API keys or UIDs."""
import argparse, json, os, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACKAGE = "com.zeekoltd.breakthethrones.stagepreview"
PROJECT = re.compile(r"btt-stage-[a-z0-9](?:[a-z0-9-]{0,18}[a-z0-9])?\Z")
UID = re.compile(r"[A-Za-z0-9_-]{1,128}\Z")


def validate_project(project):
    if not isinstance(project, str) or not PROJECT.fullmatch(project):
        raise ValueError("Stage project must be a separate btt-stage-* project")


def validate_config(raw, project):
    validate_project(project)
    info = raw["project_info"]
    number = info["project_number"]
    if info["project_id"] != project or not re.fullmatch(r"[0-9]+", number):
        raise ValueError("Firebase project mismatch")
    clients = [x for x in raw["client"] if x["client_info"]["android_client_info"]["package_name"] == PACKAGE]
    if len(clients) != 1:
        raise ValueError("Stage Android registration missing or ambiguous")
    client = clients[0]
    app = client["client_info"]["mobilesdk_app_id"]
    if not re.fullmatch(r"1:" + number + r":android:[a-fA-F0-9]+", app):
        raise ValueError("Stage app ID mismatch")
    keys = client["api_key"]
    if len(keys) != 1 or not isinstance(keys[0]["current_key"], str) or not keys[0]["current_key"].strip():
        raise ValueError("Stage API key missing")
    return app


def validate_uids(raw):
    uids = json.loads(raw)
    if not isinstance(uids, list) or not 2 <= len(uids) <= 20 or any(
        not isinstance(v, str) or not UID.fullmatch(v) or re.match(r"^(internal-|practice-|demo-)", v, re.I)
        for v in uids
    ) or len(set(uids)) != len(uids):
        raise ValueError("Provide 2-20 distinct approved real test account UIDs")
    return uids


def output_env(project, uids, scheduler):
    validate_project(project)
    return ("BTT_STAGE_ENABLED=true\nBTT_STAGE_PROJECT=" + project +
            "\nBTT_STAGE_UIDS='" + json.dumps(uids, separators=(",", ":")) +
            "'\nBTT_STAGE_SCHEDULER_ENABLED=" + ("true" if scheduler else "false") + "\n")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--project", required=True)
    p.add_argument("--config", type=Path, default=ROOT / "app/btt-stage-google-services.json")
    p.add_argument("--prepare-server", action="store_true")
    p.add_argument("--enable-scheduler", action="store_true")
    p.add_argument("--confirm-project")
    args = p.parse_args()
    try:
        app_id = validate_config(json.loads(args.config.read_text()), args.project)
        if args.enable_scheduler and not args.prepare_server:
            raise ValueError("Scheduler choice requires --prepare-server")
        if args.prepare_server:
            if args.confirm_project != args.project:
                raise ValueError("Explicit Stage project confirmation is required")
            uids = validate_uids(os.environ.get("BTT_STAGE_UIDS", "[]"))
            base = ROOT / "backend/functions"
            if any((base / name).exists() for name in (".env", ".env.local")):
                raise ValueError("Remove conflicting generic function environment files first")
            target = base / (".env." + args.project)
            # Never overwrite existing deployment settings.
            fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w") as f:
                f.write(output_env(args.project, uids, args.enable_scheduler))
            print("Created private project-specific environment; no deployment performed.")
        print("PASS isolated Stage Android registration:", args.project, app_id)
    except (ValueError, KeyError, TypeError, OSError):
        raise SystemExit("Stage preflight failed: verify project, registration, explicit confirmation, and private environment. No cloud action performed.")


if __name__ == "__main__":
    main()
