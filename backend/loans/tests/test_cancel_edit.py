"""Anular y modificar reservas: lista pública con «Anular» por correo (S8), anular y modificar desde gestión (S9, S10)."""

import json
import re
from datetime import timedelta

from django.core import mail
from django.test import override_settings
from django.utils import timezone

from loans.models import Loan, MailSent
from loans.tests.test_staff import CONSERJE, JEFA, ROLES, StaffTestCase, make_loan


def day(days=1):
    return (timezone.localdate() + timedelta(days=days)).isoformat()


@override_settings(**ROLES)
class PublicCancelTest(StaffTestCase):

    def test_lista_publica_solo_reservas_vigentes_y_sin_datos_personales(self):
        visibles = [make_loan(Loan.PENDING), make_loan(Loan.APPROVED, days=2)]
        make_loan(Loan.UNCONFIRMED)
        make_loan(Loan.CANCELLED)
        make_loan(Loan.REJECTED)
        make_loan(Loan.APPROVED, days=-1)
        resp = self.client.get('/api/loans/upcoming/')
        self.assertEqual(resp.status_code, 200)
        loans = resp.json()['loans']
        self.assertEqual([l['id'] for l in loans], [l.pk for l in visibles])
        self.assertEqual(set(loans[0]), {'id', 'subject', 'date', 'startTime', 'duration', 'quantity',
                                         'status', 'statusLabel'})
        self.assertNotIn(b'ana@centro.example', resp.content)

    def test_anular_manda_el_enlace_solo_al_profesor(self):
        loan = make_loan(Loan.APPROVED)
        resp = self.post(f'/api/loans/{loan.pk}/cancel-request/')
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertNotIn('ana@centro.example', resp.content.decode())
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['ana@centro.example'])
        self.assertEqual(Loan.objects.get().status, Loan.APPROVED)   # pedirlo no anula nada

        token = re.search(r'/calculadora/\?reserva=(\S+)', mail.outbox[0].body).group(1)
        done = self.post('/api/loans/manage/', {'token': token, 'action': 'cancel'})
        self.assertEqual(done.status_code, 200)
        self.assertEqual(Loan.objects.get().status, Loan.CANCELLED)

    def test_no_se_pide_anular_lo_que_no_se_puede_anular(self):
        for status in (Loan.DELIVERED, Loan.CANCELLED, Loan.REJECTED):
            with self.subTest(status=status):
                loan = make_loan(status)
                self.assertEqual(self.post(f'/api/loans/{loan.pk}/cancel-request/').status_code, 409)
        self.assertEqual(self.post('/api/loans/9999/cancel-request/').status_code, 404)
        self.assertEqual(mail.outbox, [])

    @override_settings(MAIL_LIMIT_PER_ADDRESS=2)
    def test_limite_de_correos(self):
        loan = make_loan(Loan.APPROVED)
        for _ in range(2):
            self.assertEqual(self.post(f'/api/loans/{loan.pk}/cancel-request/').status_code, 200)
        self.assertEqual(self.post(f'/api/loans/{loan.pk}/cancel-request/').status_code, 429)
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(MailSent.objects.filter(kind='cancel').count(), 2)


    @override_settings(MAIL_LIMIT_PER_ADDRESS=2)
    def test_pedir_anulaciones_no_agota_el_cupo_de_reservas_del_profesor(self):
        loan = make_loan(Loan.APPROVED)
        for ip in ('10.0.0.1', '10.0.0.2', '10.0.0.3'):
            self.client.post(f'/api/loans/{loan.pk}/cancel-request/', '{}', content_type='application/json',
                             REMOTE_ADDR=ip)
        resp = self.post('/api/loans/', {'subject': 'Álgebra', 'date': day(2), 'startTime': '10:00',
                                         'duration': 1, 'quantity': 5, 'teacherEmail': 'ana@centro.example'})
        self.assertEqual(resp.status_code, 201, resp.content)


