"""Signing in and what the admin changes, as the web server calls it."""

import csv
import io
import json

import pytest
from sqlalchemy import func, select

import cli
import security
from models import AdminUser, Author, Quote, Tag, get_setting, quote_tags

PASSWORD = "correct horse battery staple"


@pytest.fixture
def admin(client, session):
    """The client signed in as an admin: (headers for it, the admin's row)."""
    cli.create_admin(session, "admin", PASSWORD)
    token = client.post("/api/v1/auth/login", json={"username": "admin", "password": PASSWORD}).json()["token"]
    client.headers["Authorization"] = f"Bearer {token}"
    return session.scalar(select(AdminUser).where(AdminUser.username == "admin"))


def body(response, status=200):
    assert response.status_code == status, response.text
    return response.json() if response.content else None


def names(session, model):
    session.expire_all()
    return dict(session.execute(select(model.name, model.quote_count)).all())


def tags_of(session, quote_id):
    session.expire_all()
    return [tag.name for tag in session.get(Quote, quote_id).tags]


# --- Signing in ---


def test_sign_in_gives_a_token_that_names_the_admin(client, session):
    cli.create_admin(session, "admin", PASSWORD)
    signed_in = body(client.post("/api/v1/auth/login", json={"username": " Admin ", "password": PASSWORD}))
    assert signed_in.keys() == {"token", "expires", "username"} and signed_in["username"] == "admin"
    assert signed_in["expires"] > security.time.time() + 7 * 3600
    headers = {"Authorization": f"Bearer {signed_in['token']}"}
    assert body(client.get("/api/v1/auth/me", headers=headers)) == {"username": "admin"}


@pytest.mark.parametrize(
    "credentials",
    [
        {"username": "admin", "password": "wrong"},
        {"username": "nobody", "password": PASSWORD},
        {"username": "", "password": ""},
        {"username": "admin' OR '1'='1", "password": "' OR '1'='1"},
    ],
)
def test_a_wrong_name_or_password_is_refused_the_same_way(client, session, credentials):
    cli.create_admin(session, "admin", PASSWORD)
    assert body(client.post("/api/v1/auth/login", json=credentials), 401) == {"error": "login_failed"}


def test_sign_out_ends_every_session_of_that_admin_and_only_theirs(client, session):
    cli.create_admin(session, "admin", PASSWORD)
    cli.create_admin(session, "other", PASSWORD)

    def sign_in(username):
        token = body(client.post("/api/v1/auth/login", json={"username": username, "password": PASSWORD}))["token"]
        return {"Authorization": f"Bearer {token}"}

    laptop, phone, other = sign_in("admin"), sign_in("admin"), sign_in("other")
    body(client.post("/api/v1/auth/logout", headers=laptop), 204)
    for ended in (laptop, phone):  # a copied token too
        assert body(client.get("/api/v1/auth/me", headers=ended), 401) == {"error": "unauthorized"}
    assert body(client.get("/api/v1/auth/me", headers=other)) == {"username": "other"}
    assert body(client.get("/api/v1/auth/me", headers=sign_in("admin"))) == {"username": "admin"}  # and back in


def test_a_new_password_ends_the_sessions_signed_in_with_the_old_one(client, session, admin):
    cli.create_admin(session, "admin", "a new password")
    assert body(client.get("/api/v1/auth/me"), 401) == {"error": "unauthorized"}
    assert client.post("/api/v1/auth/login", json={"username": "admin", "password": PASSWORD}).status_code == 401
    assert (
        client.post("/api/v1/auth/login", json={"username": "admin", "password": "a new password"}).status_code == 200
    )


