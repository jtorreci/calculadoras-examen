"""API JSON de la app. Las rutas públicas no requieren sesión; las del personal, en staff_views."""

import json
import logging
from functools import wraps
from smtplib import SMTPException

from django.http import FileResponse, Http404, JsonResponse
from django.conf import settings
from django.middleware.csrf import get_token
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from . import roles, services
from .models import Loan
from .services import BookingError

log = logging.getLogger(__name__)


def json_body(request):
    try:
        data = json.loads(request.body or b'{}')
    except (ValueError, UnicodeDecodeError):
        raise BookingError('Petición no válida.')
    if not isinstance(data, dict):
        raise BookingError('Petición no válida.')
    return data


def client_ip(request):
    # Debe haber un único proxy delante (Caddy, nginx...): añade la IP real como último elemento de X-Forwarded-For.
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    return (forwarded.split(',')[-1].strip() if forwarded else request.META.get('REMOTE_ADDR')) or None


def api(view):
    """Convierte BookingError en una respuesta JSON {error} con su código."""
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        try:
            return view(request, *args, **kwargs)
        except BookingError as exc:
            return JsonResponse({'error': exc.message}, status=exc.status)
    return wrapper


def loan_public(loan):
    """Lo que ve el propio profesor de su reserva."""
    return {
        'id': loan.pk,
        'subject': loan.subject,
        'date': loan.date.isoformat(),
        'startTime': loan.start_time.strftime('%H:%M'),
        'duration': loan.duration,
        'quantity': loan.quantity,
        'teacherName': loan.teacher_name,
        'teacherEmail': loan.teacher_email,
        'status': loan.status,
        'statusLabel': loan.get_status_display(),
        'decisionNotes': loan.decision_notes,
        'cancellable': loan.status in Loan.CANCELLABLE,
    }


# --- Sesión y SPA ---

@require_GET
def health(request):
    return JsonResponse({'ok': True})


@require_GET
def spa_index(request):
    index = settings.FRONTEND_DIST / 'index.html'
    if not index.is_file():
        raise Http404('Frontend sin compilar')
    return FileResponse(index.open('rb'), content_type='text/html; charset=utf-8')


def session_payload(request):
    """Quién es el usuario y qué pestañas ve; entrega también el token CSRF a la SPA."""
    user_roles = roles.roles_for(request.user)
    return JsonResponse({
        'csrfToken': get_token(request),
        'email': request.user.email if user_roles else None,
        'roles': sorted(user_roles),
        'tabs': roles.tabs_for(user_roles),
        'confirmHours': settings.BOOKING_CONFIRM_HOURS,
        'openingHour': settings.OPENING_HOUR,
        'closingHour': settings.CLOSING_HOUR,
        'maxDuration': settings.MAX_DURATION_HOURS,
        'emailDomains': settings.BOOKING_EMAIL_DOMAINS,
        'centerName': settings.CENTER_NAME,
        'universityName': settings.UNIVERSITY_NAME,
        'calculatorModel': settings.CALCULATOR_MODEL,
    })


@require_GET
def session(request):
    return session_payload(request)


# --- Disponibilidad ---

@require_GET
@api
def availability(request):
    """Sin hora: la franja del día. Con hora y duración: además, las libres en ese intervalo."""
    date = services.parse_day(request.GET.get('date'))
    data = services.day_timeline(date)
    if request.GET.get('startTime'):
        date, _, _, start_minutes, end_minutes = services.parse_slot(request.GET)
        data['availableInSlot'] = services.available(date, start_minutes, end_minutes)
    return JsonResponse(data)


# --- Reserva pública ---

@require_POST
@api
def create_loan(request):
    loan = services.create_booking(json_body(request), client_ip(request))
    return JsonResponse({'loan': loan_public(loan)}, status=201)


@require_http_methods(['GET', 'POST'])
@api
def confirm_loan(request):
    if request.method == 'GET':
        # Solo muestra la reserva: los antivirus del correo abren los enlaces, así que confirmar es un POST.
        loan = services.loan_for_confirmation(request.GET.get('token'))
        return JsonResponse({'loan': loan_public(loan)})
    loan, changed = services.confirm_booking(json_body(request).get('token'))
    return JsonResponse({'loan': loan_public(loan), 'changed': changed,
                         'manageToken': services.manage_token(loan)})


@require_http_methods(['GET', 'POST'])
@api
def manage_loan(request):
    if request.method == 'GET':
        loan = services.loan_from_token(request.GET.get('token'), services.MANAGE_SALT)
        return JsonResponse({'loan': loan_public(loan)})
    data = json_body(request)
    if data.get('action') != 'cancel':
        raise BookingError('Acción no válida.')
    loan, changed = services.cancel_booking(data.get('token'))
    return JsonResponse({'loan': loan_public(loan), 'changed': changed})


@require_GET
def upcoming(request):
    """Lista pública (S8): sin nombres ni correos."""
    loans = [{
        'id': loan.pk, 'subject': loan.subject, 'date': loan.date.isoformat(),
        'startTime': loan.start_time.strftime('%H:%M'), 'duration': loan.duration, 'quantity': loan.quantity,
        'status': loan.status, 'statusLabel': loan.get_status_display(),
    } for loan in services.upcoming_bookings()]
    return JsonResponse({'loans': loans})


@require_POST
@api
def cancel_request(request, loan_id):
    services.request_cancellation(loan_id, client_ip(request))
    return JsonResponse({'message': 'Hemos enviado un enlace para anularla al correo de quien hizo la reserva.'})


def mail_failure(exc):
    log.error('No se pudo enviar un correo: %s', exc)
    return JsonResponse({'error': 'No se ha podido enviar el correo. Inténtalo más tarde.'}, status=502)


def handles_mail_errors(view):
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        try:
            return view(request, *args, **kwargs)
        except (SMTPException, OSError) as exc:
            return mail_failure(exc)
    return wrapper


create_loan = handles_mail_errors(create_loan)
cancel_request = handles_mail_errors(cancel_request)

