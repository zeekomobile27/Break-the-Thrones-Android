"""Prepare the current protected signing files; never print their contents.
Call only in a trusted release CI job after the owner authorized the build.
"""
import base64,hashlib,json,os,pathlib,subprocess
env=os.environ
for key in ('LOTV_RUNTIME_CONFIG_JSON','KEYSTORE_BASE64','KEYSTORE_PASSWORD','KEY_ALIAS','KEY_PASSWORD','EXPECTED_CERT_SHA256','LOTV_VERSION_CODE'):
    if not env.get(key):raise SystemExit('Required protected build input missing: '+key)
c=json.loads(env['LOTV_RUNTIME_CONFIG_JSON'])
assert c['projectId']=='break-the-thrones' and c['applicationId']=='com.zeekoltd.breakthethrones'
assert c['callableUrl']=='https://europe-west1-break-the-thrones.cloudfunctions.net/lotvEnterVillage'
assert c['roomUrl']=='wss://lotv-room-v1-695103021887.europe-west1.run.app/v1/room' and c.get('apiKey')
version=int(env['LOTV_VERSION_CODE']);assert version>117
p=pathlib.Path('unity')
os.umask(0o077)
keystore=p/'CompanySigning.local.keystore'
try:
    keystore.write_bytes(base64.b64decode(env['KEYSTORE_BASE64'],validate=True))
    cert=subprocess.check_output(['keytool','-exportcert','-keystore',str(keystore),'-storepass:env','KEYSTORE_PASSWORD','-alias',env['KEY_ALIAS']],stderr=subprocess.DEVNULL)
    sha1=hashlib.sha1(cert).hexdigest().upper()
    pin=env['EXPECTED_CERT_SHA256'].replace(':','').lower()
    assert sha1=='0F8FBCCA5EF37EAFA6729E2AFA9B88A6015CB364'
    assert pin==hashlib.sha256(cert).hexdigest()
    assert c.get('androidCertSha1','').replace(':','').upper()==sha1
    (p/'Assets/Resources').mkdir(parents=True,exist_ok=True)
    (p/'Assets/Resources/LOTVRuntimeConfig.json').write_text(json.dumps(c),encoding='utf-8')
    (p/'BuildCredentials.local.json').write_text(json.dumps({'versionCode':version,'keystore':keystore.name,'password':env['KEYSTORE_PASSWORD'],'alias':env['KEY_ALIAS'],'aliasPassword':env['KEY_PASSWORD']}),encoding='utf-8')
    print('Original registered signing certificate and client configuration verified')
except BaseException:
    for x in (keystore,p/'Assets/Resources/LOTVRuntimeConfig.json',p/'BuildCredentials.local.json'):
        x.unlink(missing_ok=True)
    raise
