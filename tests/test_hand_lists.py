"""Lists and counts kept by hand in one place that copy what another place defines: each test reads both
sides, so a 15th theme, a new page or a changed fixture fails here instead of going untested.

No database and no app is needed: these read the files."""

from __future__ import annotations

import csv
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web/src"
TOUR = (ROOT / "e2e/docs/tour.spec.ts").read_text()
THEMES_TS = (WEB / "lib/themes.ts").read_text()

# Pages the sweep does not visit, and where each is covered instead.
NOT_SWEPT: dict[str, str] = {}


def _themes() -> dict[str, bool]:
    """The theme registry (web/src/lib/themes.ts): name -> animated, in its order."""
    registry = THEMES_TS[THEMES_TS.index("export const THEMES") :]
    found = re.findall(
        r"^  (\w+): \{\n    label: [^\n]*\n    colors: \{[^}]*\},\n    animated: (true|false)", registry, re.M
    )
    return {name: animated == "true" for name, animated in found}


def _keys(name: str) -> list[str]:
    return re.findall(r"'(\w+)'", re.search(rf"export const {name} = \[(.*?)\] as const", THEMES_TS, re.S).group(1))


def _pages() -> dict[str, re.Pattern[str]]:
    """Every page of the site (a +page.svelte under web/src/routes): its route -> what addresses it answers."""
    pages = {}
    for file in (WEB / "routes").rglob("+page.svelte"):
        parts = [part for part in file.parent.relative_to(WEB / "routes").parts if not part.startswith("(")]
        route = "/" + "/".join(parts)
        pattern = re.sub(r"\\\[\\\.\\\.\\\.\w+\\\]", ".*", re.sub(r"\\\[\w+\\\]", "[^/]+", re.escape(route)))
        pages[route] = re.compile(f"^{pattern}$")
    return pages


def test_the_registry_is_read_right():
    themes = _themes()
    assert len(themes) == 14 and list(themes)[:5] == ["klassisch", "modern", "dunkel", "wald", "ozean"], themes
    assert len(_keys("COLOR_KEYS")) == 11 and _keys("EFFECT_KEYS") == ["typing_speed", "particle_count"]
    assert {"/", "/browse", "/quote/[id]", "/authors/[ref]", "/login"} <= _pages().keys()


def test_the_docs_tour_photographs_every_theme_and_knows_the_animated_ones():
    themes = _themes()
    tour_themes = re.findall(r"'(\w+)'", re.search(r"const THEMES = \[(.*?)\]", TOUR, re.S).group(1))
    assert tour_themes == list(themes)  # the static ones first: its `indexOf(key) >= 5` means "animated"
    static = [name for name, animated in themes.items() if not animated]
    assert list(themes)[: len(static)] == static
    assert re.search(r"THEMES\.indexOf\(key\) >= (\d+)", TOUR).group(1) == str(len(static))


def test_the_accessibility_scan_looks_at_every_theme():
    scan = (ROOT / "e2e/tests/themes.global.spec.ts").read_text()
    themes = _themes()
    assert re.findall(r"'(\w+)'", re.search(r"const THEMES = \[(.*?)\]", scan, re.S).group(1)) == list(themes)
    static = sum(1 for animated in themes.values() if not animated)
    assert re.search(r"THEMES\.indexOf\(theme\) >= (\d+)", scan).group(1) == str(static)


def test_the_docs_seed_was_picked_for_todays_fixtures():
    rows = 0
    for path in sorted((ROOT / "e2e/docs/fixtures").glob("*.csv")):
        with path.open(newline="") as f:
            rows += sum(1 for _ in csv.DictReader(f))
    seed_doc = (ROOT / "e2e/docs/uvicorn_seed.py").read_text()
    assert f"With {rows} fixture quotes" in seed_doc, "re-pick the seed (uvicorn_seed.py) and update its docstring"


def test_the_sweep_visits_every_page():
    sweep = (ROOT / "e2e/tests/sweep.spec.ts").read_text()
    urls = [url.split("?")[0] for url in re.findall(r"^\s*\['(/[^']*)'", sweep, re.M)]
    urls += re.findall(r"visit\(page, '(/[^']*)'", sweep)  # the login page, visited on its own
    pages = _pages()
    visited = {route for route, answers in pages.items() for url in urls if answers.match(re.sub(r"\{\w+\}", "1", url))}
    assert visited == pages.keys() - NOT_SWEPT.keys()
    assert NOT_SWEPT.keys() <= pages.keys()
    nowhere = [
        url for url in urls if not any(answers.match(re.sub(r"\{\w+\}", "1", url)) for answers in pages.values())
    ]
    assert nowhere == ["/no-such-page"], nowhere  # every other address swept is a page that exists


def test_the_counts_in_the_docs_are_true():
    coverage = (ROOT / "e2e/COVERAGE.md").read_text()
    assert f"({len(_pages())} pages)" in coverage
    cells = {"route": [], "feature": []}
    for section in coverage.split("\n## ")[1:]:
        kind = "route" if section.startswith("Routes × roles") else "feature"
        for line in section.splitlines():
            if line.startswith("| ") and not re.match(r"\| (?:Route|Feature) +\|", line):
                row = [c.strip() for c in line.strip("|").split("|")]
                # one item per mark: a row may cover part of a feature here (✅) and the rest elsewhere (❌)
                cells[kind] += re.findall("[✅❌]", " ".join(row[2:4] if kind == "route" else row[1:]))
    marks = cells["route"] + cells["feature"]
    summary = (
        f"**{len(marks)} items ({len(cells['route'])} route × role cells, {len(cells['feature'])} features, forms, "
        f"actions and error states): {marks.count('✅')} ✅, {marks.count('❌')} ❌"
    )
    assert summary in coverage

    themes = _themes()
    static = [name for name, animated in themes.items() if not animated]
    n, colours, effects = len(themes), len(_keys("COLOR_KEYS")), len(_keys("EFFECT_KEYS"))
    readme = (ROOT / "README.md").read_text()
    assert f"{n} Themes, dazu" in readme and f"alle {colours} Farben und {effects} Effektwerte" in readme
    assert f"{n} themes, plus" in readme and f"All {colours} colors and {effects} effect values" in readme
    claude = (ROOT / "CLAUDE.md").read_text()
    assert f"THEMES ({len(static)} static + {n - len(static)} animated), COLOR_KEYS ({colours})" in claude


