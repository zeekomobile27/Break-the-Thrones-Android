"""Read the one project version source; reject stale or internally inconsistent uploads."""
import argparse
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
HISTORICAL_FLOOR = 105
LIMIT = 2_100_000_000


def read_version(path):
    source = path.read_text(encoding="utf-8")
    matches = re.findall(r"(?m)^\s*val\s+bttMinimumVersionCode\s*=\s*([1-9][0-9]*)\s*$", source)
    declarations = re.findall(r"(?m)^\s*val\s+bttMinimumVersionCode\b", source)
    if len(matches) != 1 or len(declarations) != 1:
        raise ValueError("Expected exactly one numeric bttMinimumVersionCode declaration")
    version = int(matches[0])
    if not HISTORICAL_FLOOR <= version <= LIMIT:
        raise ValueError(f"Stale/out-of-range Gradle version {version}; expected at least {HISTORICAL_FLOOR}")
    required = (
        'versionName = if (bttOfflinePreview || bttStagePreview) "0.5.$bttMinimumVersionCode" else "1.0.0"',
        'versionCode = bttVersionCode',
        'require(bttVersionCode in bttMinimumVersionCode..2100000000)',
    )
    lines = [line.strip() for line in source.splitlines()]
    if any(not any(line.startswith(contract) for line in lines) for contract in required):
        raise ValueError("Gradle preview version name, version code or override guard is inconsistent")
    return version


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--gradle", type=pathlib.Path, default=ROOT / "app/build.gradle.kts")
    args = parser.parse_args()
    try:
        print(read_version(args.gradle))
    except (OSError, ValueError) as error:
        sys.exit(f"Preview version preflight: {error}. Upload the matching app/build.gradle.kts.")