@override_settings(**ROLES)
class StaffCancelTest(StaffTestCase):

    def test_anular_sin_motivo_no_arrastra_las_observaciones_de_la_aprobacion(self):
        loan = make_loan(Loan.APPROVED)
        Loan.objects.filter(pk=loan.pk).update(decision_notes='Aprobada con aula 3')
        self.enter(JEFA)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/cancel/').status_code, 200)
        self.assertNotIn('Aprobada con aula 3', mail.outbox[0].body)
        self.assertEqual(Loan.objects.get().decision_notes, 'Aprobada con aula 3')

    def test_motivo_que_no_es_texto(self):
        loan = make_loan(Loan.APPROVED)
        self.enter(JEFA)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/cancel/', {'notes': 5}).status_code, 200)

    def test_gestion_anula_sin_correo_de_confirmacion_y_avisa_al_profesor(self):
        loan = make_loan(Loan.APPROVED)
        self.enter(JEFA)
        resp = self.post(f'/api/staff/loans/{loan.pk}/cancel/', {'notes': 'Examen aplazado'})
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertTrue(resp.json()['notified'])
        loan.refresh_from_db()
        self.assertEqual(loan.status, Loan.CANCELLED)
        self.assertEqual(loan.cancelled_by, JEFA)
        self.assertIsNotNone(loan.cancelled_at)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['ana@centro.example'])
        self.assertIn('anulada', mail.outbox[0].subject)
        self.assertIn('Examen aplazado', mail.outbox[0].body)

    def test_solo_aprobadores(self):
        loan = make_loan(Loan.APPROVED)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/cancel/').status_code, 401)
        self.enter(CONSERJE)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/cancel/').status_code, 403)
        self.assertEqual(Loan.objects.get().status, Loan.APPROVED)

    def test_entregada_no_se_anula(self):
        loan = make_loan(Loan.DELIVERED)
        self.enter(JEFA)
        self.assertEqual(self.post(f'/api/staff/loans/{loan.pk}/cancel/').status_code, 409)
        self.assertEqual(Loan.objects.get().status, Loan.DELIVERED)


@override_settings(**ROLES)
class StaffEditTest(StaffTestCase):

    def edit(self, loan, **changes):
        data = {'date': loan.date.isoformat(), 'startTime': loan.start_time.strftime('%H:%M'),
                'duration': loan.duration, 'quantity': loan.quantity}
        data.update(changes)
        return self.post(f'/api/staff/loans/{loan.pk}/edit/', data)

    def test_modifica_cantidad_dia_y_hora_sin_cambiar_el_estado(self):
        loan = make_loan(Loan.APPROVED)
        self.enter(JEFA)
        resp = self.edit(loan, date=day(3), startTime='12:30', duration=1, quantity=45)
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertTrue(resp.json()['notified'])
        loan.refresh_from_db()
        self.assertEqual((loan.date.isoformat(), loan.start_time.strftime('%H:%M'), loan.duration, loan.quantity),
                         (day(3), '12:30', 1, 45))
        self.assertEqual(loan.status, Loan.APPROVED)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['ana@centro.example'])
        self.assertIn('modificada', mail.outbox[0].subject)
        self.assertIn('12:30', mail.outbox[0].body)
        self.assertIn('Calculadoras: 45', mail.outbox[0].body)

    def test_el_stock_no_cuenta_la_propia_reserva(self):
        loan = make_loan(Loan.APPROVED, quantity=60)
        make_loan(Loan.APPROVED, quantity=40, email='luis@centro.example')
        self.enter(JEFA)
        self.assertEqual(self.edit(loan, quantity=60).status_code, 200)
        resp = self.edit(loan, quantity=61)
        self.assertEqual(resp.status_code, 409)
        self.assertIn('60', resp.json()['error'])
        loan.refresh_from_db()
        self.assertEqual(loan.quantity, 60)

    def test_datos_no_validos_no_cambian_nada(self):
        loan = make_loan(Loan.PENDING)
        self.enter(JEFA)
        for changes in ({'duration': 0}, {'quantity': 0}, {'startTime': '07:00'}, {'date': day(-1)},
                        {'date': 'mañana'}):
            with self.subTest(changes=changes):
                self.assertEqual(self.edit(loan, **changes).status_code, 400)
        fresh = Loan.objects.get()
        self.assertEqual((fresh.date, fresh.start_time, fresh.duration, fresh.quantity),
                         (loan.date, loan.start_time, loan.duration, loan.quantity))
        self.assertEqual(mail.outbox, [])

    def test_solo_pendientes_o_aprobadas(self):
        self.enter(JEFA)
        for status in (Loan.DELIVERED, Loan.CANCELLED, Loan.REJECTED, Loan.UNCONFIRMED):
            with self.subTest(status=status):
                loan = make_loan(status)
                self.assertEqual(self.edit(loan, quantity=5).status_code, 409)
                loan.refresh_from_db()
                self.assertEqual(loan.quantity, 30)

    def test_solo_aprobadores(self):
        loan = make_loan(Loan.APPROVED)
        self.assertEqual(self.edit(loan, quantity=5).status_code, 401)
        self.enter(CONSERJE)
        self.assertEqual(self.edit(loan, quantity=5).status_code, 403)
        self.assertEqual(Loan.objects.get().quantity, 30)
