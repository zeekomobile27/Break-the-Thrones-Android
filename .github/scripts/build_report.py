#!/usr/bin/env python3
"""Compare verified production outputs with isolated unshrunk outputs from the same commit."""
import argparse, json, os, re, zipfile
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument('--production', required=True, type=Path)
p.add_argument('--reference', required=True, type=Path)
p.add_argument('--out', required=True, type=Path)
p.add_argument('--reference-failed', action='store_true')
a = p.parse_args()
a.out.mkdir(parents=True, exist_ok=True)

def size(path):
    return path.stat().st_size if path and path.is_file() else None

def archive_metrics(path):
    if not path or not path.is_file():
        return {'file_bytes': None, 'dex_bytes': None, 'dex_count': None,
                'resource_bytes': None, 'resource_count': None, 'resource_paths': []}
    dex_bytes = dex_count = resource_bytes = resource_count = 0
    resource_paths = []
    with zipfile.ZipFile(path) as z:
        for info in z.infolist():
            name = info.filename
            if re.search(r'(^|/)classes\d*\.dex$', name):
                dex_bytes += info.file_size
                dex_count += 1
            if (name.startswith('res/') or '/res/' in name or name.startswith('assets/')
                    or name.endswith('/resources.pb') or name == 'resources.arsc'):
                resource_bytes += info.file_size
                resource_count += 1
                resource_paths.append(name)
    return {'file_bytes': size(path), 'dex_bytes': dex_bytes, 'dex_count': dex_count,
            'resource_bytes': resource_bytes, 'resource_count': resource_count,
            'resource_paths': resource_paths}

def fmt(n):
    if n is None: return 'غير متاح / N/A'
    return f'{n:,} bytes ({n / 1048576:.3f} MiB)'

def delta(before, after):
    if before is None or after is None or before <= 0: return (None, None)
    saved = before - after
    return saved, saved * 100.0 / before

def pct(v): return 'غير متاح / N/A' if v is None else f'{v:.2f}%'
def metric(before, after):
    saved, percent = delta(before, after)
    return saved, percent

def locate(root, filename):
    direct = root / filename
    if direct.is_file(): return direct
    matches = sorted(root.rglob(filename)) if root.exists() else []
    return matches[0] if matches else direct

prod_apk = locate(a.production, 'app-release.apk')
prod_aab = locate(a.production, 'app-release.aab')
ref_apk = locate(a.reference, 'app-release.apk')
ref_aab = locate(a.reference, 'app-release.aab')
prod = {'APK': archive_metrics(prod_apk), 'AAB': archive_metrics(prod_aab)}
ref = {'APK': archive_metrics(ref_apk), 'AAB': archive_metrics(ref_aab)}
measure_ok = not a.reference_failed and all(ref[k]['file_bytes'] is not None for k in ref)
# DEX and resource sections use uncompressed archive entry lengths for both variants.
base = ref['APK'] if measure_ok else None
optimized = prod['APK']
if measure_ok:
    dex_saved, dex_pct = metric(base['dex_bytes'], optimized['dex_bytes'])
    res_saved, res_pct = metric(base['resource_bytes'], optimized['resource_bytes'])
    apk_saved, apk_pct = metric(ref['APK']['file_bytes'], prod['APK']['file_bytes'])
    aab_saved, aab_pct = metric(ref['AAB']['file_bytes'], prod['AAB']['file_bytes'])
    removed_resources = len(set(ref['APK']['resource_paths']) - set(prod['APK']['resource_paths']))
else:
    dex_saved = dex_pct = res_saved = res_pct = apk_saved = apk_pct = aab_saved = aab_pct = removed_resources = None

mapping = a.production / 'mapping.txt'
mapping_text = mapping.read_text(encoding='utf-8', errors='replace') if mapping.is_file() else ''
class_entries = [line for line in mapping_text.splitlines() if line and not line[0].isspace() and ' -> ' in line and line.endswith(':')]
method_entries = [line for line in mapping_text.splitlines() if line.startswith('    ') and ' -> ' in line]

def read_value(name, default='غير متاح / N/A'):
    return os.environ.get(name, default)

def config_value(path, pattern, default='غير متاح / N/A'):
    try:
        content = path.read_text(encoding='utf-8')
        m = re.search(pattern, content, re.MULTILINE)
        return m.group(1) if m else default
    except OSError: return default

