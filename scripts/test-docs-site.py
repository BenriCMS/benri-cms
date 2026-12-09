#!/usr/bin/env python3
"""Regression tests for the documentation publisher; no server or database required."""

import importlib.util
import json
from html.parser import HTMLParser
from pathlib import Path
import tempfile
import unittest
from urllib.parse import unquote, urlsplit

SPEC = importlib.util.spec_from_file_location('build_docs_site', Path(__file__).with_name('build-docs-site.py'))
SITE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SITE)


class Document(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.links, self.ids = [], []
        self.feed(path.read_text(encoding='utf-8'))

    def handle_starttag(self, tag, attributes):
        values = dict(attributes)
        if 'id' in values:
            self.ids.append(values['id'])
        if tag in ('a', 'link') and values.get('href'):
            self.links.append(values['href'])
        if tag in ('script', 'img') and values.get('src'):
            self.links.append(values['src'])


class DocsSiteTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / 'guides').mkdir()
        (self.root / 'guides/start.md').write_text('# Start\n\n## Same heading\n\n## Same heading\n\n## Same heading-1\n\n[Next](next.md#an-example)\n\n[Source](../source.rs)\n\n[Top](#start)\n\n![Image](../image.png)\n\n```python\nprint("hello")\n```\n', encoding='utf-8')
        (self.root / 'guides/next.md').write_text('# Next\n\n## An example\n\n[Start](start.md#same-heading-1)\n\nText <script>example</script>\n', encoding='utf-8')
        self.config = {
            'project_name': 'Example & Co', 'language': 'en',
            'home_url': 'https://example.com',
            'source_url': 'https://github.com/example/project/blob/main',
            'raw_source_url': 'https://raw.githubusercontent.com/example/project/main',
            'source_root': '.', 'base_path': '/',
            'navigation': [{'title': 'Guides', 'pages': [
                {'title': 'Start', 'source': 'guides/start.md', 'slug': ''},
                {'title': 'Next', 'source': 'guides/next.md', 'slug': 'next'},
            ]}],
        }
        self.path = self.root / 'site.json'
        self.save()
        self.output = self.root / 'public'

    def save(self):
        self.path.write_text(json.dumps(self.config), encoding='utf-8')

    def localized_section(self):
        for language in ('en', 'pl'):
            for chapter in ('start', 'next'):
                (self.root / f'guides/user-{language}-{chapter}.md').write_text(
                    f'# {language} {chapter}\n\nOnly-{language}\n\n'
                    f'[Next](user-{language}-next.md)\n\n[Technical](start.md)\n', encoding='utf-8')
        self.config['localized_sections'] = [{
            'slug': 'manual', 'default_language': 'en', 'languages': {
                language: {'label': label, 'title': title, 'navigation': [{
                    'title': title, 'pages': [
                        {'slug': '', 'title': title, 'source': f'guides/user-{language}-start.md'},
                        {'slug': 'next', 'title': next_title, 'source': f'guides/user-{language}-next.md'},
                    ],
                }]}
                for language, label, title, next_title in [
                    ('en', 'English', 'User guides', 'Next task'),
                    ('pl', 'Polski', 'Poradniki użytkownika', 'Kolejne zadanie'),
                ]
            },
        }]
        self.config['aliases'] = {'old-polish-guide': 'manual/pl'}
        self.save()

    def test_localized_sections_isolate_navigation_search_and_chapter_links(self):
        self.localized_section()
        SITE.build(self.path, self.output)
        polish = (self.output / 'manual/pl/index.html').read_text()
        self.assertIn('<html lang="pl">', polish)
        self.assertIn('Szukaj w poradnikach', polish)
        self.assertIn('Menu poradników', polish)
        self.assertIn('Na tej stronie', polish)
        self.assertIn('Kolejne zadanie', polish)
        self.assertNotIn('Next task', polish)
        self.assertNotIn('View source on GitHub', polish)
        self.assertIn('data-search-index="/manual/pl/search-index.json"', polish)
        self.assertIn('hreflang="en" href="/manual/en/"', polish)
        next_page = Document(self.output / 'manual/pl/next/index.html')
        self.assertIn('/manual/en/next/', next_page.links)
        self.assertIn('/manual/pl/', next_page.links)
        self.assertIn('/manual/pl/next/', next_page.links)
        indexes = {key: json.loads((self.output / key / 'search-index.json').read_text())
                   for key in ('', 'manual/en', 'manual/pl')}
        self.assertEqual(len(indexes['']), 2)
        for language in ('en', 'pl'):
            self.assertEqual(len(indexes['manual/' + language]), 2)
            self.assertTrue(all(page['url'].startswith('/manual/' + language + '/')
                                for page in indexes['manual/' + language]))
        self.assertNotIn('Only-pl', json.dumps(indexes['manual/en']))
        self.assertNotIn('Only-en', json.dumps(indexes['manual/pl']))
        self.assertNotIn('Only-pl', json.dumps(indexes['']))

    def test_localized_sections_keep_mount_prefix_and_legacy_entries(self):
        self.localized_section()
        SITE.build(self.path, self.output, '/docs')
        links = Document(self.output / 'manual/en/next/index.html').links
        self.assertIn('/docs/manual/pl/next/', links)
        self.assertIn('/docs/manual/en/next/', links)
        self.assertIn('/docs/', links)
        for alias, destination in [('manual', 'manual/en'), ('old-polish-guide', 'manual/pl')]:
            html = (self.output / alias / 'index.html').read_text()
            self.assertIn('http-equiv="refresh"', html)
            self.assertIn('/docs/' + destination + '/', html)

    def test_localized_sections_reject_missing_translations_and_route_conflicts(self):
        self.localized_section()
        self.config['localized_sections'][0]['languages']['pl']['navigation'][0]['pages'].pop()
        self.save()
        with self.assertRaisesRegex(ValueError, 'same chapters'):
            SITE.build(self.path, self.output)
        self.localized_section()
        self.config['aliases']['next'] = 'manual/en'
        self.save()
        with self.assertRaisesRegex(ValueError, 'distinct from pages'):
            SITE.build(self.path, self.output)
        self.localized_section()
        self.config['localized_sections'][0]['slug'] = '../outside'
        self.save()
        with self.assertRaisesRegex(ValueError, 'Invalid page slug'):
            SITE.build(self.path, self.output)

    def test_published_links_anchors_and_source_fallbacks(self):
        SITE.build(self.path, self.output)
        page = Document(self.output / 'index.html')
        self.assertIn('/next/#an-example', page.links)
        self.assertIn('https://github.com/example/project/blob/main/source.rs', page.links)
        self.assertIn('https://raw.githubusercontent.com/example/project/main/image.png', page.links)
        self.assertIn('#start', page.links)
        self.assertEqual(len(page.ids), len(set(page.ids)))
        self.assertTrue({'same-heading', 'same-heading-1', 'same-heading-1-1'}.issubset(set(page.ids)))
        html = (self.output / 'index.html').read_text()
        self.assertIn('Example &amp; Co', html)
        self.assertIn('class="highlight"', html)
        search = json.loads((self.output / 'search-index.json').read_text())
        self.assertEqual(search[1]['url'], '/next/')
        self.assertIn('An example', search[1]['text'])
        self.assertNotIn('<script>', search[1]['text'])
        self.assertEqual(json.loads((self.output / 'benri-docs.json').read_text()), {'version': 1, 'base_path': '/'})

    def test_nonroot_mount_and_rebuild_remove_stale_generated_files(self):
        SITE.build(self.path, self.output, '/docs')
        self.assertIn('/docs/next/#an-example', Document(self.output / 'index.html').links)
        self.assertEqual(json.loads((self.output / 'benri-docs.json').read_text())['base_path'], '/docs')
        (self.output / 'stale.html').write_text('stale')
        SITE.build(self.path, self.output, '/docs/')
        self.assertFalse((self.output / 'stale.html').exists())

    def test_refuses_unmanaged_output_and_protects_sources(self):
        self.output.mkdir()
        (self.output / 'important.txt').write_text('keep')
        with self.assertRaisesRegex(ValueError, 'Output must be empty'):
            SITE.build(self.path, self.output)
        self.assertEqual((self.output / 'important.txt').read_text(), 'keep')
        with self.assertRaisesRegex(ValueError, 'Output must not contain'):
            SITE.build(self.path, self.root)

    def test_refuses_source_and_link_traversal_and_unsafe_schemes(self):
        self.config['navigation'][0]['pages'][0]['source'] = '../outside.md'
        self.save()
        with self.assertRaisesRegex(ValueError, 'inside source_root'):
            SITE.build(self.path, self.output)
        self.config['navigation'][0]['pages'][0]['source'] = 'guides/start.md'
        self.save()
        (self.root / 'guides/start.md').write_text('# Start\n\n[Escape](../../secret.txt)')
        with self.assertRaisesRegex(ValueError, 'escapes source_root'):
            SITE.build(self.path, self.output)
        (self.root / 'guides/start.md').write_text('# Start\n\n[Unsafe](javascript:alert)')
        with self.assertRaisesRegex(ValueError, 'Unsupported URL scheme'):
            SITE.build(self.path, self.output)

    def test_refuses_duplicate_slugs_and_unsafe_mounts(self):
        self.config['navigation'][0]['pages'][1]['slug'] = ''
        self.save()
        with self.assertRaisesRegex(ValueError, 'must be unique'):
            SITE.build(self.path, self.output)
        for path in ('//evil.com', '/docs/../admin', '/docs?x', '/docs%2fadmin', '/docs with space'):
            with self.subTest(path=path), self.assertRaises(ValueError):
                SITE.base_path(path)

    def test_project_branding_and_polish_chrome(self):
        self.config.update(language='pl', logo_url='https://example.com/logo.svg')
        self.save()
        SITE.build(self.path, self.output)
        html = (self.output / 'index.html').read_text()
        self.assertIn('lang="pl"', html)
        self.assertIn('Szukaj w dokumentacji', html)
        self.assertIn('https://example.com/logo.svg', html)
        self.assertIn('alt="Example &amp; Co"', html)

    def test_all_published_repository_links_and_fragments(self):
        SITE.build(SITE.ROOT / 'documentation/site.json', self.output)
        documents = {path: Document(path) for path in self.output.rglob('*.html')}
        for path, document in documents.items():
            self.assertEqual(len(document.ids), len(set(document.ids)), f'Duplicate IDs in {path}')
            for link in document.links:
                url = urlsplit(link)
                if url.scheme or url.netloc:
                    continue
                if url.path.startswith('/'):
                    target = self.output / unquote(url.path).lstrip('/')
                else:
                    target = path.parent / unquote(url.path) if url.path else path
                if target.is_dir():
                    target = target / 'index.html'
                self.assertTrue(target.is_file(), f'{path.relative_to(self.output)} links to missing {link}')
                if url.fragment and target in documents:
                    self.assertIn(unquote(url.fragment), documents[target].ids, f'{path.relative_to(self.output)} links to missing anchor {link}')


if __name__ == '__main__':
    unittest.main()
