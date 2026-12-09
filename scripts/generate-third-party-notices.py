#!/usr/bin/env python3
"""Inventory locked dependencies and preserve their upstream notices (Python 3.11+).

Run without flags to regenerate from installed npm packages and the Cargo cache.
--download-missing fetches official archives and verifies lockfile integrity.
--check needs no installed packages: it checks locks and preserved notice hashes.
"""

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tomllib

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'licenses/dependencies.json'
LOCKS = ['package-lock.json', 'builder/package-lock.json',
         'builder/pnpm-lock.yaml', 'core/Cargo.lock', 'plugins/data-table/Cargo.lock']
MANUAL = [
    ('licenses/upstream/phosphor-icons-MIT.txt',
     'https://github.com/phosphor-icons/core/blob/main/LICENSE'),
    ('licenses/upstream/shadcn-ui-MIT.txt',
     'https://github.com/shadcn-ui/ui/blob/main/LICENSE.md'),
]
ASSETS = ['themes/benri/assets/images/builder-preview.png',
          'themes/default/assets/images/blog-editor-showcase.svg']


def sha(data):
    return hashlib.sha256(data).hexdigest()


def locked_packages():
    packages = {}
    for lock in LOCKS:
        raw = (ROOT / lock).read_bytes()
        if lock.endswith('.yaml'):
            # Only inspect pnpm v9's two-space package headers and integrity
            # fields, not general YAML or the peer-qualified snapshots graph.
            text = raw.decode()
            if not text.startswith("lockfileVersion: '9.0'\n"):
                raise ValueError('Unsupported pnpm lockfile version')
            section = text.split('\npackages:\n', 1)[1].split('\nsnapshots:\n', 1)[0]
            blocks = re.split(r'(?m)^  (?=\S)', section)
            for block in blocks:
                if not block.strip():
                    continue
                header, _, body = block.partition('\n')
                key = header.removesuffix(':').strip("'\"")
                name, separator, version = key.rpartition('@')
                if not separator or not re.fullmatch(r'[0-9][A-Za-z0-9.+-]*', version):
                    raise ValueError('Unsupported pnpm package key: ' + key)
                identity = f'npm:{name}@{version}'
                integrity = re.search(r'\bintegrity: ([A-Za-z0-9+/=_-]+)', body)
                item = packages.setdefault(identity, {
                    'id': identity, 'ecosystem': 'npm', 'name': name,
                    'version': version, 'lockfiles': [],
                    # The package graph alone does not distinguish runtime
                    # dependencies from development dependencies.
                    'development_only': False,
                    'source': f'https://registry.npmjs.org/{name}/-/{name.split("/")[-1]}-{version}.tgz',
                    'integrity': integrity.group(1) if integrity else None,
                    'lock_license': None,
                })
                if lock not in item['lockfiles']:
                    item['lockfiles'].append(lock)
        elif lock.endswith('.json'):
            for location, entry in json.loads(raw)['packages'].items():
                if not location:
                    continue
                name = entry.get('name') or location.rsplit('node_modules/', 1)[-1]
                key = f'npm:{name}@{entry["version"]}'
                item = packages.setdefault(key, {
                    'id': key, 'ecosystem': 'npm', 'name': name,
                    'version': entry['version'], 'lockfiles': [],
                    'development_only': True,
                    'source': entry.get('resolved') or
                    f'https://registry.npmjs.org/{name}/-/{name.split("/")[-1]}-{entry["version"]}.tgz',
                    'integrity': entry.get('integrity'),
                    'lock_license': entry.get('license'),
                })
                item['development_only'] &= entry.get('dev', False)
                if lock not in item['lockfiles']:
                    item['lockfiles'].append(lock)
        else:
            for entry in tomllib.loads(raw.decode())['package']:
                if not entry.get('source', '').startswith('registry+'):
                    continue
                name, version = entry['name'], entry['version']
                key = f'cargo:{name}@{version}'
                item = packages.setdefault(key, {
                    'id': key, 'ecosystem': 'cargo', 'name': name,
                    'version': version, 'lockfiles': [],
                    'source': f'https://static.crates.io/crates/{name}/{name}-{version}.crate',
                    'integrity': 'sha256-' + entry['checksum'],
                })
                item['lockfiles'].append(lock)
    return [packages[key] for key in sorted(packages)]


def find_package(item, args):
    name, version = item['name'], item['version']
    if item['ecosystem'] == 'cargo':
        candidates = list((Path(os.environ.get('CARGO_HOME', Path.home() / '.cargo')) /
                           'registry/src').glob(f'*/{name}-{version}'))
        candidates += [args.crate_cache / f'{name}-{version}']
        manifest = 'Cargo.toml'
    else:
        candidates = []
        for lock in item['lockfiles']:
            base = (ROOT / lock).parent
            candidates.append(base / 'node_modules' / name)
            candidates += sorted((base / 'node_modules/.pnpm').glob(
                f'{name.replace("/", "+")}@{version}*/node_modules/{name}'))
        candidates.append(args.npm_cache / f'{name.replace("/", "_")}-{version}/package')
        candidates += sorted((args.npm_cache / f'{name.replace("/", "_")}-{version}').glob('*'))
        manifest = 'package.json'
    for path in candidates:
        file = path / manifest
        if not file.is_file():
            continue
        data = (tomllib.loads(file.read_text())['package'] if manifest.endswith('.toml')
                else json.loads(file.read_text()))
        if data.get('name') == name and data.get('version') == version:
            return path, data
    return None, None


