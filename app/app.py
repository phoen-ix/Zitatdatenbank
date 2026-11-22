from __future__ import annotations

import logging
import os
import secrets
import time
from datetime import timedelta
from urllib.parse import quote as urlquote
from urllib.parse import urlparse

import click
from flask import Flask, Response, flash, g, jsonify, redirect, render_template, request, session, url_for
from flask_login import current_user
from flask_wtf.csrf import CSRFError
from markupsafe import Markup, escape
from werkzeug.security import generate_password_hash

from extensions import csrf, db, limiter, login_manager, migrate
from helpers import _, get_active_theme, get_cached_result, get_setting, hex_to_rgb, is_dark_theme, same_site_referrer


def setup_logging() -> None:
    log_level = os.environ.get('LOG_LEVEL', 'INFO').upper()
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter('%(asctime)s %(levelname)s [%(name)s] %(message)s'))
    root = logging.getLogger()
    root.setLevel(getattr(logging, log_level, logging.INFO))
    root.addHandler(handler)
    logging.getLogger('werkzeug').setLevel(logging.WARNING)


setup_logging()
logger = logging.getLogger(__name__)


app = Flask(__name__)
# BEHIND_PROXY=N: N reverse proxies in front; trust exactly their N X-Forwarded-* entries
# (counted from the right) so rate limits and redirects see the client and the host it
# asked for. 0 (default): the peer address.
_proxy_hops = int(os.environ.get('BEHIND_PROXY') or 0)
if _proxy_hops:
    from werkzeug.middleware.proxy_fix import ProxyFix

    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=_proxy_hops, x_proto=_proxy_hops, x_host=_proxy_hops)

_secret = os.environ.get('SECRET_KEY', '')
if not _secret or _secret == 'change-this-to-a-random-secret-key':
    if os.environ.get('FLASK_TESTING') == '1':
        _secret = 'test-key-not-for-production'
    else:
        raise RuntimeError(
            'SECRET_KEY is not set or is the insecure default. Set a strong random value in your .env file.'
        )
app.config['SECRET_KEY'] = _secret

_db_uri = os.environ.get('SQLALCHEMY_DATABASE_URI', '')
if not _db_uri:
    _db_user = os.environ.get('DB_USER', '')
    _db_pass = os.environ.get('DB_PASSWORD', '')
    if not _db_user or not _db_pass:
        if os.environ.get('FLASK_TESTING') == '1':
            _db_uri = 'sqlite://'
        else:
            raise RuntimeError(
                'DB_USER and DB_PASSWORD must be set in your .env file (or set SQLALCHEMY_DATABASE_URI directly).'
            )
    else:
        _db_host = os.environ.get('DB_HOST', 'localhost')
        _db_port = os.environ.get('DB_PORT', '3306')
        _db_name = os.environ.get('DB_NAME', 'zitatdatenbank')
        _db_cred = f'{urlquote(_db_user, safe="")}:{urlquote(_db_pass, safe="")}'
        _db_uri = f'mysql+pymysql://{_db_cred}@{_db_host}:{_db_port}/{_db_name}'
app.config['SQLALCHEMY_DATABASE_URI'] = _db_uri
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(hours=8)
app.config['SESSION_COOKIE_HTTPONLY'] = True
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
# Secure-only unless SESSION_COOKIE_SECURE=false (plain HTTP on a LAN); always off in tests.
_cookie_secure = os.environ.get('SESSION_COOKIE_SECURE', 'true').strip().lower() not in ('0', 'false', 'no', 'off')
if os.environ.get('FLASK_TESTING') != '1':
    app.config['SESSION_COOKIE_SECURE'] = _cookie_secure

db.init_app(app)
migrate.init_app(app, db, directory=os.path.join(app.root_path, 'migrations'))
csrf.init_app(app)
limiter.init_app(app)
login_manager.init_app(app)
login_manager.login_view = 'auth.login'

# After the extensions: models and routes import them initialised.
import models  # noqa: E402
from routes import register_blueprints  # noqa: E402

register_blueprints(app)


@app.template_filter('nlbr')
def nl_br_filter(text):
    """Convert // line breaks in quotes to <br> tags."""
    if not text:
        return text
    return Markup(escape(text).replace(' // ', Markup('<br>')).replace('//', Markup('<br>')))


@login_manager.user_loader
def load_user(user_id):
    # "<id>:<session version>" (AdminUser.get_id): a session from before a sign-out or a new password is refused.
    uid, _sep, version = user_id.partition(':')
    user = db.session.get(models.AdminUser, int(uid))
    return user if user and str(user.session_version) == version else None