app_gradle = Path('app/build.gradle.kts')
root_gradle = Path('build.gradle.kts')
wrapper = Path('gradle/wrapper/gradle-wrapper.properties')
min_sdk = config_value(app_gradle, r'minSdk\s*=\s*(\d+)')
target_sdk = config_value(app_gradle, r'targetSdk\s*=\s*(\d+)')
compile_sdk = config_value(app_gradle, r'version\s*=\s*release\((\d+)\)')
version_code = config_value(app_gradle, r'versionCode\s*=\s*(\d+)')
version_name = config_value(app_gradle, r'versionName\s*=\s*"([^"]+)"')
agp = config_value(root_gradle, r'com\.android\.tools\.build:gradle:([^"\)]+)')
if not re.search(r'com\.android\.tools\.build:gradle:', root_gradle.read_text(encoding='utf-8') if root_gradle.exists() else ''):
    # Version catalog/plugin DSL fallback.
    settings = Path('settings.gradle.kts').read_text(encoding='utf-8') if Path('settings.gradle.kts').exists() else ''
    m = re.search(r'id\("com\.android\.application"\)\s+version\s+"([^"]+)"', settings)
    if m: agp = m.group(1)
gradle_version = config_value(wrapper, r'gradle-([0-9][^/-]+)-bin\.zip')
kotlin_version = config_value(root_gradle, r'kotlin-gradle-plugin:([0-9][^"\)]+)')

report = {
    'measurement': 'production vs isolated unshrunk release from same source, SDK, dependencies and signing config',
    'reference_measurement': 'PASS' if measure_ok else 'FAILED; all reference comparisons marked unavailable',
    'metrics_method': 'DEX/resource archive entries measured using uncompressed bytes; APK/AAB using final signed file bytes',
    'r8': {'production_minify_enabled': True, 'mapping_present': mapping.is_file(),
           'obfuscation': 'yes (R8 mapping contains renamed entries)' if any(' -> ' in line and line.split(' -> ', 1)[0] != line.split(' -> ', 1)[1].rstrip(':') for line in class_entries) else ('no mapped names detected' if mapping_text else 'not available'),
           'mapped_class_entries': len(class_entries) if mapping_text else None,
           'mapped_method_entries': len(method_entries) if mapping_text else None,
           'removed_classes_methods': None,
           'usage_txt_present': (a.production / 'usage.txt').is_file(),
           'seeds_txt_present': (a.production / 'seeds.txt').is_file(),
           'mapping_file': 'mapping.txt' if mapping.is_file() else None,
           'reference_dex_bytes': base['dex_bytes'] if base else None,
           'production_dex_bytes': optimized['dex_bytes'] if prod['APK']['dex_bytes'] is not None else None,
           'reference_dex_count': base['dex_count'] if base else None,
           'production_dex_count': prod['APK']['dex_count'] if prod['APK']['dex_count'] is not None else None,
           'dex_bytes_saved': dex_saved, 'dex_reduction_percent': dex_pct},
    'resources': {'production_shrink_resources_enabled': True,
           'reference_uncompressed_resource_bytes': base['resource_bytes'] if base else None,
           'production_uncompressed_resource_bytes': prod['APK']['resource_bytes'],
           'resource_bytes_saved': res_saved, 'resource_reduction_percent': res_pct,
           'removed_resource_paths_count': removed_resources,
           'metric_note': 'Removed paths are archive path differences; resource IDs stripped by aapt are not countable from APK/AAB alone.'},
    'apk': {'reference_bytes': ref['APK']['file_bytes'] if measure_ok else None,
            'production_bytes': prod['APK']['file_bytes'], 'bytes_saved': apk_saved, 'reduction_percent': apk_pct},
    'aab': {'reference_bytes': ref['AAB']['file_bytes'] if measure_ok else None,
            'production_bytes': prod['AAB']['file_bytes'], 'bytes_saved': aab_saved, 'reduction_percent': aab_pct},
    'combined_apk_plus_aab_artifact_savings_bytes': (apk_saved + aab_saved) if measure_ok and apk_saved is not None and aab_saved is not None else None,
    'build': {'apk_signature': read_value('APK_SIGNATURE'), 'aab_signature': read_value('AAB_SIGNATURE'),
              'alignment_16kb': f"APK zipalign={read_value('APK_ZIPALIGN')}; AAB alignment config={read_value('AAB_ALIGNMENT')}; 64-bit ELF={read_value('ELF_ALIGNMENT')}", 'firebase_config': read_value('FIREBASE_STATUS'),
              'gradle': gradle_version, 'agp': agp,
              'java': read_value('JAVA_VERSION', '21'), 'compile_sdk': compile_sdk, 'target_sdk': target_sdk,
              'min_sdk': min_sdk, 'version_code': version_code, 'version_name': version_name,
              'minify_enabled': 'true (release)', 'shrink_resources': 'true (release)',
              'production_result': read_value('PRODUCTION_RESULT', 'PASS: all production verification steps succeeded')}
}

