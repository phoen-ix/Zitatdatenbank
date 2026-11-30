from __future__ import annotations

import csv
import logging
import re
from collections.abc import Iterable, Iterator

from sqlalchemy import insert, select, update
from sqlalchemy.orm import Session

from models import Author, Names, Quote, Tag, quote_tags
from search import fold

logger = logging.getLogger(__name__)

# Category values that indicate a source type (proverbs, tongue twisters, ad slogans, etc.)
SOURCE_KEYWORDS = (
    "Sprichw",
    "Zungenbrecher",
    "Werbespr",
    "Bauernregel",
    "Kinderreim",
    "Abzählreim",
    "Volksmund",
    "Redewendung",
)


def parse_sql_inserts(sql_text: str) -> list[tuple[int, str, str]]:
    """Parse INSERT statements from the SQL dump, returning (id, zitat, autor_herkunft_thema) tuples."""
    rows: list[tuple[int, str, str]] = []
    length = len(sql_text)

    # Only parse after VALUES keywords to avoid matching CREATE TABLE etc.
    search_start = 0
    while True:
        values_idx = sql_text.find("VALUES", search_start)
        if values_idx == -1:
            values_idx = sql_text.find("values", search_start)
        if values_idx == -1:
            break

        i = values_idx + 6  # skip past "VALUES"

        while i < length:
            # Find start of a row tuple
            idx = sql_text.find("(", i)
            if idx == -1:
                break

            after_paren = idx + 1
            while after_paren < length and sql_text[after_paren] in " \t\n\r":
                after_paren += 1

            if after_paren >= length or not sql_text[after_paren].isdigit():
                i = idx + 1
                continue

            # Parse the id
            num_start = after_paren
            while after_paren < length and sql_text[after_paren].isdigit():
                after_paren += 1
            # Must be followed by comma to be a data row
            rest = sql_text[after_paren : after_paren + 5].lstrip()
            if not rest.startswith(","):
                i = idx + 1
                continue
            row_id = int(sql_text[num_start:after_paren])

            # Skip to first quote (the zitat field)
            quote_start = sql_text.find("'", after_paren)
            if quote_start == -1:
                i = after_paren
                break

            zitat, end_pos = _parse_sql_string(sql_text, quote_start)
            if zitat is None:
                i = after_paren
                continue

            # Skip to next quote (the autor_herkunft_thema field)
            quote_start2 = sql_text.find("'", end_pos)
            if quote_start2 == -1:
                i = end_pos
                break

            category, end_pos2 = _parse_sql_string(sql_text, quote_start2)
            if category is None:
                i = end_pos
                continue

            rows.append((row_id, zitat, category))
            i = end_pos2

            # Check if this INSERT statement ended (semicolon after closing paren)
            tail = sql_text[end_pos2 : end_pos2 + 10].lstrip()
            if tail.startswith(";"):
                break

        search_start = i if i > values_idx + 6 else values_idx + 6

    return rows


def _parse_sql_string(sql_text: str, start: int) -> tuple[str | None, int]:
    """Parse a SQL single-quoted string starting at position start. Returns (string, end_position)."""
    if sql_text[start] != "'":
        return None, start

    i = start + 1
    length = len(sql_text)
    chars: list[str] = []

    while i < length:
        ch = sql_text[i]
        if ch == "'":
            # Check for escaped quote ''
            if i + 1 < length and sql_text[i + 1] == "'":
                chars.append("'")
                i += 2
            else:
                # End of string
                return "".join(chars), i + 1
        elif ch == "\\":
            # Handle backslash escapes
            if i + 1 < length:
                next_ch = sql_text[i + 1]
                if next_ch == "'":
                    chars.append("'")
                elif next_ch == "\\":
                    chars.append("\\")
                elif next_ch == "n":
                    chars.append("\n")
                elif next_ch == "r":
                    chars.append("\r")
                elif next_ch == "t":
                    chars.append("\t")
                else:
                    chars.append(next_ch)
                i += 2
            else:
                chars.append(ch)
                i += 1
        else:
            chars.append(ch)
            i += 1

    return None, i


def classify_and_extract(zitat: str, category: str) -> tuple[str, str]:
    """Classify the category field and extract the best author.

    Returns (author, category).
    """
    category = category.strip()

    if not category:
        author = _extract_author_from_text(zitat)
        return (author, "")

    # Check if category is a source keyword (proverb, tongue twister, etc.)
    for kw in SOURCE_KEYWORDS:
        if kw.lower() in category.lower():
            return (category, category)

    # Check if category text appears in the quote text as attribution (after " - ")
    author_from_text = _extract_author_from_text(zitat)

    # If the category is a single word and doesn't look like an author name,
    # it's likely a topic keyword
    words = category.split()
    if len(words) == 1:
        # Single word - likely a topic. Try to get author from text.
        if author_from_text:
            return (author_from_text, category)
        return ("", category)

    # Multi-word: check if it appears in the attribution part
    if author_from_text and _fuzzy_match(category, author_from_text):
        return (category, category)

    # Multi-word that's not in attribution: assume it's an author name
    return (category, category)


def _extract_author_from_text(text: str) -> str:
    """Try to extract author from the quote text (typically after ' - ')."""
    # Look for attribution pattern: " - Author Name"
    # The dash pattern commonly used in these quotes
    match = re.search(r'" - ([^"]+?)(?:\.|,|$)', text)
    if match:
        author_part = match.group(1).strip()
        # Take just the author name (before any work title or source reference)
        # Common patterns: "Author, Work Title" or "Author: Work"
        for sep in [",", ":", ";", "."]:
            if sep in author_part:
                candidate = author_part.split(sep)[0].strip()
                if len(candidate) > 2:
                    return candidate
        return author_part[:200] if len(author_part) > 200 else author_part
    return ""


