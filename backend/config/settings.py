"""
Préstamo de calculadoras: settings.

Todo se configura por variables de entorno (en producción, el .env que lee compose). Sin DB_HOST se usa
SQLite, para desarrollo y tests. Si se despliega bajo un prefijo de ruta (midominio.es/calculadoras/),
el proxy quita el prefijo y FORCE_SCRIPT_NAME hace que Django lo vuelva a poner en las URLs generadas.
"""

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name, default=None):
    return os.environ.get(name, default)


def env_bool(name, default=False):
    return env(name, str(default)).strip().lower() in {'1', 'true', 'yes', 'si', 'sí'}


def env_list(name, default=''):
    return [item.strip() for item in env(name, default).split(',') if item.strip()]


DEBUG = env_bool('DEBUG', False)
SECRET_KEY = env('SECRET_KEY') or ('dev-insecure-key' if DEBUG else None)
if not SECRET_KEY:
    raise ImproperlyConfigured('SECRET_KEY es obligatorio fuera de DEBUG')

ALLOWED_HOSTS = env_list('ALLOWED_HOSTS', 'localhost,127.0.0.1' if DEBUG else '')
CSRF_TRUSTED_ORIGINS = env_list('CSRF_TRUSTED_ORIGINS')

INSTALLED_APPS = [
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.staticfiles',
    'loans',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'
WSGI_APPLICATION = 'config.wsgi.application'

TEMPLATES = [{
    'BACKEND': 'django.template.backends.django.DjangoTemplates',
    'DIRS': [],
    'APP_DIRS': True,
    'OPTIONS': {'context_processors': []},
}]

if env('DB_HOST'):
    DATABASES = {'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'HOST': env('DB_HOST'),
        'PORT': env('DB_PORT', '5432'),
        'NAME': env('DB_NAME', 'calculadoras'),
        'USER': env('DB_USER', 'calculadoras'),
        'PASSWORD': env('DB_PASSWORD', ''),
        'CONN_MAX_AGE': 60,
    }}
else:
    DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': BASE_DIR / 'db.sqlite3'}}

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

LANGUAGE_CODE = 'es-es'
TIME_ZONE = 'Europe/Madrid'
USE_I18N = True
USE_TZ = True

# --- Prefijo de ruta (opcional) ---
FORCE_SCRIPT_NAME = env('FORCE_SCRIPT_NAME', '').rstrip('/') or None
_PREFIX = FORCE_SCRIPT_NAME or ''

# Estáticos de Django (no hay admin; quedan por si acaso) y el frontend compilado (Vite, rutas relativas).
STATIC_URL = f'{_PREFIX}/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
# gunicorn carga Django con set_prefix=False: WhiteNoise debe recibir la ruta que ve la app (sin prefijo).
WHITENOISE_STATIC_PREFIX = '/static/'
FRONTEND_DIST = Path(env('FRONTEND_DIST', str(BASE_DIR / 'frontend_dist')))
WHITENOISE_ROOT = FRONTEND_DIST if FRONTEND_DIST.is_dir() else None

SESSION_COOKIE_PATH = f'{_PREFIX}/'
CSRF_COOKIE_PATH = f'{_PREFIX}/'
# Nombres de cookie propios, por si otras apps Django comparten el host.
SESSION_COOKIE_NAME = 'calc_sessionid'
CSRF_COOKIE_NAME = 'calc_csrftoken'
SESSION_COOKIE_AGE = 60 * 60 * 12  # una jornada
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Lax'

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = env_bool('SECURE_SSL_REDIRECT', True)
    # Se compara con la ruta sin la barra inicial y con el prefijo (calculadora/health/).
    SECURE_REDIRECT_EXEMPT = [r'(^|/)health/$']
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    X_FRAME_OPTIONS = 'DENY'

# --- Correo ---
EMAIL_BACKEND = env('EMAIL_BACKEND', 'django.core.mail.backends.console.EmailBackend' if DEBUG
                    else 'django.core.mail.backends.smtp.EmailBackend')
EMAIL_HOST = env('EMAIL_HOST', 'localhost')
EMAIL_PORT = int(env('EMAIL_PORT', '587'))
EMAIL_HOST_USER = env('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = env('EMAIL_HOST_PASSWORD', '')
EMAIL_USE_TLS = env_bool('EMAIL_USE_TLS', True)
EMAIL_USE_SSL = env_bool('EMAIL_USE_SSL', False)
EMAIL_TIMEOUT = 20
DEFAULT_FROM_EMAIL = env('DEFAULT_FROM_EMAIL', 'no-reply@localhost')

# --- Datos del centro (cabecera, pie y título de la web) ---
CENTER_NAME = env('CENTER_NAME', 'Mi centro')
UNIVERSITY_NAME = env('UNIVERSITY_NAME', 'Universidad de Extremadura')
CALCULATOR_MODEL = env('CALCULATOR_MODEL', '')
# Calculadoras con las que arranca el inventario. Solo se usa la primera vez, al crear la base de datos.
INITIAL_STOCK = int(env('INITIAL_STOCK', '0') or 0)

# --- Dominio de la app ---
# URL pública de la app, para los enlaces de los correos (sin barra final).
PUBLIC_BASE_URL = env('PUBLIC_BASE_URL', 'http://localhost:8000').rstrip('/')
# Solo estos dominios pueden reservar.
BOOKING_EMAIL_DOMAINS = [d.lower() for d in env_list('BOOKING_EMAIL_DOMAINS', 'unex.es')]
# Roles: ver docs/despliegue.md. Las listas viven en el .env.
APPROVER_EMAILS = [e.lower() for e in env_list('APPROVER_EMAILS')]
CONSERJERIA_EMAILS = [e.lower() for e in env_list('CONSERJERIA_EMAILS')]
# Quién recibe el aviso de cada reserva confirmada (pendiente de aprobación). Vacío: no se avisa.
APPROVAL_NOTIFY_EMAILS = [e.lower() for e in env_list('APPROVAL_NOTIFY_EMAILS')]
# Reserva sin confirmar: caduca y no ocupa calculadoras.
BOOKING_CONFIRM_HOURS = int(env('BOOKING_CONFIRM_HOURS', '24'))
# Enlace de acceso del personal: un solo uso (depende de last_login) y caduca.
PASSWORD_RESET_TIMEOUT = int(env('LOGIN_LINK_MINUTES', '15')) * 60
# Límite de correos con enlace por hora.
MAIL_LIMIT_PER_ADDRESS = int(env('MAIL_LIMIT_PER_ADDRESS', '5'))
MAIL_LIMIT_PER_IP = int(env('MAIL_LIMIT_PER_IP', '20'))
# Franja reservable (horas enteras) y duración máxima.
OPENING_HOUR = int(env('OPENING_HOUR', '8'))
CLOSING_HOUR = int(env('CLOSING_HOUR', '21'))
MAX_DURATION_HOURS = int(env('MAX_DURATION_HOURS', '6'))

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'handlers': {'console': {'class': 'logging.StreamHandler'}},
    'root': {'handlers': ['console'], 'level': env('LOG_LEVEL', 'INFO')},
}
