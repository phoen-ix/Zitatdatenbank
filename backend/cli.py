"""The operator's commands: `python -m cli <command>` in the api container.

`start` is what the container runs before the server: it brings the database to the current schema,
creates the admin, imports the dataset into an empty database and cleans it. The other commands are
the same steps by hand."""

from __future__ import annotations

import argparse
import logging
import os
import sys
import time
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import func, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

import settings
from cleanup_service import CLEANUP_VERSION, run_full_cleanup
from db import SessionLocal, recount
from import_service import import_quotes_from_csv, import_quotes_from_sql, tag_categories
from models import AdminUser, Quote, get_setting, set_setting
from security import hash_password

logger = logging.getLogger("cli")


def migrate() -> None:
    command.upgrade(Config(str(Path(__file__).parent / "alembic.ini")), "head")


def create_admin(session: Session, username: str, password: str) -> bool:
    """A new admin, or a new password for an existing one, which ends that admin's sessions. True if new."""
    admin = session.scalar(select(AdminUser).where(AdminUser.username == username))
    if admin:
        admin.password_hash = hash_password(password)
        admin.session_version += 1
    else:
        session.add(AdminUser(username=username, password_hash=hash_password(password)))
    session.commit()
    return admin is None


def cleanup(session: Session) -> dict[str, int]:
    """The cleanup, then each quote's cleaned category becomes its tag, then the counts."""
    stats = run_full_cleanup(session)
    stats["categories_tagged"] = tag_categories(session)
    set_setting(session, "cleanup_version", str(CLEANUP_VERSION))
    recount(session)
    return stats


def _connect(attempts: int = 6) -> None:
    for attempt in range(1, attempts + 1):
        try:
            with SessionLocal() as session:
                session.execute(text("SELECT 1"))
            return
        except OperationalError:
            if attempt == attempts:
                logger.error("Could not connect to the database after %d attempts", attempts)
                raise
            delay = 2 ** (attempt - 1)
            logger.warning("Database not ready, retrying in %ds... (%d/%d)", delay, attempt, attempts)
            time.sleep(delay)


def start() -> None:
    began = time.monotonic()
    logger.info("=" * 60)
    logger.info("  Zitatdatenbank — Starting up")
    logger.info("=" * 60)

    logger.info("[1/5] Connecting to database...")
    _connect()
    migrate()
    logger.info("[1/5] Database connected, schema current.")

    with SessionLocal() as session:
        logger.info("[2/5] Checking admin user...")
        if not settings.ADMIN_PASSWORD:
            logger.info("       ADMIN_PASSWORD is not set, no admin created.")
        elif session.scalar(select(AdminUser.id).where(AdminUser.username == settings.ADMIN_USERNAME)):
            logger.info('       Admin user "%s" already exists.', settings.ADMIN_USERNAME)
        else:
            create_admin(session, settings.ADMIN_USERNAME, settings.ADMIN_PASSWORD)
            logger.info('       Admin user "%s" created.', settings.ADMIN_USERNAME)

        logger.info("[3/5] Checking for data to import...")
        count = session.scalar(select(func.count(Quote.id)))
        if count:
            logger.info("       Database already has %d quotes, skipping import.", count)
        else:
            sql, csv_file = Path(settings.DATA_DIR, "zitate.sql"), Path(settings.DATA_DIR, "quotes.csv")
            if sql.exists():
                logger.info("       Importing German quotes from %s ...", sql)
                import_quotes_from_sql(session, str(sql), language="de", source="Zitatdatenbank")
            if csv_file.exists():
                logger.info("       Importing English quotes from %s ...", csv_file)
                with csv_file.open(encoding="utf-8", newline="") as lines:
                    import_quotes_from_csv(session, lines, language="en", source="Kaggle")

        logger.info("[4/5] Running data cleanup...")
        done = int(get_setting(session, "cleanup_version", "0"))
        count = session.scalar(select(func.count(Quote.id)))
        if done >= CLEANUP_VERSION:
            logger.info("       Cleanup already at v%d, nothing to do.", done)
        elif count:
            logger.info(
                "       Cleaning up %d quotes (v%d → v%d)... this may take a few minutes.", count, done, CLEANUP_VERSION
            )
            logger.info("       Cleanup complete: %s", cleanup(session))
        else:
            set_setting(
                session, "cleanup_version", str(CLEANUP_VERSION)
            )  # nothing to clean: new quotes are the admin's

        logger.info("[5/5] Counting quotes per author and tag...")
        recount(session)

    logger.info("=" * 60)
    logger.info("  Startup complete in %.1fs — ready to serve", time.monotonic() - began)
    logger.info("=" * 60)


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=settings.LOG_LEVEL, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    parser = argparse.ArgumentParser(prog="python -m cli", description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("start", help="migrate, create the admin, import and clean an empty database")
    sql = commands.add_parser("import-quotes", help="import a SQL dump (id, quote, author/origin/topic)")
    sql.add_argument("path")
    sql.add_argument("--language", default="de", choices=["de", "en"])
    sql.add_argument("--source")
    csv_cmd = commands.add_parser("import-csv", help="import a CSV (columns quote, author, category = tags)")
    csv_cmd.add_argument("path")
    csv_cmd.add_argument("--language", required=True, choices=["de", "en"])
    csv_cmd.add_argument("--source")
    csv_cmd.add_argument("--default-tags", default="", help="comma-separated tags for every imported quote")
    commands.add_parser("cleanup-quotes", help="fix wiki markup, authors and duplicates; categories become tags")
    admin = commands.add_parser("create-admin", help="create an admin, or set a new password (ends their sessions)")
    admin.add_argument("--username", required=True)
    admin.add_argument("--password", default=os.environ.get("NEW_ADMIN_PASSWORD"), help="or NEW_ADMIN_PASSWORD")
    args = parser.parse_args(argv)

    if args.command == "start":
        start()
        return 0
    migrate()
    with SessionLocal() as session:
        if args.command in ("import-quotes", "import-csv") and not Path(args.path).exists():
            print(f"File not found: {args.path}")
            return 1
        if args.command == "import-quotes":
            count = import_quotes_from_sql(session, args.path, language=args.language, source=args.source)
            recount(session)
            print(f"Imported {count} quotes.")
        elif args.command == "import-csv":
            default_tags = [name.strip() for name in args.default_tags.split(",") if name.strip()]
            with open(args.path, encoding="utf-8", newline="") as lines:
                count = import_quotes_from_csv(
                    session, lines, language=args.language, source=args.source, default_tag_names=default_tags
                )
            recount(session)
            print(f"Imported {count} quotes.")
        elif args.command == "cleanup-quotes":
            for key, value in cleanup(session).items():
                print(f"{key}: {value}")
        elif args.command == "create-admin":
            if not args.password:
                parser.error("create-admin needs --password or NEW_ADMIN_PASSWORD")
            new = create_admin(session, args.username, args.password)
            print(f'Admin user "{args.username}" {"created" if new else "password updated"}.')
    return 0


if __name__ == "__main__":
    sys.exit(main())
