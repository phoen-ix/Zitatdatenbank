"""A test step a person would not take is a product finding, never a test fix.

The e2e suite ran every sign-in and search through `unlimited()`, a retry wrapper that repeated ANY failing
action for up to 90 s, because /login page views counted against the sign-in limit (audit 2026-11-22): a
sign-in that failed once still passed. That limit is fixed (owner decision X4) and the wrapper is gone.

So this reads EVERY Playwright file and EVERY pytest file, not a list of today's, for the shapes such
workarounds take. A use that stays is in an allowlist with its count and its reason; one that goes away
must leave the list too. Here, in pytest, because CI and fleet run it on every change; e2e/ has no runner
of its own outside a stack.

The use cases (e2e/tests/usecases, COVERAGE.c.md) follow a hand-over from one person's browser to the next.
The older specs put their quotes in through the form's POST and read the admin's work from a stored
session, so what one person made was rarely what the next one saw: a use-case spec reaches the server only
through a browser, and imports only its own lib.
"""

from __future__ import annotations

import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
E2E_FILES = sorted(p for p in (ROOT / "e2e").rglob("*.ts") if "node_modules" not in p.parts)
UNIT_FILES = sorted([*(ROOT / "tests").rglob("*.py"), *(ROOT / "backend" / "tests").rglob("*.py")])

_ACTION = re.compile(
    r"\.(?:click|dblclick|press|fill|type|check|uncheck|selectOption|setInputFiles|pressSequentially|tap|hover"
    r"|goto|reload)\(|\bkeyboard\.|\bmouse\.|\brequest\.(?:get|post|put|patch|delete|fetch)\("
)
# What a page script may only read: a click, a request or a value set from inside the page is not the user's.
_SETS_STATE = re.compile(
    r"\.click\(|\bfetch\(|\.submit\(|\.dispatchEvent\(|\.(?:value|checked|innerHTML|textContent|innerText)\s*=(?!=)"
    r"|document\.cookie|\b(?:local|session)Storage\b|\bMath\.random\s*="
)
_LEAVE = r"await [\w.]+\.(?:reload|goto|close)\("
E2E_RULES: dict[str, re.Pattern[str]] = {
    # Waiting for time to pass, or for the network or the page to go quiet, instead of for what a person sees.
    "wait": re.compile(
        r"\bwaitForTimeout\(|\bsetTimeout\(|\bsleep\(|\bnetworkidle\b|\bwaitForLoadState\(|\bwaitForFunction\("
        r"|\bnoWaitAfter\b"
    ),
    "force": re.compile(r"\bforce:\s*true"),
    "dispatch": re.compile(r"\.dispatchEvent\("),
    "focus-blur": re.compile(r"\.(?:focus|blur)\(\)|new FocusEvent\("),
    # A click, and the next statement leaves the page: the reload cancels what the click started.
    "click-then-leave": re.compile(r"\.click\([^)]*\);?\n\s*" + _LEAVE),
    # A click, an absence that is true on the old page already, and away: nothing was waited for.
    "click-absent-leave": re.compile(
        r"\.click\([^)]*\);?\n\s*await expect\([^\n]*(?:toHaveCount\(0\)|toBeHidden\(|\.not\.)[^\n]*\n\s*" + _LEAVE
    ),
}
UNIT_RULES: dict[str, re.Pattern[str]] = {
    "sleep": re.compile(r"\btime\.sleep\(|\bsleep\("),
    "rerun": re.compile(r"pytest\.mark\.flaky|\breruns\s*=|--reruns"),
}

USECASE_SPECS = sorted((ROOT / "e2e").glob("tests/usecases/*.spec.ts"))
USECASE_RULES: dict[str, re.Pattern[str]] = {
    # The suite's helpers that post, call the API or run in the containers (support.ts, docs/seed.ts).
    "api-call": re.compile(
        r"(?<![.\w])(?:fetch|addQuotes|apiGet|apiQuotes|seedQuotes|createAdmin|newAdmin|backdateBackups"
        r"|execFileSync|execSync|spawnSync)\("
    ),
    "request-context": re.compile(r"\.request\b|\brequest\.\w+\("),
    # A session that was not signed in through the form.
    "stored-session": re.compile(r"\baddCookies\(|\bstorageState\b|\bADMIN_STATE\b|\badminPage\b"),
    "other-import": re.compile(r"\bimport\(|\brequire\("),
}
# A use case is written against its own helpers and nothing else.
USECASE_IMPORTS = {"./lib", "@playwright/test"}
_IMPORT_FROM = re.compile(r'^import\b[^;]*?\bfrom\s+[\'"]([^\'"]+)[\'"]', re.M)