def test_ten_failed_sign_ins_a_minute_per_visitor_and_account_then_a_429(client, session, same_minute):
    cli.create_admin(session, "admin", PASSWORD)
    cli.create_admin(session, "second", PASSWORD)
    visitor = {"X-Client-IP": "203.0.113.9"}

    def attempt(username, password, headers=visitor):
        return client.post("/api/v1/auth/login", json={"username": username, "password": password}, headers=headers)

    for _ in range(5):
        assert attempt("admin", PASSWORD).status_code == 200  # successful sign-ins never count
    for _ in range(10):
        assert attempt("ADMIN", "wrong").status_code == 401
    refused = attempt("admin", PASSWORD)  # the right password too, until the minute is over
    assert (refused.status_code, refused.json()) == (429, {"error": "rate_limited"})
    assert 0 < int(refused.headers["Retry-After"]) <= 60

    assert attempt("second", PASSWORD).status_code == 200  # another account from the same address
    assert attempt("admin", PASSWORD, {"X-Client-IP": "203.0.113.10"}).status_code == 200  # the admin from elsewhere


def test_thirty_failed_sign_ins_a_minute_per_visitor_whatever_the_names(client, session, same_minute):
    cli.create_admin(session, "admin", PASSWORD)
    visitor = {"X-Client-IP": "203.0.113.11"}
    for n in range(30):
        response = client.post("/api/v1/auth/login", json={"username": f"guess{n}", "password": "x"}, headers=visitor)
        assert response.status_code == 401
    response = client.post("/api/v1/auth/login", json={"username": "guess-31", "password": "x"}, headers=visitor)
    assert response.status_code == 429


def test_the_admins_own_requests_are_not_rate_limited(client, admin, make_quote, same_minute):
    make_quote()
    responses = [client.get("/api/v1/quotes/random") for _ in range(35)]
    assert {r.status_code for r in responses} == {200}
    assert "X-RateLimit-Limit" not in responses[0].headers


# --- Quotes ---


def test_add_a_quote_with_author_tags_and_language(client, session, admin):
    new = {
        "text": "  Know thyself.  ",
        "author": " Socrates ",
        "citation": " Temple of Apollo, Delphi ",
        "language": "en",
        "tags": ["wisdom", " Greek ", "WISDOM", ""],
    }
    quote = body(client.post("/api/v1/admin/quotes", json=new), 201)
    assert (quote["text"], quote["language"], quote["source"]) == ("Know thyself.", "en", None)
    assert quote["citation"] == "Temple of Apollo, Delphi"
    assert quote["author"] == {"id": quote["author"]["id"], "name": "Socrates", "quote_count": 1, "slug": "socrates"}
    assert [(t["name"], t["quote_count"]) for t in quote["tags"]] == [("Greek", 1), ("wisdom", 1)]
    assert body(client.get("/api/v1/site"))["totals"] == {"quotes": 1, "authors": 1, "tags": 2, "languages": {"en": 1}}

    anonymous = body(client.post("/api/v1/admin/quotes", json={"text": "Nobody said this.", "language": "de"}), 201)
    assert (anonymous["author"], anonymous["tags"], anonymous["language"]) == (None, [], "de")
    assert anonymous["citation"] is None
    emptied = body(client.put(f"/api/v1/admin/quotes/{quote['id']}", json={**new, "citation": "  "}))
    assert emptied["citation"] is None  # the editor's empty field takes it away
    too_long = {**new, "citation": "x" * 501}
    assert body(client.post("/api/v1/admin/quotes", json=too_long), 422) == {"error": "invalid", "fields": ["citation"]}


@pytest.mark.parametrize(
    ("quote", "error"),
    [
        ({"text": "", "language": "en"}, {"error": "quote_text_required"}),
        ({"text": "   ", "language": "en"}, {"error": "quote_text_required"}),
        ({"language": "en"}, {"error": "invalid", "fields": ["text"]}),
        ({"text": "No language."}, {"error": "invalid", "fields": ["language"]}),
        ({"text": "Klingon.", "language": "tlh"}, {"error": "invalid", "fields": ["language"]}),
    ],
)
def test_a_quote_needs_its_text_and_a_language(client, session, admin, quote, error):
    assert body(client.post("/api/v1/admin/quotes", json=quote), 422) == error
    assert session.scalar(select(func.count(Quote.id))) == 0


