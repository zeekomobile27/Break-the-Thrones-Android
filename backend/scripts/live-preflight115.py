#!/usr/bin/env python3
"""Read-only original Firebase validation; optionally create private server env, never deploy."""
import argparse, json, os, re, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
PROJECT='break-the-thrones'
NUMBER='695103021887'
PACKAGE='com.zeekoltd.breakthethrones'
APP_ID='1:695103021887:android:b0395c33bde3d222f9e98a'
def validate(raw, owner_sha1=None):
    info=raw['project_info']
    if info['project_id']!=PROJECT or str(info['project_number'])!=NUMBER:
        raise ValueError('Original Firebase project does not match')
    matches=[c for c in raw['client'] if c['client_info']['android_client_info']['package_name']==PACKAGE]
    if len(matches)!=1 or matches[0]['client_info']['mobilesdk_app_id']!=APP_ID:
        raise ValueError('Original Android registration not found')
    c=matches[0]
    if not any(k.get('current_key') for k in c['api_key']): raise ValueError('API config missing')
    if not {1,3}.issubset({o.get('client_type') for o in c.get('oauth_client',[])}):
        raise ValueError('Android and web Google OAuth clients required')
    if owner_sha1 is not None:
        pin=owner_sha1.replace(':','').lower()
        if not re.fullmatch(r'[0-9a-f]{40}',pin): raise ValueError('Invalid owner SHA-1')
        if not any(o.get('client_type')==1 and o.get('android_info',{}).get('package_name')==PACKAGE and str(o.get('android_info',{}).get('certificate_hash','')).replace(':','').lower()==pin for o in c.get('oauth_client',[])):
            raise ValueError('Owner signing certificate not registered for Google OAuth. Register the existing certificate in Firebase and download updated config; do not replace signing key.')

REGION='europe-west1'
def validate_database(raw):
    if raw.get('name')!=f'projects/{PROJECT}/databases/(default)' or raw.get('locationId')!=REGION or raw.get('type')!='FIRESTORE_NATIVE':
        raise ValueError('Wrong Firestore database, location or database type')
def runtime_env(scheduler):
    return f'BTT_LIVE_ENABLED=true\nBTT_LIVE_PROJECT={PROJECT}\nBTT_LIVE_SCHEDULER_ENABLED={str(scheduler).lower()}\n'
def main():
    p=argparse.ArgumentParser();p.add_argument('--project',required=True);p.add_argument('--config',type=Path,default=ROOT/'app/google-services.json');p.add_argument('--owner-sha1');p.add_argument('--prepare',action='store_true');p.add_argument('--confirm-project');p.add_argument('--database-json',type=Path);p.add_argument('--enable-scheduler',action='store_true');args=p.parse_args()
    if args.project!=PROJECT: raise ValueError('Wrong project')
    validate(json.loads(args.config.read_text()),args.owner_sha1)
    if args.database_json: validate_database(json.loads(args.database_json.read_text()))
    if args.prepare:
        if not args.database_json: raise ValueError('Provide fresh gcloud Firestore database JSON for deployment preparation')
        if args.confirm_project!=PROJECT: raise ValueError('Explicit original project confirmation required')
        folder=ROOT/'backend/functions'
        target=folder/('.env.'+PROJECT)
        if any((folder/f).exists() for f in ['.env','.env.local',target.name]): raise ValueError('Existing runtime environment; inspect privately instead of replacing')
        fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'w') as f: f.write(runtime_env(args.enable_scheduler))
        print('Private runtime environment created; verified Google admission, scheduler '+('enabled' if args.enable_scheduler else 'disabled')+'. No deployment.')
    print('PASS original project, app registration and OAuth configuration')
if __name__=='__main__':
    try: main()
    except (OSError,ValueError,KeyError,TypeError) as exc: sys.exit('Live preflight: '+str(exc))
