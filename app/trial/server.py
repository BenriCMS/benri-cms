#!/usr/bin/env python3
"""Loopback-only visitor trial app; public hosting needs a production control plane."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import fcntl
import hashlib
import http.cookiejar
import ipaddress
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import json
import os
from pathlib import Path
import re
import secrets
import select
import socket
import socketserver
import subprocess
import sqlite3
import stat
import threading
import time
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location('demo_manager', ROOT / 'scripts/manage-demo.py')
demo = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(demo)
LINK_SPEC = importlib.util.spec_from_file_location('trial_links', Path(__file__).with_name('links.py'))
links = importlib.util.module_from_spec(LINK_SPEC)
LINK_SPEC.loader.exec_module(links)
WAITLIST_SPEC = importlib.util.spec_from_file_location('trial_waitlist', Path(__file__).with_name('waitlist.py'))
waitlist = importlib.util.module_from_spec(WAITLIST_SPEC)
WAITLIST_SPEC.loader.exec_module(waitlist)
TOKEN = re.compile(r'[a-f0-9]{64}\Z')
ASSETS = Path(__file__).parent


class CapacityError(Exception):
    pass


class Trials:
    def __init__(self, state, image, ttl=24, capacity=6, first_port=18100, warm_per_language=0, docs_url='http://docs.benri.localhost:8181', app_url='http://app.benri.localhost:8182'):
        if not 1 / 60 <= ttl <= 168 or not 1 <= capacity <= 10 or not 1024 <= first_port <= 65535 - capacity:
            raise ValueError('Invalid trial limits')
        if not 0 <= warm_per_language <= 2 or warm_per_language * 2 >= capacity:
            raise ValueError('Warm capacity must leave room for visitors')
        if not demo.IMAGE_PATTERN.fullmatch(image):
            raise ValueError('Invalid trusted image')
        self.docs_url, self.app_url = links.base_url(docs_url), links.base_url(app_url)
        self.state, self.image, self.ttl = state, image, ttl
        self.capacity, self.first_port = capacity, first_port
        self.lock = threading.RLock()
        self.proxies = {}
        self.sessions = {}
        self.warm_per_language = warm_per_language
        self.closing = False
        self.executor = ThreadPoolExecutor(max_workers=1)
        with demo.manager_root(state, create=True):
            pass
        self.process_lock = os.open(state / '.app-lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        try:
            fcntl.flock(self.process_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            os.close(self.process_lock)
            raise ValueError('Another trial app is using this state directory')
        self.projects = state / 'projects'
        with demo.manager_root(self.projects, create=True):
            pass
        database = state / 'trials.sqlite3'
        if not database.exists():
            demo.write_private(database, b'')
        info = database.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1 or info.st_mode & 0o077:
            raise ValueError('Invalid private trial database')
        with self.db() as connection:
            connection.execute('''CREATE TABLE IF NOT EXISTS trials (
                owner TEXT PRIMARY KEY, project TEXT NOT NULL, state TEXT NOT NULL,
                created INTEGER NOT NULL, expires INTEGER NOT NULL, email TEXT NOT NULL,
                password TEXT NOT NULL, language TEXT NOT NULL)''')
            connection.execute("""CREATE TABLE IF NOT EXISTS replacements (
                original TEXT PRIMARY KEY, owner TEXT NOT NULL, target TEXT UNIQUE NOT NULL)""")
            connection.execute("""UPDATE trials SET state = 'creating' WHERE state = 'failed'
                AND EXISTS (SELECT 1 FROM replacements WHERE original = trials.project
                            AND replacements.owner = trials.owner)""")
            pending = connection.execute("SELECT owner, project FROM trials WHERE state = 'creating'").fetchall()
        with demo.manager_root(self.projects) as key:
            self._discard_stale(key)
        self.launch_list = waitlist.LaunchList(self.db)
        for owner, project_id in pending:
            self.executor.submit(self.provision, owner, project_id)

    @contextmanager
    def db(self):
        connection = sqlite3.connect(self.state / 'trials.sqlite3', timeout=30)
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def close(self):
        self.closing = True
        self.executor.shutdown(wait=True)
        for server in self.proxies.values():
            server.shutdown()
            server.server_close()
        os.close(self.process_lock)

    def row(self, owner):
        with self.db() as connection:
            connection.row_factory = sqlite3.Row
            result = connection.execute('SELECT * FROM trials WHERE owner = ?', (owner,)).fetchone()
        return dict(result) if result else None

    def signup_origin_allowed(self, origin):
        if not origin:
            return False
        with self.db() as connection:
            rows = connection.execute("SELECT project FROM trials WHERE state = 'ready' AND expires > ?", (int(time.time()),)).fetchall()
        for (project_id,) in rows:
            try:
                project = json.loads(demo.read_private(self.projects / project_id / 'project.json'))
                if origin == project['url']:
                    return True
            except FileNotFoundError:
                continue
        return False

    def status(self, owner):
        row = self.row(owner)
        if row is None:
            return {'state': 'empty', 'ttl_hours': self.ttl}
        state = 'expired' if row['expires'] <= time.time() else row['state']
        result = {'state': state, 'expires_at': row['expires']}
        if state == 'ready':
            project = json.loads(demo.read_private(self.projects / row['project'] / 'project.json'))
            result.update(preview_url=project['url'])
        return result

    def _prepare(self, owner, language):
        with demo.manager_root(self.projects) as key:
            ids = demo.project_ids(self.projects)
            ports = {demo.load_project(self.projects, key, value)[0]['port'] for value in ids}
            # A stopped legacy project shares its slot with its replacement.
            if len(ports) >= self.capacity:
                raise CapacityError()
            port = next(port for port in range(self.first_port, self.first_port + self.capacity) if port not in ports)
            project = demo.prepare(self.projects, key, self.image, port, self.ttl)
        self._queue_project(owner, language, project)

    def _queue_project(self, owner, language, project):
        with self.db() as connection:
            connection.execute('INSERT OR REPLACE INTO trials VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                (owner, project['id'], 'creating', project['created_at'], project['expires_at'],
                 'visitor@benri.localhost', secrets.token_hex(24), language))
        self.executor.submit(self.provision, owner, project['id'])

    def replenish(self):
        if self.closing or not self.warm_per_language:
            return
        with self.lock:
            for language in ('en', 'pl'):
                with self.db() as connection:
                    count = connection.execute("SELECT count(*) FROM trials WHERE owner LIKE 'warm:%' AND language = ? AND state IN ('creating','ready') AND expires > ?", (language, int(time.time()))).fetchone()[0]
                for _ in range(self.warm_per_language - count):
                    try:
                        self._prepare('warm:' + language + ':' + secrets.token_hex(16), language)
                    except CapacityError:
                        return

    def create(self, owner, language):
        # The fast path uses only SQLite, never the provisioning/manager lock.
        with self.db() as connection:
            connection.execute('BEGIN IMMEDIATE')
            existing = connection.execute('SELECT state, expires, project FROM trials WHERE owner = ?', (owner,)).fetchone()
            if existing and existing[1] > time.time():
                retry = existing[0] == 'failed'
                if retry:
                    connection.execute("UPDATE trials SET state = 'creating' WHERE owner = ?", (owner,))
                claimed = False
            else:
                existing = None
                retry = False
                spare = connection.execute("SELECT owner FROM trials WHERE owner LIKE 'warm:%' AND language = ? AND state = 'ready' AND expires > ? ORDER BY created LIMIT 1", (language, int(time.time()) + 60)).fetchone()
                claimed = bool(spare)
                if claimed:
                    connection.execute('DELETE FROM trials WHERE owner = ?', (owner,))
                    connection.execute('UPDATE trials SET owner = ? WHERE owner = ?', (owner, spare[0]))
        if existing:
            if retry:
                self.executor.submit(self.provision, owner, existing[2])
            return
        if claimed:
            self.executor.submit(self.replenish)
            return
        with self.lock:
            # A duplicate click may have prepared a cold demo while we waited.
            existing = self.row(owner)
            if existing and existing['expires'] > time.time():
                return
            self.cleanup()
            self._prepare(owner, language)

    def _client(self, row, project):
        cached = self.sessions.get(project['id'])
        if cached:
            return cached
        jar = http.cookiejar.CookieJar()
        opener = build_opener(ProxyHandler({}), HTTPCookieProcessor(jar))
        base = project['url']
        secret = dict(line.split('=', 1) for line in demo.read_private(self.projects / project['id'] / '.env').decode().splitlines())['CMS_SETUP_TOKEN']
        def api(path, body=None, csrf='', json_response=True, method=None):
            headers = {'Content-Type': 'application/json', 'Origin': base, 'X-CSRF-Token': csrf, 'X-Benri-Control-Token': secret}
            request = Request(base + path, data=json.dumps(body).encode() if body is not None else None, headers=headers, method=method)
            with opener.open(request, timeout=30) as response:
                data = response.read()
                return (json.loads(data) if data else None) if json_response else data
        login = api('/api/auth/login', {'email': row['email'], 'password': row['password']})
        cached = (api, login['csrf_token'])
        self.sessions[project['id']] = cached
        return cached

    def repair_links(self, row, project):
        api, csrf = self._client(row, project)
        pages = api('/api/pages')
        for page in (pages if isinstance(pages, list) else pages['items']):
            saved = api('/api/pages/' + page['id'])
            layout = links.repair_links(saved['layout'], self.docs_url, self.app_url, row['language'])
            if layout != saved['layout']:
                api('/api/pages/' + page['id'], {'layout': layout}, csrf, method='PUT')
        elements = api('/api/site-elements')
        repaired = links.repair_links(elements, self.docs_url, self.app_url, row['language'])
        if repaired != elements:
            api('/api/site-elements', repaired, csrf, method='PUT')

    def warm_editor(self, row, project):
        api, csrf = self._client(row, project)
        api('/api/plugins')
        pages = api('/api/pages')
        items = pages if isinstance(pages, list) else pages['items']
        page = next((page for page in items if page['path'] == '/'), items[0] if items else None)
        if page is None:
            raise ValueError('This demo has no saved pages')
        layout = api('/api/pages/' + page['id'])['layout']
        def render(node):
            if node.get('type') == 'block':
                api('/api/render-block', {'block': node, 'context': {'block_id': node.get('id', '')}}, csrf, False)
            for child in node.get('children', []):
                render(child)
        render(layout['root'])
        elements = api('/api/site-elements')
        for plugin, field in (('nav-bar', 'navigation'), ('footer', 'footer')):
            if elements.get(field):
                api('/api/render-block', {'block': {'plugin': plugin, 'data': elements[field]}}, csrf, False)

    def enter(self, owner):
        row = self.row(owner)
        if not row or row['state'] != 'ready' or row['expires'] <= time.time():
            raise ValueError('No ready trial')
        # Read the already validated address without taking the global manager
        # lock held by background provisioning of unrelated spares.
        project = json.loads(demo.read_private(self.projects / row['project'] / 'project.json'))
        for attempt in range(2):
            api, csrf = self._client(row, project)
            try:
                pages = api('/api/pages')
                items = pages if isinstance(pages, list) else pages['items']
                page = next((page for page in items if page['path'] == '/'), items[0] if items else None)
                if page is None:
                    raise ValueError('This demo has no saved pages')
                ticket = api('/api/auth/trial-ticket', {'page_id': page['id']}, csrf)
                break
            except HTTPError as error:
                self.sessions.pop(project['id'], None)
                if attempt or error.code != 401:
                    raise
        return project['url'] + '/trial/enter#ticket=' + ticket['ticket'] + '&language=' + row['language']

    def forward(self, project):
        # Docker 29 does not publish ports on internal-only bridges. Keep the
        # runtime offline and forward from a loopback host socket instead.
        if project['id'] in self.proxies:
            return
        raw = subprocess.check_output(['docker', 'inspect', '--format',
            '{{json .NetworkSettings}}', 'benri-demo-' + project['id'] + '-cms-1'])
        network = json.loads(raw)
        mappings = network['Ports'].get('8080/tcp') or []
        if {'HostIp': '127.0.0.1', 'HostPort': str(project['port'])} in mappings:
            return
        address = network['Networks']['benri-demo-' + project['id'] + '-internal']['IPAddress']
        if not ipaddress.ip_address(address).is_private:
            raise ValueError('Expected a private demo bridge address')
        class Forward(socketserver.BaseRequestHandler):
            def handle(self):
                try:
                    with socket.create_connection((address, 8080), timeout=15) as upstream:
                        peers = (self.request, upstream)
                        while True:
                            readable, _, _ = select.select(peers, [], [], 30)
                            if not readable:
                                return
                            for source in readable:
                                data = source.recv(65536)
                                if not data:
                                    return
                                (upstream if source is self.request else self.request).sendall(data)
                except OSError:
                    return
        class Server(socketserver.ThreadingTCPServer):
            allow_reuse_address = True
            daemon_threads = True
        server = Server(('127.0.0.1', project['port']), Forward)
        self.proxies[project['id']] = server
        threading.Thread(target=server.serve_forever, daemon=True).start()

    def _discard_stale(self, key):
        # The manager lock excludes preparation and startup. A committed transfer
        # removes its journal entry in the same transaction as the owner update.
        with self.db() as connection:
            connection.execute('BEGIN IMMEDIATE')
            stale = connection.execute("""SELECT original, target FROM replacements r
                WHERE NOT EXISTS (SELECT 1 FROM trials WHERE owner = r.owner
                    AND project = r.original AND expires > ?)
                AND NOT EXISTS (SELECT 1 FROM trials WHERE project = r.target)""",
                (int(time.time()),)).fetchall()
            for original, target in stale:
                if target != demo.replacement_id(key, original):
                    raise demo.DemoError('Invalid replacement association')
                demo.discard_replacement(self.projects, key, original)
                connection.execute('DELETE FROM replacements WHERE original = ?', (original,))

    def _startable_project(self, key, owner, project_id):
        try:
            return demo.load_project(self.projects, key, project_id, for_start=True)
        except demo.LegacyProject:
            old, folder = demo.load_project(self.projects, key, project_id)
            target = demo.replacement_id(key, project_id)
            # Commit intent before Docker or filesystem work. Repeating prepare
            # after interruption validates and reuses the same signed target.
            with self.db() as connection:
                connection.execute('BEGIN IMMEDIATE')
                if not connection.execute("""SELECT 1 FROM trials WHERE owner = ?
                        AND project = ? AND expires > ?""", (owner, project_id, int(time.time()))).fetchone():
                    return None
                connection.execute("""INSERT OR IGNORE INTO replacements VALUES (?, ?, ?)""",
                                   (project_id, owner, target))
                if connection.execute('SELECT owner, target FROM replacements WHERE original = ?',
                                      (project_id,)).fetchone() != (owner, target):
                    raise demo.DemoError('Conflicting replacement association')
            demo.docker_compose(folder, project_id, ['down'])
            replacement = demo.prepare(self.projects, key, self.image, old['port'],
                                       self.ttl, replacing=project_id)
            with self.db() as connection:
                connection.execute('BEGIN IMMEDIATE')
                changed = connection.execute("""UPDATE trials SET project = ?, state = 'creating',
                    created = ?, expires = ?, password = ?
                    WHERE owner = ? AND project = ? AND expires > ?""",
                    (target, replacement['created_at'], replacement['expires_at'], secrets.token_hex(24),
                     owner, project_id, int(time.time()))).rowcount
                if changed:
                    connection.execute('DELETE FROM replacements WHERE original = ?', (project_id,))
            if changed:
                self.executor.submit(self.provision, owner, target)
            else:
                self._discard_stale(key)
            return None

    def restore(self):
        with self.db() as connection:
            rows = connection.execute("SELECT owner, project FROM trials WHERE state = 'ready' AND expires > ?", (int(time.time()),)).fetchall()
        for owner, project_id in rows:
            try:
                with demo.manager_root(self.projects) as key:
                    row = self.row(owner)
                    if not row or row['project'] != project_id or row['state'] != 'ready':
                        continue
                    loaded = self._startable_project(key, owner, project_id)
                    if loaded is None:
                        continue
                    project, folder = loaded
                    demo.docker_compose(folder, project_id, ['up', '--detach', '--wait', '--wait-timeout', '180', 'cms'])
                self.forward(project)
                self.repair_links(row, project)
                self.warm_editor(row, project)
            except Exception as error:
                print(f'Trial recovery failed ({type(error).__name__}); retained for retry.', flush=True)
                self._set_state(owner, project_id, 'ready', 'failed')

    def _set_state(self, owner, project_id, expected, state):
        with self.db() as connection:
            connection.execute("""UPDATE trials SET state = ? WHERE owner = ? AND project = ?
                AND state = ? AND expires > ?""", (state, owner, project_id, expected, int(time.time())))

    def provision(self, owner, project_id):
        try:
            with demo.manager_root(self.projects) as key:
                row = self.row(owner)
                if (not row or row['project'] != project_id or row['state'] != 'creating'
                        or row['expires'] <= time.time()):
                    return
                loaded = self._startable_project(key, owner, project_id)
                if loaded is None:
                    return
                project, folder = loaded
                demo.docker_compose(folder, project['id'], ['up', '--detach', '--wait', 'postgres'])
                template = 'benri-home-pl' if row['language'] == 'pl' else 'benri-home'
                demo.docker_compose(folder, project['id'], ['run', '--rm', '--no-deps', '--env', 'CMS_STARTER_APP_URL=' + self.app_url, 'cms',
                    './benri-core', 'init-starter-site', 'benri', template, self.docs_url])
                demo.start(self.projects, key, project['id'])
                secret = dict(line.split('=', 1) for line in demo.read_private(folder / '.env').decode().splitlines())
            self.forward(project)
            opener = build_opener(ProxyHandler({}))
            base = f"http://127.0.0.1:{project['port']}"
            def api(path, body=None):
                request = Request(base + path, data=json.dumps(body).encode() if body else None,
                                  headers={'Host': project['url'].split('//')[1], 'Content-Type': 'application/json'})
                with opener.open(request, timeout=30) as response:
                    return json.load(response)
            if api('/api/auth/status')['setup_required']:
                api('/api/auth/setup', {'email': row['email'], 'password': row['password'],
                                        'setup_token': secret['CMS_SETUP_TOKEN']})
            else:
                api('/api/auth/login', {'email': row['email'], 'password': row['password']})
            # Compile the actual starter's renderers and prepare its authenticated
            # session before advertising a warm runtime as ready.
            self.repair_links(row, project)
            self.warm_editor(row, project)
            with build_opener(ProxyHandler({})).open(project['url'] + '/', timeout=90) as response:
                response.read()
            self._set_state(owner, project_id, 'creating', 'ready')
        except Exception as error:
            print(f'Trial provisioning failed ({type(error).__name__}); retained for retry.', flush=True)
            self._set_state(owner, project_id, 'creating', 'failed')

    def cleanup(self):
        with self.lock:
            with demo.manager_root(self.projects) as key:
                self._discard_stale(key)
                deleted = demo.expire(self.projects, key, apply=True)
            for project in deleted:
                self.sessions.pop(project['id'], None)
                server = self.proxies.pop(project['id'], None)
                if server:
                    server.shutdown()
                    server.server_close()
            with self.db() as connection:
                connection.execute("UPDATE trials SET state = 'expired', password = '' WHERE expires <= ?", (int(time.time()),))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send(self, code, payload, content_type='application/json', cookie=None, signup_origin=None):
        data = json.dumps(payload).encode() if content_type == 'application/json' else payload
        self.send_response(code)
        for name, value in {
            'Content-Type': content_type, 'Content-Length': str(len(data)), 'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
            'X-Frame-Options': 'DENY', 'X-Robots-Tag': 'noindex, nofollow',
            'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        }.items():
            self.send_header(name, value)
        if signup_origin:
            self.send_header('Access-Control-Allow-Origin', signup_origin)
            self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
            self.send_header('Vary', 'Origin')
        if cookie:
            self.send_header('Set-Cookie', f'benri_trial={cookie}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800')
        self.end_headers()
        self.wfile.write(data)

    def owner(self):
        try:
            cookies = SimpleCookie(self.headers.get('Cookie', ''))
            token = cookies['benri_trial'].value if 'benri_trial' in cookies else ''
        except Exception:
            token = ''
        if not TOKEN.fullmatch(token):
            token = secrets.token_hex(32)
        return hashlib.sha256(token.encode()).hexdigest(), token

    def valid_host(self):
        return self.headers.get('Host') == self.server.origin.removeprefix('http://')

    def do_GET(self):
        if not self.valid_host():
            return self.send(403, {'error': 'host'})
        owner, token = self.owner()
        if self.path == '/api/trial':
            return self.send(200, self.server.trials.status(owner), cookie=token)
        files = {'/': ('index.html', 'text/html; charset=utf-8'),
                 '/app.js': ('app.js', 'text/javascript; charset=utf-8'),
                 '/app.css': ('app.css', 'text/css; charset=utf-8')}
        if self.path in files:
            file, mime = files[self.path]
            return self.send(200, (ASSETS / file).read_bytes(), mime, token)
        return self.send(404, {'error': 'not_found'})

    def signup_origin(self):
        origin = self.headers.get('Origin')
        if origin == self.server.origin or self.server.trials.signup_origin_allowed(origin):
            return origin
        return None

    def do_OPTIONS(self):
        origin = self.signup_origin() if self.path == '/api/waitlist' else None
        if not self.valid_host() or not origin:
            return self.send(403, {'error': 'origin'})
        return self.send(204, b'', 'text/plain', signup_origin=origin)

    def subscribe(self):
        origin = self.signup_origin()
        if not self.valid_host() or not origin:
            return self.send(403, {'error': 'origin'})
        try:
            if self.headers.get('Content-Type') != 'application/json' or self.headers.get('Transfer-Encoding'):
                raise ValueError()
            length = int(self.headers.get('Content-Length', '0'))
            if not 1 <= length <= 1024:
                raise ValueError()
            body = json.loads(self.rfile.read(length))
            self.server.trials.launch_list.subscribe(body, self.client_address[0])
        except (ValueError, TypeError):
            return self.send(400, {'error': 'signup'}, signup_origin=origin)
        except waitlist.SignupLimit:
            return self.send(429, {'error': 'try_later'}, signup_origin=origin)
        return self.send(200, {'ok': True}, signup_origin=origin)

    def do_POST(self):
        if self.path == '/api/waitlist':
            return self.subscribe()
        if not self.valid_host() or self.headers.get('Origin') != self.server.origin:
            return self.send(403, {'error': 'origin'})
        if self.path != '/api/trial':
            return self.send(404, {'error': 'not_found'})
        if self.headers.get('Content-Type') != 'application/json' or self.headers.get('Transfer-Encoding'):
            return self.send(400, {'error': 'request'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 1 <= length <= 128:
                raise ValueError()
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict) or set(body) != {'language'} or body['language'] not in ('en', 'pl'):
                raise ValueError()
        except (ValueError, TypeError):
            return self.send(400, {'error': 'request'})
        owner, token = self.owner()
        try:
            self.server.trials.create(owner, body['language'])
        except CapacityError:
            return self.send(429, {'error': 'capacity'}, cookie=token)
        result = self.server.trials.status(owner)
        if result['state'] == 'ready':
            try:
                result['editor_url'] = self.server.trials.enter(owner)
            except Exception as error:
                print(f'Trial sign-in failed ({type(error).__name__}); retry is available.', flush=True)
                return self.send(503, {'error': 'opening'}, cookie=token)
        self.send(202, result, cookie=token)


def main():
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--state-dir', type=Path, default=Path.home() / '.local/state/benri/trial')
    parser.add_argument('--image', required=True, help='Trusted locally built image with init-starter-site support')
    parser.add_argument('--port', type=int, default=8182)
    parser.add_argument('--docs-url', default='http://docs.benri.localhost:8181')
    parser.add_argument('--capacity', type=int, default=6)
    parser.add_argument('--warm-per-language', type=int, default=1)
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error('Invalid app port')
    api_key = os.environ.pop('CMS_TRIAL_BREVO_API_KEY', '').strip()
    list_id = os.environ.get('CMS_TRIAL_BREVO_LIST_ID', '')
    if api_key and (not list_id.isdecimal() or int(list_id) < 1):
        parser.error('Set CMS_TRIAL_BREVO_LIST_ID to a positive list ID')
    trials = Trials(args.state_dir, args.image, capacity=args.capacity, warm_per_language=args.warm_per_language, docs_url=args.docs_url, app_url=f'http://app.benri.localhost:{args.port}')
    trials.restore()
    trials.replenish()
    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    server.origin = f'http://app.benri.localhost:{args.port}'
    server.trials = trials
    def cleanup():
        while True:
            try:
                trials.cleanup()
                trials.replenish()
            except Exception as error:
                print(f'Trial cleanup failed ({type(error).__name__}); will retry.', flush=True)
            time.sleep(60)
    threading.Thread(target=cleanup, daemon=True).start()
    stop_sync = threading.Event()
    if api_key:
        threading.Thread(target=trials.launch_list.sync_loop,
                         args=(api_key, int(list_id), stop_sync), daemon=True).start()
    print(f'Try BenriCMS: {server.origin}', flush=True)
    try:
        server.serve_forever()
    finally:
        stop_sync.set()
        server.server_close()
        trials.close()


if __name__ == '__main__':
    main()
