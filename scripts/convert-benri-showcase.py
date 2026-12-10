#!/usr/bin/env python3
"""Convert a Benri showcase to editable blocks in a JSON file, without saving it.

Usage: python3 scripts/convert-benri-showcase.py INPUT.json OUTPUT.json
Accepts a starter, page API response, layout, or layout node. Review the output
before saving it through Builder. Unknown/custom section structures fail closed.
"""

import copy
import html
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import sys


class Element:
    def __init__(self, tag, attrs=()):
        self.tag, self.attrs, self.children = tag, dict(attrs), []

    def find(self, *, tag=None, cls=None):
        matches = []
        for child in self.children:
            if isinstance(child, Element):
                if (tag is None or child.tag == tag) and (cls is None or cls in child.attrs.get('class', '').split()):
                    matches.append(child)
                matches.extend(child.find(tag=tag, cls=cls))
        return matches

    def one(self, **query):
        matches = self.find(**query)
        if len(matches) != 1:
            raise ValueError(f'Expected exactly one showcase element: {query}')
        return matches[0]

    def text(self):
        return ''.join(c.text() if isinstance(c, Element) else c for c in self.children)

    def inner(self):
        return ''.join(c.markup() if isinstance(c, Element) else html.escape(c) for c in self.children)

    def markup(self):
        attrs = ''.join(f' {k}="{html.escape(v or "", quote=True)}"' for k, v in self.attrs.items())
        return f'<{self.tag}{attrs}>' + ('' if self.tag in ('img', 'br') else self.inner() + f'</{self.tag}>')


