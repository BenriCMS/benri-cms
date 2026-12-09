#!/usr/bin/env python3
"""Run an isolated local BenriCMS product website or its documentation server."""
import argparse
from contextlib import contextmanager
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_STATE = Path.home() / '.local/state/benri/website'


def private_read(path):
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(descriptor) as handle:
        info = os.fstat(handle.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1 or info.st_mode & 0o077:
            raise ValueError(f'Expected an owned private file: {path}')
        return handle.read()


def private_write(path, text):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, 'w') as handle:
        handle.write(text)


@contextmanager
def state_lock(state):
    if not state.is_absolute() or state != state.resolve() or state in (Path('/'), Path('/tmp')):
        raise ValueError('Use a dedicated absolute state directory without symlinks')
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    info = state.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError('Website state directory must be owned and mode 0700')
    descriptor = os.open(state / '.lock', os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, 'r+b') as handle:
        info = os.fstat(handle.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1 or info.st_mode & 0o077:
            raise ValueError('Invalid website state lock')
        fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def prepare(state, root=ROOT, website_port=8180, database_port=55433, docs_port=8181):
    ports = [website_port, database_port, docs_port]
    if len(set(ports)) != 3 or any(type(port) is not int or not 1024 <= port <= 65535 for port in ports):
        raise ValueError('Website, database and docs ports must be different and between 1024 and 65535')
    config = {'version': 1, 'website_port': website_port, 'database_port': database_port, 'docs_port': docs_port}
    with state_lock(state):
        marker = state / 'website.json'
        if not marker.exists():
            if {entry.name for entry in state.iterdir()} != {'.lock'}:
                raise ValueError('Refusing to adopt an existing unmanaged directory')
            private_write(marker, json.dumps(config))
        elif {k: v for k, v in json.loads(private_read(marker)).items() if k != 'source_root'} != config:
            raise ValueError('Existing local website uses different ports or configuration')
        credentials = state / 'admin.json'
        if not credentials.exists():
            values = {'email': 'admin@benri.localhost', **{name: secrets.token_hex(32) for name in ('password', 'setup_token', 'postgres_password')}}
            private_write(credentials, json.dumps(values, indent=2) + '\n')
        values = json.loads(private_read(credentials))
        if set(values) != {'email', 'password', 'setup_token', 'postgres_password'} or values['email'] != 'admin@benri.localhost':
            raise ValueError('Invalid local website credentials')
        if any(not isinstance(values[name], str) or re.fullmatch('[a-f0-9]{64}', values[name]) is None for name in ('password', 'setup_token', 'postgres_password')):
            raise ValueError('Invalid generated website secret')
        env = f"BENRI_WEBSITE_POSTGRES_PASSWORD={values['postgres_password']}\nBENRI_WEBSITE_DB_PORT={database_port}\n"
        if not (state / '.env').exists():
            private_write(state / '.env', env)
        elif private_read(state / '.env') != env:
            raise ValueError('Website database environment does not match retained credentials')
        website_url = f'http://benri.localhost:{website_port}'
        docs_url = f'http://docs.benri.localhost:{docs_port}'
        docs_config = json.loads((root / 'documentation/site.json').read_text())
        docs_config.update(source_root=str(root), home_url=website_url, base_path='/')
        generated = state / 'docs-site.json'
        if generated.exists():
            private_read(generated)
            generated.unlink()
        private_write(generated, json.dumps(docs_config, indent=2) + '\n')
        uploads = state / 'uploads'
        if uploads.is_symlink():
            raise ValueError('Uploads path must not be a symlink')
        uploads.mkdir(exist_ok=True, mode=0o700)
    return {'website_url': website_url, 'docs_url': docs_url, 'state': str(state)}, values


def runtime_environment(state, config, credentials, root=ROOT):
    # Pin all settings that distinguish this website from the existing example.
    environment = {key: value for key, value in os.environ.items() if not key.startswith('COMPOSE_')}
    environment.update({
        'BENRI_WEBSITE_POSTGRES_PASSWORD': credentials['postgres_password'],
        'BENRI_WEBSITE_DB_PORT': str(config['database_port']),
        'DATABASE_URL': f"postgres://benri_website:{credentials['postgres_password']}@127.0.0.1:{config['database_port']}/benri_website",
        'CMS_ENV': 'development', 'CMS_PORT': str(config['website_port']), 'CMS_BIND_ADDRESS': '127.0.0.1',
        'CMS_PUBLIC_URL': f"http://benri.localhost:{config['website_port']}",
        'CMS_ALLOWED_ORIGINS': f"http://benri.localhost:{config['website_port']}",
        'CMS_TRUST_PROXY': 'false', 'CMS_AUTH_SECURE_COOKIE': 'false',
        'CMS_SETUP_TOKEN': credentials['setup_token'], 'CMS_MAIL_TRANSPORT': 'disabled',
        'CMS_UPLOADS_DIR': str(state / 'uploads'), 'CMS_PLUGINS_DIR': str(root / 'plugins'),
        'CMS_THEMES_DIR': str(root / 'themes'), 'CMS_ADMIN_DIR': str(root / 'builder/dist'),
        'CMS_STARTER_APP_URL': 'http://app.benri.localhost:8182',
        'RUST_LOG': 'info',
    })
    return environment


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--docs', action='store_true')
    parser.add_argument('--prepare-only', action='store_true')
    parser.add_argument('--test-contracts', action='store_true')
    parser.add_argument('--state-dir', type=Path, default=DEFAULT_STATE)
    args = parser.parse_args()
    try:
        ports = {name: int(os.environ.get(key, default)) for name, key, default in [
            ('website_port', 'BENRI_WEBSITE_PORT', '8180'), ('database_port', 'BENRI_WEBSITE_DB_PORT', '55433'), ('docs_port', 'BENRI_WEBSITE_DOCS_PORT', '8181')]}
        info, credentials = prepare(args.state_dir, **ports)
        if args.prepare_only:
            print(json.dumps(info, indent=2))
            return 0
        environment = runtime_environment(args.state_dir, ports, credentials)
        cargo = ['cargo', 'run', '--manifest-path', str(ROOT / 'core/Cargo.toml'), '--']
        if args.docs:
            subprocess.run([sys.executable, str(ROOT / 'scripts/build-docs-site.py'), '--config', str(args.state_dir / 'docs-site.json'), '--output', str(args.state_dir / 'docs')], check=True, cwd=ROOT)
            print(f"Documentation: {info['docs_url']}", flush=True)
            os.execvpe('cargo', [*cargo, 'serve-docs', str(args.state_dir / 'docs'), f"127.0.0.1:{ports['docs_port']}"], environment)
        if not (ROOT / 'builder/dist/index.html').is_file():
            raise ValueError('Build Builder first: npm --prefix builder run build')
        subprocess.run(['docker', 'compose', '--project-name', 'benri-website-local', '--env-file', str(args.state_dir / '.env'), '--file', str(ROOT / 'deploy/website/docker-compose.local.yml'), 'up', '--detach', '--wait', 'postgres'], check=True, env=environment, cwd=ROOT)
        if args.test_contracts:
            environment['CMS_TEST_POSTGRES_URL'] = environment['DATABASE_URL']
            subprocess.run(['cargo', 'test', '--manifest-path', str(ROOT / 'core/Cargo.toml'), 'postgres_starter_site_contract', '--', '--ignored'], check=True, env=environment, cwd=ROOT)
            return 0
        subprocess.run([*cargo, 'init-starter-site', 'benri', 'benri-home', info['docs_url']], check=True, env=environment, cwd=ROOT)
        print(f"Website: {info['website_url']}\nBuilder: {info['website_url']}/admin/\nLocal administrator credentials: {args.state_dir / 'admin.json'}", flush=True)
        os.execvpe('cargo', cargo, environment)
    except (OSError, ValueError, TypeError, KeyError, subprocess.CalledProcessError) as error:
        print(f'Local website: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
