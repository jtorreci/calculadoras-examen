"""
Personal: acceso por enlace enviado al correo (sin contraseña) y acciones de aprobación y conserjería.

El enlace de acceso es de un solo uso: el token depende de last_login, que cambia al entrar. Caduca a los
PASSWORD_RESET_TIMEOUT segundos (LOGIN_LINK_MINUTES en el .env).
"""

import logging
from datetime import datetime
from smtplib import SMTPException

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.db import transaction
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from . import roles
from .models import InventoryEvent, Loan, MailSent
from .services import (BookingError, _parse_int, app_link, available, describe, lock_stock, manage_token,
                       over_mail_limit, parse_slot, send_link_mail)

log = logging.getLogger(__name__)


class LoginLinkTokenGenerator(PasswordResetTokenGenerator):
    key_salt = 'loans.staff.LoginLinkTokenGenerator'


login_tokens = LoginLinkTokenGenerator()


def request_login_link(email, ip):
    """Manda el enlace solo si el correo es del personal y no se ha pasado el límite.

    La respuesta al usuario es siempre la misma (no revela quién es personal). Toda petición queda registrada
    contra la IP; el límite por dirección cuenta solo desde la misma IP, así que nadie puede bloquear el acceso
    de un aprobador pidiendo enlaces en su nombre desde otra máquina.
    """
    email = (email or '').strip().lower()
    if over_mail_limit(email, ip, per_ip_and_address=True):
        return False
    if not roles.is_staff_email(email):
        MailSent.objects.create(kind='login-other', address=email[:254] if '@' in email else '', ip=ip)
        return False
    User = get_user_model()
    user, created = User.objects.get_or_create(username=email, defaults={'email': email})
    if created:
        user.set_unusable_password()
        user.save(update_fields=['password'])
    key = f'{urlsafe_base64_encode(force_bytes(user.pk))}.{login_tokens.make_token(user)}'
    minutes = settings.PASSWORD_RESET_TIMEOUT // 60
    send_link_mail(
        'login', email, ip, 'Acceso a Préstamo de calculadoras',
        'Para entrar en la gestión de préstamos de calculadoras, abre este enlace y pulsa «Entrar»:\n\n'
        f'  {app_link(acceso=key)}\n\n'
        f'El enlace sirve una sola vez y caduca en {minutes} minutos.\n'
        'Si no lo has pedido tú, ignora este correo.\n')
    return True


def user_from_login_key(key):
    uid, _, token = str(key or '').partition('.')
    try:
        pk = force_str(urlsafe_base64_decode(uid))
        user = get_user_model().objects.get(pk=pk)
    except (ValueError, TypeError, OverflowError, get_user_model().DoesNotExist):
        user = None
    if user is None or not login_tokens.check_token(user, token):
        raise BookingError('El enlace de acceso no es válido o ya se ha usado. Pide uno nuevo.', status=400)
    if not roles.is_staff_email(user.email):
        raise BookingError('Este correo ya no tiene acceso.', status=403)
    return user


# --- Aprobación ---

def _get(loan_id):
    loan = Loan.objects.select_for_update().filter(pk=loan_id).first()
    if loan is None:
        raise BookingError('La reserva no existe.', status=404)
    return loan


def notify_teacher(loan, subject, intro, notes=None, link_text='Puedes ver o cancelar tu reserva aquí:'):
    """Avisa al profesor. Un fallo del correo no deshace la decisión: devuelve False y queda en el log.

    notes: observaciones del correo; sin indicar, las de la decisión (decision_notes)."""
    notes = loan.decision_notes if notes is None else notes
    lines = [intro, '', describe(loan)]
    if notes:
        lines += ['Observaciones:', f'  {notes}', '']
    lines += [link_text, f'  {app_link(reserva=manage_token(loan))}', '']
    try:
        send_link_mail('notify', loan.teacher_email, None, subject, '\n'.join(lines))
    except (SMTPException, OSError) as exc:
        log.error('No se pudo avisar al profesor de la reserva %s: %s', loan.pk, exc)
        return False
    return True


def approve(loan_id, by, notes=''):
    with transaction.atomic():
        lock_stock()
        loan = _get(loan_id)
        if loan.status != Loan.PENDING:
            raise BookingError('Solo se pueden aprobar reservas pendientes.', status=409)
        free = available(loan.date, loan.start_minutes, loan.end_minutes, exclude_id=loan.pk)
        if loan.quantity > free:
            raise BookingError(f'No hay stock: solo quedan {free} calculadoras libres en esa franja.', status=409)
        loan.status, loan.decided_at, loan.decided_by = Loan.APPROVED, timezone.now(), by
        loan.decision_notes = (notes or '').strip()
        loan.save(update_fields=['status', 'decided_at', 'decided_by', 'decision_notes'])
    notified = notify_teacher(loan, 'Reserva de calculadoras aprobada',
                              'Tu reserva de calculadoras ha sido aprobada. Recógelas en Conserjería a la hora indicada.')
    return loan, notified


