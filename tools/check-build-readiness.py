"""Check only presence/config identity. Never write any credential value to logs."""
import os,base64,hashlib,subprocess,tempfile,pathlib,json,sys
env=os.environ
problems=[]
def report(name,ok):
    print(f"{name}: {'ready' if ok else 'MISSING / INVALID'}")
    if not ok:problems.append(name)
# A license must actually exist and be validated by the real editor. No bypass.
personal=all(env.get(k) for k in ("UNITY_LICENSE","UNITY_EMAIL","UNITY_PASSWORD"))
professional=all(env.get(k) for k in ("UNITY_SERIAL","UNITY_EMAIL","UNITY_PASSWORD"))
report("Unity license input (Personal license file+account or professional serial+account)",personal or professional)
report("Unity account reactivation inputs present",bool(env.get("UNITY_EMAIL") and env.get("UNITY_PASSWORD")))
config=env.get("LOTV_RUNTIME_CONFIG_JSON")
try:
    c=json.loads(config or "{}")
    good=c.get("projectId")=="break-the-thrones" and c.get("applicationId")=="com.zeekoltd.breakthethrones" and c.get("roomUrl")=="wss://lotv-room-v1-695103021887.europe-west1.run.app/v1/room" and c.get("callableUrl")=="https://europe-west1-break-the-thrones.cloudfunctions.net/lotvEnterVillage" and bool(c.get("apiKey"))
except Exception:
    good=False
report("Protected Firebase/room client configuration",good)
keys=("KEYSTORE_BASE64","KEYSTORE_PASSWORD","KEY_ALIAS","KEY_PASSWORD")
for k in keys:report(k+" presence",bool(env.get(k)))
if all(env.get(k) for k in keys):
    try:
        with tempfile.TemporaryDirectory(prefix="lotv-cert-") as tmp:
            path=pathlib.Path(tmp,"company.keystore")
            path.write_bytes(base64.b64decode(env["KEYSTORE_BASE64"],validate=True))
            path.chmod(0o600)
            cert=subprocess.check_output(["keytool","-exportcert","-keystore",str(path),"-storepass:env","KEYSTORE_PASSWORD","-alias",env["KEY_ALIAS"]],stderr=subprocess.DEVNULL)
            observed=hashlib.sha256(cert).hexdigest()
            expected=env.get("EXPECTED_CERT_SHA256","").replace(":","").lower()
            report("Existing company certificate matches Firebase Android registration",bool(expected) and observed==expected)
    except Exception:
        report("Existing company certificate export",False)
if problems:
    print("Build remains gated. Configuration missing or invalid: "+", ".join(problems))
    sys.exit(1)
print("Build inputs pass preflight; actual Unity activation and signed APK verification still required.")
