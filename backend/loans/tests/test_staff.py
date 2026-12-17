"""Personal: acceso por enlace, roles por correo, aprobación, conserjería e inventario (S2-S5)."""

import json
import re
from datetime import datetime, time, timedelta
from smtplib import SMTPException
from unittest import mock

from django.core import mail
from django.test import TestCase, override_settings
from django.utils import timezone

from loans.models import InventoryEvent, Loan

JEFA, CONSERJE, AMBAS = 'jefa@centro.example', 'conserje@centro.example', 'sedi@centro.example'
ROLES = dict(APPROVER_EMAILS=[JEFA, AMBAS], CONSERJERIA_EMAILS=[CONSERJE, AMBAS],
             PUBLIC_BASE_URL='https://calculadoras.centro.example/calculadora')


def make_loan(status=Loan.PENDING, days=1, quantity=30, start='10:00', email='ana@centro.example'):
    return Loan.objects.create(subject='Cálculo I', date=timezone.localdate() + timedelta(days=days),
                               start_time=datetime.strptime(start, '%H:%M').time(), duration=2,
                               quantity=quantity, teacher_email=email, status=status)


@override_settings(**ROLES)
class StaffTestCase(TestCase):

    def post(self, url, data=None):
        return self.client.post(url, json.dumps(data or {}), content_type='application/json')

    def login_key(self, email):
        mail.outbox.clear()
        self.assertEqual(self.post('/api/staff/login/', {'email': email}).status_code, 200)
        self.assertEqual(len(mail.outbox), 1, f'sin correo para {email}')
        return re.search(r'/calculadora/\?acceso=(\S+)', mail.outbox[0].body).group(1)

    def enter(self, email):
        resp = self.post('/api/staff/enter/', {'key': self.login_key(email)})
        self.assertEqual(resp.status_code, 200, resp.content)
        mail.outbox.clear()
        return resp.json()


class StaffLoginTest(StaffTestCase):

    def test_correo_ajeno_recibe_la_misma_respuesta_y_ningun_correo(self):
        resp = self.post('/api/staff/login/', {'email': 'ana@centro.example'})
        self.assertEqual(resp.status_code, 200)
        self.assertIn('Si el correo tiene acceso', resp.json()['message'])
        self.assertEqual(mail.outbox, [])

    def test_pestanas_segun_rol(self):
        casos = {JEFA: ['reserva', 'aprobacion', 'conserjeria'], CONSERJE: ['conserjeria'],
                 AMBAS: ['reserva', 'aprobacion', 'conserjeria']}
        for email, pestanas in casos.items():
            with self.subTest(email=email):
                datos = self.enter(email)
                self.assertEqual(datos['email'], email)
                self.assertEqual(datos['tabs'], pestanas)
                self.post('/api/staff/logout/')
                self.assertEqual(self.client.get('/api/session/').json()['tabs'], ['reserva'])

    def test_mayusculas_en_el_correo(self):
        self.assertEqual(self.enter('  JEFA@centro.example')['email'], JEFA)

    def test_enlace_de_un_solo_uso(self):
        key = self.login_key(JEFA)
        self.assertEqual(self.post('/api/staff/enter/', {'key': key}).status_code, 200)
        self.post('/api/staff/logout/')
        resp = self.post('/api/staff/enter/', {'key': key})
        self.assertEqual(resp.status_code, 400)
        self.assertIn('ya se ha usado', resp.json()['error'])

    def test_enlace_caducado(self):
        key = self.login_key(JEFA)
        later = datetime.now() + timedelta(minutes=16)
        with mock.patch('loans.staff.login_tokens._now', return_value=later):
            self.assertEqual(self.post('/api/staff/enter/', {'key': key}).status_code, 400)

    def test_enlace_inventado(self):
        self.assertEqual(self.post('/api/staff/enter/', {'key': 'MQ.falso'}).status_code, 400)
        self.assertEqual(self.post('/api/staff/enter/', {'key': 'basura'}).status_code, 400)

    def test_quitar_de_la_lista_retira_el_acceso(self):
        self.enter(JEFA)
        make_loan()
        with self.settings(APPROVER_EMAILS=[AMBAS]):
            self.assertEqual(self.client.get('/api/staff/approval/').status_code, 403)
            self.assertEqual(self.client.get('/api/session/').json()['tabs'], ['reserva'])

    def test_enlace_de_quien_ya_no_tiene_acceso(self):
        key = self.login_key(JEFA)
        with self.settings(APPROVER_EMAILS=[AMBAS]):
            self.assertEqual(self.post('/api/staff/enter/', {'key': key}).status_code, 403)


