"""Reserva pública: correo de confirmación, stock por franja, caducidad, cancelación (S2)."""

import json
import re
from datetime import timedelta
from smtplib import SMTPException
from unittest import mock

from django.core import mail
from django.test import Client, TestCase, override_settings
from django.utils import timezone

from loans.models import Loan, MailSent

ROLES = dict(APPROVER_EMAILS=['jefa@centro.example'], CONSERJERIA_EMAILS=['conserje@centro.example'],
             PUBLIC_BASE_URL='https://calculadoras.centro.example/calculadora')


def tomorrow():
    return (timezone.localdate() + timedelta(days=1)).isoformat()


def booking(**overrides):
    data = {'subject': 'Cálculo I', 'date': tomorrow(), 'startTime': '10:00', 'duration': 2,
            'quantity': 30, 'teacherName': 'Ana', 'teacherEmail': 'ana@centro.example'}
    data.update(overrides)
    return data


@override_settings(**ROLES)
class BookingApiTest(TestCase):

    def post(self, url, data, **extra):
        return self.client.post(url, json.dumps(data), content_type='application/json', **extra)

    def book(self, **overrides):
        return self.post('/api/loans/', booking(**overrides))

    def token_from_last_mail(self, param='confirmar'):
        match = re.search(rf'/calculadora/\?{param}=(\S+)', mail.outbox[-1].body)
        self.assertIsNotNone(match, mail.outbox[-1].body)
        return match.group(1)

    def confirm(self, token):
        return self.post('/api/loans/confirm/', {'token': token})

    # --- crear ---

    def test_reserva_queda_sin_confirmar_y_manda_el_enlace(self):
        resp = self.book()
        self.assertEqual(resp.status_code, 201, resp.content)
        loan = Loan.objects.get()
        self.assertEqual(loan.status, Loan.UNCONFIRMED)
        self.assertEqual(resp.json()['loan']['status'], 'unconfirmed')
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['ana@centro.example'])
        self.assertIn('Cálculo I', mail.outbox[0].body)
        self.token_from_last_mail()

    def test_solo_correos_del_dominio(self):
        resp = self.book(teacherEmail='ana@gmail.com')
        self.assertEqual(resp.status_code, 400)
        self.assertIn('@centro.example', resp.json()['error'])
        self.assertFalse(Loan.objects.exists())
        self.assertEqual(mail.outbox, [])

    def test_correo_se_normaliza(self):
        self.assertEqual(self.book(teacherEmail='  Ana@CENTRO.example ').status_code, 201)
        self.assertEqual(Loan.objects.get().teacher_email, 'ana@centro.example')

    def test_validaciones_de_horario(self):
        ayer = (timezone.localdate() - timedelta(days=1)).isoformat()
        casos = [
            (dict(date=ayer), 'futuro'),
            (dict(startTime='07:00'), 'entre las'),
            (dict(startTime='20:00', duration=2), 'entre las'),
            (dict(duration=7), 'duración'),
            (dict(startTime='10:10'), 'en punto'),
            (dict(quantity=0), 'mayor que 0'),
            (dict(subject='  '), 'asignatura'),
            (dict(date='mañana'), 'Fecha'),
        ]
        for cambios, texto in casos:
            with self.subTest(cambios=cambios):
                resp = self.book(**cambios)
                self.assertEqual(resp.status_code, 400)
                self.assertIn(texto, resp.json()['error'])
        self.assertFalse(Loan.objects.exists())

    def test_no_se_reserva_mas_de_lo_que_queda(self):
        self.confirm(self._booked_token(quantity=80))
        resp = self.book(quantity=30, teacherEmail='luis@centro.example')
        self.assertEqual(resp.status_code, 409)
        self.assertIn('Solo quedan 20', resp.json()['error'])

    def test_peticion_mal_formada(self):
        resp = self.client.post('/api/loans/', 'no es json', content_type='application/json')
        self.assertEqual(resp.status_code, 400)

    # --- stock por franja (Plan de Verificación del prototipo) ---

    def _booked_token(self, **overrides):
        self.assertEqual(self.book(**overrides).status_code, 201)
        return self.token_from_last_mail()

    def test_solapamiento_parcial(self):
        self.confirm(self._booked_token(startTime='10:00', duration=2, quantity=60))
        resp = self.book(startTime='11:00', duration=2, quantity=50, teacherEmail='luis@centro.example')
        self.assertEqual(resp.status_code, 409)
        self.assertIn('Solo quedan 40', resp.json()['error'])

    def test_se_cuenta_el_pico_no_la_suma(self):
        self.confirm(self._booked_token(startTime='09:00', duration=1, quantity=60))
        self.confirm(self._booked_token(startTime='11:00', duration=1, quantity=60, teacherEmail='luis@centro.example'))
        resp = self.client.get('/api/availability/', {'date': tomorrow(), 'startTime': '09:00', 'duration': 3})
        self.assertEqual(resp.json()['availableInSlot'], 40)

    def test_sin_confirmar_no_ocupa(self):
        self._booked_token(quantity=100)
        self.assertEqual(self.book(quantity=100, teacherEmail='luis@centro.example').status_code, 201)

    def test_franja_del_dia(self):
        self.confirm(self._booked_token(startTime='10:00', duration=2, quantity=25))
        data = self.client.get('/api/availability/', {'date': tomorrow()}).json()
        self.assertEqual(data['total'], 100)
        franjas = {s['time']: s['available'] for s in data['slots']}
        self.assertEqual(franjas['09:00'], 100)
        self.assertEqual(franjas['10:00'], 75)
        self.assertEqual(franjas['11:00'], 75)
        self.assertEqual(franjas['12:00'], 100)

    # --- confirmar ---

    def test_abrir_el_enlace_no_confirma(self):
        token = self._booked_token()
        resp = self.client.get('/api/loans/confirm/', {'token': token})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()['loan']['subject'], 'Cálculo I')
        self.assertEqual(Loan.objects.get().status, Loan.UNCONFIRMED)

    def test_confirmar_pasa_a_pendiente(self):
        resp = self.confirm(self._booked_token())
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.json()['changed'])
        self.assertTrue(resp.json()['manageToken'])
        loan = Loan.objects.get()
        self.assertEqual(loan.status, Loan.PENDING)
        self.assertIsNotNone(loan.confirmed_at)

    def test_confirmar_dos_veces_no_cambia_nada(self):
        token = self._booked_token()
        self.confirm(token)
        resp = self.confirm(token)
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.json()['changed'])

    # --- aviso a aprobación al confirmar ---

    @override_settings(APPROVAL_NOTIFY_EMAILS=['sede@centro.example'],
                       APPROVER_EMAILS=['jefa@centro.example', 'sede@centro.example', 'otro@centro.example'])
    def test_confirmar_avisa_a_la_lista_de_aviso(self):
        token = self._booked_token()
        self.assertEqual(self.confirm(token).status_code, 200)
        self.assertEqual(len(mail.outbox), 2)
        aviso = mail.outbox[-1]
        self.assertEqual(aviso.to, ['sede@centro.example'])
        self.assertIn('pendiente de aprobación', aviso.subject)
        self.assertIn('Cálculo I', aviso.body)
        self.assertIn('ana@centro.example', aviso.body)
        self.assertIn('https://calculadoras.centro.example/calculadora/', aviso.body)
        # Si quien recibe el aviso no puede atenderla, avisa al resto de aprobadores.
        self.assertIn('jefa@centro.example', aviso.body)
        self.assertIn('otro@centro.example', aviso.body)
        self.assertNotIn('confirmar=', aviso.body)

    @override_settings(APPROVAL_NOTIFY_EMAILS=['sede@centro.example'])
    def test_confirmar_dos_veces_avisa_una_sola_vez(self):
        token = self._booked_token()
        self.confirm(token)
        self.confirm(token)
        self.assertEqual(len(mail.outbox), 2)

    @override_settings(APPROVAL_NOTIFY_EMAILS=['sede@centro.example'])
    def test_fallo_del_aviso_no_impide_confirmar(self):
        token = self._booked_token()
        with mock.patch('loans.services.send_mail', side_effect=SMTPException('caído')):
            resp = self.confirm(token)
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.json()['changed'])
        self.assertEqual(Loan.objects.get().status, Loan.PENDING)

    @override_settings(APPROVAL_NOTIFY_EMAILS=[])
    def test_sin_lista_de_aviso_no_se_manda_nada(self):
        self.confirm(self._booked_token())
        self.assertEqual(len(mail.outbox), 1)

    def test_enlace_caducado(self):
        token = self._booked_token()
        Loan.objects.update(created_at=timezone.now() - timedelta(hours=25))
        with mock.patch('django.core.signing.time.time', return_value=timezone.now().timestamp() + 25 * 3600):
            resp = self.confirm(token)
        self.assertEqual(resp.status_code, 410)
        self.assertEqual(Loan.objects.get().status, Loan.UNCONFIRMED)

    def test_reserva_caducada_aunque_la_firma_siga_valida(self):
        token = self._booked_token()
        Loan.objects.update(created_at=timezone.now() - timedelta(hours=25))
        self.assertEqual(self.confirm(token).status_code, 410)

    def test_enlace_falso(self):
        self.assertEqual(self.confirm('inventado').status_code, 404)
        self.assertEqual(self.client.get('/api/loans/confirm/', {'token': 'x'}).status_code, 404)

    def test_confirmar_cuando_otro_ocupo_el_hueco(self):
        primero = self._booked_token(quantity=70)
        segundo = self._booked_token(quantity=70, teacherEmail='luis@centro.example')
        self.assertEqual(self.confirm(segundo).status_code, 200)
        resp = self.confirm(primero)
        self.assertEqual(resp.status_code, 409)
        self.assertIn('30', resp.json()['error'])
        self.assertEqual(Loan.objects.get(teacher_email='ana@centro.example').status, Loan.UNCONFIRMED)

    # --- gestionar / cancelar ---

    def test_cancelar_con_el_enlace_de_gestion(self):
        manage = self.confirm(self._booked_token()).json()['manageToken']
        self.assertEqual(self.client.get('/api/loans/manage/', {'token': manage}).json()['loan']['status'],
                         'pending')
        resp = self.post('/api/loans/manage/', {'token': manage, 'action': 'cancel'})
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.json()['changed'])
        self.assertEqual(Loan.objects.get().status, Loan.CANCELLED)
        again = self.post('/api/loans/manage/', {'token': manage, 'action': 'cancel'})
        self.assertFalse(again.json()['changed'])

    def test_el_token_de_confirmar_no_sirve_para_gestionar(self):
        token = self._booked_token()
        self.assertEqual(self.post('/api/loans/manage/', {'token': token, 'action': 'cancel'}).status_code, 404)

    def test_no_se_cancela_lo_ya_entregado(self):
        manage = self.confirm(self._booked_token()).json()['manageToken']
        Loan.objects.update(status=Loan.DELIVERED)
        self.assertEqual(self.post('/api/loans/manage/', {'token': manage, 'action': 'cancel'}).status_code, 409)

    def test_cancelar_libera_las_calculadoras(self):
        manage = self.confirm(self._booked_token(quantity=100)).json()['manageToken']
        self.post('/api/loans/manage/', {'token': manage, 'action': 'cancel'})
        self.assertEqual(self.book(quantity=100, teacherEmail='luis@centro.example').status_code, 201)

    # --- abuso y fallos ---

    @override_settings(MAIL_LIMIT_PER_ADDRESS=2)
    def test_limite_por_direccion(self):
        self.assertEqual(self.book().status_code, 201)
        self.assertEqual(self.book().status_code, 201)
        resp = self.book()
        self.assertEqual(resp.status_code, 429)
        self.assertEqual(Loan.objects.count(), 2)
        self.assertEqual(len(mail.outbox), 2)

    @override_settings(MAIL_LIMIT_PER_IP=2)
    def test_limite_por_ip(self):
        for n in range(2):
            self.assertEqual(self.book(teacherEmail=f'p{n}@centro.example').status_code, 201)
        self.assertEqual(self.book(teacherEmail='otro@centro.example').status_code, 429)
        self.assertEqual(MailSent.objects.count(), 2)

    def test_ip_real_es_la_que_anade_caddy(self):
        self.post('/api/loans/', booking(), HTTP_X_FORWARDED_FOR='1.2.3.4, 10.0.0.9')
        self.assertEqual(Loan.objects.get().requester_ip, '10.0.0.9')

    def test_fallo_del_correo(self):
        with mock.patch('loans.services.send_mail', side_effect=SMTPException('caído')):
            resp = self.book()
        self.assertEqual(resp.status_code, 502)
        self.assertIn('correo', resp.json()['error'])

    def test_csrf_obligatorio_y_session_lo_entrega(self):
        client = Client(enforce_csrf_checks=True)
        sin = client.post('/api/loans/', json.dumps(booking()), content_type='application/json')
        self.assertEqual(sin.status_code, 403)
        sesion = client.get('/api/session/').json()
        self.assertEqual(sesion['tabs'], ['reserva'])
        self.assertIsNone(sesion['email'])
        con = client.post('/api/loans/', json.dumps(booking()), content_type='application/json',
                          HTTP_X_CSRFTOKEN=sesion['csrfToken'])
        self.assertEqual(con.status_code, 201)


