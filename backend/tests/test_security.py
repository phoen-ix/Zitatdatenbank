"""Passwords, tokens and the limiter: no database."""

import threading

import security
from security import DUMMY_HASH, Limiter, check_password, hash_password, make_token, read_token


def test_a_password_checks_against_its_own_hash_only():
    stored = hash_password('correct horse')
    assert stored.startswith('scrypt$32768$8$1$') and 'correct horse' not in stored
    assert check_password('correct horse', stored)
    assert not check_password('correct horsf', stored)
    assert not check_password('', stored)
    assert hash_password('correct horse') != stored  # a new salt each time
    assert not check_password('anything', DUMMY_HASH)


def test_a_broken_stored_hash_is_a_wrong_password_not_an_error():
    for stored in ('', 'plaintext', 'scrypt$1$2', 'scrypt$32768$8$1$not-base64$%%%'):
        assert not check_password('x', stored)


def test_a_token_carries_the_user_and_session_version(monkeypatch):
    token, expires = make_token(7, 3)
    assert read_token(token) == (7, 3)
    assert expires > security.time.time() + 7 * 3600

    payload, signature = token.rsplit('.', 1)
    assert read_token(f'8.3.{expires}.{signature}') is None  # another user: the signature no longer fits
    assert read_token(f'{payload}.{"0" * 64}') is None
    for junk in ('', 'x', '...', 'a.b.c.d', payload):
        assert read_token(junk) is None

    monkeypatch.setattr(security.settings, 'SECRET_KEY', 'another-key')
    assert read_token(token) is None  # signed by someone else


def test_a_token_ends_with_its_expiry(monkeypatch):
    token, expires = make_token(1, 0)
    monkeypatch.setattr(security.time, 'time', lambda: expires + 1)
    assert read_token(token) is None


def test_the_limiter_allows_the_limit_per_window_and_per_key(monkeypatch):
    now = [1_000_000.0]  # the start of a minute
    monkeypatch.setattr(security.time, 'time', lambda: now[0])
    limiter = Limiter()
    assert [limiter.hit('a', 3)[0] for _ in range(5)] == [True, True, True, False, False]
    assert limiter.hit('a', 3) == (False, 0, 20)  # 1_000_000 is 40 s into its minute
    assert limiter.hit('b', 3) == (True, 2, 20)  # another visitor has their own count

    now[0] += 20  # the next minute
    assert limiter.hit('a', 3) == (True, 2, 60)


def test_the_limiter_can_look_without_counting(monkeypatch):
    limiter = Limiter()
    assert limiter.hit('login', 2, count=False) == (True, 2, limiter.hit('login', 2, count=False)[2])
    limiter.hit('login', 2)
    limiter.hit('login', 2)
    assert limiter.hit('login', 2, count=False)[:2] == (False, 0)
    limiter.reset()
    assert limiter.hit('login', 2, count=False)[:2] == (True, 2)


def test_the_limiter_counts_exactly_under_threads():
    limiter = Limiter()
    allowed = []

    def work():
        for _ in range(200):
            allowed.append(limiter.hit('shared', 500)[0])

    threads = [threading.Thread(target=work) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert allowed.count(True) == 500 and allowed.count(False) == 1100