def test_edit_a_quote_and_the_counts_follow(client, session, admin, make_quote):
    quote = make_quote(text="Old text.", author="Old Author", tags=["old", "kept"], source="Kaggle")
    make_quote(author="New Author", tags=["kept"])
    edited = {"text": "New text.", "author": "New Author", "language": "de", "tags": ["kept", "new"]}

    saved = body(client.put(f"/api/v1/admin/quotes/{quote.id}", json=edited))
    assert (saved["text"], saved["language"], saved["source"], saved["author"]["name"]) == (
        "New text.",
        "de",
        "Kaggle",
        "New Author",
    )
    assert [t["name"] for t in saved["tags"]] == ["kept", "new"]
    assert names(session, Author) == {"New Author": 2}  # the old author has no quote left
    assert names(session, Tag) == {"old": 0, "kept": 2, "new": 1}

    cleared = body(client.put(f"/api/v1/admin/quotes/{quote.id}", json={"text": "New text.", "language": "de"}))
    assert (cleared["author"], cleared["tags"]) == (None, [])
    assert names(session, Author) == {"New Author": 1}

    blank = client.put(f"/api/v1/admin/quotes/{quote.id}", json={"text": " ", "author": "X", "language": "en"})
    assert body(blank, 422) == {"error": "quote_text_required"}
    session.expire_all()
    assert (session.get(Quote, quote.id).text, session.get(Quote, quote.id).author_id) == ("New text.", None)
    assert body(client.put("/api/v1/admin/quotes/999999", json=edited), 404) == {"error": "not_found"}


def test_delete_a_quote(client, session, admin, make_quote):
    quote_id = make_quote(author="Solo", tags=["only"]).id
    body(client.delete(f"/api/v1/admin/quotes/{quote_id}"), 204)
    assert session.scalar(select(func.count(Quote.id))) == 0
    assert (names(session, Author), names(session, Tag)) == ({}, {"only": 0})
    assert body(client.delete(f"/api/v1/admin/quotes/{quote_id}"), 404) == {"error": "not_found"}


def test_bulk_delete_tag_and_untag(client, session, admin, make_quote):
    a, b, c = make_quote(author="A", tags=["x"]), make_quote(author="B", tags=["x", "y"]), make_quote(author="C")
    post = lambda **bulk: client.post("/api/v1/admin/quotes/bulk", json=bulk)  # noqa: E731

    assert body(post(ids=[a.id, b.id, c.id], action="add_tag", tag=" Y ")) == {"affected": 2}  # b has it already
    assert (tags_of(session, a.id), tags_of(session, c.id)) == (["x", "y"], ["y"])
    assert body(post(ids=[a.id, 999999], action="add_tag", tag="brand new")) == {"affected": 1}
    assert names(session, Tag) == {"x": 2, "y": 3, "brand new": 1}

    assert body(post(ids=[a.id, b.id], action="remove_tag", tag="x")) == {"affected": 2}
    assert body(post(ids=[a.id], action="remove_tag", tag="no such tag")) == {"affected": 0}
    assert names(session, Tag) == {"x": 0, "y": 3, "brand new": 1}  # "no such tag" was not made

    assert body(post(ids=[a.id, c.id, 999999], action="delete")) == {"affected": 2}
    assert session.scalars(select(Quote.id)).all() == [b.id]
    assert (names(session, Author), names(session, Tag)) == ({"B": 1}, {"x": 0, "y": 1, "brand new": 0})

    assert body(post(ids=[b.id], action="add_tag", tag="  "), 422) == {"error": "tag_name_required"}
    assert body(post(ids=[], action="delete"), 422) == {"error": "invalid", "fields": ["ids"]}
    assert body(post(ids=list(range(1, 502)), action="delete"), 422) == {"error": "invalid", "fields": ["ids"]}
    assert body(post(ids=[b.id], action="explode"), 422) == {"error": "invalid", "fields": ["action"]}


# --- Tags ---


