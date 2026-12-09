#!/usr/bin/env python3
"""Build a reusable documentation site from explicitly selected, trusted Markdown."""

import argparse
from collections import Counter
from html import escape
import json
from pathlib import Path
import re
import shutil
import tempfile
import unicodedata
from urllib.parse import quote, unquote, urlsplit, urlunsplit

try:
    import markdown
    from markdown.treeprocessors import Treeprocessor
    from pygments.formatters import HtmlFormatter
except ImportError as error:
    raise SystemExit('Install documentation dependencies: python3 -m pip install -r documentation/requirements.txt') from error

ROOT = Path(__file__).resolve().parents[1]
MARKER = '.benri-docs-build.json'


def slugify(text, separator='-'):
    text = re.sub(r'<[^>]+>', '', text).lower()
    cleaned = ''.join(char for char in text if char in '-_' or char.isspace() or unicodedata.category(char)[0] in 'LNM')
    return re.sub(r'\s', lambda _: separator, cleaned)


def base_path(value):
    if value == '/':
        return '/'
    if not re.fullmatch(r'/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+/?', value):
        raise ValueError('base_path must be / or a plain absolute URL path such as /docs/')
    return value.rstrip('/') + '/'


def local_file(root, name):
    path = (root / name).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise ValueError(f'Source must be an existing file inside source_root: {name}')
    return path


def external_url(value, name):
    parsed = urlsplit(value)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        raise ValueError(f'{name} must be an absolute HTTP(S) URL')
    return value.rstrip('/')


def valid_slug(value, empty=True):
    if not isinstance(value, str) or (not value and not empty):
        raise ValueError('A page or section slug must be a URL path')
    if value and not re.fullmatch(r'[a-z0-9_-]+(?:/[a-z0-9_-]+)*', value):
        raise ValueError(f'Invalid page slug: {value}')
    if value.split('/')[0] in ('assets', 'search-index.json'):
        raise ValueError(f'Reserved page slug: {value}')
    return value


def load_config(path, override=None):
    path = path.resolve()
    config = json.loads(path.read_text(encoding='utf-8'))
    root = (path.parent / config.get('source_root', '..')).resolve()
    if not root.is_dir():
        raise ValueError('source_root must exist')
    config['root'] = root
    config['base_path'] = base_path(override if override is not None else config.get('base_path', '/'))
    for key in ('home_url', 'source_url', 'raw_source_url'):
        config[key] = external_url(config[key], key)
    if config.get('logo_url'):
        config['logo_url'] = external_url(config['logo_url'], 'logo_url')
    if not re.fullmatch(r'[A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*', config.get('language', 'en')):
        raise ValueError('language must be a language tag')
    pages, views = [], {}
    seen_slugs, seen_sources = set(), set()

    def add_view(key, prefix, language, title, groups, section=None):
        view = dict(slug=prefix, language=language, title=title, section=section,
                    url=config['base_path'] + (prefix + '/' if prefix else ''),
                    navigation=[], pages=[])
        for group in groups:
            entries = []
            for entry in group['pages']:
                local_slug = valid_slug(entry['slug'])
                slug = '/'.join(part for part in (prefix, local_slug) if part)
                source = local_file(root, entry['source'])
                article_language = entry.get('language', language) if section is None else language
                if not re.fullmatch(r'[A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*', article_language):
                    raise ValueError('language must be a language tag')
                if slug in seen_slugs or source in seen_sources:
                    raise ValueError('Page slugs and sources must be unique')
                seen_slugs.add(slug)
                seen_sources.add(source)
                page = dict(entry, group=group['title'], slug=slug, local_slug=local_slug,
                            source_path=source, language=article_language, view=key,
                            url=config['base_path'] + (slug + '/' if slug else ''))
                entries.append(page)
                view['pages'].append(page)
                pages.append(page)
            view['navigation'].append(dict(title=group['title'], pages=entries))
        if not any(page['local_slug'] == '' for page in view['pages']):
            raise ValueError('One documentation page must have an empty slug for the index')
        views[key] = view

    add_view('root', '', config.get('language', 'en'), '', config['navigation'])
    aliases = dict(config.get('aliases', {}))
    section_slugs = set()
    for section in config.get('localized_sections', []):
        prefix = valid_slug(section['slug'], empty=False)
        if prefix in section_slugs:
            raise ValueError('Localized section slugs must be unique')
        section_slugs.add(prefix)
        languages = section['languages']
        default = section['default_language']
        if default not in languages or not languages:
            raise ValueError('The default language must exist in the section')
        chapter_slugs = None
        for language, translation in languages.items():
            if language not in ('en', 'pl'):
                raise ValueError('Localized sections need supported interface translations: en or pl')
            key = prefix + '/' + language
            add_view(key, key, language, translation['title'], translation['navigation'], prefix)
            current = {page['local_slug'] for page in views[key]['pages']}
            if chapter_slugs is not None and current != chapter_slugs:
                raise ValueError('Every section language must translate the same chapters')
            chapter_slugs = current
            views[key]['description'] = translation.get('description', config.get('description', ''))
        if prefix in aliases:
            raise ValueError('An alias conflicts with a localized section entry')
        aliases[prefix] = prefix + '/' + default
    for source, target in aliases.items():
        valid_slug(source, empty=False)
        valid_slug(target, empty=False)
        if source in seen_slugs or target not in seen_slugs:
            raise ValueError('Aliases must be distinct from pages and target an existing page')
    config.update(pages=pages, views=views, aliases=aliases)
    return config


