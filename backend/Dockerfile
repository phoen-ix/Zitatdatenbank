FROM python:3.15.2-slim-trixie AS runtime

WORKDIR /app

# mariadb-client: backups (mariadb-dump) and restores (mariadb).
RUN apt-get update && apt-get install -y --no-install-recommends mariadb-client && rm -rf /var/lib/apt/lists/*

COPY requirements.lock .
RUN pip install --require-hashes --no-deps --no-cache-dir -r requirements.lock

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && mkdir -p /backups /data

COPY . .
# /backups and /data are bind mounts: on the host they must belong to uid 1000 too.
RUN chown -R 1000:1000 /app /backups /data
USER 1000:1000

EXPOSE 8000
ENV PYTHONUNBUFFERED=1

# The first start imports and cleans the dataset before the server listens (docker-compose.yml gives it time).
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health', timeout=5)" || exit 1

ENTRYPOINT ["/entrypoint.sh"]
# `cli start`: schema, admin, import, cleanup. Then one server process: the cache and the rate limiter
# live in it, and its thread pool serves requests side by side.
CMD ["sh", "-c", "python -m cli start && exec uvicorn app:create_app --factory --host 0.0.0.0 --port 8000"]

# Test image (CI's API tests): the runtime plus pytest and httpx2 from the dev lock; the checkout's backend/ is
# mounted over /app.
FROM runtime AS test
USER root
RUN pip install --require-hashes --no-deps --no-cache-dir -r requirements-dev.lock
USER 1000:1000