# (file relative to the repo, rule) -> (count, why it is not a workaround).
E2E_ALLOWED: dict[tuple[str, str], tuple[int, str]] = {
    ("e2e/tests/support.ts", "retry-action"): (
        2,
        "apiGet and searchAnswered: a client, and a visitor, waiting out a 429 (limits per address and minute, and "
        'every browser of a run shares one address); the visitor reloads the page that says "later", as told',
    ),
    ("e2e/tests/global.spec.ts", "retry-action"): (
        1,
        "waits for /health after the test restarted the stopped database; reads, changes nothing",
    ),
    ("e2e/tests/public.spec.ts", "retry-action"): (
        1,
        "draws the home page's random quote until one has an author and a tag, as a reload does",
    ),
    ("e2e/tests/limits.spec.ts", "retry-action"): (
        1,
        "runs into the search limit on purpose; how many searches the run made before is unknown",
    ),
    ("e2e/tests/limits.spec.ts", "retry-loop"): (
        2,
        "runs into the sign-in and the API limit on purpose; the limits count by the clock minute, and how many "
        "calls the run made before, or whether a new minute begins on the way, is unknown",
    ),
    ("e2e/tests/usecases/site.global.spec.ts", "retry-action"): (
        1,
        "U16: the site hears of a command-line import within a second; the visitor's reload inside that second "
        "may still show the old totals, so the visitor reloads until then (5 s at most)",
    ),
    ("e2e/docs/tour.spec.ts", "page-script-acts"): (
        1,
        "seeds Math.random so the particle themes photograph the same way every time (screenshots, no assertion)",
    ),
}
UNIT_ALLOWED: dict[tuple[str, str], tuple[int, str]] = {}


def _balanced(src: str, i: int) -> str:
    """The text between the bracket at src[i] and its partner."""
    pairs = {"(": ")", "{": "}"}
    depth, opener = 0, src[i]
    for j in range(i, len(src)):
        if src[j] == opener:
            depth += 1
        elif src[j] == pairs[opener]:
            depth -= 1
            if depth == 0:
                return src[i + 1 : j]
    return src[i + 1 :]


def _retries(src: str) -> int:
    """toPass / expect.poll blocks that act."""
    n = 0
    for m in re.finditer(r"\bexpect(\.poll)?\(\s*async\b", src):
        start = src.index("(", m.start())
        body = _balanced(src, start)
        after = src[start + len(body) + 2 :]
        if (m.group(1) or re.match(r"\s*\.toPass\(", after)) and _ACTION.search(body):
            n += 1
    return n


def _retry_loops(src: str) -> int:
    """while loops, and for loops that stop on what they see (`&&`, `||`, `break`), whose body acts."""
    n = 0
    for m in re.finditer(r"\b(while|for)\s*\(", src):
        head = _balanced(src, m.end() - 1)
        rest = src[m.end() + len(head) + 1 :].lstrip()
        body = _balanced(rest, 0) if rest.startswith("{") else rest.split("\n", 1)[0]
        stops_on_state = m.group(1) == "while" or (
            head.count(";") == 2 and (re.search(r"&&|\|\|", head) or re.search(r"\bbreak\b", body))
        )
        n += bool(stops_on_state and _ACTION.search(body))
    return n


def _page_scripts(src: str) -> int:
    n = 0
    for m in re.finditer(r"\.(?:evaluate|evaluateAll|evaluateHandle|\$eval|\$\$eval|addInitScript)\(", src):
        n += bool(_SETS_STATE.search(_balanced(src, m.end() - 1)))
    return n


def _e2e_findings(src: str) -> dict[str, int]:
    found = {name: len(rule.findall(src)) for name, rule in E2E_RULES.items()}
    found |= {"retry-action": _retries(src), "retry-loop": _retry_loops(src), "page-script-acts": _page_scripts(src)}
    return {k: v for k, v in found.items() if v}