class HeadingIds(Treeprocessor):
    def run(self, root):
        seen = Counter()
        used = set()
        for element in root.iter():
            if re.fullmatch(r'h[1-6]', element.tag):
                text = ''.join(element.itertext())
                slug = slugify(text) or 'section'
                count = seen[slug]
                seen[slug] += 1
                candidate = f'{slug}-{count}' if count else slug
                while candidate in used:
                    count += 1
                    candidate = f'{slug}-{count}'
                used.add(candidate)
                element.set('id', candidate)


class RewriteLinks(Treeprocessor):
    def __init__(self, md, config, page):
        super().__init__(md)
        self.config, self.page = config, page
        self.published = {entry['source_path']: entry['url'] for entry in config['pages']}

    def rewrite(self, value, image=False):
        parsed = urlsplit(value)
        if parsed.scheme and parsed.scheme.lower() not in ('http', 'https', 'mailto'):
            raise ValueError(f'Unsupported URL scheme in {self.page["source"]}: {parsed.scheme}')
        if parsed.scheme or parsed.netloc or not parsed.path or parsed.path.startswith('/'):
            return value
        target = (self.page['source_path'].parent / unquote(parsed.path)).resolve()
        if not target.is_relative_to(self.config['root']):
            raise ValueError(f'Link escapes source_root in {self.page["source"]}: {value}')
        if target in self.published and not image:
            destination = self.published[target]
        else:
            prefix = self.config['raw_source_url'] if image else self.config['source_url']
            destination = prefix + '/' + quote(target.relative_to(self.config['root']).as_posix(), safe='/')
        return urlunsplit(('', '', destination, parsed.query, parsed.fragment))

    def run(self, root):
        for element in root.iter():
            if element.tag == 'a' and element.get('href'):
                element.set('href', self.rewrite(element.get('href')))
            elif element.tag == 'img' and element.get('src'):
                element.set('src', self.rewrite(element.get('src'), image=True))


def render_markdown(config, page):
    md = markdown.Markdown(extensions=['tables', 'fenced_code', 'codehilite', 'toc', 'sane_lists'], extension_configs={
        'codehilite': {'guess_lang': False, 'css_class': 'highlight'},
        'toc': {'permalink': False, 'toc_depth': '2-3'},
    })
    md.treeprocessors.register(HeadingIds(md), 'benri_heading_ids', 6)
    md.treeprocessors.register(RewriteLinks(md, config, page), 'benri_links', 4)
    body = md.convert(page['source_path'].read_text(encoding='utf-8'))
    return body, md.toc


def navigation(config, current):
    groups = []
    for group in config['views'][current['view']]['navigation']:
        links = []
        for page in group['pages']:
            active = ' aria-current="page"' if page['slug'] == current['slug'] else ''
            links.append(f'<a href="{escape(page["url"], quote=True)}"{active}>{escape(page["title"])}</a>')
        groups.append('<section><h2>' + escape(group['title']) + '</h2>' + ''.join(links) + '</section>')
    return ''.join(groups)


def plain_text(body):
    from html.parser import HTMLParser
    class Text(HTMLParser):
        def __init__(self):
            super().__init__()
            self.parts = []
        def handle_data(self, data):
            self.parts.append(data)
    parser = Text()
    parser.feed(body)
    return re.sub(r'\s+', ' ', ' '.join(parser.parts)).strip()


