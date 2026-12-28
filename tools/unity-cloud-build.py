#!/usr/bin/env python3
"""Owner-triggered Unity Build Automation REST v2, using a scoped service account.
No Unity password, personal token, license transfer, paid-plan upgrade, or retry of
POST on ambiguous failure. Never log API responses, credentials or signed URLs.
"""
import base64
import hashlib
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://build-automation.services.api.unity.com/v2"
REPO = "zeekomobile27/Break-the-Thrones-Android"
VERSION = "6000.3.31f1"
PACKAGE = "com.zeekoltd.breakthethrones"
HOOK = "LordsOfTheValley.Editor.CloudBuildIntermediate.PreExport"
TARGET = "lotv-android-001"
ENV_KEYS = {"LOTV_RUNTIME_CONFIG_JSON", "LOTV_VERSION_CODE", "LOTV_UBA_INTERMEDIATE"}

class Refuse(Exception):
    pass

def need(ok, msg):
    if not ok:
        raise Refuse(msg)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

opener = urllib.request.build_opener(NoRedirect)

def api(method, path, payload=None, expected=(200,)):
    headers = {"Authorization": os.environ.get("UNITY_UBA_AUTH_HEADER", ""),
               "Accept": "application/json"}
    need(re.fullmatch(r"Basic [A-Za-z0-9+/=]+", headers["Authorization"]),
         "Missing Unity service-account Authorization header in GitHub Secret UNITY_UBA_AUTH_HEADER.")
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode()
    req = urllib.request.Request(API + path, data=data, headers=headers, method=method)
    try:
        try:
            response = opener.open(req, timeout=45)
        except urllib.error.HTTPError as err:
            response = err
        with response:
            code = response.code
            if code not in expected:
                # Report only fixed diagnostic categories; never print a raw API response.
                if method == "POST" and path.endswith("/builds") and code == 422:
                    detail = response.read(64 * 1024).decode("utf-8", errors="replace").lower()
                    markers = (("editor version", ("unityversion", "unity version", "editor version")),
                               ("source control", ("commit", "branch", "repository", "revision", "source control")),
                               ("builder eligibility", ("machine type", "machinetypelabel", "operating system", "free tier", "quota", "billing", "allowance")),
                               ("signing configuration", ("keystore", "credential", "signing")),
                               ("target configuration", ("buildtarget", "build target", "disabled", "validation")))
                    categories = [name for name, patterns in markers if any(p in detail for p in patterns)]
                    print("Unity start rejection categories: " + (", ".join(categories) or "not classified"), file=sys.stderr)
                raise Refuse(f"Unity API {method} returned HTTP {code}. Check target and scoped service-account access.")
            raw = response.read(12 * 1024 * 1024)
            try:
                return json.loads(raw)
            except (ValueError, UnicodeError):
                raise Refuse("Unity API returned an unexpected response format.")
    except (OSError, urllib.error.URLError):
        raise Refuse("Unity API connection failed. If starting a build, inspect Unity Build history before retrying.")

def exact_version(value):
    # Unity REST v2 documents dot versions and underscore-separated version IDs.
    return isinstance(value, str) and value.replace("_", ".") == VERSION

def env(name, pattern):
    val = os.environ.get(name, "")
    need(re.fullmatch(pattern, val), "Missing or invalid repository variable " + name)
    return val

def scope():
    org = env("UNITY_UBA_ORG_ID", r"[0-9]+")
    project = env("UNITY_UBA_PROJECT_ID", r"[0-9a-fA-F-]{36}")
    return f"/orgs/{org}/projects/{project}"