def _fuzzy_match(a: str, b: str) -> bool:
    """Check if string a is roughly contained in string b or vice versa."""
    a_lower = a.lower().strip()
    b_lower = b.lower().strip()
    return a_lower in b_lower or b_lower in a_lower


def _insert(session: Session, rows: Iterable[tuple[dict, str, list[str]]], batch: int = 1000) -> int:
    """Insert quotes, each given as (columns, author name, tag names), a committed batch at a time: the
    names of a batch are looked up and created together, not one query each. Returns how many."""
    authors, tags = Names(session, Author), Names(session, Tag)
    count = 0
    pending: list[tuple[dict, str, list[str]]] = []

    def flush() -> None:
        nonlocal count
        authors.ensure(author for _, author, _ in pending)
        tags.ensure(name for _, _, names in pending for name in names)
        quotes = [{**columns, "author_id": authors.id(author)} for columns, author, _ in pending]
        ids = session.scalars(insert(Quote).returning(Quote.id, sort_by_parameter_order=True), quotes).all()
        links = {
            (quote_id, tags.id(name)) for quote_id, (_, _, names) in zip(ids, pending, strict=True) for name in names
        }
        if links:
            session.execute(insert(quote_tags), [{"quote_id": q, "tag_id": t} for q, t in sorted(links) if t])
        session.commit()
        count += len(pending)
        pending.clear()
        if count % 10_000 < batch:
            logger.info("       Imported %d quotes...", count)

    for row in rows:
        pending.append(row)
        if len(pending) == batch:
            flush()
    if pending:
        flush()
    return count


def import_quotes_from_csv(
    session: Session,
    lines: Iterable[str],
    *,
    language: str,
    source: str | None = None,
    default_tag_names: Iterable[str] = (),
    as_is: bool = False,
) -> int:
    """Import quotes from CSV lines (columns: quote, author, category; first line is the header).

    category is treated as comma-separated tags. default_tag_names are added to every quote. A file whose
    header also names `language`, `source` and `citation` (the site's own export) says them per quote;
    `language` and `source` here are for the rows and files that do not. `as_is` takes authors and tags as written
    (an admin's own file, an export); without it they are read as the Kaggle file writes them: a work
    title after the author's name is dropped, and a "tag" of more than 100 characters is no tag.
    Returns count of imported quotes.
    """
    default_tags = list(default_tag_names)
    reader = csv.reader(lines)
    header = [name.strip().lower() for name in next(reader, None) or []]
    logger.info("CSV header: %s", header)
    column = {name: header.index(name) for name in ("language", "source", "citation") if name in header}

    def cell(row: list[str], name: str) -> str:
        return row[column[name]].strip() if name in column and column[name] < len(row) else ""

    def rows() -> Iterator[tuple[dict, str, list[str]]]:
        for row in reader:
            if len(row) < 2:
                continue
            text = row[0].strip()
            if not text:
                continue

            author = row[1].strip()
            # Clean author: remove work title after comma if present
            # e.g. "Author Name, Book Title" -> "Author Name"
            if not as_is and ", " in author:
                parts = author.split(", ", 1)
                # If the part after comma starts with uppercase and looks like a title
                # (contains spaces or >20 chars), strip it
                if len(parts[1]) > 15 or parts[1][0:1].isupper():
                    author = parts[0]

            cat_str = row[2].strip() if len(row) > 2 else ""
            names = [name.strip() for name in cat_str.split(", ")]
            columns = {
                "text": text,
                "language": cell(row, "language") if cell(row, "language") in ("de", "en") else language,
                "source": cell(row, "source")[:100] or source,
                "citation": cell(row, "citation")[:500] or None,
                "category": None,
            }
            yield columns, author, default_tags + [name for name in names if name and (as_is or len(name) <= 100)]

    count = _insert(session, rows())
    logger.info("       CSV import complete: %d quotes.", count)
    return count


def import_quotes_from_sql(session: Session, sql_path: str, *, language: str = "de", source: str | None = None) -> int:
    """Parse the SQL file and import quotes into the database. Returns count of imported quotes."""
    with open(sql_path, encoding="utf-8") as f:
        parsed = parse_sql_inserts(f.read())
    logger.info("Parsed %d rows from SQL file", len(parsed))

    def rows() -> Iterator[tuple[dict, str, list[str]]]:
        for row_id, zitat, cat in parsed:
            author, category = classify_and_extract(zitat, cat)
            columns = {"id": row_id, "text": zitat, "language": language, "source": source}
            yield {**columns, "category": category[:500] or None}, author, []

    count = _insert(session, rows())
    logger.info("       SQL import complete: %d quotes.", count)
    return count


def tag_categories(session: Session) -> int:
    """Turn every quote's category (the German dump's topic, after cleanup) into a tag and empty the
    column, so a second run finds nothing: a quote's tags are never replaced. A category that is the
    quote's author ("Deutsches Sprichwort") is no topic and makes no tag. Returns how many tags were set."""
    tags = Names(session, Tag)
    rows = session.execute(
        select(Quote.id, Quote.category, Author.name).outerjoin(Author).where(Quote.category != "")
    ).all()
    links = [
        {"quote_id": quote_id, "tag_id": tags.id(category)}
        for quote_id, category, author in rows
        if category.strip() and fold(category.strip()) != fold(author or "")
    ]
    for start in range(0, len(links), 5000):
        session.execute(insert(quote_tags).prefix_with("IGNORE"), links[start : start + 5000])
    session.execute(update(Quote).where(Quote.category.is_not(None)).values(category=None))
    session.commit()
    return len(links)