def section_controls(config, page, labels):
    sections = config.get('localized_sections', [])
    if not sections:
        return '', ''
    esc = lambda value: escape(str(value), quote=True)
    view = config['views'][page['view']]
    root = config['base_path']
    active = ' aria-current="page"' if view['section'] is None else ''
    suffix = f" ({config.get('language', 'en').upper()})" if view['language'] != config.get('language', 'en') else ''
    areas = [f'<a href="{esc(root)}"{active}>{labels["technical"]}{esc(suffix)}</a>']
    switches, alternates = [], []
    for section in sections:
        language = view['language'] if view['language'] in section['languages'] else section['default_language']
        title = section['languages'][language]['title']
        target = root + section['slug'] + '/' + language + '/'
        current = section['slug'] == view['section']
        active = ' aria-current="page"' if current else ''
        areas.append(f'<a href="{esc(target)}"{active}>{esc(title)}</a>')
        if current:
            for code, translation in section['languages'].items():
                target = root + section['slug'] + '/' + code + '/'
                if page['local_slug']:
                    target += page['local_slug'] + '/'
                active = ' aria-current="page"' if code == view['language'] else ''
                switches.append(f'<a href="{esc(target)}" lang="{esc(code)}" hreflang="{esc(code)}"{active}>{esc(translation["label"])}</a>')
                alternates.append(f'<link rel="alternate" hreflang="{esc(code)}" href="{esc(target)}">')
    languages = f'<nav class="guide-languages" aria-label="{labels["language"]}"><span>{labels["language"]}</span>{"".join(switches)}</nav>' if switches else ''
    toolbar = f'<div class="documentation-toolbar"><nav class="documentation-sections" aria-label="{labels["areas"]}">{"".join(areas)}</nav>{languages}</div>'
    return toolbar, ''.join(alternates)


def redirect_html(target, language):
    target = escape(target, quote=True)
    label = 'Przejdź do poradników' if language == 'pl' else 'Continue to the guides'
    return f'<!doctype html><html lang="{escape(language, quote=True)}"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url={target}"><title>{label}</title><link rel="canonical" href="{target}"></head><body><a href="{target}">{label}</a></body></html>'


def page_html(config, page, body, toc):
    esc = lambda value: escape(str(value), quote=True)
    project, base = esc(config['project_name']), config['base_path']
    view = config['views'][page['view']]
    language = view['language']
    labels = ({'previous': 'Poprzednia', 'next': 'Następna', 'skip': 'Przejdź do treści', 'back': 'Wróć do', 'menu': 'Menu dokumentacji', 'search': 'Szukaj w dokumentacji', 'placeholder': 'Szukaj poradników…', 'guides': 'Poradniki', 'breadcrumb': 'Ścieżka nawigacji', 'adjacent': 'Sąsiednie strony', 'source': 'Zobacz źródło na GitHub', 'documentation': 'Dokumentacja', 'contents': 'Na tej stronie'} if language.startswith('pl') else {'previous': 'Previous', 'next': 'Next', 'skip': 'Skip to content', 'back': 'Back to', 'menu': 'Documentation menu', 'search': 'Search documentation', 'placeholder': 'Search guides…', 'guides': 'Guides', 'breadcrumb': 'Breadcrumb', 'adjacent': 'Adjacent pages', 'source': 'View source on GitHub', 'documentation': 'Documentation', 'contents': 'On this page'})
    labels.update({'technical': 'Dokumentacja techniczna', 'areas': 'Działy dokumentacji', 'language': 'Język', 'guide_search': 'Szukaj w poradnikach', 'guide_menu': 'Menu poradników'} if language == 'pl' else {'technical': 'Technical documentation', 'areas': 'Documentation sections', 'language': 'Language', 'guide_search': 'Search user guides', 'guide_menu': 'User guide menu'})
    if view['section']:
        labels.update(search=labels['guide_search'], menu=labels['guide_menu'], documentation=view['title'])
    toolbar, alternates = section_controls(config, page, labels)
    logo = f'<img src="{esc(config["logo_url"])}" alt="{project}">' if config.get('logo_url') else esc(config.get('logo_text', config['project_name']))
    adjacent = []
    position = view['pages'].index(page)
    for offset, label in ((-1, labels['previous']), (1, labels['next'])):
        index = position + offset
        if 0 <= index < len(view['pages']):
            other = view['pages'][index]
            adjacent.append(f'<a rel="{"prev" if offset < 0 else "next"}" href="{esc(other["url"])}"><span>{label}</span>{esc(other["title"])}</a>')
    source = config['source_url'] + '/' + quote(page['source_path'].relative_to(config['root']).as_posix(), safe='/')
    source_link = '' if view['section'] else f'<a href="{esc(source)}">{labels["source"]} ↗</a>'
    return f'''<!doctype html>
<html lang="{esc(language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(page['title'])} · {project} {esc(view['title']) if view['section'] else 'Docs'}</title><meta name="description" content="{esc(page.get('description', view.get('description', config.get('description', ''))))}">
{alternates}<link rel="stylesheet" href="{esc(base)}assets/docs.css"><link rel="stylesheet" href="{esc(base)}assets/highlight.css">
<script src="{esc(base)}assets/docs.js" defer></script></head>
<body data-search-index="{esc(view['url'])}search-index.json"><a class="skip-link" href="#content">{labels['skip']}</a>
<header class="site-header"><a class="brand" href="{esc(view['url'])}">{logo}<span>{esc(view['title']) if view['section'] else 'docs'}</span></a><a class="back-link" href="{esc(config['home_url'])}">{labels['back']} {project} ↗</a></header>
{toolbar}<div class="docs-shell"><aside class="sidebar" aria-label="{labels['menu']}"><details class="mobile-navigation" open><summary>{labels['menu']}</summary><div class="sidebar-inner">
<label for="docs-search">{labels['search']}</label><input id="docs-search" type="search" placeholder="{labels['placeholder']}" autocomplete="off" aria-controls="search-results"><p id="search-status" class="sr-only" role="status" aria-live="polite"></p><ul id="search-results" hidden></ul>
<nav aria-label="{labels['guides']}">{navigation(config, page)}</nav></div></details></aside>
<main id="content" tabindex="-1"><nav class="breadcrumbs" aria-label="{labels['breadcrumb']}"><a href="{esc(view['url'])}">{esc(view['title']) if view['section'] else 'Docs'}</a><span aria-hidden="true"> / </span><span>{esc(page['group'])}</span></nav>
<article class="prose" lang="{esc(page['language'])}">{body}</article><nav class="page-navigation" aria-label="{labels['adjacent']}">{''.join(adjacent)}</nav><footer>{source_link}<span>{labels['documentation']} · {project}</span></footer></main>
<aside class="on-this-page" aria-label="{labels['contents']}"><p>{labels['contents']}</p>{toc}</aside></div></body></html>'''


