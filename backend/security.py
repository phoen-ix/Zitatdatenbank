"""Passwords, session tokens and the rate limiter: standard library only."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import threading
import time

from fastapi import Depends, HTTPException, Request, Response

import settings

_N, _R, _P = 2**15, 8, 1  # scrypt: 32 MiB per check
_hashing = threading.Semaphore(2)  # at most two checks at once: sign-in attempts cannot take the memory


def _scrypt(password: str, salt: bytes) -> bytes:
    with _hashing:
        return hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, maxmem=2**26, dklen=32)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    return (
        f"scrypt${_N}${_R}${_P}${base64.b64encode(salt).decode()}${base64.b64encode(_scrypt(password, salt)).decode()}"
    )


# What an unknown user name is checked against, so it takes as long as a wrong password.
DUMMY_HASH = hash_password(os.urandom(8).hex())


def check_password(password: str, stored: str) -> bool:
    try:
        _, _, _, _, salt, digest = stored.split("$")
        return hmac.compare_digest(_scrypt(password, base64.b64decode(salt)), base64.b64decode(digest))
    except ValueError:
        return False


def _sign(payload: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), payload.encode(), hashlib.sha256).hexdigest()


def make_token(user_id: int, session_version: int) -> tuple[str, int]:
    """A signed `id.session_version.expiry`; returns it with the expiry (Unix seconds)."""
    expires = int(time.time()) + settings.SESSION_HOURS * 3600
    payload = f"{user_id}.{session_version}.{expires}"
    return f"{payload}.{_sign(payload)}", expires


def read_token(token: str) -> tuple[int, int] | None:
    """(user id, session version) of a token that is ours and not expired, else None."""
    payload, _, signature = token.rpartition(".")
    if not hmac.compare_digest(signature, _sign(payload)):
        return None
    try:
        user_id, session_version, expires = (int(part) for part in payload.split("."))
    except ValueError:
        return None
    return (user_id, session_version) if expires > time.time() else None


class Limiter:
    """Fixed windows per key, in this process (one uvicorn worker). `hit` counts and answers."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._counts: dict[str, tuple[int, int]] = {}  # key -> (window, hits)

    def hit(self, key: str, limit: int, per: int = 60, count: bool = True) -> tuple[bool, int, int]:
        """(allowed, remaining, seconds until the window ends). `count=False` only looks."""
        now = time.time()
        window = int(now // per)
        with self._lock:
            if len(self._counts) > 50_000:  # forget the keys of past windows
                self._counts = {k: v for k, v in self._counts.items() if v[0] == window}
            seen_window, hits = self._counts.get(key, (window, 0))
            hits = hits if seen_window == window else 0
            allowed = hits < limit
            if allowed and count:
                hits += 1
            self._counts[key] = (window, hits)
        return allowed, max(limit - hits, 0), per - int(now % per)

    def reset(self) -> None:
        with self._lock:
            self._counts.clear()


limiter = Limiter()


def client_ip(request: Request) -> str:
    """The visitor's address. The web server resolves it (BEHIND_PROXY) and passes it on; the API has no
    published port, so nobody else can set the header."""
    return request.headers.get("x-client-ip") or (request.client.host if request.client else "")


def bearer_token(request: Request) -> tuple[int, int] | None:
    """(user id, session version) of the request's token if it is one of ours; no database is asked."""
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    return read_token(token) if scheme.lower() == "bearer" else None


def limit(per_minute: int, scope: str, pages: bool = False):
    """Dependency: `per_minute` requests a minute per visitor for `scope`, with X-RateLimit-* headers.

    The limits are for programs that read the API. What the site's own server asks while it renders a
    page (it says so with X-Site-Page; nobody else reaches the API) is counted only where `pages` is
    set: reading pages is free, searching is not. A request with an admin's token is never counted."""

    def check(request: Request, response: Response) -> None:
        if bearer_token(request) or (request.headers.get("x-site-page") and not pages):
            return
        allowed, remaining, reset = limiter.hit(f"{scope}:{client_ip(request)}", per_minute)
        headers = {
            "X-RateLimit-Limit": str(per_minute),
            "X-RateLimit-Remaining": str(remaining),
            "X-RateLimit-Reset": str(reset),
        }
        if not allowed:
            raise HTTPException(429, "rate_limited", headers={**headers, "Retry-After": str(reset)})
        response.headers.update(headers)

    return Depends(check)
