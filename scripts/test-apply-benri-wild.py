#!/usr/bin/env python3
"""Check saved-content preservation and the local homepage update flow."""

import copy
from contextlib import redirect_stderr
import io
import importlib.util
import json
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

SPEC = importlib.util.spec_from_file_location('wild', Path(__file__).with_name('apply-benri-wild.py'))
wild = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(wild)


class FakeClient:
    def __init__(self, layout):
        self.page = {'id': 'home', 'path': '/', 'layout': copy.deepcopy(layout)}
        self.puts = 0
        self.csrf = None
        self.change_during_read = False
        self.page_reads = 0

    def request(self, path, method='GET', payload=None, raw=False):
        if path == '/api/health/ready':
            return {'ready': True}
        if path == '/api/auth/login':
            return {'csrf_token': 'test-token'}
        if path == '/api/auth/logout':
            return {}
        if path.startswith('/api/pages?'):
            return {'items': [{'id': 'home', 'path': '/'}], 'total': 1}
        if path == '/api/pages/home':
            self.page_reads += 1
            if self.change_during_read and self.page_reads == 2:
                self.page['layout']['title'] = 'An edit from another client'
            if method == 'PUT':
                assert self.csrf == 'test-token'
                self.page['layout'] = copy.deepcopy(payload['layout'])
                self.puts += 1
            return copy.deepcopy(self.page)
        if path == '/':
            return b'<div id="benri-in-the-wild"><a href="https://kotynazakrecie.pl/"></a><a href="https://kotosmos.pl/"></a></div>'
        if path.startswith('/themes/benri/assets/images/'):
            return b'logo fixture'
        raise AssertionError(f'Unexpected endpoint {path}')


class WildTests(unittest.TestCase):
    def layout(self, language='en'):
        return {'lang': language, 'title': 'My edited title', 'seo': {'description': 'Keep this'}, 'root': {
            'id': 'benri-site', 'type': 'container', 'children': [
                {'id': 'benri-features', 'data': {'section_title': 'My own features'}},
                {'id': 'custom-content', 'data': {'content': 'Do not replace me'}},
            ],
        }}

    def test_only_inserts_section_and_is_idempotent_in_both_languages(self):
        for language in ('en', 'pl'):
            before = self.layout(language)
            original = copy.deepcopy(before)
            after = wild.add_section(before)
            self.assertEqual(before, original)
            self.assertEqual(after['root']['children'][1]['id'], wild.SECTION_ID)
            self.assertEqual(wild.add_section(after), after)
            del after['root']['children'][1]
            self.assertEqual(after, original)

    def test_refuses_missing_anchor_and_colliding_ids(self):
        layout = self.layout()
        layout['root']['id'] = 'another-website'
        with self.assertRaises(ValueError):
            wild.add_section(layout)
        layout = self.layout()
        layout['root']['children'][0]['id'] = 'other'
        with self.assertRaises(ValueError):
            wild.add_section(layout)
        layout = self.layout()
        layout['root']['children'].append({'id': 'benri-wild-heading'})
        with self.assertRaises(ValueError):
            wild.add_section(layout)
        layout = self.layout('de')
        with self.assertRaises(ValueError):
            wild.add_section(layout)

    def test_backup_save_verify_and_rerun(self):
        client = FakeClient(self.layout())
        before = copy.deepcopy(client.page)
        with tempfile.TemporaryDirectory() as folder:
            backups = Path(folder)
            wild.apply(client, {'email': 'fixture@example.com', 'password': 'fixture'}, backups)
            backup, = backups.iterdir()
            self.assertEqual(json.loads(backup.read_text()), before)
            self.assertEqual(stat.S_IMODE(backup.stat().st_mode), 0o600)
            wild.apply(client, {'email': 'fixture@example.com', 'password': 'fixture'}, backups)
            self.assertEqual(client.puts, 1)
            self.assertEqual(len(list(backups.iterdir())), 1)

    def test_concurrent_edit_prevents_save(self):
        client = FakeClient(self.layout())
        client.change_during_read = True
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(ValueError, 'Homepage changed'):
                wild.apply(client, {'email': 'fixture@example.com', 'password': 'fixture'}, Path(folder))
        self.assertEqual(client.puts, 0)

    def test_interactive_login_does_not_read_or_update_stored_credentials(self):
        credentials = {'email': 'current@example.com', 'password': 'private-fixture'}
        with patch.object(wild.sys, 'argv', ['apply-benri-wild.py', '--login']), \
                patch.object(wild.sys.stdin, 'isatty', return_value=True), \
                patch('builtins.input', return_value=credentials['email']), \
                patch.object(wild.getpass, 'getpass', return_value=credentials['password']) as hidden, \
                patch.object(wild, 'read_credentials') as stored, \
                patch.object(wild, 'apply') as apply:
            self.assertEqual(wild.main(), 0)
        hidden.assert_called_once()
        stored.assert_not_called()
        self.assertEqual(apply.call_args.args[1], credentials)

    def test_rejected_login_does_not_touch_the_homepage_or_create_a_backup(self):
        client = FakeClient(self.layout())
        before = copy.deepcopy(client.page)
        request = client.request

        def reject_login(path, *args, **kwargs):
            if path == '/api/auth/login':
                raise HTTPError(wild.ORIGIN + path, 401, 'Unauthorized', {}, None)
            return request(path, *args, **kwargs)

        with tempfile.TemporaryDirectory() as folder, patch.object(client, 'request', side_effect=reject_login):
            with self.assertRaises(HTTPError):
                wild.apply(client, {'email': 'old@example.com', 'password': 'old-fixture'}, Path(folder))
            self.assertEqual(list(Path(folder).iterdir()), [])
        self.assertEqual(client.page, before)
        self.assertEqual(client.puts, 0)

    def test_401_reports_endpoint_without_exposing_credentials(self):
        for endpoint in ['/api/auth/login', '/api/pages']:
            output = io.StringIO()
            error = HTTPError(wild.ORIGIN + endpoint, 401, 'Unauthorized', {}, None)
            with patch.object(wild.sys, 'argv', ['apply-benri-wild.py']), \
                    patch.object(wild, 'read_credentials', return_value={'email': 'test@example.com', 'password': 'private-fixture'}), \
                    patch.object(wild, 'apply', side_effect=error), redirect_stderr(output):
                self.assertEqual(wild.main(), 1)
            message = output.getvalue()
            self.assertIn(endpoint, message)
            self.assertNotIn('private-fixture', message)
            self.assertEqual('--login' in message, endpoint == '/api/auth/login')


if __name__ == '__main__':
    unittest.main()