def build(config_path, output, override=None):
    config = load_config(config_path, override)
    output = Path(output).absolute()
    if output.is_symlink():
        raise ValueError('Output must not be a symbolic link')
    output = output.resolve()
    protected = [config['root'], config_path.resolve(), Path(__file__).resolve(), ROOT / 'documentation/assets']
    protected.extend(page['source_path'] for page in config['pages'])
    if any(path == output or path.is_relative_to(output) for path in protected):
        raise ValueError('Output must not contain the source root, configuration, scripts or source guides')
    if output.exists() and (not output.is_dir() or (any(output.iterdir()) and not (output / MARKER).is_file())):
        raise ValueError('Output must be empty or a previous BenriCMS documentation build')
    output.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix='.benri-docs-', dir=output.parent))
    try:
        shutil.copytree(ROOT / 'documentation/assets', staging / 'assets')
        (staging / 'assets/highlight.css').write_text(HtmlFormatter(style='friendly').get_style_defs('.highlight'), encoding='utf-8')
        search = {key: [] for key in config['views']}
        for page in config['pages']:
            body, toc = render_markdown(config, page)
            folder = staging / page['slug']
            folder.mkdir(parents=True, exist_ok=True)
            (folder / 'index.html').write_text(page_html(config, page, body, toc), encoding='utf-8')
            search[page['view']].append({'title': page['title'], 'group': page['group'], 'url': page['url'], 'text': plain_text(body)})
        for key, entries in search.items():
            (staging / config['views'][key]['slug'] / 'search-index.json').write_text(json.dumps(entries, ensure_ascii=False), encoding='utf-8')
        for alias, destination in config['aliases'].items():
            folder = staging / alias
            folder.mkdir(parents=True, exist_ok=True)
            target = config['base_path'] + destination + '/'
            language = next(page['language'] for page in config['pages'] if page['slug'] == destination)
            (folder / 'index.html').write_text(redirect_html(target, language), encoding='utf-8')
        (staging / 'benri-docs.json').write_text(json.dumps({'version': 1, 'base_path': config['base_path'].rstrip('/') or '/'}), encoding='utf-8')
        (staging / MARKER).write_text(json.dumps({'project': config['project_name'], 'pages': len(config['pages'])}), encoding='utf-8')
        if output.exists():
            shutil.rmtree(output)
        staging.rename(output)
    finally:
        if staging.exists():
            shutil.rmtree(staging)
    return len(config['pages'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', type=Path, default=ROOT / 'documentation/site.json')
    parser.add_argument('--output', type=Path, required=True, help='Empty directory or a previous generated build')
    parser.add_argument('--base-path', help='Override URL prefix: / for docs.example.com, /docs for a local CMS mount')
    args = parser.parse_args()
    try:
        count = build(args.config, args.output, args.base_path)
    except (ValueError, KeyError, OSError, json.JSONDecodeError) as error:
        parser.exit(1, f'Documentation build failed: {error}\n')
    print(f'Built {count} documentation pages in {args.output}')


if __name__ == '__main__':
    main()