class PermissionsTest(StaffTestCase):

    def test_sin_sesion(self):
        loan = make_loan()
        for url in ['/api/staff/approval/', '/api/staff/desk/', '/api/staff/inventory/']:
            self.assertEqual(self.client.get(url).status_code, 401, url)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/approve/').status_code, 401)
        self.assertEqual(Loan.objects.get().status, Loan.PENDING)

    def test_conserjeria_no_aprueba(self):
        loan = make_loan()
        self.enter(CONSERJE)
        self.assertEqual(self.client.get('/api/staff/approval/').status_code, 403)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/approve/').status_code, 403)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/reject/', {'notes': 'x'}).status_code, 403)
        self.assertEqual(Loan.objects.get().status, Loan.PENDING)
        self.assertEqual(self.client.get('/api/staff/desk/').status_code, 200)

    def test_aprobacion_tambien_ve_conserjeria(self):
        loan = make_loan(status=Loan.APPROVED)
        self.enter(JEFA)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/deliver/').status_code, 200)


class ApprovalTest(StaffTestCase):

    def setUp(self):
        self.enter(JEFA)

    def test_lista_sin_las_no_confirmadas(self):
        make_loan(status=Loan.UNCONFIRMED)
        pendiente = make_loan()
        vieja = make_loan(status=Loan.RETURNED, days=-40)
        ids = [l['id'] for l in self.client.get('/api/staff/approval/').json()['loans']]
        self.assertEqual(ids, [pendiente.pk])
        self.assertNotIn(vieja.pk, ids)

    def test_aprobar_avisa_al_profesor_con_su_enlace(self):
        loan = make_loan()
        resp = self.post(f'/api/staff/loans/{loan.pk}/approve/', {'notes': 'Aula 1.3'})
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.json()['notified'])
        loan.refresh_from_db()
        self.assertEqual((loan.status, loan.decided_by, loan.decision_notes), (Loan.APPROVED, JEFA, 'Aula 1.3'))
        self.assertEqual(mail.outbox[0].to, ['ana@centro.example'])
        self.assertIn('aprobada', mail.outbox[0].subject)
        self.assertIn('Aula 1.3', mail.outbox[0].body)
        token = re.search(r'\?reserva=(\S+)', mail.outbox[0].body).group(1)
        self.assertEqual(self.client.get('/api/loans/manage/', {'token': token}).json()['loan']['status'],
                         'approved')

    def test_solo_se_aprueban_pendientes(self):
        loan = make_loan(status=Loan.UNCONFIRMED)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/approve/').status_code, 409)
        self.assertEqual(self.post('/api/staff/loans/999/approve/').status_code, 404)

    def test_aprobar_sin_stock(self):
        make_loan(status=Loan.APPROVED, quantity=60)
        loan = make_loan(quantity=40)
        InventoryEvent.objects.create(kind='baja', quantity=10, reason='rotas')
        resp = self.post(f'/api/staff/loans/{loan.pk}/approve/')
        self.assertEqual(resp.status_code, 409)
        self.assertIn('30', resp.json()['error'])
        self.assertEqual(Loan.objects.get(pk=loan.pk).status, Loan.PENDING)

    def test_rechazar_exige_motivo_y_lo_envia(self):
        loan = make_loan()
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/reject/', {'notes': ' '}).status_code, 400)
        resp = self.post(f'/api/staff/loans/{loan.pk}/reject/', {'notes': 'Coincide con otro examen'})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(Loan.objects.get().status, Loan.REJECTED)
        self.assertIn('Coincide con otro examen', mail.outbox[0].body)
        self.assertIn('Puedes ver o cancelar tu reserva aquí:', mail.outbox[0].body)   # texto previo, sin cambios

    def test_rechazar_libera_las_calculadoras(self):
        loan = make_loan(quantity=100)
        self.post(f'/api/staff/loans/{loan.pk}/reject/', {'notes': 'no'})
        otra = make_loan(quantity=100, email='luis@centro.example')
        self.assertEqual(self.post(f'/api/staff/loans/{otra.pk}/approve/').status_code, 200)

    def test_si_falla_el_correo_la_decision_se_mantiene(self):
        loan = make_loan()
        with mock.patch('loans.staff.send_link_mail', side_effect=SMTPException('caído')):
            resp = self.post(f'/api/staff/loans/{loan.pk}/approve/')
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.json()['notified'])
        self.assertEqual(Loan.objects.get().status, Loan.APPROVED)