def test_every_tag_is_listed_by_name_and_found_by_part_of_it(client, session, admin, make_quote):
    make_quote(tags=["zen", "Art", "life"])
    body(client.post("/api/v1/admin/tags", json={"name": "50% off_er"}), 201)
    listed = body(client.get("/api/v1/admin/tags"))
    assert [(t["name"], t["quote_count"]) for t in listed["items"]] == [
        ("50% off_er", 0),
        ("Art", 1),
        ("life", 1),
        ("zen", 1),
    ]
    assert (listed["total"], listed["pages"]) == (4, 1)
    assert [t["name"] for t in body(client.get("/api/v1/admin/tags?q=IF"))["items"]] == ["life"]
    assert [t["name"] for t in body(client.get("/api/v1/admin/tags?q=%25"))["items"]] == ["50% off_er"]  # % as typed
    assert [t["name"] for t in body(client.get("/api/v1/admin/tags?q=_"))["items"]] == ["50% off_er"]
    assert [t["name"] for t in body(client.get("/api/v1/admin/tags?limit=2&page=2"))["items"]] == ["life", "zen"]


def test_add_a_tag_once(client, session, admin):
    assert body(client.post("/api/v1/admin/tags", json={"name": "  Stoic  "}), 201)["name"] == "Stoic"
    assert body(client.post("/api/v1/admin/tags", json={"name": "stoic"}), 409) == {"error": "tag_exists"}
    assert body(client.post("/api/v1/admin/tags", json={"name": "   "}), 422) == {"error": "tag_name_required"}
    assert body(client.post("/api/v1/admin/tags", json={"name": "x" * 300}), 201)["name"] == "x" * 200
    assert body(client.get("/api/v1/site"))["totals"]["tags"] == 2


def test_rename_a_tag_unless_another_has_the_name(client, session, admin, make_quote):
    quote = make_quote(tags=["lief", "love"])
    lief, love = sorted(quote.tags, key=lambda tag: tag.name)
    assert body(client.patch(f"/api/v1/admin/tags/{lief.id}", json={"name": "life"})) == {
        "id": lief.id,
        "name": "life",
        "quote_count": 1,
        "slug": "life",
    }
    assert (
        body(client.patch(f"/api/v1/admin/tags/{lief.id}", json={"name": "Life"}))["name"] == "Life"
    )  # its own name, recased
    assert body(client.patch(f"/api/v1/admin/tags/{lief.id}", json={"name": "LOVE"}), 409) == {"error": "tag_exists"}
    assert body(client.patch(f"/api/v1/admin/tags/{lief.id}", json={"name": ""}), 422) == {"error": "tag_name_required"}
    assert body(client.patch("/api/v1/admin/tags/999999", json={"name": "x"}), 404) == {"error": "not_found"}
    assert tags_of(session, quote.id) == ["Life", "love"] and love.id != lief.id


def test_merge_a_tag_into_another(client, session, admin, make_quote):
    both = make_quote(tags=["Humour", "humor"])
    only_old = make_quote(tags=["Humour", "wit"])
    only_new = make_quote(tags=["humor"])
    old = session.scalar(select(Tag.id).where(Tag.name == "Humour"))
    new = session.scalar(select(Tag.id).where(Tag.name == "humor"))

    merged = body(client.post(f"/api/v1/admin/tags/{old}/merge", json={"into": new}))
    assert merged == {"id": new, "name": "humor", "quote_count": 3, "slug": "humor"}
    assert [tags_of(session, q.id) for q in (both, only_old, only_new)] == [["humor"], ["humor", "wit"], ["humor"]]
    assert names(session, Tag) == {"humor": 3, "wit": 1}

    assert body(client.post(f"/api/v1/admin/tags/{new}/merge", json={"into": new}), 422) == {"error": "invalid"}
    assert body(client.post(f"/api/v1/admin/tags/{new}/merge", json={"into": 999999}), 404) == {"error": "not_found"}
    assert body(client.post(f"/api/v1/admin/tags/{old}/merge", json={"into": new}), 404) == {"error": "not_found"}


