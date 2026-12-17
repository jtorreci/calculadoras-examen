#!/bin/sh
# Migraciones y estáticos en cada arranque; luego gunicorn.
set -e
python manage.py migrate --noinput
python manage.py collectstatic --noinput --verbosity 0
exec gunicorn config.wsgi:application --bind 0.0.0.0:8000 \
    --workers "${GUNICORN_WORKERS:-2}" --timeout "${GUNICORN_TIMEOUT:-60}" \
    --access-logfile - --forwarded-allow-ips '*'