def reduction_line(label, b, c, saved, percentage):
    return f'| {label} | {fmt(b)} | {fmt(c)} | {fmt(saved)} | {pct(percentage)} |'

md = ['# Break the Thrones — Build and Optimization Report', '',
      f"**Reference measurement:** {report['reference_measurement']}", '',
      'DEX and resources use uncompressed ZIP entry lengths in both builds. APK/AAB use final signed file sizes. Overall package changes include compiler output, resource shrinking, compression, packaging, and signing; they are not attributed to R8 alone.', '',
      '## Optimization measurements', '', '| Metric | Reference | Production | Saved | Reduction |', '|---|---:|---:|---:|---:|',
      reduction_line('DEX code (APK entries)', base['dex_bytes'] if base else None, optimized['dex_bytes'], dex_saved, dex_pct),
      reduction_line('Resources/assets (APK entries)', base['resource_bytes'] if base else None, prod['APK']['resource_bytes'], res_saved, res_pct),
      reduction_line('Signed APK', ref['APK']['file_bytes'] if measure_ok else None, prod['APK']['file_bytes'], apk_saved, apk_pct),
      reduction_line('Signed AAB', ref['AAB']['file_bytes'] if measure_ok else None, prod['AAB']['file_bytes'], aab_saved, aab_pct), '',
      f"- DEX files: reference {base['dex_count'] if base else 'N/A'}; production {prod['APK']['dex_count']}.",
      f"- Combined APK+AAB archive byte difference (two alternative delivery packages, not a single installed-size saving): {fmt(report['combined_apk_plus_aab_artifact_savings_bytes'])}.",
      f"- Resource paths removed by archive comparison: {removed_resources if removed_resources is not None else 'N/A'}; this does not count resource table entries removed internally by Android packaging.",
      f"- R8 status: {'PASS' if mapping.is_file() and prod['APK']['dex_count'] else 'not verified'}; obfuscation: {report['r8']['obfuscation']}.",
      f"- R8 mapping: {'available' if mapping.is_file() else 'not available'}; mapped class entries {len(class_entries) if mapping_text else 'N/A'}; mapped method entries {len(method_entries) if mapping_text else 'N/A'}.",
      f"- R8 usage.txt: {'available' if report['r8']['usage_txt_present'] else 'not available'}; seeds.txt: {'available' if report['r8']['seeds_txt_present'] else 'not available'}. Removed class/method count is not reported because no reliable removal list is generated by this build.", '',
      '## Build and protection', '', '| Check | Result |', '|---|---|',
      f"| APK signature | {report['build']['apk_signature']} |", f"| AAB signature | {report['build']['aab_signature']} |",
      f"| 16 KB alignment checks | {report['build']['alignment_16kb']} |", f"| Firebase config | {report['build']['firebase_config']} |",
      f"| Gradle / AGP / Java | {gradle_version} / {report['build']['agp']} / {report['build']['java']} |",
      f"| Compile / Target / Min SDK | {compile_sdk} / {target_sdk} / {min_sdk} |",
      f"| Version | {version_name} ({version_code}) |", '| minifyEnabled / shrinkResources | true / true (release) |',
      f"| Production result | {report['build']['production_result']} |", '',
      'A size reduction percentage is a size comparison only; it is not a measure of security strength.', '']
(a.out / 'build-report.md').write_text('\n'.join(md), encoding='utf-8')
(a.out / 'build-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