def verify_target():
    project_path = scope()
    project = api("GET", project_path)
    target_path = project_path + "/buildtargets/" + TARGET
    target = api("GET", target_path)
    need(target.get("buildtargetid") == TARGET and target.get("platform") == "android" and target.get("enabled") is True,
         "Dedicated enabled Android target lotv-android-001 required.")
    need(str(project.get("orgFk")) == os.environ["UNITY_UBA_ORG_ID"] and
         str(project.get("guid", "")).lower() == os.environ["UNITY_UBA_PROJECT_ID"].lower(),
         "Unity project identity mismatch.")
    need(not project.get("disabled") and not project.get("generateShareLinks"), "Unity project disabled or public sharing enabled.")
    s = target.get("settings", {})
    ps = project.get("settings", {})
    scm = {**(ps.get("scm") or {}), **(s.get("scm") or {})}
    repo_url = (scm.get("url") or scm.get("repo") or "").rstrip("/")
    allowed = {f"https://github.com/{REPO}", f"https://github.com/{REPO}.git",
               f"git@github.com:{REPO}.git", f"git@github.com:{REPO}"}
    need(repo_url in allowed, "Build target is not linked to the exact existing GitHub repository.")
    need(scm.get("branch") == "main" and (scm.get("subdirectory") or "").strip("/") == "unity",
         "Target must build main from subdirectory unity.")
    need(s.get("autoBuild") is False and not (s.get("buildSchedule") or {}).get("isEnabled"),
         "Disable automatic and scheduled builds to limit usage.")
    # Fallback is only evaluated for auto-detected Editor versions in Build Automation.
    # A manually pinned exact version is authoritative even if the disabled fallback
    # checkbox retains its previous default. Verify the resulting build version too.
    selected_version = s.get("unityVersion")
    auto_detect = s.get("autoDetectUnityVersion")
    fallback = s.get("fallbackPatchVersion")
    # Diagnostics expose only version-shaped strings and boolean flags, never raw settings.
    safe_version = selected_version if isinstance(selected_version, str) and re.fullmatch(r"[0-9a-zA-Z._-]{1,48}", selected_version) else "<not a version string>"
    print(f"Unity target version ID: {safe_version}; auto-detect: {auto_detect is True}; fallback: {fallback is True}")
    need(exact_version(selected_version) and auto_detect is not True and fallback is not True,
         "Target must manually pin the exact project Editor version (no auto-detection or fallback).")
    need(pathlib.Path("unity/ProjectSettings/ProjectVersion.txt").read_text().splitlines()[0].strip() == "m_EditorVersion: " + VERSION,
         "Project Editor version mismatch.")
    need((s.get("platform") or {}).get("bundleId") == PACKAGE, "Android application ID mismatch.")
    adv = s.get("advanced") or {}
    ua = adv.get("unity") or {}
    need(ua.get("preExportMethod") == HOOK, "Configure the LOTV pre-export hook.")
    opts = (ua.get("playerExporter") or {}).get("buildOptions") or []
    need(not any(x in opts for x in ("Development", "AllowDebugging")), "Development build is not permitted.")
    need(not (adv.get("android") or {}).get("buildAppBundle"), "Configure APK output, not AAB.")
    # Only the dedicated target may receive the already-distributed Android client config.
    variables = api("GET", target_path + "/envvars")
    need(isinstance(variables, dict) and set(variables).issubset(ENV_KEYS),
         "Dedicated target has unrelated variables; refusing to replace them.")
    print("Unity API identity, exact repo/branch/Editor, manual Android target and hook verified.")
    return target_path

def runtime_config():
    raw = os.environ.get("LOTV_RUNTIME_CONFIG_JSON", "")
    try:
        c = json.loads(raw)
    except ValueError:
        raise Refuse("Protected Firebase runtime configuration absent.")
    need(c.get("projectId") == "break-the-thrones" and c.get("applicationId") == PACKAGE and
         c.get("androidCertSha1") == "0F8FBCCA5EF37EAFA6729E2AFA9B88A6015CB364" and
         c.get("callableUrl") == "https://europe-west1-break-the-thrones.cloudfunctions.net/lotvEnterVillage" and
         c.get("roomUrl") == "wss://lotv-room-v1-695103021887.europe-west1.run.app/v1/room" and
         isinstance(c.get("apiKey"), str) and c["apiKey"],
         "Protected runtime configuration has wrong project, package or certificate.")
    return raw

def number_from_start(response):
    rows = response if isinstance(response, list) else [response]
    need(len(rows) == 1 and isinstance(rows[0], dict), "Unexpected queued-build response; inspect history before retrying.")
    row = rows[0]
    need(not row.get("error") and row.get("buildtargetid", TARGET) == TARGET,
         "Unity rejected this Android target.")
    n = row.get("build")
    need(isinstance(n, int) and n > 0, "Unable to identify queued build; inspect Unity Build history before retrying.")
    return n

