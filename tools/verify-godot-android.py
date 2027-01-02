#!/usr/bin/env python3
"""Check release identity, ARM64 and native 16 KiB boundaries in APK/AAB."""
import os, pathlib, re, struct, subprocess, sys, zipfile
PIN = "9cba40b9fa7ab64e8390bf911e778f21276b1a9f5e0d4ac00155d760fe190d89"
PACKAGE = "com.zeekoltd.breakthethrones"
PAGE = 16384

def out(*cmd):
    return subprocess.check_output(cmd, text=True, stderr=subprocess.STDOUT)

def require(condition, description):
    if not condition: raise SystemExit("Verification failed: " + description)

def native(path, prefix):
    count = 0
    with zipfile.ZipFile(path) as archive:
        for f in archive.infolist():
            if not f.filename.endswith(".so"): continue
            require(f.filename.startswith(prefix + "arm64-v8a/"), "unexpected native ABI: " + f.filename)
            data = archive.read(f)
            require(data[:6] == b"\x7fELF\x02\x01" and struct.unpack_from("<H", data, 18)[0] == 183, "ARM64 ELF")
            phoff = struct.unpack_from("<Q", data, 32)[0]
            phsize, phnum = struct.unpack_from("<HH", data, 54)
            require(phsize >= 56 and phnum > 0, "invalid ELF headers")
            loads = 0
            for i in range(phnum):
                pt, flags, offset, vaddr, paddr, filesz, memsz, align = struct.unpack_from("<IIQQQQQQ", data, phoff+i*phsize)
                if pt == 1:
                    loads += 1
                    require(align >= PAGE and (vaddr-offset) % PAGE == 0, "ELF PT_LOAD 16 KiB: " + f.filename)
            require(loads > 0, "ELF has no PT_LOAD")
            count += 1
        require(count > 0, "native library missing")
        dex_prefix = "" if prefix == "lib/" else "base/dex/"
        dex = [f for f in archive.namelist() if f.startswith(dex_prefix) and re.fullmatch(r"classes[0-9]*\.dex", f[len(dex_prefix):])]
        dex_bytes=[archive.read(f) for f in dex]
        for descriptor in (b"Lcom/zeekoltd/lotv/LotvSecureSession;",b"Lcom/zeekoltd/lotv/LotvGoogleSignIn;",b"Landroidx/credentials/CredentialManager;",b"Lcom/google/android/libraries/identity/googleid/GoogleIdTokenCredential;"):
            require(any(descriptor in d for d in dex_bytes),"native authentication component missing in DEX: "+descriptor.decode())
        require(any(b"readSession" in d and b"storeTokenStatus" in d for d in dex_bytes),"encrypted restore bridge methods missing")
        require(any(b"beginGoogleRequest" in d and b"takeResult" in d for d in dex_bytes), "Google String ABI methods missing")
        require(any(b"Lcom/zeekoltd/lotv/LotvExitInfo;" in d and b"getHistoricalProcessExitReasons" in d for d in dex_bytes), "Android local exit diagnostics bridge missing")
    return count