def test_every_test_the_coverage_cites_exists():
    """A row outlives its test easily (a rename, a port to a new UI): each cited title and test name is looked up.
    A cell cites `spec › [describe ›] title`, several joined by ", "; a title may be cut at its colon, and
    a note may follow in brackets or after a semicolon."""
    titles: dict[str, list[str]] = {}
    for path in (ROOT / "e2e/tests").rglob("*.ts"):
        # Prettier writes a title with an apostrophe in double quotes.
        found = re.findall(r"""\btest\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")""", path.read_text())
        spec = path.name.removesuffix(".ts").removesuffix(".spec")
        titles.setdefault(spec, []).extend((a or b).replace("\\'", "'") for a, b in found)

    def unknown(cited: str, specs: list[str]) -> str:
        """What is left of `cited` once every title at its front is taken off: '' when all of it is known."""
        known = {form for spec in specs for t in titles[spec] for form in (t, t.split(":")[0])}
        while cited:
            fits = [t for t in known if cited == t or cited.startswith((t + ", ", t + " (", t + "; "))]
            if not fits:
                return cited
            rest = cited[len(max(fits, key=len)) :]
            if not rest.startswith(", "):
                return ""  # the end, or a note
            cited = rest[2:]
        return ""

    missing = []
    coverage = (ROOT / "e2e/COVERAGE.md").read_text()
    # titles made per language, per theme, per kind of visitor: not looked up
    per_case = {"sweep", "themes.global", "guests.global"}
    spec_start = r"(?:✅ |, )(" + "|".join(re.escape(spec) for spec in titles.keys() | per_case) + r") › "
    for cell in re.findall(r"✅ [^|❌\n]+", coverage):
        parts = re.split(spec_start, cell)[1:]
        for spec, cited in zip(parts[::2], parts[1::2], strict=True):
            left = spec not in per_case and unknown(cited.split(" › ")[-1].strip(), [spec])
            if left:
                missing.append(f"{spec} › {left}")
    for cited in re.findall(r"`(?:[\w ]+ › )?(U\d+ [^`]+)`", (ROOT / "e2e/COVERAGE.c.md").read_text()):
        if unknown(cited, ["quotes", "site.global"]):
            missing.append(cited)
    for line in coverage.splitlines():
        file = None
        for cited_file, name in re.findall(r"`((?:backend/)?tests/\w+\.py)?::([\w:]+)`", line):
            file = cited_file or file
            if f"def {name.split('::')[-1]}(" not in (ROOT / file).read_text():
                missing.append(f"{file}::{name}")
    for file, title in re.findall(r"`(web/tests/[\w./]+\.test\.ts) › ([^`]+)`", coverage):  # a vitest describe or test
        if f"'{title}'" not in (ROOT / file).read_text():
            missing.append(f"{file} › {title}")
    assert not missing


def test_no_page_puts_raw_html_into_the_document():
    """Every text is escaped by the template; `{@html …}` would be the one way around it (eslint forbids it too)."""
    raw = [str(path.relative_to(ROOT)) for path in WEB.rglob("*.svelte") if "{@html" in path.read_text()]
    assert raw == []


def test_the_hand_over_table_counts_its_own_rows():
    """COVERAGE.c.md says how many hand-overs it follows: the rows of its tables and the U-tests there are."""
    table = (ROOT / "e2e/COVERAGE.c.md").read_text()
    listed, followed, last, elsewhere = map(
        int, re.search(r"\*\*Items:\*\* (\d+) hand-overs - (\d+) followed here \(U1-U(\d+)\), (\d+) by", table).groups()
    )
    rows = re.findall(r"^\| U(\d+) +\|", table, re.M)  # Prettier pads a cell to its column's width
    tests = re.findall(
        r"\btest\(['\"]U(\d+) ", "".join(p.read_text() for p in (ROOT / "e2e/tests/usecases").glob("*.spec.ts"))
    )
    assert sorted(map(int, rows)) == sorted(map(int, tests)) == list(range(1, followed + 1)) and last == followed
    assert elsewhere == len(re.findall(r"^\| .* \| `auth", table.split("## Followed elsewhere")[1], re.M))
    assert listed == followed + elsewhere


def test_git_ignores_no_source_file():
    """`.gitignore` leaves out `*.csv` (the raw data), and the site has a route whose folder is named
    `export.csv`: an ignored source file is missing from every clone and every image built from one, and no
    test run in the working copy would notice."""
    listed = subprocess.run(
        ["git", "ls-files", "--others", "--ignored", "--exclude-standard", "--"]
        + ["backend", "web/src", "web/tests", "web/static", "e2e/tests", "e2e/docs", "scripts", "tests", ".github"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    caches = ("__pycache__", ".pytest_cache", ".ruff_cache")  # tool caches, never source
    assert [path for path in listed if not any(cache in path for cache in caches)] == []