def _unit_findings(src: str) -> dict[str, int]:
    found = {name: len(rule.findall(src)) for name, rule in UNIT_RULES.items()}
    return {k: v for k, v in found.items() if v}


def _usecase_findings(src: str) -> dict[str, int]:
    found = {name: len(rule.findall(src)) for name, rule in USECASE_RULES.items()}
    return {k: v for k, v in found.items() if v}


def _scan(files, findings) -> dict[tuple[str, str], int]:
    out: dict[tuple[str, str], int] = {}
    for p in files:
        if p.name == pathlib.Path(__file__).name:
            continue  # its self-test quotes the shapes on purpose
        for rule, n in findings(p.read_text()).items():
            out[(str(p.relative_to(ROOT)), rule)] = n
    return out


def test_no_playwright_step_a_person_would_not_take():
    assert len(E2E_FILES) >= 14, f"scanned only {len(E2E_FILES)} files - is the glob still right?"
    assert _scan(E2E_FILES, _e2e_findings) == {k: n for k, (n, _why) in E2E_ALLOWED.items()}


def test_no_unit_test_sleeps_or_reruns():
    assert len(UNIT_FILES) >= 9, f"scanned only {len(UNIT_FILES)} files - is the glob still right?"
    assert _scan(UNIT_FILES, _unit_findings) == {k: n for k, (n, _why) in UNIT_ALLOWED.items()}


def test_a_use_case_reaches_the_server_only_through_a_browser():
    assert len(USECASE_SPECS) >= 2, f"found only {len(USECASE_SPECS)} use-case specs - is the glob still right?"
    assert _scan(USECASE_SPECS, _usecase_findings) == {}
    for p in USECASE_SPECS:
        imported = set(_IMPORT_FROM.findall(p.read_text()))
        assert imported and imported <= USECASE_IMPORTS, (p.name, imported)


def test_every_allowlisted_use_has_a_reason():
    for key, (n, why) in (E2E_ALLOWED | UNIT_ALLOWED).items():
        assert n > 0 and len(why) > 20, key


def test_the_scan_catches_what_it_is_for():
    # The shapes phase 1 found in this suite, verbatim.
    unlimited = """
  await expect(async () => {
    await action()
    await notLimited(page)
  }).toPass({ intervals: [5_000], timeout: 90_000 })
"""
    assert _e2e_findings(unlimited) == {}  # what `action` does is out of sight: its callers are scanned
    # Waiting for the page or the network to settle (a hydrated page tempts to): not what a person waits for.
    for settle in (
        "await page.waitForLoadState('networkidle')",
        "await page.goto('/', { waitUntil: 'networkidle' })",
        "await page.waitForFunction(() => window.hydrated)",
        "await page.getByRole('button').click({ noWaitAfter: true })",
    ):
        assert _e2e_findings(settle).get("wait"), settle
    login_retry = """
  await expect(async () => {
    if (!page.url().endsWith('/login')) await page.goto('/login')
    await page.getByLabel('Benutzername').fill('admin')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(toast(page)).toContainText(RATE_LIMITED, { timeout: 100 })
  }).toPass({ intervals: [100], timeout: 60_000 })
"""
    assert _e2e_findings(login_retry) == {"retry-action": 1}
    api_loop = "  for (let i = 0; i < 31 && res.status() === 200; i++) res = await request.get('/api/random')\n"
    assert _e2e_findings(api_loop) == {"retry-loop": 1}
    assert _e2e_findings("  while (!done) {\n    await page.reload()\n  }\n") == {"retry-loop": 1}
    assert _e2e_findings('await expect.poll(async () => (await request.get("/health")).status()).toBe(200)') == {
        "retry-action": 1
    }
    forged = """
  const status = await page.evaluate(async (id) => {
    const res = await fetch(`/admin/quotes/${id}/delete`, { method: 'POST', body: new URLSearchParams() })
    return res.type
  }, id)
"""
    assert _e2e_findings(forged) == {"page-script-acts": 1}
    token = "await field.evaluate((el: HTMLInputElement) => (el.value = 'expired'))"
    assert _e2e_findings(token) == {"page-script-acts": 1}
    assert _e2e_findings("await ctx.addInitScript(() => {\n  Math.random = () => 0.5\n})") == {"page-script-acts": 1}
    dismissed = """
    await backup.getByRole('button', { name: 'Backup wiederherstellen' }).click()
    await expect(page.locator('#toastContainer .toast')).toHaveCount(0)
    await page.goto(`/quote/${id}`)
"""
    assert _e2e_findings(dismissed) == {"click-absent-leave": 1}
    assert _e2e_findings(dismissed.replace(")\n", ");\n")) == {"click-absent-leave": 1}
    assert _e2e_findings("  await save.click()\n  await page.reload()\n") == {"click-then-leave": 1}
    assert _e2e_findings("  await save.click();\n  await page.reload();\n") == {"click-then-leave": 1}
    assert _e2e_findings("await page.waitForTimeout(300)\nawait row.click({ force: true })") == {
        "wait": 1,
        "force": 1,
    }
    assert _e2e_findings("await box.blur()\nawait el.dispatchEvent('click')") == {"focus-blur": 1, "dispatch": 1}
    assert _unit_findings("time.sleep(1)\n@pytest.mark.flaky\n") == {"sleep": 1, "rerun": 1}

    # What is fine: a counted loop, polling that only reads, a page script that reads, waiting in between.
    fine = """
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(page.getByLabel('Passwort')).toHaveValue('')
  }
  for (const n of [1, 2]) await page.getByRole('link', { name: 'Neues Zitat' }).click()
  await expect(async () => {
    expect(await page.locator('.row').count()).toBe(3)
  }).toPass()
  const ids = await page.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(toast(page)).toContainText('Gespeichert.')
  await page.goto('/')
"""
    assert _e2e_findings(fine) == {}
    assert _unit_findings("def test_restore_reruns_tag_migration(): pass") == {}