@login_manager.unauthorized_handler
def unauthorized():
    flash(_('login_required'), 'error')
    # Only a page can be returned to: an action's URL (delete, ...) answers a GET with 405.
    if request.method != 'GET':
        return redirect(url_for('auth.login'))
    # Relative: the login only follows a `next` without a host (request.url has one).
    return redirect(url_for('auth.login', next=request.full_path if request.query_string else request.path))


@app.errorhandler(404)
def not_found_handler(e):
    if request.path.startswith('/api/'):
        return jsonify({'status': 'error', 'detail': 'Not found'}), 404
    return render_template('errors/404.html'), 404


@app.errorhandler(500)
def internal_error_handler(e):
    logger.error('Internal server error: %s', e)
    if request.path.startswith('/api/'):
        return jsonify({'status': 'error', 'detail': 'Internal server error'}), 500
    db.session.rollback()
    try:
        return render_template('errors/500.html'), 500
    except Exception:
        # The database is down: errors/500.html (base.html) cannot read theme, site name or user.
        db.session.rollback()
        page = app.jinja_env.get_template('errors/500_plain.html')
        return page.render(_=_, lang=session.get('lang', 'de')), 500


@app.errorhandler(429)
def ratelimit_handler(e):
    if request.is_json or request.path.startswith('/api/'):
        return jsonify({'status': 'error', 'detail': str(e.description)}), 429
    flash(_('rate_limited'), 'error')
    ref = same_site_referrer()
    # Not back to the limited page itself: that request would be limited too, a redirect loop.
    if ref and urlparse(ref).path == request.path:
        ref = None
    return redirect(ref or url_for('main.index'))


@app.errorhandler(CSRFError)
def csrf_error_handler(e):
    # A missing or expired token (Flask-WTF: 1 h) is a form opened too long ago: say so and
    # reload it with a fresh token instead of werkzeug's bare English 400 page.
    flash(_('form_expired'), 'error')
    # The admin's quote form comes back with what was typed, under a fresh token.
    if current_user.is_authenticated and request.endpoint in ('admin.add_quote', 'admin.edit_quote'):
        quote_id = request.view_args.get('quote_id')
        quote = db.session.get(models.Quote, quote_id) if quote_id else None
        if quote or not quote_id:
            return render_template('admin/quote_form.html', quote=quote, form_data=request.form), 400
    return redirect(same_site_referrer() or url_for('main.index'))


@app.context_processor
def inject_globals():
    theme = get_active_theme()
    nonce = secrets.token_urlsafe(16)
    g.csp_nonce = nonce
    return dict(
        _=_,
        theme=theme,
        theme_navbar_rgb=hex_to_rgb(theme.get('color_navbar', '#6b4c3b')),
        is_dark=is_dark_theme(theme),
        csp_nonce=nonce,
        site_name=get_cached_result('site_name', lambda: get_setting('site_name', 'Zitatdatenbank')),
        current_lang=session.get('lang', 'de'),
    )


@app.after_request
def set_security_headers(response: Response) -> Response:
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    if 'text/html' in response.content_type:
        # Pages not rendered from a template (werkzeug's error pages) have no nonce.
        nonce = g.get('csp_nonce', '')
        script_src = f"'self' 'nonce-{nonce}'" if nonce else "'self'"
        response.headers['Content-Security-Policy'] = (
            "default-src 'self'; "
            f'script-src {script_src}; '
            "style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; "
            "font-src 'self'; "
            "connect-src 'self'; "
            "frame-ancestors 'none'; "
            "base-uri 'self'; "
            "form-action 'self'; "
            "object-src 'none'"
        )
    return response


def _migrate_db():
    """Bring the schema to the migration head. A database from before the migrations
    (tables made by create_all, no alembic_version) is stamped: it already has the baseline."""
    from flask_migrate import stamp, upgrade

    tables = db.inspect(db.engine).get_table_names()
    if 'quote' in tables and 'alembic_version' not in tables:
        db.create_all()  # tables a very old install may lack; the baseline has them all
        stamp(revision='b7ad4755a185')  # the baseline, not the head: the later migrations still run
        logger.info('       Existing database stamped at the baseline migration.')
    upgrade()


# CLI commands
@app.cli.command('import-quotes')
@click.argument('path')
def import_quotes_cmd(path):
    """Import quotes from a SQL dump file."""
    _migrate_db()
    from import_service import import_quotes_from_sql

    if not os.path.exists(path):
        click.echo(f'File not found: {path}')
        return
    count = import_quotes_from_sql(path)
    click.echo(f'Imported {count} quotes.')


@app.cli.command('import-csv')
@click.argument('path')
@click.option('--default-tags', default='', help='Comma-separated default tags for all imported quotes')
def import_csv_cmd(path, default_tags):
    """Import quotes from a CSV file (columns: quote, author, category)."""
    _migrate_db()
    from import_service import import_quotes_from_csv

    if not os.path.exists(path):
        click.echo(f'File not found: {path}')
        return
    tag_names = [t.strip() for t in default_tags.split(',') if t.strip()] if default_tags else []
    count = import_quotes_from_csv(path, tag_names)
    click.echo(f'Imported {count} quotes.')


