#!/usr/bin/env python3
"""Release hardening for the generated step1tasks site.

Run from the repository root after copying a new generated release in:

    python3 .github/release-hardening/postbuild.py

It is idempotent: running it again replaces its own earlier output.

What it does to every generated HTML page (not the separate admin app):
  1. Inserts a tiny inline frame-buster right after <meta charset>.
     GitHub Pages cannot send X-Frame-Options or CSP frame-ancestors.
  2. Adds the enhancement layer: enhance/ui.css, enhance/guard.js and
     enhance/ui.js, with ?v=<content hash> cache busting.
  3. Rewrites the CSP <meta> so script-src lists the sha256 hash of every
     inline script on that page. Browsers that understand hashes then ignore
     'unsafe-inline', so injected <script> tags and inline event handlers no
     longer run. 'unsafe-inline' stays only as a fallback for CSP1 browsers.
  4. Applies optional per-route <head> hints from hints.json.
For admin-dashboard/index.html it only adds guard.js (its CSP is already strict).

Finally it re-hashes every file in release-integrity.json and adds the
enhance/ files, so the publish workflow's integrity check still passes.
"""
import base64
import hashlib
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = '/usmle-study-site'
MARK = 'data-step1-hardening=""'
HINTS_FILE = Path(__file__).with_name('hints.json')

FRAME_BUSTER = (
    "(function(){if(window.top===window.self)return;"
    "try{if(window.top.location.origin===location.origin)return}catch(e){}"
    "document.documentElement.style.setProperty('display','none','important');"
    "try{window.top.location.replace(location.href)}catch(e){}})();"
)

INLINE_SCRIPT = re.compile(r'<script(?P<attrs>(?:(?!\bsrc=)[^>])*)>(?P<body>.*?)</script>', re.S)
CSP_META = re.compile(r'<meta http-equiv="Content-Security-Policy" content="(?P<content>[^"]*)"\s*/?>')
OUR_TAGS = re.compile(
    r'<script[^>]*' + re.escape(MARK) + r'[^>]*>.*?</script>|<link[^>]*' + re.escape(MARK) + r'[^>]*/?>', re.S)
OUR_HINTS = re.compile(r'<link[^>]*data-step1-hint=""[^>]*/>')


def file_version(rel):
    data = (ROOT / rel).read_bytes()
    return hashlib.sha256(data).hexdigest()[:10]


def sha256_source(text):
    digest = hashlib.sha256(text.encode('utf-8')).digest()
    return "'sha256-" + base64.b64encode(digest).decode() + "'"


def executable(attrs):
    m = re.search(r'\btype=["\']?([^"\'\s>]+)', attrs)
    return not m or m.group(1).lower() in ('text/javascript', 'application/javascript', 'module')


def rewrite_csp(document, hashes):
    match = CSP_META.search(document)
    if not match:
        raise SystemExit('No CSP meta found; refusing to continue')
    policy = html.unescape(match.group('content'))
    directives = []
    for part in policy.split(';'):
        tokens = part.split()
        if not tokens:
            continue
        if tokens[0] == 'script-src':
            tokens = [t for t in tokens if not t.startswith("'sha256-")] + hashes
        directives.append(' '.join(tokens))
    if not any(d.startswith('script-src ') for d in directives):
        raise SystemExit('CSP has no script-src')
    new_policy = '; '.join(directives)
    escaped = html.escape(new_policy, quote=True)
    tag = '<meta http-equiv="Content-Security-Policy" content="' + escaped + '"/>'
    return document[:match.start()] + tag + document[match.end():]


def harden_page(rel, versions, hints):
    path = ROOT / rel
    document = path.read_text(encoding='utf-8')
    document = OUR_TAGS.sub('', document)
    document = OUR_HINTS.sub('', document)

    charset = '<meta charSet="utf-8"/>'
    if charset not in document:
        raise SystemExit(rel + ': no <meta charSet>')
    document = document.replace(charset, charset + '<script ' + MARK + '>' + FRAME_BUSTER + '</script>', 1)

    route = '/' + rel[:-len('index.html')] if rel.endswith('index.html') else '/' + rel
    head_hints = ''.join(
        h.replace('<link ', '<link data-step1-hint="" ', 1)
        for h in hints.get(route, []) + hints.get('*', [])
    )
    tail = (
        head_hints
        + f'<link rel="stylesheet" href="{BASE}/enhance/ui.css?v={versions["ui.css"]}" {MARK}/>'
        + f'<script src="{BASE}/enhance/guard.js?v={versions["guard.js"]}" defer {MARK}></script>'
        + f'<script src="{BASE}/enhance/ui.js?v={versions["ui.js"]}" defer {MARK}></script>'
    )
    if document.count('</head>') != 1:
        raise SystemExit(rel + ': expected exactly one </head>')
    document = document.replace('</head>', tail + '</head>', 1)

    hashes = []
    for m in INLINE_SCRIPT.finditer(document):
        if executable(m.group('attrs')) and m.group('body').strip():
            h = sha256_source(m.group('body'))
            if h not in hashes:
                hashes.append(h)
    document = rewrite_csp(document, hashes)
    path.write_text(document, encoding='utf-8')
    return len(hashes)


def harden_admin(versions):
    rel = 'admin-dashboard/index.html'
    path = ROOT / rel
    if not path.exists():
        return
    document = OUR_TAGS.sub('', path.read_text(encoding='utf-8'))
    tag = f'<script src="{BASE}/enhance/guard.js?v={versions["guard.js"]}" defer {MARK}></script>'
    if document.count('</head>') != 1:
        raise SystemExit(rel + ': expected exactly one </head>')
    path.write_text(document.replace('</head>', tag + '</head>', 1), encoding='utf-8')


def refresh_integrity(new_paths):
    """Re-hash every file already in the manifest, and add new_paths."""
    manifest_path = ROOT / 'release-integrity.json'
    manifest = json.loads(manifest_path.read_text())
    for rel in sorted(set(manifest['files']) | set(new_paths)):
        if not (ROOT / rel).is_file():
            raise SystemExit('Manifest lists a missing file: ' + rel)
        data = (ROOT / rel).read_bytes()
        manifest['files'][rel] = {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    manifest['files'] = dict(sorted(manifest['files'].items()))
    manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')


def main():
    versions = {name: file_version('enhance/' + name) for name in ('ui.css', 'ui.js', 'guard.js')}
    hints = json.loads(HINTS_FILE.read_text()) if HINTS_FILE.exists() else {}
    pages = sorted(
        str(p.relative_to(ROOT)) for p in ROOT.rglob('*.html')
        if p.name in ('index.html', '404.html')
        and not str(p.relative_to(ROOT)).startswith(('.', 'admin-dashboard/'))
        and '/.' not in str(p.relative_to(ROOT))
    )
    total = 0
    for rel in pages:
        total += harden_page(rel, versions, hints)
    harden_admin(versions)
    refresh_integrity(['enhance/' + n for n in versions])
    print(f'Hardened {len(pages)} pages ({total} inline-script hashes); release-integrity.json refreshed.')


if __name__ == '__main__':
    main()
