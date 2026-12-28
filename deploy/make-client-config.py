"""Generate public client configuration only from the registered Android app.
Does not create, export or transmit service-account private keys."""
import json,sys,re,pathlib,os
sdk=json.load(open(sys.argv[1]));region,room,cert=sys.argv[2:5]
if sdk.get('project_info',{}).get('project_id')!='break-the-thrones':raise SystemExit("Wrong project's SDK configuration")
package='com.zeekoltd.breakthethrones'
clients=[c for c in sdk.get('client',[]) if c.get('client_info',{}).get('android_client_info',{}).get('package_name')==package]
if len(clients)!=1:raise SystemExit('Registered Android package not found')
c=clients[0]
if c.get('client_info',{}).get('mobilesdk_app_id')!='1:695103021887:android:b0395c33bde3d222f9e98a':
 raise SystemExit('Wrong existing Firebase Android app')
if len(sys.argv)!=7:raise SystemExit('Restricted client API key and its restrictions are required')
key=pathlib.Path(sys.argv[5]).read_text().strip()
restr=json.load(open(sys.argv[6])).get('restrictions',{})
allowed=restr.get('androidKeyRestrictions',{}).get('allowedApplications',[])
if len(allowed)!=1 or allowed[0].get('packageName')!=package or allowed[0].get('sha1Fingerprint','').replace(':','').upper()!=cert.replace(':','').upper():
 raise SystemExit('Android key restriction is not the existing company certificate')
if {a.get('service') for a in restr.get('apiTargets',[])}!={'identitytoolkit.googleapis.com','securetoken.googleapis.com'}:
 raise SystemExit('Client key must be restricted to authentication APIs only')
if not re.fullmatch(r'AIza[A-Za-z0-9_-]+',key):raise SystemExit('Missing restricted auth API key')
cert=cert.replace(':','').upper()
if cert and not re.fullmatch('[A-F0-9]{40}',cert):raise SystemExit('Invalid signing certificate fingerprint')
config={'projectId':'break-the-thrones','applicationId':package,'apiKey':key,'androidCertSha1':cert,
 'callableUrl':f'https://{region}-break-the-thrones.cloudfunctions.net/lotvEnterVillage',
 'roomUrl':room.replace('https://','wss://',1).rstrip('/')+'/v1/room'}
p=pathlib.Path('lotv-client-config.json')
if p.exists():raise SystemExit('Config already exists; review before replacing')
p.write_text(json.dumps(config,indent=2)+'\n');os.chmod(p,0o600)
print('Created lotv-client-config.json for the unchanged Android registration; do not paste its contents in chat.')
