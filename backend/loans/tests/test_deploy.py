"""
Configuración de despliegue: prefijo de ruta (el proxy lo quita), datos del centro y parque inicial.

Los settings se leen del entorno al importarse, así que se comprueban en un subproceso.
"""

import os
import subprocess
import sys
import tempfile
from importlib import import_module
from pathlib import Path

from django.apps import apps
from django.test import SimpleTestCase, TestCase, override_settings

from loans.models import InventoryEvent

BACKEND = Path(__file__).resolve().parents[2]


def run_django(code, **env):
    full_env = {k: v for k, v in os.environ.items() if k not in {'DEBUG', 'FORCE_SCRIPT_NAME', 'DB_HOST'}}
    full_env.update({'SECRET_KEY': 'x' * 50, 'ALLOWED_HOSTS': 'calculadoras.centro.example',
                     'DJANGO_SETTINGS_MODULE': 'config.settings'}, **env)
    result = subprocess.run([sys.executable, '-W', 'ignore', '-c', code], capture_output=True, text=True,
                            cwd=BACKEND, env=full_env)
    return result


class PrefixSettingsTest(SimpleTestCase):

    def test_prefijo_en_estaticos_y_cookies(self):
        result = run_django(
            'import re, django\n'
            'from django.conf import settings as s\n'
            'django.setup(set_prefix=False)\n'
            'print(s.FORCE_SCRIPT_NAME, s.STATIC_URL, s.SESSION_COOKIE_PATH, s.CSRF_COOKIE_PATH)\n'
            'print(s.SESSION_COOKIE_NAME, s.CSRF_COOKIE_NAME, s.SESSION_COOKIE_SECURE)\n'
            'print(any(re.search(p, "calculadora/health/") for p in s.SECURE_REDIRECT_EXEMPT))\n',
            FORCE_SCRIPT_NAME='/calculadora/')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.splitlines(), [
            '/calculadora /calculadora/static/ /calculadora/ /calculadora/',
            'calc_sessionid calc_csrftoken True',
            'True',
        ])

    def test_sin_secret_key_no_arranca(self):
        result = run_django('import django; django.setup()', SECRET_KEY='')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('SECRET_KEY', result.stderr)

    def test_whitenoise_sirve_el_frontend_sin_prefijo(self):
        """Como bajo gunicorn (set_prefix=False): Caddy entrega /assets/..., sin /calculadora."""
        with tempfile.TemporaryDirectory() as dist:
            Path(dist, 'assets').mkdir()
            Path(dist, 'assets', 'app.js').write_text('console.log(1)')
            result = run_django(
                'import django\n'
                'django.setup(set_prefix=False)\n'
                'from whitenoise.middleware import WhiteNoiseMiddleware\n'
                'mw = WhiteNoiseMiddleware(lambda r: None)\n'
                'print(sorted(mw.files))\n',
                FORCE_SCRIPT_NAME='/calculadora', FRONTEND_DIST=dist)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("'/assets/app.js'", result.stdout)


class CenterSettingsTest(TestCase):

    @override_settings(CENTER_NAME='Facultad X', UNIVERSITY_NAME='Universidad Y', CALCULATOR_MODEL='Modelo Z')
    def test_la_sesion_lleva_los_datos_del_centro(self):
        data = self.client.get('/api/session/').json()
        self.assertEqual((data['centerName'], data['universityName'], data['calculatorModel']),
                         ('Facultad X', 'Universidad Y', 'Modelo Z'))

    def test_parque_inicial(self):
        migration = import_module('loans.migrations.0002_initial_stock')
        for stock, existing, expected in [(40, False, 40), (0, False, 0), (40, True, 7)]:
            with self.subTest(stock=stock, existing=existing), override_settings(INITIAL_STOCK=stock):
                InventoryEvent.objects.all().delete()
                if existing:
                    InventoryEvent.objects.create(kind='alta', quantity=7, reason='Previo')
                migration.initial_stock(apps, None)
                self.assertEqual(InventoryEvent.total(), expected)


class SpaIndexTest(SimpleTestCase):

    def test_sirve_el_index_compilado(self):
        with tempfile.TemporaryDirectory() as dist:
            Path(dist, 'index.html').write_text('<div id="root"></div>')
            with override_settings(FRONTEND_DIST=Path(dist)):
                resp = self.client.get('/', {'confirmar': 'abc'})
                self.assertEqual(resp.status_code, 200)
                self.assertIn(b'id="root"', b''.join(resp.streaming_content))

    def test_sin_compilar_da_404(self):
        with tempfile.TemporaryDirectory() as dist:
            with override_settings(FRONTEND_DIST=Path(dist)):
                self.assertEqual(self.client.get('/').status_code, 404)

    def test_health(self):
        self.assertEqual(self.client.get('/health/').json(), {'ok': True})