def test_delete_a_tag_and_only_its_links(client, session, admin, make_quote):
    quote = make_quote(tags=["keep", "drop"])
    drop = session.scalar(select(Tag.id).where(Tag.name == "drop"))
    body(client.delete(f"/api/v1/admin/tags/{drop}"), 204)
    assert tags_of(session, quote.id) == ["keep"]
    assert session.scalar(select(func.count()).select_from(quote_tags)) == 1
    assert body(client.delete(f"/api/v1/admin/tags/{drop}"), 404) == {"error": "not_found"}


# --- Settings and theme ---


def test_the_site_name_and_page_size_reach_the_site(client, session, admin):
    assert body(client.get("/api/v1/admin/settings")) == {"site_name": "", "quotes_per_page": 20}
    saved = body(client.put("/api/v1/admin/settings", json={"site_name": "  Meine Zitate  ", "quotes_per_page": 7}))
    assert saved == {"site_name": "Meine Zitate", "quotes_per_page": 7}
    site = body(client.get("/api/v1/site"))
    assert (site["site_name"], site["quotes_per_page"]) == ("Meine Zitate", 7)

    for asked, kept in ((1, 5), (5000, 100), (-3, 5)):
        assert body(client.put("/api/v1/admin/settings", json={"quotes_per_page": asked}))["quotes_per_page"] == kept
    assert body(client.get("/api/v1/site"))["site_name"] == "Zitatdatenbank"  # emptied: the default name
    assert body(client.put("/api/v1/admin/settings", json={"site_name": "x" * 300}))["site_name"] == "x" * 100
    assert body(client.put("/api/v1/admin/settings", json={"quotes_per_page": "many"}), 422)["fields"] == [
        "quotes_per_page"
    ]


def test_a_theme_switch_starts_from_its_defaults_and_saving_it_again_keeps_the_overrides(client, session, admin):
    theme = lambda: body(client.get("/api/v1/site"))["theme"]  # noqa: E731
    put = lambda **t: client.put("/api/v1/admin/theme", json=t)  # noqa: E731
    assert body(client.get("/api/v1/admin/theme")) == {"name": "klassisch", "colors": {}, "effects": {}, "custom": {}}

    # Switching: colours sent along belong to the form's old theme and are ignored.
    body(put(name="hacker", colors={"color_navbar": "#123456"}, effects={"typing_speed": 5}))
    assert theme() == {"name": "hacker", "colors": {}, "effects": {}}
    # Saving the current theme again: now they are its overrides.
    body(put(name="hacker", colors={"color_navbar": "#123456"}, effects={"typing_speed": 5, "particle_count": 0}))
    assert theme() == {
        "name": "hacker",
        "colors": {"color_navbar": "#123456"},
        "effects": {"typing_speed": 5, "particle_count": 0},
    }
    # Saving with fewer: what is left out is back at its default.
    body(put(name="hacker", colors={}, effects={"typing_speed": 5}))
    assert theme() == {"name": "hacker", "colors": {}, "effects": {"typing_speed": 5}}

    # Away and back: the overrides are gone (stale ones never return).
    body(put(name="hacker", colors={"color_bg": "#000000"}))
    body(put(name="ozean"))
    body(put(name="hacker"))
    assert theme() == {"name": "hacker", "colors": {}, "effects": {}}


def test_reset_takes_the_saved_themes_overrides_back(client, session, admin):
    client.put("/api/v1/admin/theme", json={"name": "wald"})
    client.put("/api/v1/admin/theme", json={"name": "wald", "colors": {"color_bg": "#abcdef"}})
    assert body(client.delete("/api/v1/admin/theme")) == {"name": "wald", "colors": {}, "effects": {}, "custom": {}}
    assert body(client.get("/api/v1/site"))["theme"] == {"name": "wald", "colors": {}, "effects": {}}


