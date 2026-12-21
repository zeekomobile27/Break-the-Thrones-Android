"""Exercise real encrypted test key creation and CI fingerprint gate.
The APK inspector is tested with deliberate tool-output fixtures, not a built APK.
"""
import os
import pathlib
import secrets
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "backend/scripts"

def run(name, args=(), env=None, stdin=None, ok=True):
    p = subprocess.run(["bash", str(SCRIPTS / name), *map(str, args)], cwd=ROOT,
                       env=env, input=stdin, text=True, capture_output=True)
    assert (p.returncode == 0) == ok, (name, p.returncode, p.stdout, p.stderr)
    return p

with tempfile.TemporaryDirectory(prefix="btt-sign-test-") as d:
    temp = pathlib.Path(d)
    pw = secrets.token_urlsafe(24)
    created = temp / "owner"
    run("create-preview-signing.sh", [created], stdin=pw+"\n")
    key = created / "btt-preview.p12"
    fingerprint = (created / "btt-preview-cert-sha256.txt").read_text().strip()
    owner_bytes = key.read_bytes()
    assert len(fingerprint) == 64 and key.stat().st_mode & 0o077 == 0
    run("create-preview-signing.sh", [created], stdin=pw+"\n", ok=False)
    assert key.read_bytes() == owner_bytes
    # Temporary test fixture only. Never generates or replaces any real project key.
    env = dict(os.environ, RUNNER_TEMP=str(temp), GITHUB_ENV=str(temp/"github.env"),
               BTT_SIGNING_SOURCE="existing_owner",
               KEYSTORE_BASE64=(created/"btt-preview.base64").read_text(),
               KEYSTORE_PASSWORD=pw, KEY_ALIAS="btt-preview", KEY_PASSWORD=pw,
               BTT_PRODUCTION_CERT_SHA256=fingerprint)
    for _ in range(2):
        proc = run("prepare-preview-signing.sh", env=env)
        assert fingerprint in proc.stdout and pw not in proc.stdout
        assert (temp/"btt-preview-signing.keystore").read_bytes() == owner_bytes
    assert "BTT_EXPECTED_PREVIEW_CERT="+fingerprint in (temp/"github.env").read_text()
    assert "BTT_PREVIEW_SIGNING_SOURCE=existing_owner" in (temp/"github.env").read_text()
    run("prepare-preview-signing.sh", env=dict(env, BTT_PRODUCTION_CERT_SHA256=""), ok=True)
    for override in [{"BTT_PRODUCTION_CERT_SHA256":"0"*64}, {"KEYSTORE_BASE64":""},
                     {"KEYSTORE_PASSWORD":""}, {"KEY_ALIAS":"missing"}, {"KEY_PASSWORD":""},
                     {"BTT_SIGNING_SOURCE":"dedicated_preview"},
                     {"KEYSTORE_BASE64":"", "BTT_PREVIEW_KEYSTORE_BASE64":env["KEYSTORE_BASE64"]}]:
        run("prepare-preview-signing.sh", env=dict(env, **override), ok=False)
    assert key.read_bytes() == owner_bytes
    print("PASS 105 owner-only signing: same encrypted fixture across runs; optional pin; no fallback or additional secrets")

    # Test inspector parsing and rejection on synthetic tool output; SDK/apksigner not required.
    tools = temp/"sdk/build-tools/36.0.0"; tools.mkdir(parents=True)
    (tools/"aapt").write_text("""#!/usr/bin/env bash
printf "package: name='%s' versionCode='%s' versionName='0.5.94-offline'\n" "$MOCK_PACKAGE" "$MOCK_CODE"
[[ "${MOCK_DEBUG:-0}" != 1 ]] || echo application-debuggable
""")
    (tools/"apksigner").write_text("""#!/usr/bin/env bash
echo 'Verifies'
echo "Signer #1 certificate SHA-256 digest: $MOCK_CERT"
[[ "${MOCK_SECOND:-0}" != 1 ]] || echo "Signer #2 certificate SHA-256 digest: $MOCK_CERT"
""")
    # The final synthetic command returns 0; for simulated invalid signature exit 1 explicitly.
    with (tools/"apksigner").open("a") as f:
        f.write('[[ "${MOCK_INVALID:-0}" != 1 ]]\n')
    for f in tools.iterdir(): f.chmod(0o700)
    fake = temp/"sample.apk"; fake.write_bytes(b"synthetic fixture")
    meta = temp/"identity.txt"; pkg = "com.zeekoltd.breakthethrones.preview"
    e = dict(env, ANDROID_HOME=str(temp/"sdk"), MOCK_PACKAGE=pkg, MOCK_CODE="94", MOCK_CERT=fingerprint)
    args = [fake, pkg, 94, fingerprint, meta]
    run("verify-apk-update.sh", args, e)
    assert f"Application ID: {pkg}" in meta.read_text()
    assert "Version code: 94" in meta.read_text() and fingerprint in meta.read_text()
    for override in [{"MOCK_PACKAGE":"com.zeekoltd.breakthethrones"},
                     {"MOCK_CODE":"7"}, {"MOCK_CERT":"0"*64},
                     {"MOCK_SECOND":"1"}, {"MOCK_INVALID":"1"}]:
        meta.unlink(missing_ok=True)
        run("verify-apk-update.sh", args, dict(e,**override), ok=False)
        assert not meta.exists()
    run("verify-apk-update.sh", [*args,"sealed"], e)
    run("verify-apk-update.sh", [*args,"sealed"],dict(e,MOCK_DEBUG="1"),ok=False)
    assert not meta.exists()
    run("verify-apk-update.sh", [fake,pkg,94,"",meta,"sealed"],e,ok=False)
    assert not meta.exists()
    print("PASS 95 sealed APK gate rejects debuggable package")
    print("PASS 94 APK identity gate (tool-output fixtures): matching package, code and cert; rejects wrong package, downgrade, wrong signer, multiple signers and bad signature")

