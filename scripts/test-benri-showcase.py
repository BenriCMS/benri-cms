#!/usr/bin/env python3
"""Saved-content and starter contracts for the editable showcase conversion."""
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('showcase', ROOT / 'scripts/convert-benri-showcase.py')
showcase = importlib.util.module_from_spec(spec)
spec.loader.exec_module(showcase)

HTML = '''<section class="benri-showcase"><div class="benri-proof-strip"><span>My own label</span><span>Rust &amp; WASM</span></div><figure class="benri-editor"><div class="benri-editor-toolbar"><span class="benri-window-dots"><i></i><i></i><i></i></span><span>My editor</span><span>Edit now</span></div><a href="/my-demo?lang=pl&amp;mode=private" target="_blank"><img src="/uploads/custom.png" alt="Własny edytor" width="1440" height="760"></a><figcaption>My caption. <a href="/try-pl">Wypróbuj ↗</a></figcaption></figure><div class="benri-showcase-copy"><h2>Moja własna treść</h2><p>Keep <strong>this</strong> copy.</p></div></section><div id="features" class="benri-anchor" aria-hidden="true"></div>'''


def nodes(value):
    yield value
    for child in value.get('children', []):
        yield from nodes(child)


class ShowcaseTests(unittest.TestCase):
    def test_authored_content_and_links_survive(self):
        original = {'type': 'block', 'id': 'benri-example', 'plugin': 'raw-html', 'data': {'html': HTML}}
        result = showcase.convert(original)
        blocks = list(nodes(result))
        by_id = {node['id']: node for node in blocks}
        self.assertEqual(len(by_id), len(blocks))
        self.assertTrue(all(node.get('plugin') != 'raw-html' for node in blocks))
        self.assertEqual(by_id['benri-example-proof-0']['data']['text'], 'My own label')
        image = by_id['benri-example-image']['data']
        self.assertEqual(image['image'], '/uploads/custom.png')
        self.assertEqual(image['image_alt'], 'Własny edytor')
        self.assertEqual(image['link_overlay_url'], '/my-demo?lang=pl&mode=private')
        self.assertTrue(image['link_overlay_new_tab'])
        self.assertIn('href="/try-pl"', by_id['benri-example-caption']['data']['content'])
        self.assertIn('<strong>this</strong>', by_id['benri-example-description']['data']['content'])
        self.assertIn('features', by_id)
        self.assertEqual(original['data']['html'], HTML)
        self.assertEqual(showcase.convert(result), result)

    def test_custom_content_is_rejected_without_data_loss(self):
        for changed in [HTML.replace('</figure>', '<p>Additional content</p></figure>'),
                        HTML.replace('</section>', '<p>Additional content</p></section>'),
                        HTML.replace('<img ', '<span>Additional content</span><img ')]:
            with self.assertRaises(ValueError):
                showcase.convert({'id': 'benri-example', 'plugin': 'raw-html', 'data': {'html': changed}})

    def test_unrelated_nodes_are_preserved(self):
        other = {'type': 'block', 'id': 'another-section', 'plugin': 'raw-html', 'data': {'html': HTML}}
        self.assertEqual(showcase.convert(other), other)

    def test_both_starters_use_editable_blocks(self):
        for language in ['en', 'pl']:
            starter = json.loads((ROOT / f'themes/benri/templates/home-{language}.json').read_text())
            section = next(n for n in nodes(starter['layout']['root']) if n['id'] == 'benri-example')
            self.assertEqual(section['type'], 'container')
            self.assertTrue({'badge', 'text-block', 'card'} <= {n.get('plugin') for n in nodes(section)})
            self.assertFalse(any(n.get('plugin') == 'raw-html' for n in nodes(section)))


if __name__ == '__main__':
    unittest.main()