def test_custom_colours_survive_a_switch_away_and_a_reset(client, session, admin):
    put = lambda **t: body(client.put("/api/v1/admin/theme", json=t))  # noqa: E731
    put(name="custom", colors={"color_navbar": "#111111", "color_bg": "#222222"})
    assert body(client.get("/api/v1/site"))["theme"] == {
        "name": "custom",
        "colors": {"color_navbar": "#111111", "color_bg": "#222222"},
        "effects": {},
    }
    put(name="custom", colors={"color_bg": "#333333"})  # one more colour changed: the others stay
    assert put(name="dunkel")["custom"] == {"color_navbar": "#111111", "color_bg": "#333333"}
    assert body(client.get("/api/v1/site"))["theme"] == {"name": "dunkel", "colors": {}, "effects": {}}
    put(name="custom")
    assert body(client.delete("/api/v1/admin/theme"))["name"] == "custom"  # nothing to reset
    assert body(client.get("/api/v1/site"))["theme"]["colors"] == {"color_navbar": "#111111", "color_bg": "#333333"}


@pytest.mark.parametrize(
    ("theme", "field"),
    [
        ({"name": "Hacker"}, "name"),
        ({"name": "../etc"}, "name"),
        ({"name": "hacker", "colors": {"color_bg": "red"}}, "color_bg"),
        ({"name": "hacker", "colors": {"color_bg": "#12345"}}, "color_bg"),
        ({"name": "hacker", "colors": {"color_bg": "#123456; background: url(x)"}}, "color_bg"),
        ({"name": "hacker", "colors": {"bg": "#123456"}}, "bg"),
        ({"name": "hacker", "effects": {"typing_speed": "fast"}}, "typing_speed"),
        ({"name": "hacker", "effects": {"typing_speed": -1}}, "typing_speed"),
        ({"name": "hacker", "effects": {"particle_count": 10_001}}, "particle_count"),
        ({"name": "hacker", "extra": 1}, "extra"),
    ],
)
def test_a_theme_takes_only_hex_colours_and_small_whole_numbers(client, session, admin, theme, field):
    client.put("/api/v1/admin/theme", json={"name": "hacker"})
    refused = body(client.put("/api/v1/admin/theme", json=theme), 422)
    assert refused == {"error": "invalid", "fields": [field]}
    assert json.loads(get_setting(session, "theme")) == {"name": "hacker", "colors": {}, "effects": {}}


# --- Import and export ---

CSV = (
    "quote,author,category\n"
    '"Be yourself; everyone else is taken.",Oscar Wilde,"humor, life"\n'
    '"Zeile eins//Zeile zwei",,\n'
)


def post_csv(client, text, **params):
    data = text if isinstance(text, bytes) else text.encode()
    return client.post("/api/v1/admin/import", params=params, content=data, headers={"Content-Type": "text/csv"})


def test_a_csv_upload_becomes_quotes_as_they_are(client, session, admin):
    result = body(post_csv(client, CSV, language="en", source=" My collection ", default_tags="imported, 2026"))
    assert result == {"imported": 2}
    quotes = session.scalars(select(Quote).order_by(Quote.id)).all()
    assert [(q.text, q.language, q.source) for q in quotes] == [
        ("Be yourself; everyone else is taken.", "en", "My collection"),
        ("Zeile eins//Zeile zwei", "en", "My collection"),
    ]
    assert tags_of(session, quotes[0].id) == ["2026", "humor", "imported", "life"]
    assert names(session, Author) == {"Oscar Wilde": 1}
    assert names(session, Tag) == {"imported": 2, "2026": 2, "humor": 1, "life": 1}
    assert body(client.get("/api/v1/site"))["totals"]["quotes"] == 2  # counted and visible at once

    with_bom = '﻿quote,author,category\n"Noch eins.",Goethe,\n'  # a spreadsheet's export
    assert body(post_csv(client, with_bom, language="de")) == {"imported": 1}
    assert session.scalar(select(Quote.source).where(Quote.language == "de")) is None


