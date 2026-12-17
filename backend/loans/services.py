"""
Reglas del préstamo: disponibilidad, reserva, confirmación por correo, cancelación.

Toda comprobación de stock que acaba en escritura va dentro de lock_stock(): dos reservas simultáneas no
pueden quedarse ambas con las últimas calculadoras.
"""

import logging
import re
from datetime import datetime, timedelta

from django.conf import settings
from django.core import signing
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.db import connection, transaction
from django.utils import timezone

from .models import InventoryEvent, Loan, MailSent

log = logging.getLogger(__name__)

CONFIRM_SALT = 'loans.confirm'
MANAGE_SALT = 'loans.manage'


class BookingError(Exception):
    """Error que se muestra tal cual al usuario. status: código HTTP de la respuesta."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


# --- Stock ---

def lock_stock():
    """Serializa las escrituras que dependen del stock (PostgreSQL; SQLite ya serializa escrituras)."""
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_advisory_xact_lock(%s)', [7_220_001])


def peak_booked(date, start_minutes, end_minutes, exclude_id=None):
    """Máximo de calculadoras ocupadas a la vez dentro de [inicio, fin) ese día."""
    loans = [loan for loan in Loan.objects.filter(date=date, status__in=Loan.HOLDING).exclude(pk=exclude_id)
             if loan.overlaps(date, start_minutes, end_minutes)]
    if not loans:
        return 0
    points = sorted({start_minutes, *(max(loan.start_minutes, start_minutes) for loan in loans)})
    return max(sum(loan.quantity for loan in loans if loan.start_minutes <= p < loan.end_minutes) for p in points)


def available(date, start_minutes, end_minutes, exclude_id=None):
    return max(0, InventoryEvent.total() - peak_booked(date, start_minutes, end_minutes, exclude_id))


def day_timeline(date):
    total = InventoryEvent.total()
    slots = []
    for hour in range(settings.OPENING_HOUR, settings.CLOSING_HOUR):
        booked = peak_booked(date, hour * 60, hour * 60 + 60)
        slots.append({'time': f'{hour:02d}:00', 'available': max(0, total - booked), 'booked': booked})
    return {'date': date.isoformat(), 'total': total, 'slots': slots}


# --- Validación de una solicitud ---

def _parse_date(value):
    try:
        return datetime.strptime(str(value), '%Y-%m-%d').date()
    except ValueError:
        raise BookingError('Fecha no válida.')


def _parse_time(value):
    try:
        parsed = datetime.strptime(str(value), '%H:%M').time()
    except ValueError:
        raise BookingError('Hora no válida.')
    if parsed.minute % 15:
        raise BookingError('La hora de inicio debe ser en punto, y cuarto, y media o menos cuarto.')
    return parsed


def _parse_int(value, label):
    try:
        return int(value)
    except (TypeError, ValueError):
        raise BookingError(f'{label} no válida.')


def parse_slot(data):
    """Fecha, hora y duración de una petición; comprueba el horario de apertura."""
    date = _parse_date(data.get('date'))
    start = _parse_time(data.get('startTime'))
    duration = _parse_int(data.get('duration'), 'Duración')
    if not 1 <= duration <= settings.MAX_DURATION_HOURS:
        raise BookingError(f'La duración debe estar entre 1 y {settings.MAX_DURATION_HOURS} horas.')
    start_minutes = start.hour * 60 + start.minute
    end_minutes = start_minutes + duration * 60
    if start_minutes < settings.OPENING_HOUR * 60 or end_minutes > settings.CLOSING_HOUR * 60:
        raise BookingError(f'El préstamo debe estar entre las {settings.OPENING_HOUR}:00 '
                           f'y las {settings.CLOSING_HOUR}:00.')
    return date, start, duration, start_minutes, end_minutes


def normalize_email(value):
    email = str(value or '').strip().lower()
    local, _, domain = email.partition('@')
    try:
        validate_email(email)
    except ValidationError:
        local = ''
    if not local or domain not in settings.BOOKING_EMAIL_DOMAINS:
        dominios = ', '.join(f'@{d}' for d in settings.BOOKING_EMAIL_DOMAINS)
        raise BookingError(f'Debes usar tu correo institucional ({dominios}).')
    return email


_CONTROL_OR_LINK = re.compile(r'[\x00-\x1f\x7f]|https?:|www\.', re.IGNORECASE)


def clean_text(value, label, required=True):
    """Texto libre que acaba en un correo institucional: una línea, sin enlaces (evita usarlo para phishing)."""
    text = str(value or '').strip()
    if required and not text:
        raise BookingError(f'Indica {label}.')
    if len(text) > 200:
        raise BookingError(f'El campo «{label}» es demasiado largo.')
    if _CONTROL_OR_LINK.search(text):
        raise BookingError(f'El campo «{label}» no puede llevar saltos de línea ni enlaces.')
    return text


# --- Correos con enlace ---

def over_mail_limit(address, ip, per_ip_and_address=False, kind=None):
    """Límite por hora. per_ip_and_address: el límite por dirección cuenta solo desde esa IP, para que nadie
    pueda dejar sin enlaces a una dirección conocida pidiéndolos desde otra máquina.

    kind: cuenta por dirección solo los correos de ese tipo. Sin kind no cuentan los de anular ('cancel'): los
    pide cualquiera desde la lista pública y no deben agotar el cupo de reservas del profesor."""
    since = timezone.now() - timedelta(hours=1)
    recent = MailSent.objects.filter(created_at__gte=since)
    same_address = recent.filter(address=address)
    same_address = same_address.filter(kind=kind) if kind else same_address.exclude(kind='cancel')
    if per_ip_and_address:
        same_address = same_address.filter(ip=ip)
    return (same_address.count() >= settings.MAIL_LIMIT_PER_ADDRESS
            or bool(ip) and recent.filter(ip=ip).count() >= settings.MAIL_LIMIT_PER_IP)


def check_mail_limit(address, ip):
    if over_mail_limit(address, ip):
        raise BookingError('Demasiadas solicitudes en poco tiempo. Inténtalo de nuevo en una hora.', status=429)


def send_link_mail(kind, address, ip, subject, body):
    MailSent.objects.create(kind=kind, address=address, ip=ip)
    send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [address])


def app_link(**params):
    query = '&'.join(f'{key}={value}' for key, value in params.items())
    return f'{settings.PUBLIC_BASE_URL}/?{query}'


def confirm_token(loan):
    return signing.dumps(loan.pk, salt=CONFIRM_SALT, compress=True)


def manage_token(loan):
    return signing.dumps(loan.pk, salt=MANAGE_SALT, compress=True)


def loan_from_token(token, salt, max_age=None):
    try:
        pk = signing.loads(str(token or ''), salt=salt, max_age=max_age)
    except signing.SignatureExpired:
        raise BookingError('El enlace ha caducado.', status=410)
    except signing.BadSignature:
        raise BookingError('Enlace no válido.', status=404)
    loan = Loan.objects.filter(pk=pk).first()
    if loan is None:
        raise BookingError('La reserva no existe.', status=404)
    return loan


def describe(loan):
    return (f'  Asignatura: {loan.subject}\n'
            f'  Fecha: {loan.date:%d/%m/%Y}, de {loan.start_time:%H:%M} durante {loan.duration} h\n'
            f'  Calculadoras: {loan.quantity}\n')


# --- Casos de uso públicos ---

def create_booking(data, ip):
    subject = clean_text(data.get('subject'), 'la asignatura')
    teacher_name = clean_text(data.get('teacherName'), 'el nombre', required=False)
    email = normalize_email(data.get('teacherEmail'))
    date, start, duration, start_minutes, end_minutes = parse_slot(data)
    quantity = _parse_int(data.get('quantity'), 'Cantidad')
    if quantity < 1:
        raise BookingError('La cantidad debe ser mayor que 0.')
    if timezone.make_aware(datetime.combine(date, start)) <= timezone.now():
        raise BookingError('La reserva debe ser para un momento futuro.')

    check_mail_limit(email, ip)
    with transaction.atomic():
        lock_stock()
        free = available(date, start_minutes, end_minutes)
        if quantity > free:
            raise BookingError(f'Solo quedan {free} calculadoras libres en ese horario.', status=409)
        loan = Loan.objects.create(subject=subject, date=date, start_time=start, duration=duration,
                                   quantity=quantity, teacher_name=teacher_name, teacher_email=email,
                                   requester_ip=ip)
    send_link_mail(
        'confirm', email, ip, 'Confirma tu reserva de calculadoras',
        'Se ha solicitado una reserva de calculadoras con esta dirección:\n\n'
        f'{describe(loan)}\n'
        'Para confirmarla, abre este enlace y pulsa «Confirmar reserva»:\n\n'
        f'  {app_link(confirmar=confirm_token(loan))}\n\n'
        f'El enlace caduca en {settings.BOOKING_CONFIRM_HOURS} horas. Hasta que la confirmes, la reserva no '
        'aparta calculadoras. Después la revisará Dirección y recibirás un correo con su decisión.\n\n'
        'Si no has sido tú, ignora este correo.\n')
    return loan


def loan_for_confirmation(token):
    loan = loan_from_token(token, CONFIRM_SALT, max_age=settings.BOOKING_CONFIRM_HOURS * 3600)
    if loan.is_expired():
        raise BookingError('El enlace ha caducado.', status=410)
    return loan


def confirm_booking(token):
    loan = loan_for_confirmation(token)
    if loan.status != Loan.UNCONFIRMED:
        return loan, False   # repetir el clic no cambia nada
    with transaction.atomic():
        lock_stock()
        loan.refresh_from_db()
        if loan.status != Loan.UNCONFIRMED:
            return loan, False
        if loan.starts_at <= timezone.now():
            raise BookingError('La hora de la reserva ya ha pasado. Haz una nueva reserva.', status=410)
        free = available(loan.date, loan.start_minutes, loan.end_minutes, exclude_id=loan.pk)
        if loan.quantity > free:
            raise BookingError(f'Mientras tanto se ha ocupado el horario: solo quedan {free} calculadoras '
                               'libres. Haz una nueva reserva.', status=409)
        loan.status = Loan.PENDING
        loan.confirmed_at = timezone.now()
        loan.save(update_fields=['status', 'confirmed_at'])
    notify_approval(loan)
    return loan, True


def notify_approval(loan):
    """Avisa a APPROVAL_NOTIFY_EMAILS de una reserva pendiente. Si el correo falla, la confirmación sigue."""
    recipients = settings.APPROVAL_NOTIFY_EMAILS
    if not recipients:
        return
    others = [e for e in settings.APPROVER_EMAILS if e not in recipients]
    backup = ('Si no puedes atenderla, avisa al resto de personas con permiso de aprobación: '
              f'{", ".join(others)}.\n') if others else ''
    teacher = f'{loan.teacher_name} <{loan.teacher_email}>' if loan.teacher_name else loan.teacher_email
    try:
        send_mail(
            'Nueva reserva de calculadoras pendiente de aprobación',
            f'{teacher} ha confirmado esta reserva:\n\n'
            f'{describe(loan)}\n'
            'Para aprobarla o rechazarla, entra en la pestaña «Aprobación»:\n\n'
            f'  {settings.PUBLIC_BASE_URL}/\n\n'
            f'{backup}',
            settings.DEFAULT_FROM_EMAIL, recipients)
    except Exception as exc:   # noqa: BLE001 - un aviso perdido no debe deshacer la confirmación
        log.error('No se pudo avisar de la reserva %s: %s', loan.pk, exc)


def cancel_booking(token):
    loan = loan_from_token(token, MANAGE_SALT)
    if loan.status == Loan.CANCELLED:
        return loan, False
    if loan.status not in Loan.CANCELLABLE:
        raise BookingError('Esta reserva ya no se puede cancelar.', status=409)
    loan.status = Loan.CANCELLED
    loan.cancelled_at = timezone.now()
    loan.cancelled_by = loan.teacher_email
    loan.save(update_fields=['status', 'cancelled_at', 'cancelled_by'])
    return loan, True


def upcoming_bookings():
    """Reservas vigentes de hoy en adelante, para la lista pública (S8)."""
    return Loan.objects.filter(status__in=(Loan.PENDING, Loan.APPROVED), date__gte=timezone.localdate())


def request_cancellation(loan_id, ip):
    """Manda el enlace de gestión al correo de la reserva: solo quien la hizo puede anularla (S8)."""
    loan = Loan.objects.filter(pk=loan_id).first()
    if loan is None:
        raise BookingError('La reserva no existe.', status=404)
    if loan.status not in Loan.CANCELLABLE:
        raise BookingError('Esta reserva ya no se puede anular.', status=409)
    if over_mail_limit(loan.teacher_email, ip, per_ip_and_address=True, kind='cancel'):
        raise BookingError('Demasiadas solicitudes en poco tiempo. Inténtalo de nuevo en una hora.', status=429)
    send_link_mail(
        'cancel', loan.teacher_email, ip, 'Anular tu reserva de calculadoras',
        'Se ha pedido anular esta reserva de calculadoras hecha con tu dirección:\n\n'
        f'{describe(loan)}\n'
        'Para anularla, abre este enlace y pulsa «Cancelar reserva»:\n\n'
        f'  {app_link(reserva=manage_token(loan))}\n\n'
        'Si no quieres anularla, ignora este correo: la reserva sigue en pie.\n')
    return loan


def parse_day(value):
    return _parse_date(value) if value else timezone.localdate()

