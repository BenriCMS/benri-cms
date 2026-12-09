#!/usr/bin/env python3
"""Check isolated website preparation without starting any services."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('website', Path(__file__).with_name('run-website.py'))
website = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(website)


class LocalWebsiteTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.state = Path(self.temporary.name) / 'website'

    def test_retains_credentials_and_uses_separate_runtime_paths(self):
        info, first = website.prepare(self.state)
        _, second = website.prepare(self.state)
        self.assertEqual(first, second)
        self.assertNotEqual(first['password'], first['setup_token'])
        self.assertNotEqual(first['postgres_password'], first['setup_token'])
        self.assertEqual((self.state / 'admin.json').stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.state.stat().st_mode & 0o777, 0o700)
        self.assertEqual(info['website_url'], 'http://benri.localhost:8180')
        docs = json.loads((self.state / 'docs-site.json').read_text())
        self.assertEqual(docs['home_url'], info['website_url'])
        with patch.dict(os.environ, {'DATABASE_URL': 'postgres://example/existing', 'COMPOSE_FILE': 'foreign.yml', 'CMS_UPLOADS_DIR': '/example/uploads'}):
            environment = website.runtime_environment(self.state, {'website_port':8180, 'database_port':55433}, first)
        self.assertNotIn('COMPOSE_FILE', environment)
        self.assertTrue(environment['DATABASE_URL'].endswith('@127.0.0.1:55433/benri_website'))
        self.assertEqual(environment['CMS_UPLOADS_DIR'], str(self.state / 'uploads'))
        self.assertEqual(environment['CMS_PORT'], '8180')

    def test_refuses_foreign_state_and_port_changes(self):
        self.state.mkdir(mode=0o700)
        (self.state / 'unrelated.txt').write_text('keep')
        with self.assertRaisesRegex(ValueError, 'unmanaged'):
            website.prepare(self.state)
        self.assertEqual((self.state / 'unrelated.txt').read_text(), 'keep')
        (self.state / 'unrelated.txt').unlink()
        website.prepare(self.state)
        with self.assertRaisesRegex(ValueError, 'different ports'):
            website.prepare(self.state, website_port=8280)
        with self.assertRaises(ValueError):
            website.prepare(self.state, docs_port=8180)

    def test_refuses_secret_symlinks_and_world_readable_credentials(self):
        website.prepare(self.state)
        credentials = self.state / 'admin.json'
        credentials.chmod(0o644)
        with self.assertRaisesRegex(ValueError, 'private file'):
            website.prepare(self.state)
        credentials.chmod(0o600)
        credentials.unlink()
        credentials.symlink_to('/etc/passwd')
        with self.assertRaises(OSError):
            website.prepare(self.state)


if __name__ == '__main__':
    unittest.main()