# The runner and the regression suite read the actual Gradle version, not a release-specific literal.
reader = SCRIPTS/"read-preview-version.py"
def version_check(path=None, ok=True):
    args = [os.sys.executable, str(reader)]
    if path is not None:
        args += ["--gradle", str(path)]
    result = subprocess.run(args, cwd=ROOT, text=True, capture_output=True)
    assert (result.returncode == 0) == ok, (result.stdout, result.stderr)
    return int(result.stdout) if ok else None

version = version_check()
gradle = (ROOT/"app/build.gradle.kts").read_text()
with tempfile.TemporaryDirectory(prefix="btt-version-fixture-") as d:
    fixture = pathlib.Path(d)/"build.gradle.kts"
    declaration = f"val bttMinimumVersionCode = {version}"
    for number, succeeds in [(104, False), (version+1, True), (2100000001, False)]:
        fixture.write_text(gradle.replace(declaration, f"val bttMinimumVersionCode = {number}"))
        assert version_check(fixture, succeeds) == (number if succeeds else None)
    for malformed in [gradle.replace(declaration, "// "+declaration),
                      gradle+"\n"+declaration, gradle.replace("0.5.$bttMinimumVersionCode", "0.5.104"),
                      gradle.replace("versionCode = bttVersionCode", "versionCode = 96")]:
        fixture.write_text(malformed)
        version_check(fixture, False)
for workflow in ["android-offline-preview.yml", "android-offline-council.yml"]:
    source=(ROOT/".github/workflows"/workflow).read_text()
    assert "prepare-preview-signing.sh" in source and "-PbttStablePreviewSigning=true" in source
    assert "verify-apk-update.sh" in source and "update-identity.txt sealed" in source
    assert source.index("Verify update identity") < source.index("uses: actions/upload-artifact")
    assert "read-preview-version.py" in source and '"$BTT_EXPECTED_VERSION_CODE"' in source
    assert "-PbttSealedPreview=true" in source and "btt-preview-signing.keystore" in source
    assert "dedicated_preview" not in source and "secrets.BTT_PREVIEW_" not in source
    for secret in ("KEYSTORE_BASE64", "KEYSTORE_PASSWORD", "KEY_ALIAS", "KEY_PASSWORD"):
        assert "secrets."+secret in source
    assert "android-emulator-runner" not in source
assert "if (bttSealedPreview) isDebuggable = false" in gradle
backend=(ROOT/".github/workflows/backend-local.yml").read_text()
assert backend.index("read-preview-version.py") < backend.index("npm install")
print(f"PASS 105 version contract: Gradle {version}, future version accepted, stale and inconsistent versions rejected, same owner key in both sealed APK pipelines")