def test_the_use_case_scan_catches_what_it_is_for():
    # How the older specs set a hand-over up and read it back, verbatim.
    assert _usecase_findings("const [id] = await addQuotes(adminPage, [{ text: `Guarded ${w}` }])") == {
        "api-call": 1,
        "stored-session": 1,
    }
    assert _usecase_findings("test('a guest cannot change anything', async ({ page, adminPage }) => {") == {
        "stored-session": 1
    }
    assert _usecase_findings("test.use({ storageState: ADMIN_STATE })") == {"stored-session": 2}
    copied = "const copied = await browser.newContext({ baseURL, storageState: await page.context().storageState() })"
    assert _usecase_findings(copied) == {"stored-session": 2}
    assert _usecase_findings("const res = await page.request.get('/admin/', { maxRedirects: 0 })") == {
        "request-context": 1
    }
    assert _usecase_findings("const health = await request.get('/health')") == {"request-context": 1}
    assert _usecase_findings("const res = await apiGet(request, `/api/quotes/${id}`)") == {"api-call": 1}
    assert _usecase_findings("createAdmin(user, password)") == {"api-call": 1}
    assert _usecase_findings("execFileSync('docker', ['exec', '-u', 'root', web, 'chmod', '555', '/backups'])") == {
        "api-call": 1
    }
    forged = "const res = await fetch(`/admin/quotes/${id}/delete`, { method: 'POST', body: new URLSearchParams() })"
    assert _usecase_findings(forged) == {"api-call": 1}
    assert _usecase_findings("const head = (await import('node:fs')).readFileSync(await dl.path())") == {
        "other-import": 1
    }
    imports = "import { addQuotes, ADMIN_STATE } from '../support'\nimport type { Page } from '@playwright/test'\n"
    assert _IMPORT_FROM.findall(imports) == ["../support", "@playwright/test"]

    # ... and what a use case is made of.
    browser_only = """
  const [id] = await given.quotes(browser, [{ text: `Before ${w}` }])
  const admin = await browserOf(THE_ADMIN)
  expect(await asApiClient(`/api/quotes/${id}`)).toEqual({ status: 404 })
  operator.putBackup(await dl.path(), dl.suggestedFilename())
"""
    assert _usecase_findings(browser_only) == {}
    two_imports = "import type { Page } from '@playwright/test'\n\nimport {\n  THE_ADMIN,\n  given,\n} from './lib'\n"
    assert _IMPORT_FROM.findall(two_imports) == ["@playwright/test", "./lib"]
