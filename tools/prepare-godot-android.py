#!/usr/bin/env python3
"""Prepare protected Android inputs and adapt the exact Godot 4.8 official template."""
import base64, hashlib, json, os, pathlib, re, subprocess, sys, zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
PIN = "9cba40b9fa7ab64e8390bf911e778f21276b1a9f5e0d4ac00155d760fe190d89"
SHA1 = "0F8FBCCA5EF37EAFA6729E2AFA9B88A6015CB364"
APP_ID = "com.zeekoltd.breakthethrones"

def replace_once(path, pattern, replacement):
    result, count = re.subn(pattern, replacement, path.read_text(encoding="utf-8"))
    if count != 1:
        raise SystemExit("Unexpected Android template structure at " + path.name)
    path.write_text(result, encoding="utf-8")

def sdk37(template_file):
    # Adapt a CUSTOM local copy before Godot consumes it, preserving its template tracking.
    root = ROOT / "godot/android"
    root.mkdir(parents=True, exist_ok=True)
    source = pathlib.Path(template_file)
    custom = pathlib.Path(os.environ.get("RUNNER_TEMP", str(root))) / "android_source_sdk37.zip"
    with zipfile.ZipFile(source) as archive, zipfile.ZipFile(custom, "w", compression=zipfile.ZIP_DEFLATED) as out:
        names = archive.namelist()
        config = next(n for n in names if n.endswith("config.gradle") and "/" not in n.rstrip("/"))
        wrapper = next(n for n in names if n.endswith("gradle-wrapper.properties"))
        props = next(n for n in names if n == "gradle.properties")
        for item in archive.infolist():
            data = archive.read(item)
            if item.filename in (config, wrapper, props, "build.gradle", "dataLib/build.gradle", "fusedDepsLib/build.gradle"):
                text = data.decode("utf-8")
                if item.filename == config:
                    for pattern, replacement in (
                        (r"(androidGradlePlugin:\s*)'8\.13\.2'", r"\g<1>'9.1.1'"),
                        (r"(compileSdk\s*:\s*)36\b", r"\g<1>37"),
                        (r"(targetSdk\s*:\s*)36\b", r"\g<1>37"),
                        (r"(kotlinVersion\s*:\s*)'2\.1\.21'", r"\g<1>'2.4.20'"),
                    ):
                        text, count = re.subn(pattern, replacement, text)
                        if count != 1: raise SystemExit("Unexpected stock Gradle configuration; refusing silent SDK downgrade")
                elif item.filename == wrapper:
                    text, count = re.subn(r"gradle-8\.14\.5-(bin|all)\.zip", r"gradle-9.3.1-\1.zip", text)
                    if count != 1: raise SystemExit("Unexpected stock Gradle wrapper version")
                    # The original SHA256 pin would apply to a different distribution.
                    text = re.sub(r"(?m)^distributionSha256Sum=.*\n?", "", text)
                    text += "\ndistributionSha256Sum=b266d5ff6b90eada6dc3b20cb090e3731302e553a27c5d3e4df1f0d76beaff06\n"
                elif item.filename == "fusedDepsLib/build.gradle":
                    # AGP 9.1 replaces the legacy integer property with MinSdkSpec.
                    text, count = re.subn(r"(?m)^([ \t]*)minSdk\s*=\s*versions\.minSdk\s*$", r"\g<1>minSdk { version = release(versions.minSdk) }", text)
                    if count != 1: raise SystemExit("Unexpected fused-library minimum SDK declaration")
                elif item.filename in ("build.gradle", "dataLib/build.gradle"):
                    if item.filename == "build.gradle":
                        # Official Android Credential Manager libraries; no Firebase client SDK
                        # duplicated here because Firebase session exchange is the existing REST client.
                        text, count = re.subn(r"(?m)^dependencies \{$", 'dependencies {\n    implementation "androidx.credentials:credentials:1.5.0"\n    implementation "androidx.credentials:credentials-play-services-auth:1.5.0"\n    implementation "com.google.android.libraries.identity.googleid:googleid:1.1.1"', text)
                        if count != 1: raise SystemExit("Unexpected template dependencies block")
                    text = re.sub(r"(?m)^    kotlinOptions \{\n        jvmTarget = versions.javaVersion\n    \}\n", "", text)
                    text += "\n// Kotlin 2.4 compiler DSL (Java 17; same as original template)\nkotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }\n"
                else:
                    text += "\n# Keep the upstream Godot Kotlin plugin and Groovy DSL during AGP 9 migration\nandroid.builtInKotlin=false\nandroid.newDsl=false\n"
                data = text.encode("utf-8")
            out.writestr(item, data)
        google_path = "src/main/java/com/zeekoltd/lotv/LotvGoogleSignIn.java"
        if google_path in names: raise SystemExit("Unexpected native Google source collision")
        out.writestr(google_path, (ROOT / "godot/scripts/net/android/LotvGoogleSignIn.java").read_bytes())
        exit_path = "src/main/java/com/zeekoltd/lotv/LotvExitInfo.java"
        if exit_path in names: raise SystemExit("Unexpected exit diagnostics source collision")
        out.writestr(exit_path, (ROOT / "godot/scripts/net/android/LotvExitInfo.java").read_bytes())
    preset = ROOT / "godot/export_presets.cfg"
    text = preset.read_text(encoding="utf-8").replace(
        "gradle_build/use_gradle_build=true",
        "gradle_build/use_gradle_build=true\ngradle_build/android_source_template=" + json.dumps(str(custom)),
    )
    preset.write_text(text, encoding="utf-8")
    print("Prepared custom SDK 37 Android source template (Godot 4.8 + AGP 9.1.1). Build still must pass.")

