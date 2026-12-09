#!/usr/bin/env python3
"""Check repository Markdown links without network access or third-party packages."""

import argparse
from collections import Counter
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
LINK = re.compile(r'\[[^\]\n]*\]\(\s*(<[^>\n]+>|[^\s)]+)(?:\s+["\'][^\n]*["\'])?\s*\)')
REFERENCE = re.compile(r'^\s{0,3}\[([^\]]+)\]:\s*(<[^>\n]+>|\S+)', re.MULTILINE)
REFERENCE_USE = re.compile(r'\[([^\]\n]+)\]\[([^\]\n]*)\]')


def markdown_text(text):
    """Hide code while retaining offsets for useful error line numbers."""
    lines = []
    fence = None
    opening = None
    for number, line in enumerate(text.splitlines(keepends=True), 1):
        match = re.match(r'^\s{0,3}(`{3,}|~{3,})(.*)$', line.rstrip('\n'))
        if fence:
            if match and match[1][0] == fence[0] and len(match[1]) >= len(fence) and not match[2].strip():
                fence = None
            lines.append(' ' * len(line.rstrip('\n')) + ('\n' if line.endswith('\n') else ''))
        elif match:
            fence, opening = match[1], number
            lines.append(' ' * len(line.rstrip('\n')) + ('\n' if line.endswith('\n') else ''))
        else:
            lines.append(line)
    cleaned = ''.join(lines)
    cleaned = re.sub(r'(`+)([^\n]*?)\1', lambda match: ' ' * len(match[0]), cleaned)
    return cleaned, opening if fence else None


def heading_ids(path):
    # Keep inline code text in heading slugs; strip fences, not code spans here.
    raw = path.read_text(encoding='utf-8')
    no_fences = []
    fence = None
    for line in raw.splitlines():
        match = re.match(r'^\s{0,3}(`{3,}|~{3,})(.*)$', line)
        if fence:
            if match and match[1][0] == fence[0] and len(match[1]) >= len(fence) and not match[2].strip():
                fence = None
        elif match:
            fence = match[1]
        else:
            no_fences.append(line)
    text = '\n'.join(no_fences)
    ids = set(re.findall(r'<(?:a|h[1-6])\b[^>]*\b(?:id|name)=["\']([^"\']+)["\']', text))
    seen = Counter()
    for match in re.finditer(r'^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$', text, re.MULTILINE):
        label = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', match[1])
        label = re.sub(r'<[^>]+>', '', label).lower()
        slug = ''.join(char for char in label if char in '-_' or char.isspace() or unicodedata.category(char)[0] in 'LNM')
        slug = re.sub(r'\s', '-', slug)
        count = seen[slug]
        seen[slug] += 1
        ids.add(f'{slug}-{count}' if count else slug)
    return ids


def checked_files(paths):
    if paths:
        return sorted({Path(path).resolve() for path in paths})
    result = subprocess.run(
        ['git', '-C', str(ROOT), 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.md'],
        check=True, stdout=subprocess.PIPE,
    )
    return sorted({ROOT / name.decode() for name in result.stdout.split(b'\0') if name and (ROOT / name.decode()).is_file()})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('files', nargs='*', help='Optional Markdown files; defaults to all tracked/unignored Markdown.')
    args = parser.parse_args()
    errors = []
    anchors = {}
    links_checked = 0
    files = checked_files(args.files)
    for path in files:
        if not path.is_file():
            errors.append(f'{path}: file is missing')
            continue
        label = str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path)
        text, unclosed = markdown_text(path.read_text(encoding='utf-8'))
        if unclosed:
            errors.append(f'{label}:{unclosed}: unclosed code fence')
        references = {match[1].casefold(): match[2] for match in REFERENCE.finditer(text)}
        links = [(match.start(), match[1]) for match in LINK.finditer(text)]
        links.extend((match.start(), match[2]) for match in REFERENCE.finditer(text))
        for match in REFERENCE_USE.finditer(text):
            reference = (match[2] or match[1]).casefold()
            if reference not in references:
                line = text.count('\n', 0, match.start()) + 1
                errors.append(f'{label}:{line}: undefined link reference [{reference}]')
        for offset, raw_target in links:
            target = raw_target.strip('<>')
            parsed = urlsplit(target)
            if parsed.scheme or parsed.netloc:
                continue
            line = text.count('\n', 0, offset) + 1
            relative = unquote(parsed.path)
            destination = (ROOT / relative.lstrip('/') if relative.startswith('/') else path.parent / relative).resolve() if relative else path.resolve()
            links_checked += 1
            if not destination.exists():
                errors.append(f'{label}:{line}: missing local target {target}')
                continue
            if parsed.fragment and destination.suffix.lower() == '.md':
                if destination not in anchors:
                    anchors[destination] = heading_ids(destination)
                fragment = unquote(parsed.fragment)
                if fragment not in anchors[destination]:
                    errors.append(f'{label}:{line}: missing Markdown heading #{fragment} in {relative or path.name}')
    for error in errors:
        print(error, file=sys.stderr)
    if errors:
        print(f'Documentation check failed: {len(errors)} error(s).', file=sys.stderr)
        return 1
    print(f'Checked {len(files)} Markdown files and {links_checked} local links/anchors. External URLs were not fetched.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
