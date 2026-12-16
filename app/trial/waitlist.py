"""Private, consented Cloud launch signups. This module never sends email."""
from collections import defaultdict, deque
import http.client
import json
import re
import threading
import time

EMAIL = re.compile(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+\Z")
CONSENT_VERSION = 'cloud-launch-v1'


class InvalidSignup(ValueError):
    pass


class SignupLimit(Exception):
    pass


class LaunchList:
    def __init__(self, database):
        self.database = database
        self.lock = threading.Lock()
        self.attempts = defaultdict(deque)
        with database() as connection:
            connection.execute('''CREATE TABLE IF NOT EXISTS launch_waitlist (
                email TEXT PRIMARY KEY, language TEXT NOT NULL,
                consent_version TEXT NOT NULL, consented_at INTEGER NOT NULL)''')

            connection.execute('''CREATE TABLE IF NOT EXISTS brevo_synced (
                list_id INTEGER NOT NULL, email TEXT NOT NULL,
                PRIMARY KEY(list_id, email))''')

    def sync_loop(self, api_key, list_id, stop):
        while not stop.is_set():
            try:
                self.sync_pending(api_key, list_id, stop)
            except Exception as error:
                # Exceptions and response bodies may contain private data.
                print(f'Brevo sync failed ({type(error).__name__}). Retrying in 60s.', flush=True)
            stop.wait(60)

    def sync_pending(self, api_key, list_id, stop):
        with self.database() as connection:
            rows = connection.execute('''SELECT email, language FROM launch_waitlist w
                WHERE consent_version = ? AND NOT EXISTS (
                    SELECT 1 FROM brevo_synced s WHERE s.email = w.email AND s.list_id = ?
                ) ORDER BY consented_at''', (CONSENT_VERSION, list_id)).fetchall()
        if not rows:
            return

        # Brevo silently ignores unknown attributes. Check before marking any rows synced.
        headers = {'api-key': api_key, 'Content-Type': 'application/json'}
        client = http.client.HTTPSConnection('api.brevo.com', timeout=10)
        try:
            client.request('GET', '/v3/contacts/attributes', headers=headers)
            response = client.getresponse()
            if response.status != 200:
                print(f'Brevo attribute check failed (HTTP {response.status}).', flush=True)
                return
            attributes = json.load(response)['attributes']
            if not any(a['name'] == 'BENRI_LANGUAGE' and a['type'] == 'text' for a in attributes):
                print('Create the BENRI_LANGUAGE text attribute in Brevo.', flush=True)
                return
            for email, language in rows:
                if stop.is_set():
                    return
                body = json.dumps({'email': email, 'listIds': [list_id], 'updateEnabled': True,
                                   'attributes': {'BENRI_LANGUAGE': language}})
                client.request('POST', '/v3/contacts', body, headers)
                response = client.getresponse()
                response.read()
                if response.status not in (201, 204):
                    print(f'Brevo contact sync failed (HTTP {response.status}).', flush=True)
                    if response.status == 400:
                        continue
                    return
                with self.database() as connection:
                    connection.execute('INSERT OR IGNORE INTO brevo_synced VALUES (?, ?)',
                                       (list_id, email))
        finally:
            client.close()

    def subscribe(self, body, peer):
        if not isinstance(body, dict) or set(body) != {'email', 'language', 'consent'}:
            raise InvalidSignup()
        email = body['email']
        if (not isinstance(email, str) or len(email.strip()) > 254
                or EMAIL.fullmatch(email.strip()) is None
                or body['language'] not in ('en', 'pl') or body['consent'] is not True):
            raise InvalidSignup()
        now = int(time.time())
        with self.lock:
            attempts = self.attempts[peer]
            while attempts and attempts[0] <= now - 60:
                attempts.popleft()
            if len(attempts) >= 10:
                raise SignupLimit()
            attempts.append(now)
            with self.database() as connection:
                connection.execute('''INSERT INTO launch_waitlist VALUES (?, ?, ?, ?)
                    ON CONFLICT(email) DO NOTHING''',
                    (email.strip().lower(), body['language'], CONSENT_VERSION, now))
