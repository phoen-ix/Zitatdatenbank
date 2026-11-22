"""Lists and counts kept by hand in one place that copy what another place defines: each test reads both
sides, so a 15th theme, a new page route or a changed fixture fails here instead of going untested."""

from __future__ import annotations

import csv
import re
from pathlib import Path

from werkzeug.exceptions import NotFound

from config import COLOR_KEYS, EFFECT_KEYS, THEMES

ROOT = Path(__file__).resolve().parent.parent
TOUR = (ROOT / 'e2e/docs/tour.spec.ts').read_text()
ANIMATED = [k for k, t in THEMES.items() if t['body_class']]
STATIC = [k for k, t in THEMES.items() if not t['body_class']]

# GET routes the sweep does not visit, and where each is covered instead.
NOT_SWEPT = {
    'main.api_random': 'api.spec.ts',
    'main.api_quotes': 'api.spec.ts',
    'main.api_quote_detail': 'api.spec.ts',
    'main.health': 'api.spec.ts',
    'main.set_lang': 'public.spec.ts (language switch), sweep (en)',
    'admin.backup_download': 'global.spec.ts (backup)',
    'auth.logout': 'POST only; sweep checks GET is a 405',
    'static': 'every page (support.ts fails a test on a failed subresource)',
}


def test_the_docs_tour_photographs_every_theme_and_knows_the_animated_ones():
    tour_themes = re.findall(r"'(\w+)'", re.search(r'const THEMES = \[(.*?)\]', TOUR, re.S).group(1))
    assert tour_themes == STATIC + ANIMATED  # its `indexOf(key) >= 5` means "animated"
    assert re.search(r'THEMES\.indexOf\(key\) >= (\d+)', TOUR).group(1) == str(len(STATIC))
    assert all(THEMES[k]['body_class'] == f'theme-{k}' for k in ANIMATED)


def test_base_html_has_a_cursor_for_every_animated_theme_and_particles_where_they_have_some():
    base = (ROOT / 'app/templates/base.html').read_text()
    cursors = re.search(r'var cursors = \{(.*?)\};', base, re.S).group(1)
    assert sorted(re.findall(r"'(theme-\w+)':", cursors)) == sorted(THEMES[k]['body_class'] for k in ANIMATED)
    particles = re.findall(r"theme\.get\('body_class'\) == '(theme-\w+)'", base)
    assert sorted(particles) == sorted(t['body_class'] for t in THEMES.values() if int(t['particle_count']))


def test_the_docs_seed_was_picked_for_todays_fixtures():
    rows = 0
    for path in sorted((ROOT / 'e2e/docs/fixtures').glob('*.csv')):
        with path.open(newline='') as f:
            rows += sum(1 for _ in csv.DictReader(f))
    seed_doc = (ROOT / 'e2e/docs/gunicorn_seed.py').read_text()
    assert f'With {rows} fixture quotes' in seed_doc, 're-pick the seed (gunicorn_seed.py) and update its docstring'


def test_the_sweep_visits_every_page_route(app):
    sweep = (ROOT / 'e2e/tests/sweep.spec.ts').read_text()
    urls = re.findall(r"^\s*\['(/[^']*)'", sweep, re.M)
    adapter = app.url_map.bind('localhost')
    visited = set()
    for url in urls:
        try:
            visited.add(adapter.match(url.split('?')[0].replace('{id}', '1'), method='GET')[0])
        except NotFound:
            assert url == '/no-such-page', url
    pages = {r.endpoint for r in app.url_map.iter_rules() if 'GET' in r.methods or r.endpoint == 'auth.logout'}
    assert visited == pages - set(NOT_SWEPT)
    assert set(NOT_SWEPT) <= pages


def test_the_counts_in_the_docs_are_true(app):
    coverage = (ROOT / 'e2e/COVERAGE.md').read_text()
    assert f'({len(list(app.url_map.iter_rules()))} rules)' in coverage
    cells = {'route': [], 'feature': []}
    for section in coverage.split('\n## ')[1:]:
        kind = 'route' if section.startswith('Routes × roles') else 'feature'
        for line in section.splitlines():
            if line.startswith('| ') and not line.startswith('| Route |') and not line.startswith('| Feature |'):
                row = [c.strip() for c in line.strip('|').split('|')]
                # one item per mark: a row may cover part of a feature here (✅) and the rest elsewhere (❌)
                cells[kind] += re.findall('[✅❌]', ' '.join(row[2:4] if kind == 'route' else row[1:]))
    marks = cells['route'] + cells['feature']
    summary = (
        f'**{len(marks)} items ({len(cells["route"])} route × role cells, {len(cells["feature"])} features, forms, '
        f'actions and error states): {marks.count("✅")} ✅, {marks.count("❌")} ❌'
    )
    assert summary in coverage

    readme = (ROOT / 'README.md').read_text()
    n, colours, effects = len(THEMES), len(COLOR_KEYS), len(EFFECT_KEYS)
    assert f'{n} Themes, dazu' in readme and f'alle {colours} Farben und {effects} Effektwerte' in readme
    assert f'{n} themes, plus' in readme and f'All {colours} colors and {effects} effect values' in readme
    claude = (ROOT / 'CLAUDE.md').read_text()
    assert f'THEMES ({len(STATIC)} static + {len(ANIMATED)} animated), COLOR_KEYS ({colours})' in claude
