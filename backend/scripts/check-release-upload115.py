"""Reject incomplete cumulative release uploads before dependency installation."""
import argparse
import json
import pathlib
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
VERSION_READER = pathlib.Path(__file__).with_name("read-preview-version.py")
MANIFEST = ROOT / "backend/release-upload115.json"


def inspect(root, manifest):
    problems = []
    for relative in manifest["requiredFiles"]:
        path = root / relative
        if not path.is_file():
            problems.append(f"Missing: {relative}")
        elif path.stat().st_size == 0:
            problems.append(f"Empty: {relative}")
    workflow_dir = root / ".github/workflows"
    found = {p.name for p in workflow_dir.glob("*") if p.suffix in (".yml", ".yaml")}
    expected = {"android.yml", "backend-local.yml"}
    for extra in sorted(found - expected):
        problems.append(f"Retired workflow still active: .github/workflows/{extra}")
    result = subprocess.run(
        [sys.executable, str(VERSION_READER), "--gradle", str(root / "app/build.gradle.kts")],
        capture_output=True, text=True,
    )
    version = None
    if result.returncode != 0:
        problems.append(result.stderr.strip() or "Invalid Gradle version contract")
    else:
        version = int(result.stdout.strip())
        if version < manifest["minimumVersionCode"]:
            problems.append(
                f"Stale app/build.gradle.kts: {version}; required >= {manifest['minimumVersionCode']}"
            )
    return version, problems


def self_test(manifest):
    with tempfile.TemporaryDirectory(prefix="btt-upload-") as directory:
        root = pathlib.Path(directory)
        for relative in manifest["requiredFiles"]:
            path = root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("fixture", encoding="utf-8")
        gradle = root / "app/build.gradle.kts"
        source = (ROOT / "app/build.gradle.kts").read_text(encoding="utf-8")
        original = "val bttMinimumVersionCode = " + str(inspect(ROOT, manifest)[0])
        assert original in source
        minimum = manifest["minimumVersionCode"]
        for version in (minimum, minimum + 1, minimum - 1):
            gradle.write_text(source.replace(original, f"val bttMinimumVersionCode = {version}"), encoding="utf-8")
            actual, problems = inspect(root, manifest)
            assert actual == version
            assert bool(problems) == (version < minimum), problems
        test = root / "app/src/test/java/com/zeekoltd/breakthethrones/OperationReminderPolicyTest.kt"
        test.unlink()
        _, problems = inspect(root, manifest)
        assert any(problem.startswith("Missing: ") and problem.endswith(test.name) for problem in problems)
        assert any(f"Stale app/build.gradle.kts: {minimum - 1}" in problem for problem in problems)
        gradle.write_text(source.replace(original, f"val bttMinimumVersionCode = {minimum}"), encoding="utf-8")
        test.touch()
        _, problems = inspect(root, manifest)
        assert len(problems) == 1 and problems[0].startswith("Empty: "), problems
        test.write_text("fixture", encoding="utf-8")
        assert inspect(root, manifest) == (minimum, [])
        retired = root / ".github/workflows/android-offline-preview.yml"
        retired.write_text("fixture", encoding="utf-8")
        assert any("Retired workflow still active" in problem for problem in inspect(root, manifest)[1])
    print("PASS release upload preflight fixtures: complete, future version, stale version, missing and empty test, mixed upload")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if not MANIFEST.is_file():
        sys.exit("Missing backend/release-upload115.json; upload the entire 115 ZIP.")
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    paths = manifest["requiredFiles"]
    if (
        manifest["schema"] != 1 or type(manifest["minimumVersionCode"]) is not int or manifest["minimumVersionCode"] < 115
        or not paths or len(paths) != len(set(paths))
        or any(pathlib.PurePosixPath(p).is_absolute() or ".." in pathlib.PurePosixPath(p).parts for p in paths)
    ):
        sys.exit("Invalid release upload manifest")
    version, problems = inspect(ROOT, manifest)
    if problems:
        sys.exit("Incomplete release upload:\n  " + "\n  ".join(problems) +
                 "\nUpload the entire cumulative patch into the repository root and start a new run from the new commit.")
    print(f"PASS cumulative upload preflight: version {version}, {len(paths)} required files")
    if args.self_test:
        self_test(manifest)


if __name__ == "__main__":
    main()