@override_settings(**ROLES)
class HardeningTest(TestCase):
    """Avisos de la verificación independiente (A2, A3, A4)."""

    def book(self, **overrides):
        return self.client.post('/api/loans/', json.dumps(booking(**overrides)), content_type='application/json')

    def test_texto_libre_sin_saltos_ni_enlaces(self):
        casos = [dict(subject='Cálculo\nURGENTE: valide su cuenta'),
                 dict(subject='Ver https://evil.example/login'),
                 dict(subject='www.evil.example'),
                 dict(teacherName='Ana\r\nBcc: x@centro.example'),
                 dict(teacherName='http://evil.example')]
        for cambios in casos:
            with self.subTest(cambios=cambios):
                resp = self.book(**cambios)
                self.assertEqual(resp.status_code, 400)
                self.assertIn('enlaces', resp.json()['error'])
        self.assertFalse(Loan.objects.exists())
        self.assertEqual(mail.outbox, [])

    def test_correo_con_caracteres_raros(self):
        for raro in ['ana\n@centro.example', 'an a@centro.example', 'x@gmail.com@centro.example', '@centro.example']:
            with self.subTest(raro=raro):
                self.assertEqual(self.book(teacherEmail=raro).status_code, 400)
        self.assertFalse(Loan.objects.exists())
        self.assertFalse(MailSent.objects.exists())

    def test_no_se_confirma_una_reserva_ya_pasada(self):
        self.assertEqual(self.book().status_code, 201)
        token = re.search(r'\?confirmar=(\S+)', mail.outbox[-1].body).group(1)
        ayer = timezone.localdate() - timedelta(days=1)
        Loan.objects.update(date=ayer)   # dentro de las 24 h del enlace, pero la hora ya pasó
        resp = self.client.post('/api/loans/confirm/', json.dumps({'token': token}), content_type='application/json')
        self.assertEqual(resp.status_code, 410)
        self.assertEqual(Loan.objects.get().status, Loan.UNCONFIRMED)
