"""No cloud access; exercise original project/registration/allowlist fixture validation."""
import importlib.util,copy
from pathlib import Path
spec=importlib.util.spec_from_file_location('livepreflight',Path(__file__).with_name('live-preflight115.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
config={'project_info':{'project_id':m.PROJECT,'project_number':m.NUMBER},'client':[{'client_info':{'android_client_info':{'package_name':m.PACKAGE},'mobilesdk_app_id':m.APP_ID},'api_key':[{'current_key':'fixture-only'}],'oauth_client':[{'client_type':1,'android_info':{'package_name':m.PACKAGE,'certificate_hash':'a'*40}},{'client_type':3}]}]}
m.validate(config)
m.validate(config,"a"*40)
try: m.validate(config,"b"*40)
except ValueError: pass
else: raise AssertionError("Unregistered signer accepted")
for mutate in [lambda x:x['project_info'].update(project_id='other'),lambda x:x['project_info'].update(project_number='1'),lambda x:x['client'][0]['client_info'].update(mobilesdk_app_id='other'),lambda x:x['client'][0]['client_info']['android_client_info'].update(package_name='other'),lambda x:x['client'][0].update(oauth_client=[]),lambda x:x['client'].append(x['client'][0])]:
    bad=copy.deepcopy(config);mutate(bad)
    try: m.validate(bad)
    except ValueError: pass
    else: raise AssertionError('Invalid registration accepted')
db={"name":f"projects/{m.PROJECT}/databases/(default)","locationId":"europe-west1","type":"FIRESTORE_NATIVE"}
m.validate_database(db)
for patch in [{"locationId":"us-central1"},{"name":"projects/other/databases/(default)"},{"type":"DATASTORE_MODE"}]:
    try: m.validate_database({**db,**patch})
    except ValueError: pass
    else: raise AssertionError("Invalid database accepted")
for scheduler in (True, False):
    env=m.runtime_env(scheduler)
    assert "BTT_LIVE_UIDS" not in env and "bttLive" not in env
    assert f"BTT_LIVE_SCHEDULER_ENABLED={str(scheduler).lower()}" in env
print("PASS 115 deployment preflight: original OAuth, exact Firestore region, no account allowlist, explicit scheduler")