@app.cli.command('cleanup-quotes')
def cleanup_quotes_cmd():
    """Clean up quote data: fix wiki markup, truncated authors, duplicates."""
    _migrate_db()
    from cleanup_service import run_full_cleanup

    stats = run_full_cleanup()
    for key, val in stats.items():
        click.echo(f'{key}: {val}')


@app.cli.command('create-admin')
@click.option('--username', prompt=True)
@click.option('--password', prompt=True, hide_input=True)
def create_admin_cmd(username, password):
    """Create an admin user."""
    _migrate_db()
    existing = models.AdminUser.query.filter_by(username=username).first()
    if existing:
        existing.password_hash = generate_password_hash(password)
        existing.session_version += 1  # ends every session signed in with the old password
        db.session.commit()
        click.echo(f'Admin user "{username}" password updated.')
    else:
        admin = models.AdminUser(
            username=username,
            password_hash=generate_password_hash(password),
        )
        db.session.add(admin)
        db.session.commit()
        click.echo(f'Admin user "{username}" created.')


def _ensure_admin():
    """Create admin user from env vars if no admin exists."""
    username = os.environ.get('ADMIN_USERNAME', 'admin')
    password = os.environ.get('ADMIN_PASSWORD', '')
    if not password:
        return
    existing = models.AdminUser.query.filter_by(username=username).first()
    if existing:
        logger.info('       Admin user "%s" already exists.', username)
    else:
        admin = models.AdminUser(
            username=username,
            password_hash=generate_password_hash(password),
        )
        db.session.add(admin)
        db.session.commit()
        logger.info('       Admin user "%s" created.', username)


def _auto_import():
    """Auto-import quotes on first startup if table is empty."""
    count = db.session.query(models.Quote).count()
    if count > 0:
        logger.info('       Database already has %d quotes, skipping import.', count)
        return
    # Import SQL dump (German quotes)
    for path in ['/data/zitate.sql', '/app/data/zitate.sql', 'data/zitate.sql']:
        if os.path.exists(path):
            logger.info('       Importing German quotes from %s ...', path)
            from import_service import import_quotes_from_sql

            imported = import_quotes_from_sql(path)
            logger.info('       Imported %d German quotes.', imported)
            break

    # Import CSV (English quotes) if present
    for path in ['/data/quotes.csv', '/app/data/quotes.csv', 'data/quotes.csv']:
        if os.path.exists(path):
            logger.info('       Importing English quotes from %s ...', path)
            from import_service import import_quotes_from_csv

            tag_names = ['English', 'Englisch', 'Source: Kaggle']
            imported = import_quotes_from_csv(path, tag_names)
            logger.info('       Imported %d English quotes.', imported)
            break


def _auto_cleanup():
    """Run quote cleanup if version is outdated. Uses a version Setting to avoid re-running."""
    from cleanup_service import CLEANUP_VERSION
    from helpers import get_setting, set_setting

    current = int(get_setting('cleanup_version', '0'))
    if current >= CLEANUP_VERSION:
        logger.info('       Cleanup already at v%d, nothing to do.', current)
        return
    count = db.session.query(models.Quote).count()
    if count == 0:
        return
    logger.info(
        '       Cleaning up %d quotes (v%d → v%d)... this may take a few minutes.', count, current, CLEANUP_VERSION
    )
    from cleanup_service import run_full_cleanup

    stats = run_full_cleanup()
    set_setting('cleanup_version', str(CLEANUP_VERSION))
    logger.info('       Cleanup complete: %s', stats)


