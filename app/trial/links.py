"""Resolve shipped BenriCMS links without replacing saved content or custom URLs."""
import html
from html.parser import HTMLParser
import re
from urllib.parse import urlsplit

DOCS_ORIGIN = 'https://docs.benri.com'
APP_ORIGIN = 'https://app.benri.com'
SELF_HOST_SOURCE = 'https://github.com/Moranapps/cms/blob/main/docs/self-hosted-alpha.md'
STATUS_SOURCE = 'https://github.com/Moranapps/cms/blob/main/docs/status.md'
DEMO_IMAGE = '/themes/benri/assets/images/builder-preview.png'


def base_url(value):
    parsed = urlsplit(value)
    if (parsed.scheme not in ('http', 'https') or not parsed.hostname
            or parsed.username or parsed.password or parsed.query or parsed.fragment
            or any(character.isspace() or character in '\\<>\"\'`' for character in value)):
        raise ValueError('Use an absolute HTTP(S) URL without credentials, query or fragment')
    return value.rstrip('/')


def replace_url(text, source, target):
    pattern = r'(^|[\s\"\'(\[=])' + re.escape(source) + r'(?=$|[/#?\"\'<>\s)\],])'
    return re.sub(pattern, lambda match: match.group(1) + target, text)


class ScreenshotLink(HTMLParser):
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.linked = False

    def handle_starttag(self, tag, attributes):
        if tag == 'a':
            self.depth += 1
        if self.depth and ((tag == 'img' and dict(attributes).get('src') == DEMO_IMAGE)
                or (tag == 'figure' and dict(attributes).get('class') == 'benri-example')):
            self.linked = True

    def handle_endtag(self, tag):
        if tag == 'a':
            self.depth = max(0, self.depth - 1)


def repair_links(value, docs_url, app_url, language='en'):
    docs_url, app_url = base_url(docs_url), base_url(app_url)
    replacements = ((SELF_HOST_SOURCE, docs_url + '/self-hosting/'),
                    (STATUS_SOURCE, docs_url + '/status/'),
                    (DOCS_ORIGIN, docs_url), (APP_ORIGIN, app_url))
    def visit(item):
        if isinstance(item, dict):
            return {key: visit(value) for key, value in item.items()}
        if isinstance(item, list):
            return [visit(value) for value in item]
        if not isinstance(item, str):
            return item
        for source, target in replacements:
            item = replace_url(item, source, target)
        # Only the shipped product screenshot becomes a demo link. Other saved
        # images and existing authored links are preserved.
        if 'benri-showcase' in item and (DEMO_IMAGE in item or '<figure class="benri-example"' in item):
            screenshot = ScreenshotLink()
            screenshot.feed(item)
            if screenshot.linked and 'benri-editor-demo' not in item:
                return item
        if 'benri-showcase' in item and 'benri-editor-demo' not in item:
            image = r'(<img\b[^>]*\bsrc="' + re.escape(DEMO_IMAGE) + r'"[^>]*>)'
            label = 'Wypróbuj edytor BenriCMS' if language == 'pl' else 'Try the BenriCMS editor'
            item = re.sub(image, lambda match: '<a class="benri-editor-demo" href="'
                + html.escape(app_url, quote=True) + '" aria-label="' + label + '">'
                + match.group(1) + '</a>', item)
        # Older shipped starters used an illustrative figure instead of the
        # editor screenshot. Link that preview too, without nesting authored links.
        if 'benri-showcase' in item and 'benri-editor-demo' not in item:
            label = 'Wypróbuj edytor BenriCMS' if language == 'pl' else 'Try the BenriCMS editor'
            figure = r'(<figure class="benri-example"[^>]*>.*?</figure>)'
            def link_figure(match):
                if re.search(r'<a\b', match.group(1), re.IGNORECASE):
                    return match.group(1)
                return '<a class="benri-editor-demo" href="' + html.escape(app_url, quote=True) + '" aria-label="' + label + '">' + match.group(1) + '</a>'
            item = re.sub(figure, link_figure, item, flags=re.DOTALL)
        if ('benri-showcase' in item and DEMO_IMAGE in item
                and 'benri-demo-open' not in item and '</figcaption>' in item):
            label = 'Otwórz demo edytora ↗' if language == 'pl' else 'Open the editor demo ↗'
            item = item.replace('</figcaption>', ' <a class="benri-demo-open" href="'
                + html.escape(app_url, quote=True) + '">' + label + '</a></figcaption>', 1)
        return item
    return visit(value)