def download(item, args):
    cargo = item['ecosystem'] == 'cargo'
    cache = args.crate_cache if cargo else args.npm_cache
    cache.mkdir(parents=True, exist_ok=True)
    stem = f'{item["name"].replace("/", "_")}-{item["version"]}'
    archive = cache / (stem + ('.crate' if cargo else '.tgz'))
    subprocess.run(['curl', '--fail', '--silent', '--show-error', '--location',
                    '--max-time', '90', item['source'], '-o', str(archive)], check=True)
    integrity = item.get('integrity')
    if not integrity:
        raise ValueError(f'No lockfile integrity for {item["id"]}; refusing download')
    algorithm, expected = integrity.split('-', 1)
    digest = hashlib.new(algorithm, archive.read_bytes()).digest()
    actual = digest.hex() if cargo else base64.b64encode(digest).decode()
    if actual != expected:
        raise ValueError(f'Archive integrity mismatch for {item["id"]}')
    # Tarfile's data filter rejects traversal paths and unsafe links.
    destination = cache if cargo else cache / stem
    destination.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive) as tar:
        tar.extractall(destination, filter='data')


def legal_files(package):
    result = []
    for path in package.rglob('*'):
        relative = path.relative_to(package)
        if any(part in ('node_modules', 'target', '.git') for part in relative.parts):
            continue
        name = path.name.lower()
        if path.is_file() and (name.startswith(('license', 'licence', 'copying', 'notice', 'copyright'))
                               or name == 'unlicense' or any(
                                   p.lower() in ('licenses', 'licences') for p in relative.parts[:-1])):
            # Source files with license helpers are not license texts.
            if path.suffix.lower() not in ('.rs', '.js', '.ts', '.py', '.json', '.toml'):
                result.append(path)
    return sorted(result)


def generate(args):
    records, unknown, binary_gaps = [], [], []
    supplemental = json.loads((ROOT / 'licenses/supplemental.json').read_text())
    for item in locked_packages():
        package, metadata = find_package(item, args)
        if package is None and args.download_missing:
            download(item, args)
            package, metadata = find_package(item, args)
        item['license'] = metadata.get('license') if metadata else item.get('lock_license')
        item['notices'] = []
        if package is not None:
            files = legal_files(package)
            declared = metadata.get('license-file')
            if declared:
                path = (package / declared).resolve()
                if path.is_relative_to(package.resolve()) and path.is_file() and path not in files:
                    files.append(path)
            for path in files:
                data = path.read_bytes()
                digest = sha(data)
                destination = ROOT / 'licenses/texts' / (digest + '.txt')
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(data)
                item['notices'].append({'upstream_file': path.relative_to(package).as_posix(),
                                        'file': destination.relative_to(ROOT).as_posix(),
                                        'sha256': digest})
            if not files:
                # Some npm authors place their complete notice in a README or
                # leading source comment instead of a separate LICENSE file.
                for path in sorted(package.rglob('*')):
                    if not path.is_file() or path.stat().st_size > 200000:
                        continue
                    if path.suffix.lower() not in ('.md', '.js', '.rs', '.c', '.h'):
                        continue
                    text = path.read_text(errors='replace')
                    if path.name.lower().startswith('readme'):
                        notice = text
                    else:
                        match = re.match(r'\s*(/\*.*?\*/)', text, re.S)
                        notice = match.group(1) if match else ''
                    if ('copyright' not in notice.lower() or
                        not any(clause in notice.lower() for clause in
                                ('permission is hereby granted', 'redistribution and use',
                                 'permission to use, copy'))):
                        continue
                    data = notice.encode()
                    digest = sha(data)
                    destination = ROOT / 'licenses/texts' / (digest + '.txt')
                    destination.write_bytes(data)
                    item['notices'].append({'upstream_file': path.relative_to(package).as_posix(),
                                            'file': destination.relative_to(ROOT).as_posix(),
                                            'sha256': digest})
        item['status'] = 'notice-preserved' if item['notices'] else 'missing-notice'
        item['supplemental_notices'] = supplemental.get(item['id'], [])
        if not item['notices'] and item['supplemental_notices']:
            item['status'] = ('notice-preserved-upstream' if all(
                n['scope'] in ('repository license at package VCS commit',
                               'same-version upstream distribution license')
                for n in item['supplemental_notices']) else 'upstream-notice-not-version-pinned')
        if not item['license']:
            item['status'] = 'missing-license-metadata'
            unknown.append(item['id'])
        if item['status'] not in ('notice-preserved', 'notice-preserved-upstream'):
            binary_gaps.append(item['id'])
        records.append(item)
    report = {'schema_version': 1,
              'scope': 'Tracked npm and Cargo locks, including development and target-specific packages; not an artifact SBOM.',
              'lockfiles': {lock: sha((ROOT / lock).read_bytes()) for lock in LOCKS},
              'packages': records, 'unresolved_license_metadata': unknown,
              'notice_gaps_before_binary_distribution': binary_gaps,
              'manual_notices': [{'file': file, 'source': source,
                                  'sha256': sha((ROOT / file).read_bytes())}
                                 for file, source in MANUAL],
              'project_assets': [{'file': file, 'sha256': sha((ROOT / file).read_bytes())}
                                 for file in ASSETS]}
    OUTPUT.write_text(json.dumps(report, indent=2, sort_keys=True) + '\n')
    referenced = {notice['file'] for item in records for notice in item['notices']}
    for path in (ROOT / 'licenses/texts').glob('*.txt'):
        if path.relative_to(ROOT).as_posix() not in referenced:
            path.unlink()
    print(f'Inventoried {len(records)} locked package versions; {len(unknown)} unknown licenses; '
          f'{len(binary_gaps)} notice gaps to resolve for any affected binary distribution.')
    for item in unknown:
        print('UNRESOLVED: ' + item)
    return bool(unknown)


