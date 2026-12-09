#!/usr/bin/env python3
"""Regression tests for the offline source-attribution gate (Python 3.12)."""

import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    'notices', Path(__file__).with_name('generate-third-party-notices.py'))
notices = importlib.util.module_from_spec(spec)
spec.loader.exec_module(notices)


class InventoryGateTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.output = self.root / 'licenses/dependencies.json'
        (self.root / 'licenses/texts').mkdir(parents=True)
        for key, value in {'ROOT': self.root, 'OUTPUT': self.output,
                           'LOCKS': ['package-lock.json'], 'MANUAL': [], 'ASSETS': []}.items():
            patched = patch.object(notices, key, value)
            patched.start()
            self.addCleanup(patched.stop)
        lock = {'packages': {'node_modules/example': {
            'version': '1.0.0', 'license': 'MIT',
            'resolved': 'https://registry.npmjs.org/example/-/example-1.0.0.tgz',
            'integrity': 'sha512-fixture',
        }}}
        (self.root / 'package-lock.json').write_text(json.dumps(lock))
        (self.root / 'licenses/supplemental.json').write_text('{}')
        text = b'MIT fixture notice\n'
        (self.root / 'licenses/texts/example.txt').write_bytes(text)
        item = notices.locked_packages()[0]
        item.update(license='MIT', status='notice-preserved', supplemental_notices=[],
                    notices=[{'file': 'licenses/texts/example.txt',
                              'upstream_file': 'LICENSE', 'sha256': notices.sha(text)}])
        self.report = {
            'packages': [item], 'unresolved_license_metadata': [],
            'notice_gaps_before_binary_distribution': [], 'manual_notices': [],
            'project_assets': [], 'lockfiles': {
                'package-lock.json': notices.sha((self.root / 'package-lock.json').read_bytes())},
        }

    def check(self, strict=False):
        self.output.write_text(json.dumps(self.report))
        notices.check(strict)

    def test_complete_inventory_passes_both_gates(self):
        self.check()
        self.check(strict=True)

    def test_missing_license_cannot_hide_behind_empty_summary(self):
        self.report['packages'][0]['license'] = None
        with self.assertRaisesRegex(ValueError, 'Missing license metadata'):
            self.check()

    def test_package_archive_integrity_must_match_lockfile(self):
        self.report['packages'][0]['integrity'] = 'sha512-changed'
        with self.assertRaisesRegex(ValueError, 'differ from lockfile'):
            self.check()

    def test_missing_notice_cannot_hide_behind_preserved_status(self):
        self.report['packages'][0]['notices'] = []
        with self.assertRaisesRegex(ValueError, 'status disagrees'):
            self.check(strict=True)

    def test_binary_gaps_cannot_hide_behind_empty_summary(self):
        self.report['packages'][0].update(notices=[], status='missing-notice')
        with self.assertRaisesRegex(ValueError, 'summary disagrees'):
            self.check(strict=True)

    def test_known_binary_gap_passes_source_gate_and_fails_binary_gate(self):
        item = self.report['packages'][0]
        item.update(notices=[], status='missing-notice')
        self.report['notice_gaps_before_binary_distribution'] = [item['id']]
        self.check()
        with self.assertRaisesRegex(ValueError, 'Binary-notice gaps remain'):
            self.check(strict=True)

    def test_corrupted_notice_is_rejected(self):
        (self.root / 'licenses/texts/example.txt').write_text('changed')
        with self.assertRaisesRegex(ValueError, 'Notice integrity mismatch'):
            self.check()


if __name__ == '__main__':
    unittest.main()