def fetch_artifact(target, number, directory):
    build_path = target + "/builds/" + str(number)
    entries = api("GET", build_path + "/artifacts")
    need(isinstance(entries, list), "Unexpected Unity artifact list.")
    files = [f for a in entries if a.get("primary") or a.get("key") == "primary"
             for f in a.get("files", []) if str(f.get("filename", "")).lower().endswith(".apk")]
    need(len(files) == 1, "Expected exactly one primary Android APK.")
    f = files[0]
    filename = f["filename"]
    need(pathlib.PurePosixPath(filename).name == filename and not any(x in filename for x in ("/", "\\")),
         "Unsafe Unity artifact filename.")
    signed_url = api("GET", build_path + "/download/" + urllib.parse.quote(filename, safe=""), expected=(303,))
    need(isinstance(signed_url, str), "Unity artifact URL missing.")
    url = urllib.parse.urlparse(signed_url)
    need(url.scheme == "https" and url.hostname and not url.username and not url.password and
         (url.hostname == "storage.googleapis.com" or url.hostname.endswith(".storage.googleapis.com") or
          url.hostname.endswith(".blob.core.windows.net") or url.hostname.endswith(".amazonaws.com")),
         "Unexpected Unity artifact storage host.")
    directory.mkdir(mode=0o700, exist_ok=True)
    apk = directory / "cloud-intermediate.apk"
    # The separately signed storage URL receives NO API authorization header.
    h = hashlib.md5(usedforsecurity=False)
    total = 0
    with opener.open(urllib.request.Request(signed_url), timeout=90) as response, apk.open("wb") as out:
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            need(total <= 2 * 1024 * 1024 * 1024, "Artifact exceeds allowed APK size.")
            h.update(chunk); out.write(chunk)
    need(total > 0 and (not isinstance(f.get("size"), int) or total == f["size"]), "Unity APK size mismatch.")
    if re.fullmatch(r"[0-9a-fA-F]{32}", str(f.get("md5sum", ""))):
        need(h.hexdigest() == f["md5sum"].lower(), "Unity APK checksum mismatch.")
    print("Official Unity APK downloaded privately; company signing remains mandatory.")
    return apk

def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "preflight"
    need(mode in ("preflight", "build"), "Invalid mode.")
    target = verify_target()
    if mode == "preflight":
        print("Read-only preflight complete; no Unity build was queued.")
        return
    need(os.environ.get("UNITY_UBA_FREE_CONFIRMED") == "true", "Free-plan confirmation required; no build queued.")
    commit = env("GITHUB_SHA", r"[0-9a-f]{40}")
    version = env("LOTV_VERSION_CODE", r"[0-9]+")
    need(int(version) > 117, "Version code must exceed previous releases.")
    need(os.environ.get("GITHUB_REF") == "refs/heads/main", "Build must be owner-triggered from main.")
    resume = os.environ.get("UNITY_UBA_RESUME_BUILD", "").strip()
    if resume:
        need(re.fullmatch(r"[1-9][0-9]*", resume), "Invalid existing build number.")
        number = int(resume)
    else:
        # PUT replaces all environment variables, so verify_target rejects unrelated keys.
        api("PUT", target + "/envvars", {"LOTV_RUNTIME_CONFIG_JSON": runtime_config(),
              "LOTV_VERSION_CODE": version, "LOTV_UBA_INTERMEDIATE": "true"})
        # The verified target pins the exact Editor. Avoid a redundant version override
        # (the API target uses the underscore-form ID rather than the dotted display version).
        result = api("POST", target + "/builds",
                     {"commit": commit, "branch": "main", "clean": False,
                      "label": f"LOTV-001 {commit[:12]} version {version}"},
                     expected=(202,))
        number = number_from_start(result)
        print(f"Unity build #{number} queued. Do not start a duplicate build.")
    path = target + "/builds/" + str(number)
    deadline = time.monotonic() + 75 * 60
    last = None
    while time.monotonic() < deadline:
        b = api("GET", path)
        status = str(b.get("buildStatus", "")).lower()
        if status != last:
            print(f"Unity build #{number}: {status or 'unknown'}", flush=True)
            last = status
        need(b.get("buildtargetid") == TARGET and b.get("build") == number, "Unity build identity mismatch.")
        if status in ("success", "succeeded"):
            need(b.get("scmCommitId") == commit, "Unity built a different commit; refusing signature.")
            need(exact_version(b.get("unityVersion")), "Unity built a different Editor version; refusing signature.")
            fetch_artifact(target, number, pathlib.Path(os.environ["RUNNER_TEMP"]) / "lotv-uba")
            return
        if status in ("failure", "failed", "canceled", "cancelled", "error", "aborted"):
            raise Refuse(f"Unity build #{number} {status}; review Unity Build History. No automatic retry.")
        time.sleep(20)
    raise Refuse(f"Unity build #{number} has not completed. Use its number to resume the same run, not start another.")

if __name__ == "__main__":
    try:
        main()
    except Refuse as e:
        print("LOTV cloud build stopped: " + str(e), file=sys.stderr)
        sys.exit(2)
    except Exception:
        print("LOTV cloud build stopped safely. Inspect Unity Build History; no secrets printed.", file=sys.stderr)
        sys.exit(3)