def main():
    apk,aab,bundletool = map(pathlib.Path,sys.argv[1:4])
    sdk = pathlib.Path(os.environ["ANDROID_HOME"]) / "build-tools/36.1.0"
    code = os.environ["LOTV_VERSION_CODE"]
    badging = out(str(sdk/"aapt2"),"dump","badging",str(apk))
    require(f"name='{PACKAGE}'" in badging and f"versionCode='{code}'" in badging and "versionName='1.1'" in badging, "APK package/version")
    require("targetSdkVersion:'37'" in badging and "compileSdkVersion='37'" in badging, "APK compile and target SDK 37")
    require("application-label:'رايات الممالك'" in badging, "Installed Android label is the owner-approved short Arabic name")
    require("android.permission.INTERNET" in badging, "network permission")
    require("android.permission.REQUEST_INSTALL_PACKAGES" not in badging, "external APK installation forbidden")
    apk_manifest = out(str(sdk/"aapt2"), "dump", "xmltree", "--file", "AndroidManifest.xml", str(apk))
    orientations = [line.strip() for line in apk_manifest.splitlines() if "screenOrientation" in line]
    print("APK declared screen orientation:", "; ".join(orientations) or "(missing)")
    # aapt2 versions display enum values either as 1, 0x1, or portrait.
    # Accept only the exact portrait enum; do not relax the orientation gate.
    def is_portrait(line):
        value = line.split("=", 1)[-1].strip()
        value = re.sub(r"^\(type\s+0x[0-9a-f]+\)\s*", "", value, flags=re.I)
        return value.strip('"').lower() in ("1", "0x1", "0x00000001", "portrait")
    require(any(is_portrait(line) for line in orientations), "APK requests portrait orientation")
    cert = out(str(sdk/"apksigner"),"verify","--print-certs",str(apk))
    require(re.search(r"(?im)^Signer #1 certificate SHA-256 digest:\s*"+PIN+r"$",cert) is not None,"APK company signature")
    subprocess.run([str(sdk/"zipalign"),"-c","-P","16","4",str(apk)],check=True)
    manifest = out("java","-jar",str(bundletool),"dump","manifest","--bundle="+str(aab))
    import xml.etree.ElementTree as ET
    root=ET.fromstring(manifest)
    an="{http://schemas.android.com/apk/res/android}"
    uses=root.find("uses-sdk")
    require(root.get("package")==PACKAGE and root.get(an+"versionCode")==code and root.get(an+"versionName")=="1.1","AAB package/version")
    require(uses is not None and uses.get(an+"targetSdkVersion")=="37","AAB target SDK")
    require(root.get(an+"compileSdkVersion")=="37" or root.get("platformBuildVersionCode")=="37","AAB compile SDK")
    activities = root.findall("./application/activity")
    aliases = root.findall("./application/activity-alias")
    print("AAB activity orientations:", [(a.get(an+"name"), a.get(an+"screenOrientation")) for a in activities])
    print("AAB launcher aliases:", [(a.get(an+"name"), a.get(an+"targetActivity")) for a in aliases])
    def main_entry(a):
        return any(x.get(an+"name") == "android.intent.action.MAIN" for x in a.findall("./intent-filter/action"))
    def full_name(name):
        return (PACKAGE + name) if name and name.startswith(".") else (PACKAGE + "." + name) if name and "." not in name else name
    targets = {full_name(a.get(an+"targetActivity")) for a in aliases if main_entry(a)}
    launchers = [a for a in activities if main_entry(a) or full_name(a.get(an+"name")) in targets]
    # Godot can use a separate splash activity; inspect the real game Activity
    # as well, if the launcher delegates via an alias or a splash.
    game_activities = [a for a in activities if (a.get(an+"name") or "").endswith(("GodotApp", "GodotActivity"))]
    game_entries = game_activities or launchers
    # Match portrait enum as generated by bundletool, including numeric format.
    require(game_entries and all((a.get(an+"screenOrientation") or "").lower() in ("portrait", "1", "0x1", "0x00000001") for a in game_entries), "AAB game activity requests portrait orientation")
    signed=out("jarsigner","-verify",str(aab))
    require("jar verified." in signed.lower() and "unsigned entries" not in signed.lower(), "AAB complete JAR signature")
    aab_cert=out("keytool","-printcert","-jarfile",str(aab))
    require(PIN in aab_cert.replace(":","").replace(" ","").lower(),"AAB company signature")
    config=out("java","-jar",str(bundletool),"dump","config","--bundle="+str(aab))
    require("PAGE_ALIGNMENT_16K" in config,"AAB native page alignment metadata")
    print(f"APK and AAB package, version 1.1/{code}, SDK 37, portrait orientation, original signer and 16 KiB verified. ARM64 native libraries: APK {native(apk,'lib/')}; AAB {native(aab,'base/lib/')}.")

if __name__=="__main__": main()