class DeskTest(StaffTestCase):

    def setUp(self):
        self.enter(CONSERJE)

    def test_entregar_y_devolver_con_incidencias(self):
        loan = make_loan(status=Loan.APPROVED)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/deliver/').status_code, 200)
        loan.refresh_from_db()
        self.assertEqual((loan.status, loan.delivered_by), (Loan.DELIVERED, CONSERJE))
        resp = self.post(f'/api/staff/loans/{loan.pk}/return/', {'incidentNotes': '2 sin tapa'})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()['loan']['incidentNotes'], '2 sin tapa')
        loan.refresh_from_db()
        self.assertEqual((loan.status, loan.returned_by), (Loan.RETURNED, CONSERJE))

    def test_orden_de_las_acciones(self):
        pendiente = make_loan()
        self.assertEqual(self.post(f'/api/staff/loans/{pendiente.pk}/deliver/').status_code, 409)
        self.assertEqual(self.post(f'/api/staff/loans/{pendiente.pk}/return/').status_code, 409)

    def test_lista_del_dia_y_entregas_atrasadas(self):
        hoy = make_loan(status=Loan.APPROVED, days=0)
        atrasada = make_loan(status=Loan.DELIVERED, days=-2)
        make_loan(status=Loan.PENDING, days=0)
        make_loan(status=Loan.RETURNED, days=-2)
        ids = {l['id'] for l in self.client.get('/api/staff/desk/').json()['loans']}
        self.assertEqual(ids, {hoy.pk, atrasada.pk})

    def test_inventario(self):
        data = self.client.get('/api/staff/inventory/').json()
        self.assertEqual(data['total'], 100)
        resp = self.post('/api/staff/inventory/', {'kind': 'baja', 'quantity': 3, 'reason': 'Pantalla rota'})
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.json()['total'], 97)
        self.assertEqual(resp.json()['events'][-1]['createdBy'], CONSERJE)
        self.assertEqual(self.post('/api/staff/inventory/', {'kind': 'baja', 'quantity': 98,
                                                             'reason': 'x'}).status_code, 400)
        self.assertEqual(self.post('/api/staff/inventory/', {'kind': 'alta', 'quantity': 5,
                                                             'reason': ''}).status_code, 400)
        dia = (timezone.localdate() + timedelta(days=1)).isoformat()
        self.assertEqual(self.client.get('/api/availability/', {'date': dia}).json()['total'], 97)


@override_settings(**ROLES)
class LoginLimitTest(StaffTestCase):
    """A1: el límite no revela quién es personal ni permite bloquear a un aprobador desde otra IP."""

    def ask(self, email, ip):
        return self.client.post('/api/staff/login/', json.dumps({'email': email}),
                                content_type='application/json', REMOTE_ADDR=ip)

    @override_settings(MAIL_LIMIT_PER_ADDRESS=3, MAIL_LIMIT_PER_IP=100)
    def test_misma_respuesta_para_personal_y_ajenos_aun_pasado_el_limite(self):
        for email in [JEFA, 'nadie@centro.example']:
            codigos = [self.ask(email, '6.6.6.6').status_code for _ in range(6)]
            self.assertEqual(codigos, [200] * 6, email)
        self.assertEqual(len(mail.outbox), 3)   # solo el personal recibe, y hasta el límite

    @override_settings(MAIL_LIMIT_PER_ADDRESS=3, MAIL_LIMIT_PER_IP=100)
    def test_un_atacante_no_bloquea_al_aprobador(self):
        for _ in range(10):
            self.ask(JEFA, '6.6.6.6')
        mail.outbox.clear()
        self.assertEqual(self.ask(JEFA, '10.0.0.5').status_code, 200)
        self.assertEqual(len(mail.outbox), 1)

    @override_settings(MAIL_LIMIT_PER_ADDRESS=100, MAIL_LIMIT_PER_IP=4)
    def test_peticiones_ajenas_cuentan_contra_la_ip(self):
        for n in range(4):
            self.ask(f'nadie{n}@centro.example', '6.6.6.6')
        self.ask(JEFA, '6.6.6.6')
        self.assertEqual(mail.outbox, [])


class InventoryBoundTest(StaffTestCase):

    def test_alta_enorme(self):
        self.enter(CONSERJE)
        resp = self.post('/api/staff/inventory/', {'kind': 'alta', 'quantity': 40000, 'reason': 'x'})
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(InventoryEvent.total(), 100)
