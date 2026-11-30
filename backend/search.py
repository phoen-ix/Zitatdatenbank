"""Turning what someone typed into a FULLTEXT query, and marking the hits in a text."""

from __future__ import annotations

import re
import unicodedata

_WORD = re.compile(r"\w+")
MAX_TERMS = 8


def fold(s: str) -> str:
    """Lower case without accents, as the database's collation compares (Über = uber)."""
    return "".join(c for c in unicodedata.normalize("NFKD", s.casefold()) if not unicodedata.combining(c))


def terms(q: str, min_length: int = 2) -> list[str]:
    """The words of `q` the index knows: letters and digits only, so no boolean operator survives."""
    return [word for word in _WORD.findall(q.lower()) if len(word) >= min_length][:MAX_TERMS]


def boolean_query(words: list[str]) -> str:
    """Every word required; the last one as a prefix, since it may still be being typed (and there is no stemming)."""
    return " ".join(f"+{word}" for word in words) + "*"


def segments(text: str, words: list[str]) -> list[str]:
    """`text` cut into alternating plain and matching pieces, plain first: the words that start with
    one of `words` are the matching ones. Joined, the pieces are `text` again."""
    folded = [fold(word) for word in words]
    pieces = [""]
    for i, part in enumerate(re.split(r"(\w+)", text)):
        if not part:
            continue
        hit = i % 2 == 1 and fold(part).startswith(tuple(folded)) if folded else False
        if hit == (len(pieces) % 2 == 0):
            pieces[-1] += part
        else:
            pieces.append(part)
    return pieces


def has_phrase(text: str, words: list[str], min_length: int = 2) -> bool:
    """Whether the words stand next to each other in `text`, in that order (the last one as a prefix).
    Punctuation between them does not count, nor do words too short for the index: `words` has none."""
    found = [word for word in _WORD.findall(fold(text)) if len(word) >= min_length]
    wanted, last = [fold(word) for word in words[:-1]], fold(words[-1])
    n = len(wanted)
    return any(found[i : i + n] == wanted and found[i + n].startswith(last) for i in range(len(found) - n))


def slugify(name: str) -> str:
    """The readable tail of a URL: /authors/12-johann-wolfgang-von-goethe. The id finds the row."""
    ascii_name = unicodedata.normalize("NFKD", name.replace("ß", "ss")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")