def _auto_migrate_tags():
    """Migrate category field to tags (one-time): quotes without tags (the German SQL
    import) get the default German tags plus their category. Tagged quotes keep their tags."""
    from helpers import get_setting, set_setting

    if get_setting('tags_migrated', '') == '1':
        logger.info('       Tags already migrated.')
        return
    count = db.session.query(models.Quote).count()
    if count == 0:
        return
    all_quotes = models.Quote.query.filter(~models.Quote.tags.any()).all()
    if not all_quotes:
        set_setting('tags_migrated', '1')
        logger.info('       All %d quotes are tagged, nothing to migrate.', count)
        return
    logger.info('       Migrating categories to tags for %d untagged quotes...', len(all_quotes))

    # Create default tags
    default_tag_names = ['Deutsch', 'German', 'Quelle: Zitatdatenbank']
    default_tags = []
    for name in default_tag_names:
        tag = models.Tag.query.filter_by(name=name).first()
        if not tag:
            tag = models.Tag(name=name)
            db.session.add(tag)
            db.session.flush()
        default_tags.append(tag)

    # Build tag cache from all existing tags + categories
    tag_cache: dict[str, models.Tag] = {}
    for tag in models.Tag.query.all():
        tag_cache[tag.name] = tag
    for t in default_tags:
        tag_cache[t.name] = t

    categories_seen: dict[str, str] = {}  # lowercase -> preferred casing
    for q in all_quotes:
        cat = (q.category or '').strip()
        if cat and cat.lower() not in categories_seen:
            categories_seen[cat.lower()] = cat

    # Create tags for unique categories not yet in DB (case-insensitive dedup)
    tag_cache_lower = {k.lower(): v for k, v in tag_cache.items()}
    for cat_lower, cat_name in categories_seen.items():
        if cat_lower not in tag_cache_lower:
            tag = models.Tag(name=cat_name)
            db.session.add(tag)
            tag_cache[cat_name] = tag
            tag_cache_lower[cat_lower] = tag
        else:
            # Map original category name to existing tag
            tag_cache[cat_name] = tag_cache_lower[cat_lower]
    db.session.flush()

    # Assign tags to quotes (default tags + category tag)
    for i, q in enumerate(all_quotes):
        q.tags = list(default_tags)
        cat = (q.category or '').strip()
        if cat and cat in tag_cache:
            cat_tag = tag_cache[cat]
            if cat_tag not in q.tags:
                q.tags.append(cat_tag)
        if (i + 1) % 1000 == 0:
            db.session.flush()
            logger.info('       Tagged %d / %d quotes...', i + 1, len(all_quotes))

    db.session.commit()
    set_setting('tags_migrated', '1')
    logger.info('       Tag migration complete: %d quotes, %d tags.', len(all_quotes), len(tag_cache))


def _ensure_fulltext_indexes():
    """Create FULLTEXT indexes on quote table if not present (MariaDB only)."""
    if db.engine.dialect.name == 'sqlite':
        return
    try:
        result = db.session.execute(
            db.text(
                'SELECT INDEX_NAME FROM information_schema.STATISTICS '
                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quote' AND INDEX_NAME = 'ft_quote_text'"
            )
        )
        if result.fetchone():
            logger.info('       FULLTEXT indexes already exist.')
            return
        logger.info('       Creating FULLTEXT indexes (may take a moment)...')
        db.session.execute(db.text('ALTER TABLE quote ADD FULLTEXT INDEX ft_quote_text (text)'))
        db.session.execute(db.text('ALTER TABLE quote ADD FULLTEXT INDEX ft_quote_author (author)'))
        db.session.commit()
        logger.info('       FULLTEXT indexes created.')
    except Exception as e:
        logger.warning('       Could not create FULLTEXT indexes: %s', e)
        db.session.rollback()


# Startup sequence: only for the server (gunicorn, `python app.py`). Flask sets
# FLASK_RUN_FROM_CLI for every `flask …` command (`flask run` too): the app's own commands
# migrate the schema themselves, `flask db …` must see it untouched.
if os.environ.get('FLASK_TESTING') == '1' or os.environ.get('FLASK_RUN_FROM_CLI') == 'true':
    pass
else:
    from sqlalchemy.exc import OperationalError

    _startup_start = time.monotonic()
    logger.info('=' * 60)
    logger.info('  Zitatdatenbank — Starting up')
    logger.info('=' * 60)
    if not _cookie_secure:
        logger.warning(
            'SESSION_COOKIE_SECURE=false: session cookies also go over plain HTTP. '
            'Use this only on a trusted network; behind HTTPS leave it at true.'
        )

    max_retries = 5
    for attempt in range(1, max_retries + 1):
        try:
            with app.app_context():
                logger.info('[1/6] Connecting to database...')
                db.session.execute(db.text('SELECT 1'))
                _migrate_db()
                logger.info('[1/6] Database connected.')

                logger.info('[2/6] Checking admin user...')
                _ensure_admin()

                logger.info('[3/6] Checking for data to import...')
                _auto_import()

                logger.info('[4/6] Running data cleanup...')
                _auto_cleanup()

                logger.info('[5/6] Migrating tags...')
                _auto_migrate_tags()

                logger.info('[6/6] Ensuring search indexes...')
                _ensure_fulltext_indexes()

            _elapsed = time.monotonic() - _startup_start
            logger.info('=' * 60)
            logger.info('  Startup complete in %.1fs — ready to serve', _elapsed)
            logger.info('=' * 60)
            break
        except OperationalError:
            if attempt == max_retries:
                logger.error('Could not connect to database after %d attempts', max_retries)
                raise
            delay = 2 ** (attempt - 1)
            logger.warning('DB not ready, retrying in %ds... (%d/%d)', delay, attempt, max_retries)
            time.sleep(delay)


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=os.environ.get('FLASK_DEBUG') == '1')
