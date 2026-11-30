"""The pure halves of search: no database."""

import pytest

from search import MAX_TERMS, boolean_query, fold, has_phrase, segments, slugify, terms


@pytest.mark.parametrize(
    ("typed", "words"),
    [
        ("Life is beautiful", ["life", "is", "beautiful"]),
        ("  to be, or not to be?  ", ["to", "be", "or", "not", "to", "be"]),
        ("a I ö", []),  # shorter than the index's smallest word
        ('+love -hate ~x* "quoted" @4 <a> (b)', ["love", "hate", "quoted"]),  # no operator survives
        ("don't worry", ["don", "worry"]),
        ("Über-Ich", ["über", "ich"]),
        ("", []),
    ],
)
def test_terms_are_the_words_the_index_knows(typed, words):
    assert terms(typed) == words


def test_terms_stop_at_a_handful_and_honour_the_minimum_length():
    assert len(terms(" ".join(f"word{i}" for i in range(30)))) == MAX_TERMS
    assert terms("to be free", min_length=3) == ["free"]


def test_every_word_is_required_and_the_last_is_a_prefix():
    assert boolean_query(["life"]) == "+life*"
    assert boolean_query(["life", "is", "beau"]) == "+life +is +beau*"


def test_fold_compares_like_the_database():
    assert fold("Über") == fold("uber") == "uber"
    assert fold("José") == "jose" and fold("STRASSE") == fold("straße") == "strasse"


@pytest.mark.parametrize(
    ("text", "words", "pieces"),
    [
        ("Life is beautiful.", ["life"], ["", "Life", " is beautiful."]),
        ("A beautiful life", ["life", "beau"], ["A ", "beautiful", " ", "life"]),
        ("Lifelong learning", ["life"], ["", "Lifelong", " learning"]),  # a prefix counts
        ("A long afterlife", ["life"], ["A long afterlife"]),  # the middle of a word does not
        ("Über allen Gipfeln", ["uber"], ["", "Über", " allen Gipfeln"]),
        ("life life", ["life"], ["", "life", " ", "life"]),
        ("No match here", ["zebra"], ["No match here"]),
        ("Nothing asked", [], ["Nothing asked"]),
        ("", ["x"], [""]),
        ("Zeile eins//Zeile zwei", ["zeile"], ["", "Zeile", " eins//", "Zeile", " zwei"]),
    ],
)
def test_segments_alternate_plain_and_matching_and_join_back(text, words, pieces):
    assert segments(text, words) == pieces
    assert "".join(pieces) == text


@pytest.mark.parametrize(
    ("name", "slug"),
    [
        ("Johann Wolfgang von Goethe", "johann-wolfgang-von-goethe"),
        ("Søren Kierkegaard", "sren-kierkegaard"),
        ("François de La Rochefoucauld", "francois-de-la-rochefoucauld"),
        ("Größe & Maß", "grosse-mass"),
        ("  --life--  ", "life"),
        ("Лев Толстой", ""),  # the id alone finds the page
        ("C++ / C#", "c-c"),
    ],
)
def test_slugs_are_ascii_words_joined_by_hyphens(name, slug):
    assert slugify(name) == slug


@pytest.mark.parametrize(
    ("text", "words", "expected"),
    [
        ("Be yourself; everyone else is already taken.", ["be", "yourself", "everyone", "else"], True),
        ("To be yourself, be kind to everyone else.", ["be", "yourself", "everyone", "else"], False),  # apart
        ("Everyone else, be yourself!", ["be", "yourself", "everyone", "else"], False),  # another order
        ("To be, or not to be: that is the question.", ["to", "be", "or", "not", "to", "be"], True),
        ("I think, therefore I am.", ["think", "therefore", "am"], True),  # "I" is too short for the index
        ("Imagination is more important than knowledge.", ["imagination", "is", "more", "impor"], True),  # being typed
        ("Imagination is more important than knowledge.", ["imagination", "is", "mor"], True),
        ("Imagination is more important than knowledge.", ["imag", "is", "more"], False),  # only the last is a prefix
        ("ÜBER ALLEN GIPFELN ist Ruh", ["uber", "allen", "gipfeln"], True),
        ("Life is beautiful.", ["life"], True),
        ("", ["life", "is"], False),
    ],
)
def test_a_phrase_is_the_words_side_by_side_whatever_stands_between(text, words, expected):
    assert has_phrase(text, words) is expected