def prepare():
    required = ("LOTV_RUNTIME_CONFIG_JSON", "KEYSTORE_BASE64", "KEYSTORE_PASSWORD", "KEY_ALIAS", "KEY_PASSWORD", "LOTV_VERSION_CODE")
    for name in required:
        if not os.getenv(name):
            raise SystemExit("Required protected build input is missing: " + name)
    try:
        config = json.loads(os.environ["LOTV_RUNTIME_CONFIG_JSON"])
        expected = {
            "projectId": "break-the-thrones",
            "applicationId": APP_ID,
            "callableUrl": "https://europe-west1-break-the-thrones.cloudfunctions.net/lotvEnterVillage",
            "roomUrl": "wss://lotv-room-v1-695103021887.europe-west1.run.app/v1/room",
        }
        if any(config.get(k) != v for k, v in expected.items()) or not config.get("apiKey") or config.get("androidCertSha1", "").replace(":", "").upper() != SHA1:
            raise ValueError("identity")
        # Package only the existing public Firebase client settings, not any unexpected secret fields.
        config = {k: config[k] for k in (*expected, "apiKey", "androidCertSha1")}
        code = int(os.environ["LOTV_VERSION_CODE"])
        if not 134 <= code <= 2100000000: raise ValueError("version")
        keystore = pathlib.Path(os.environ["RUNNER_TEMP"]) / "lotv-company.jks"
        os.umask(0o077)
        keystore.write_bytes(base64.b64decode(os.environ["KEYSTORE_BASE64"], validate=True))
        cert = subprocess.check_output(["keytool","-exportcert","-keystore",str(keystore),"-storepass:env","KEYSTORE_PASSWORD","-alias",os.environ["KEY_ALIAS"]], stderr=subprocess.DEVNULL)
        if hashlib.sha256(cert).hexdigest() != PIN or hashlib.sha1(cert).hexdigest().upper() != SHA1:
            raise ValueError("certificate")
        path = ROOT / "godot/config/runtime.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(config, separators=(",", ":")), encoding="utf-8")
        presets = ROOT / "godot/export_presets.cfg"
        presets.write_text(re.sub(r"(?m)^version/code=134$", f"version/code={code}", presets.read_text(encoding="utf-8")), encoding="utf-8")
        print("Protected inputs and original registered signing certificate verified.")
    except Exception:
        raise SystemExit("Android protected inputs invalid or signing certificate mismatch; no alternative key allowed.")

if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "template": sdk37(sys.argv[2])
    elif len(sys.argv) == 2 and sys.argv[1] == "credentials": prepare()
    else: raise SystemExit("Use template <android_source.zip> or credentials.")
