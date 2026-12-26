"""No cloud access; exercise original project/registration/allowlist fixture validation."""
import importlib.util,copy
from pathlib import Path
spec=importlib.util.spec_from_file_location('livepreflight',Path(__file__).with_name('live-preflight114.py'))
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
for raw in ['[]','["a","a"]','["a","practice-B"]','["a","b/c"]','["a",1]']:
    try: m.validate_uids(raw)
    except ValueError: pass
    else: raise AssertionError('Invalid allowlist accepted')
assert m.validate_uids('["AccountA","AccountB"]')==['AccountA','AccountB']
print('PASS 114 read-only deployment preflight: original registration, OAuth and distinct approved account configuration')
