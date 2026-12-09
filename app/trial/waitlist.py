"""Private, consented Cloud launch signups. This module never sends email."""
from collections import defaultdict, deque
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
