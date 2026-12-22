#!/usr/bin/env python3
"""
SG AI Oasis — refresh public community avatar/logo URLs in data/sources.json.

Sources checked (strictly public official APIs/pages, never LinkedIn):
  - luma-calendar : Luma public calendar API (`avatar_url`, skipping generic defaults)
  - other kinds   : Official page `<link rel="apple-touch-icon|icon">` and `og:image`

Entries with `"avatarLocked": true` are preserved untouched.
Each candidate URL is verified to respond HTTP 200 with an `image/*` Content-Type.

Usage: python3 scripts/sync_source_avatars.py [--dry-run]
"""

from __future__ import annotations

import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES_PATH = ROOT / 'data' / 'sources.json'

UA = {
    'User-Agent': (
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
        'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
    ),
    'Accept': 'application/json, text/html;q=0.9, image/*;q=0.8, */*;q=0.7',
}


def http_get(url: str, timeout: int = 15) -> tuple[bytes, str]:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read(), resp.headers.get('Content-Type', '')


def verify_image(url: str) -> bool:
    if not url.startswith('https://'):
        return False
    try:
        req = urllib.request.Request(url, headers=UA, method='HEAD')
        with urllib.request.urlopen(req, timeout=12) as resp:
            ctype = (resp.headers.get('Content-Type') or '').lower()
            if resp.status == 200 and ctype.startswith('image/'):
                return True
    except Exception:
        pass
    try:
        data, ctype = http_get(url, timeout=12)
        return bool(data) and ctype.lower().startswith('image/')
    except Exception:
        return False


def discover_luma_avatar(api_id: str) -> str | None:
    try:
        raw, _ = http_get(f'https://api.lu.ma/calendar/get?api_id={api_id}')
        data = json.loads(raw)
        cal = data.get('calendar') or data
        avatar = (cal.get('avatar_url') or '').strip()
        if not avatar or 'cdn.lu.ma/avatars-default/' in avatar:
            return None
        return avatar
    except Exception as exc:
        print(f'  [warn] luma calendar fetch failed ({api_id}): {exc}')
        return None


def discover_html_icon(page_url: str) -> str | None:
    try:
        raw, _ = http_get(page_url)
        html = raw.decode('utf-8', 'ignore')
    except Exception as exc:
        print(f'  [warn] html fetch failed ({page_url}): {exc}')
        return None

    candidates: list[str] = []
    # Prefer apple-touch-icon first, then icon, then og:image
    for pattern in (
        r'<link[^>]+rel=["\'][^"\']*apple-touch-icon[^"\']*["\'][^>]+href=["\']([^"\']+)',
        r'<link[^>]+href=["\']([^"\']+)["\'][^>]+rel=["\'][^"\']*apple-touch-icon[^"\']*["\']',
        r'<link[^>]+rel=["\'][^"\']*icon[^"\']*["\'][^>]+href=["\']([^"\']+)',
        r'<link[^>]+href=["\']([^"\']+)["\'][^>]+rel=["\'][^"\']*icon[^"\']*["\']',
        r'<meta[^>]+(?:property|name)=["\']og:image["\'][^>]+content=["\']([^"\']+)',
    ):
        for match in re.findall(pattern, html, re.I):
            full = urllib.parse.urljoin(page_url, match.strip())
            if full.startswith('https://') and full not in candidates:
                candidates.append(full)

    for url in candidates:
        if verify_image(url):
            return url
    return None


def main() -> int:
    dry_run = '--dry-run' in sys.argv[1:]
    sources = json.loads(SOURCES_PATH.read_text(encoding='utf-8'))
    changed = 0

    for src in sources:
        sid = src.get('id', 'unknown')
        if src.get('avatarLocked'):
            print(f'[skip-locked] {sid}: {src.get("avatarUrl", "")}')
            continue

        candidate: str | None = None
        if src.get('kind') == 'luma-calendar' and src.get('apiId'):
            candidate = discover_luma_avatar(src['apiId'])
            if candidate and not verify_image(candidate):
                print(f'  [warn] invalid image for {sid}: {candidate}')
                candidate = None
        elif src.get('url'):
            candidate = discover_html_icon(src['url'])

        if candidate and candidate != src.get('avatarUrl'):
            print(f'[update] {sid}: {src.get("avatarUrl")} -> {candidate}')
            src['avatarUrl'] = candidate
            src.setdefault('avatarFit', 'cover')
            changed += 1
        elif candidate:
            print(f'[ok] {sid}: unchanged')
        else:
            print(f'[keep] {sid}: no better avatar found')

    if changed and not dry_run:
        SOURCES_PATH.write_text(
            json.dumps(sources, ensure_ascii=False, indent=2) + '\n',
            encoding='utf-8',
        )
        print(f'Updated {changed} source avatar(s) in {SOURCES_PATH}.')
    elif changed:
        print(f'[dry-run] Would update {changed} source avatar(s).')
    else:
        print('No avatar changes needed.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