def reject(loan_id, by, notes=''):
    notes = (notes or '').strip()
    if not notes:
        raise BookingError('Indica el motivo del rechazo; se envía al profesor.')
    with transaction.atomic():
        loan = _get(loan_id)
        if loan.status not in (Loan.PENDING, Loan.APPROVED):
            raise BookingError('Esta reserva ya no se puede rechazar.', status=409)
        loan.status, loan.decided_at, loan.decided_by = Loan.REJECTED, timezone.now(), by
        loan.decision_notes = notes
        loan.save(update_fields=['status', 'decided_at', 'decided_by', 'decision_notes'])
    notified = notify_teacher(loan, 'Reserva de calculadoras rechazada',
                              'Tu reserva de calculadoras no ha sido aprobada.')
    return loan, notified


def cancel(loan_id, by, notes=''):
    """Gestión anula directamente, sin correo de confirmación (S9); se avisa al profesor."""
    notes = str(notes or '').strip()
    with transaction.atomic():
        loan = _get(loan_id)
        if loan.status not in Loan.CANCELLABLE:
            raise BookingError('Esta reserva ya no se puede anular.', status=409)
        loan.status, loan.cancelled_at, loan.cancelled_by = Loan.CANCELLED, timezone.now(), by
        fields = ['status', 'cancelled_at', 'cancelled_by']
        if notes:
            loan.decision_notes = notes
            fields.append('decision_notes')
        loan.save(update_fields=fields)
    # Solo el motivo de la anulación: las observaciones de la aprobación no aplican a este correo.
    notified = notify_teacher(loan, 'Reserva de calculadoras anulada',
                              'Gestión ha anulado tu reserva de calculadoras.',
                              notes=notes, link_text='Puedes ver tu reserva aquí:')
    return loan, notified


EDITABLE = (Loan.PENDING, Loan.APPROVED)


def edit(loan_id, by, data):
    """Gestión corrige cantidad, día, hora o duración sin anular (S10). El estado no cambia."""
    date, start, duration, start_minutes, end_minutes = parse_slot(data)
    quantity = _parse_int(data.get('quantity'), 'Cantidad')
    if quantity < 1:
        raise BookingError('La cantidad debe ser mayor que 0.')
    if timezone.make_aware(datetime.combine(date, start)) <= timezone.now():
        raise BookingError('La reserva debe ser para un momento futuro.')
    with transaction.atomic():
        lock_stock()
        loan = _get(loan_id)
        if loan.status not in EDITABLE:
            raise BookingError('Solo se pueden modificar reservas pendientes o aprobadas.', status=409)
        free = available(date, start_minutes, end_minutes, exclude_id=loan.pk)
        if quantity > free:
            raise BookingError(f'Solo quedan {free} calculadoras libres en ese horario.', status=409)
        loan.date, loan.start_time, loan.duration, loan.quantity = date, start, duration, quantity
        loan.save(update_fields=['date', 'start_time', 'duration', 'quantity'])
    log.info('Reserva %s modificada por %s', loan.pk, by)
    notified = notify_teacher(loan, 'Reserva de calculadoras modificada',
                              'Gestión ha modificado tu reserva de calculadoras. Estos son los datos actuales:')
    return loan, notified


# --- Conserjería ---

def deliver(loan_id, by):
    with transaction.atomic():
        loan = _get(loan_id)
        if loan.status != Loan.APPROVED:
            raise BookingError('Solo se entregan reservas aprobadas.', status=409)
        loan.status, loan.delivered_at, loan.delivered_by = Loan.DELIVERED, timezone.now(), by
        loan.save(update_fields=['status', 'delivered_at', 'delivered_by'])
    return loan


def give_back(loan_id, by, incident_notes=''):
    with transaction.atomic():
        loan = _get(loan_id)
        if loan.status != Loan.DELIVERED:
            raise BookingError('Solo se devuelven reservas entregadas.', status=409)
        loan.status, loan.returned_at, loan.returned_by = Loan.RETURNED, timezone.now(), by
        loan.incident_notes = (incident_notes or '').strip()
        loan.save(update_fields=['status', 'returned_at', 'returned_by', 'incident_notes'])
    return loan


def add_inventory_event(kind, quantity, reason, by):
    if kind not in (InventoryEvent.ALTA, InventoryEvent.BAJA):
        raise BookingError('Tipo de movimiento no válido.')
    try:
        quantity = int(quantity)
    except (TypeError, ValueError):
        raise BookingError('Cantidad no válida.')
    reason = (reason or '').strip()
    if not 1 <= quantity <= 10000:
        raise BookingError('La cantidad debe estar entre 1 y 10000.')
    if not reason:
        raise BookingError('Indica el motivo.')
    with transaction.atomic():
        lock_stock()
        if kind == InventoryEvent.BAJA and quantity > InventoryEvent.total():
            raise BookingError('No se pueden dar de baja más calculadoras de las que hay.')
        InventoryEvent.objects.create(kind=kind, quantity=quantity, reason=reason[:300], created_by=by)
    return InventoryEvent.total()