def test_a_broken_upload_is_refused_whole(client, session, admin, monkeypatch):
    assert body(post_csv(client, b"quote,author\n\xff\xfe broken", language="en"), 422) == {"error": "invalid_csv"}
    assert body(post_csv(client, CSV), 422) == {"error": "invalid", "fields": ["language"]}
    assert body(post_csv(client, CSV, language="fr"), 422) == {"error": "invalid", "fields": ["language"]}
    monkeypatch.setattr("routes_admin.IMPORT_BYTES", 30)
    assert body(post_csv(client, CSV, language="en"), 413) == {"error": "file_too_large"}
    assert session.scalar(select(func.count(Quote.id))) == 0
    assert body(post_csv(client, "quote,author,category\n", language="en")) == {"imported": 0}


def test_an_export_can_be_imported_again(client, session, admin, make_quote):
    first = {"text": 'Line one//line "two", with a comma', "author": "Jane, Doe", "citation": "Letters, p. 7"}
    make_quote(**first, tags=["a, b", "plain"], language="de", source="S")
    make_quote(text="No author, no tags.", author="")
    for i in range(1200):  # more than one page of the export
        session.add(Quote(text=f"Filler {i}", language="en"))
    session.commit()

    exported = client.get("/api/v1/admin/export.csv")
    assert exported.status_code == 200 and exported.headers["content-type"] == "text/csv; charset=utf-8"
    assert exported.headers["content-disposition"].startswith('attachment; filename="zitate_')
    rows = list(csv.reader(io.StringIO(exported.text)))
    assert rows[0] == ["quote", "author", "category", "language", "source", "citation"]
    assert rows[1] == ['Line one//line "two", with a comma', "Jane, Doe", "a, b, plain", "de", "S", "Letters, p. 7"]
    assert rows[2] == ["No author, no tags.", "", "", "en", "", ""]
    assert len(rows) == 1203 and rows[-1][0] == "Filler 1199"

    # Gone, and back from the file: each quote with its own language, source, citation, author and tags
    # again, whatever the form says for the rows that do not say their own.
    for model in (Quote, Author, Tag):
        session.execute(model.__table__.delete())
    session.commit()
    assert body(post_csv(client, exported.text, language="en", source="From the form")) == {"imported": 1202}
    again = list(csv.reader(io.StringIO(client.get("/api/v1/admin/export.csv").text)))
    assert again[1] == rows[1]  # the author's comma and the German among the English survive
    assert again[2] == ["No author, no tags.", "", "", "en", "From the form", ""]  # it had no source of its own
    assert [row[:4] + row[5:] for row in again] == [row[:4] + row[5:] for row in rows]
    long_tag = "x" * 150
    kept = f'quote,author,category\nA long tag.,"King, Jr.",{long_tag}\n'
    assert body(post_csv(client, kept, language="de")) == {"imported": 1}
    last = session.scalars(select(Quote).order_by(Quote.id.desc())).first()
    assert (last.author.name, tags_of(session, last.id)) == ("King, Jr.", [long_tag])
    assert (last.language, last.source) == ("de", None)


# --- One job at a time ---


def test_a_second_backup_restore_or_import_waits_its_turn(client, session, admin):
    import backup_service

    assert backup_service.job.acquire(blocking=False)
    try:
        assert body(post_csv(client, CSV, language="en"), 409) == {"error": "busy"}
        assert body(client.post("/api/v1/admin/backups"), 409) == {"error": "busy"}
        assert body(client.post("/api/v1/admin/backups/zitate_backup_2026_01_01_00-00-00.tar.gz/restore"), 409) == {
            "error": "busy"
        }
    finally:
        backup_service.job.release()
    assert body(post_csv(client, CSV, language="en")) == {"imported": 2}  # and afterwards it runs


def test_the_public_api_answers_503_while_a_restore_replaces_the_tables(client, session, make_quote):
    import db

    make_quote()
    db.restoring.set()
    try:
        response = client.get("/api/v1/quotes")
        assert (response.status_code, response.json(), response.headers["Retry-After"]) == (
            503,
            {"error": "maintenance"},
            "30",
        )
        assert client.get("/health").status_code == 200  # the database is fine
    finally:
        db.restoring.clear()
    assert client.get("/api/v1/quotes").status_code == 200
