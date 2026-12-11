#!/usr/bin/env python3
"""Add the live-site examples to the saved local product homepage on port 8180.

Uses the existing local administrator, backs up the saved page, and preserves
all existing content. Does not initialize accounts or replace the homepage.
"""

import argparse
import copy
import getpass
import http.cookiejar
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import build_opener, HTTPCookieProcessor, ProxyHandler, Request

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'http://benri.localhost:8180'
SECTION_ID = 'benri-in-the-wild'


def nodes(node):
    yield node
    for child in node.get('children', []):
        yield from nodes(child)


def add_section(layout):
    """Return a new layout, changing only the missing examples section."""
    result = copy.deepcopy(layout)
    root = result.get('root', {})
    if root.get('id') != 'benri-site':
        raise ValueError('This is not the BenriCMS product homepage; nothing saved.')
    if any(n.get('id') == SECTION_ID for n in nodes(root)):
        return result
    language = result.get('lang', 'en')
    if language not in ('en', 'pl'):
        raise ValueError('Unrecognized homepage language; nothing saved.')
    template = json.loads((ROOT / f'themes/benri/templates/home-{language}.json').read_text())
    section = next(n for n in template['layout']['root']['children'] if n['id'] == SECTION_ID)
    existing_ids = {n.get('id') for n in nodes(root)}
    if existing_ids & {n['id'] for n in nodes(section)}:
        raise ValueError('Some example block IDs already exist; nothing saved.')
    children = root.get('children', [])
    anchors = [i for i, n in enumerate(children) if n.get('id') == 'benri-features']
    if len(anchors) != 1:
        raise ValueError('Cannot identify the feature section; nothing saved.')
    children.insert(anchors[0] + 1, copy.deepcopy(section))
    return result


def read_credentials(path):
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(descriptor) as handle:
        info = os.fstat(handle.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
            raise ValueError('Local credentials must be an owned private file (0600).')
        return json.load(handle)


def prompt_credentials():
    if not sys.stdin.isatty():
        raise ValueError('Run --login in an interactive terminal so the password can stay hidden.')
    email = input('Website administrator email: ').strip()
    password = getpass.getpass('Website administrator password (hidden): ')
    if not email or not password:
        raise ValueError('Email and password are required; nothing saved.')
    return {'email': email, 'password': password}


class Client:
    def __init__(self):
        self.opener = build_opener(ProxyHandler({}), HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.csrf = None

    def request(self, path, method='GET', payload=None, raw=False):
        headers = {'Host': 'benri.localhost:8180', 'Origin': ORIGIN}
        if self.csrf:
            headers['X-CSRF-Token'] = self.csrf
        data = None
        if payload is not None:
            headers['Content-Type'] = 'application/json'
            data = json.dumps(payload).encode()
        # Connect directly to loopback; .localhost need not have a DNS entry.
        request = Request('http://127.0.0.1:8180' + path, data=data, headers=headers, method=method)
        with self.opener.open(request, timeout=30) as response:
            content = response.read()
        return content if raw else (json.loads(content) if content else None)


def apply(client, credentials, backup_dir):
    client.request('/api/health/ready')
    login = client.request('/api/auth/login', 'POST', {
        'email': credentials['email'], 'password': credentials['password'],
    })
    client.csrf = login['csrf_token']
    try:
        offset = 0
        matches = []
        while True:
            listing = client.request(f'/api/pages?limit=100&offset={offset}')
            items = listing['items']
            matches.extend(p for p in items if p.get('path') == '/')
            offset += len(items)
            if not items or offset >= listing['total']:
                break
        if len(matches) != 1:
            raise ValueError('Expected exactly one saved homepage; nothing saved.')
        path = '/api/pages/' + quote(matches[0]['id'], safe='')
        before = client.request(path)
        layout = add_section(before['layout'])
        if layout != before['layout']:
            backup_dir.mkdir(parents=True, exist_ok=True)
            descriptor, backup = tempfile.mkstemp(prefix='homepage-before-wild-', suffix='.json', dir=backup_dir)
            with os.fdopen(descriptor, 'w') as handle:
                json.dump(before, handle, ensure_ascii=False, indent=2)
                handle.write('\n')
            print(f'Homepage backup: {backup}')
            if client.request(path) != before:
                raise ValueError('Homepage changed while preparing the update; nothing saved. Retry.')
            client.request(path, 'PUT', {'layout': layout})
            print('Added the examples section to the saved homepage.')
        else:
            print('The saved homepage already contains the examples section; left it unchanged.')
        after = client.request(path)
        if after['layout'] != layout or after['path'] != before['path']:
            raise ValueError('Saved-page verification failed; review the homepage and backup.')
        public = client.request('/', raw=True).decode()
        if not all(marker in public for marker in (SECTION_ID, 'https://kotynazakrecie.pl/', 'https://kotosmos.pl/')):
            raise ValueError('Section is saved, but public rendering needs investigation.')
        for node in nodes(layout['root']):
            if node.get('id') == SECTION_ID:
                for block in nodes(node):
                    if block.get('plugin') == 'card':
                        if not client.request(block['data']['image'], raw=True):
                            raise ValueError('A saved logo is empty or unavailable.')
        print(f'Verified saved content, public section, both links and both logo URLs. Open {ORIGIN}/#benri-in-the-wild')
    finally:
        try:
            client.request('/api/auth/logout', 'POST', {})
        except (HTTPError, URLError):
            pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    authentication = parser.add_mutually_exclusive_group()
    authentication.add_argument('--credentials', type=Path, default=Path.home() / '.local/state/benri/website/admin.json')
    authentication.add_argument('--login', action='store_true', help='Prompt for the current website administrator login; does not store or change credentials.')
    args = parser.parse_args()
    try:
        credentials = prompt_credentials() if args.login else read_credentials(args.credentials)
        apply(Client(), credentials, ROOT / '.local/backups')
    except HTTPError as error:
        endpoint = urlsplit(error.url).path
        print(f'Local website returned HTTP {error.code} at {endpoint}; update did not finish.', file=sys.stderr)
        if error.code == 401 and endpoint == '/api/auth/login':
            print('The website rejected the login. Run with --login and enter the credentials you use at http://benri.localhost:8180/admin/.', file=sys.stderr)
        elif error.code == 401:
            print('The website did not accept the session at this endpoint; report the endpoint above.', file=sys.stderr)
        return 1
    except URLError:
        print('Cannot reach the local website on port 8180. Run this from your host terminal while the website is running.', file=sys.stderr)
        return 1
    except (OSError, ValueError, KeyError) as error:
        print(str(error), file=sys.stderr)
        return 1
    except (EOFError, KeyboardInterrupt):
        print('\nUpdate cancelled.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