class Parser(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.root = Element('root')
        self.stack = [self.root]
        self.feed(source)
        self.close()
        if len(self.stack) != 1:
            raise ValueError('Unclosed showcase HTML')

    def handle_starttag(self, tag, attrs):
        node = Element(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in ('img', 'br'):
            self.stack.append(node)

    def handle_endtag(self, tag):
        if len(self.stack) < 2 or self.stack[-1].tag != tag:
            raise ValueError('Unexpected showcase HTML nesting')
        self.stack.pop()

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def convert_section(node):
    root = Parser(node['data']['html']).root
    section = root.one(cls='benri-showcase')
    if any(isinstance(c, str) and c.strip() for parent in (root, section) for c in parent.children):
        raise ValueError('Custom standalone text needs manual conversion')
    proof = section.one(cls='benri-proof-strip')
    frame = section.one(cls='benri-editor')
    toolbar = frame.one(cls='benri-editor-toolbar')
    caption = frame.one(tag='figcaption')
    image = frame.one(tag='img')
    copy_section = section.one(cls='benri-showcase-copy')
    heading, description = copy_section.one(tag='h2'), copy_section.one(tag='p')
    # Refuse to silently discard custom content outside the supported parts.
    expected = [proof, frame, copy_section]
    if [c for c in section.children if isinstance(c, Element)] != expected:
        raise ValueError('Custom showcase structure needs manual conversion')
    image_parent = next((c for c in frame.children if isinstance(c, Element) and (c is image or image in c.find(tag='img'))), None)
    if [c for c in frame.children if isinstance(c, Element)] != [toolbar, image_parent, caption]:
        raise ValueError('Custom frame content needs manual conversion')
    if [c for c in copy_section.children if isinstance(c, Element)] != [heading, description]:
        raise ValueError('Custom showcase copy needs manual conversion')
    if any(c.tag != 'span' or c.find() for c in proof.children if isinstance(c, Element)):
        raise ValueError('Custom proof labels need manual conversion')
    allowed_inline = {'a', 'strong', 'em', 'b', 'i', 'u', 'br', 'span'}
    for element in (caption, heading, description):
        if any(c.tag not in allowed_inline for c in element.find()):
            raise ValueError('Custom rich text needs manual conversion')
    image_links = [a for a in frame.find(tag='a') if image in a.find(tag='img')]
    if len(image_links) > 1:
        raise ValueError('Ambiguous image link')
    if image_links and (any(isinstance(c, str) and c.strip() for c in image_links[0].children)
                        or [c for c in image_links[0].children if isinstance(c, Element)] != [image]):
        raise ValueError('Custom image link content needs manual conversion')
    labels = [c.text() for c in toolbar.children if isinstance(c, Element) and 'benri-window-dots' not in c.attrs.get('class', '').split()]
    if len(labels) != 2:
        raise ValueError('Custom toolbar needs manual conversion')
    prefix = node['id']

    def block(suffix, plugin, data, children=None):
        result = {'type': 'block', 'id': f'{prefix}-{suffix}', 'plugin': plugin, 'data': data}
        if children is not None:
            result['children'] = children
        return result

    def group(suffix, cls, children):
        flex = {'display': 'flex', 'flexDirection': 'column', 'alignItems': 'stretch', 'gap': '0px'}
        style = {}
        if cls == 'benri-showcase-blocks':
            flex.update(width='calc(100% - 32px)', maxWidth='1120px', margin='0 auto', padding='0 0 80px')
        elif cls == 'benri-editor-blocks':
            flex.update(border='1px solid #c9d6c3', borderRadius='18px', padding='8px', backgroundColor='var(--benri-editor-surface, #e8eee1)')
            style['box-shadow'] = '0 26px 90px -38px #17372b60'
        elif cls == 'benri-caption-blocks':
            flex.update(padding='12px 16px 4px')
            style.update({'font-size': '.8125rem', 'color': 'var(--theme-text-muted, #52654e)'})
        elif cls in ('benri-proof-blocks', 'benri-toolbar-blocks', 'benri-copy-blocks'):
            flex.update(flexDirection='row', flexWrap='wrap', alignItems='center')
            if cls == 'benri-proof-blocks':
                flex.update(justifyContent='center', gap='12px 28px', margin='0 0 32px')
                widths = ['fit-content'] * len(children)
            elif cls == 'benri-toolbar-blocks':
                flex.update(flexWrap='nowrap', justifyContent='space-between', padding='0 10px 8px', minHeight='34px')
                widths = ['40px', 'calc(100% - 110px)', '70px']
            else:
                flex.update(gap='32px 64px', margin='48px 0 0')
                widths = ['calc((100% - 64px) / 2)'] * len(children)
            children = [{'type': 'container', 'id': f'{prefix}-{suffix}-cell-{i}',
                'flex': {'display': 'flex', 'flexDirection': 'column', 'width': widths[i],
                         'minWidth': 'min(100%, 300px)' if cls == 'benri-copy-blocks' else '0px',
                         'maxWidth': '100%'}, 'children': [child]} for i, child in enumerate(children)]
        result = {'type': 'container', 'id': f'{prefix}-{suffix}', 'flex': flex, 'children': children}
        if style:
            result['style'] = style
        return result

    def text(suffix, content, align='left'):
        return block(suffix, 'text-block', {'content': content, 'align': align,
            'spacing_top': 'none', 'spacing_bottom': 'none', 'spacing_sides': 'none', 'line_height': 1.5})

    def badge(suffix, label, cls, align='center'):
        return block(suffix, 'badge', {'text': label, 'variant': 'ghost', 'size': 'sm',
            'alignment': align, 'border_width': 0, 'custom_class': cls})

    image_link = image_links[0].attrs if image_links else {}
    image_url = image.attrs['src']
    if image_url == '/themes/benri/assets/images/builder-preview.png':
        asset = Path(__file__).resolve().parents[1] / image_url.lstrip('/')
        image_url += '?v=' + hashlib.sha256(asset.read_bytes()).hexdigest()[:12]
    screenshot = block('image', 'card', {
        'image': image_url, 'image_alt': image.attrs.get('alt', ''),
        'show_image': True, 'image_fit': 'contain', 'image_height': 250,
        'title': '', 'description': '', 'texts': [], 'buttons': [], 'button_text': '',
        'icon': '', 'badges': [], 'top_badges': [], 'element_order': ['image'],
        'link_overlay': bool(image_link.get('href')), 'link_overlay_url': image_link.get('href', ''),
        'link_overlay_new_tab': image_link.get('target') == '_blank',
        'padding': 'none', 'border_width': 'none', 'border_radius': 'lg',
        'image_border_radius': 'lg', 'shadow_enabled': False,
        'custom_class': 'benri-showcase-image',
    })
    result = group('section', 'benri-showcase-blocks', [
        group('proof', 'benri-proof-blocks', [badge(f'proof-{i}', c.text(), 'benri-proof-label')
             for i, c in enumerate(proof.children) if isinstance(c, Element)]),
        group('frame', 'benri-editor-blocks', [
            group('toolbar', 'benri-toolbar-blocks', [
                badge('dots', '● ● ●', 'benri-toolbar-dots', 'left'),
                badge('toolbar-title', labels[0], 'benri-toolbar-label'),
                badge('toolbar-status', labels[1], 'benri-toolbar-label', 'right'),
            ]),
            screenshot,
            group('caption-wrap', 'benri-caption-blocks', [text('caption', f'<p>{caption.inner()}</p>', 'center')]),
        ]),
        group('copy', 'benri-copy-blocks', [text('heading', f'<h2>{heading.inner()}</h2>'),
             text('description', f'<p>{description.inner()}</p>')]),
    ])
    result['id'] = prefix
    # The legacy HTML also held the public navigation anchor.
    anchors = [c for c in root.children if isinstance(c, Element) and c is not section]
    for anchor in anchors:
        if anchor.tag != 'div' or anchor.text().strip() or anchor.find() or not anchor.attrs.get('id'):
            raise ValueError('Custom content after showcase needs manual conversion')
        result['children'].append({'type': 'container', 'id': anchor.attrs['id'],
            'flex': {'display': 'flex', 'flexDirection': 'column', 'height': '0px'}, 'children': []})
    return result


def convert(document):
    result = copy.deepcopy(document)

    def visit(value):
        if isinstance(value, dict):
            if value.get('id') == 'benri-example' and value.get('plugin') == 'raw-html':
                return convert_section(value)
            return {k: visit(v) for k, v in value.items()}
        if isinstance(value, list):
            return [visit(v) for v in value]
        return value

    return visit(result)


if __name__ == '__main__':
    source, destination = map(Path, sys.argv[1:])
    destination.write_text(json.dumps(convert(json.loads(source.read_text())), ensure_ascii=False, indent=2) + '\n')