def check(require_binary_notices=False):
    report = json.loads(OUTPUT.read_text())
    expected = locked_packages()
    actual = report['packages']
    if [r['id'] for r in expected] != [r['id'] for r in actual]:
        raise ValueError('Dependency inventory does not match tracked lockfiles; regenerate')
    supplemental = json.loads((ROOT / 'licenses/supplemental.json').read_text())
    derived_gaps = []
    for locked, item in zip(expected, actual):
        if any(item.get(key) != value for key, value in locked.items()):
            raise ValueError('Package fields differ from lockfile: ' + item['id'])
        if not isinstance(item.get('license'), str) or not item['license'].strip():
            raise ValueError('Missing license metadata: ' + item['id'])
        if item['supplemental_notices'] != supplemental.get(item['id'], []):
            raise ValueError('Supplemental provenance changed: ' + item['id'])
        status = 'notice-preserved' if item['notices'] else 'missing-notice'
        if not item['notices'] and item['supplemental_notices']:
            pinned = all(n['scope'] in (
                'repository license at package VCS commit',
                'same-version upstream distribution license',
            ) for n in item['supplemental_notices'])
            status = 'notice-preserved-upstream' if pinned else 'upstream-notice-not-version-pinned'
        if item['status'] != status:
            raise ValueError('Notice status disagrees with provenance: ' + item['id'])
        if status not in ('notice-preserved', 'notice-preserved-upstream'):
            derived_gaps.append(item['id'])
    if report['notice_gaps_before_binary_distribution'] != derived_gaps:
        raise ValueError('Binary-notice summary disagrees with package records; regenerate')
    if [(n['file'], n['source']) for n in report['manual_notices']] != MANUAL:
        raise ValueError('Manual notice inventory changed; regenerate')
    if [n['file'] for n in report['project_assets']] != ASSETS:
        raise ValueError('Project asset inventory changed; regenerate')
    for lock in LOCKS:
        if report['lockfiles'][lock] != sha((ROOT / lock).read_bytes()):
            raise ValueError('Lockfile changed; regenerate: ' + lock)
    for item in actual:
        for notice in item['notices'] + item['supplemental_notices']:
            path = (ROOT / notice['file']).resolve()
            if not path.is_relative_to(ROOT / 'licenses') or sha(path.read_bytes()) != notice['sha256']:
                raise ValueError('Notice integrity mismatch: ' + notice['file'])
    if report['unresolved_license_metadata']:
        raise ValueError('Unknown licenses: ' + ', '.join(report['unresolved_license_metadata']))
    for item in report['manual_notices'] + report['project_assets']:
        path = (ROOT / item['file']).resolve()
        if not path.is_relative_to(ROOT) or sha(path.read_bytes()) != item['sha256']:
            raise ValueError('Asset/manual notice changed; regenerate: ' + item['file'])
    if require_binary_notices and derived_gaps:
        raise ValueError('Binary-notice gaps remain: ' + ', '.join(
            derived_gaps))
    print(f'Checked {len(actual)} locked package versions and notice hashes; no unknown license metadata. '
          f'{len(report["notice_gaps_before_binary_distribution"])} binary-notice gaps remain recorded.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--download-missing', action='store_true')
    parser.add_argument('--require-binary-notices', action='store_true',
                        help='fail --check if any binary-distribution notice gap remains')
    parser.add_argument('--crate-cache', type=Path, default=ROOT / '.local/publication-audit/bulk/benri-license-crates')
    parser.add_argument('--npm-cache', type=Path, default=ROOT / '.local/publication-audit/bulk/benri-license-npm')
    args = parser.parse_args()
    if args.check:
        check(args.require_binary_notices)
    else:
        raise SystemExit(generate(args))


if __name__ == '__main__':
    main()
