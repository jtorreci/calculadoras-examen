"""API del personal. Cada vista comprueba el rol en el servidor: ocultar una pestaña no protege nada."""

from datetime import timedelta
from functools import wraps
from smtplib import SMTPException

from django.contrib.auth import login, logout
from django.db.models import Q
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from . import roles, services, staff
from .models import InventoryEvent, Loan
from .views import api, client_ip, json_body, loan_public, mail_failure, session_payload


def requires(check):
    def decorator(view):
        @wraps(view)
        def wrapper(request, *args, **kwargs):
            if not request.user.is_authenticated:
                return JsonResponse({'error': 'Tienes que entrar con tu correo.'}, status=401)
            if not check(request.user):
                return JsonResponse({'error': 'No tienes permiso para esta acción.'}, status=403)
            return view(request, *args, **kwargs)
        return wrapper
    return decorator


approver_only = requires(roles.can_approve)
desk_only = requires(roles.can_use_desk)


def loan_staff(loan):
    data = loan_public(loan)
    data.update({
        'createdAt': loan.created_at.isoformat(),
        'confirmedAt': loan.confirmed_at.isoformat() if loan.confirmed_at else None,
        'decidedAt': loan.decided_at.isoformat() if loan.decided_at else None,
        'decidedBy': loan.decided_by,
        'deliveredAt': loan.delivered_at.isoformat() if loan.delivered_at else None,
        'deliveredBy': loan.delivered_by,
        'returnedAt': loan.returned_at.isoformat() if loan.returned_at else None,
        'returnedBy': loan.returned_by,
        'incidentNotes': loan.incident_notes,
        'cancelledBy': loan.cancelled_by,
    })
    return data


# --- Acceso ---

@require_POST
@api
def login_request(request):
    try:
        staff.request_login_link(json_body(request).get('email'), client_ip(request))
    except (SMTPException, OSError) as exc:
        return mail_failure(exc)
    return JsonResponse({'message': 'Si el correo tiene acceso, recibirás un enlace para entrar.'})


@require_POST
@api
def login_enter(request):
    user = staff.user_from_login_key(json_body(request).get('key'))
    login(request, user, backend='django.contrib.auth.backends.ModelBackend')
    return session_payload(request)


@require_POST
def logout_view(request):
    logout(request)
    return session_payload(request)


# --- Aprobación ---

@require_GET
@approver_only
def approval_list(request):
    """Pendientes (todas) y el resto desde hace 30 días. Las sin confirmar no se muestran."""
    since = timezone.localdate() - timedelta(days=30)
    loans = Loan.objects.exclude(status=Loan.UNCONFIRMED).filter(Q(status=Loan.PENDING) | Q(date__gte=since))
    return JsonResponse({'loans': [loan_staff(loan) for loan in loans]})


@require_POST
@approver_only
@api
def approve(request, loan_id):
    loan, notified = staff.approve(loan_id, request.user.email, json_body(request).get('notes'))
    return JsonResponse({'loan': loan_staff(loan), 'notified': notified})


@require_POST
@approver_only
@api
def reject(request, loan_id):
    loan, notified = staff.reject(loan_id, request.user.email, json_body(request).get('notes'))
    return JsonResponse({'loan': loan_staff(loan), 'notified': notified})


@require_POST
@approver_only
@api
def cancel(request, loan_id):
    loan, notified = staff.cancel(loan_id, request.user.email, json_body(request).get('notes'))
    return JsonResponse({'loan': loan_staff(loan), 'notified': notified})


@require_POST
@approver_only
@api
def edit(request, loan_id):
    loan, notified = staff.edit(loan_id, request.user.email, json_body(request))
    return JsonResponse({'loan': loan_staff(loan), 'notified': notified})


# --- Conserjería ---

@require_GET
@desk_only
@api
def desk_list(request):
    """Las del día (aprobadas, entregadas, devueltas) y cualquier entrega pasada sin devolver."""
    date = services.parse_day(request.GET.get('date'))
    loans = Loan.objects.filter(
        Q(date=date, status__in=[Loan.APPROVED, Loan.DELIVERED, Loan.RETURNED])
        | Q(date__lt=date, status=Loan.DELIVERED))
    return JsonResponse({'date': date.isoformat(), 'loans': [loan_staff(loan) for loan in loans]})


@require_POST
@desk_only
@api
def deliver(request, loan_id):
    return JsonResponse({'loan': loan_staff(staff.deliver(loan_id, request.user.email))})


@require_POST
@desk_only
@api
def give_back(request, loan_id):
    loan = staff.give_back(loan_id, request.user.email, json_body(request).get('incidentNotes'))
    return JsonResponse({'loan': loan_staff(loan)})


@require_http_methods(['GET', 'POST'])
@desk_only
@api
def inventory(request):
    if request.method == 'POST':
        data = json_body(request)
        staff.add_inventory_event(data.get('kind'), data.get('quantity'), data.get('reason'), request.user.email)
    events = [{'id': e.pk, 'kind': e.kind, 'quantity': e.quantity, 'reason': e.reason,
               'date': timezone.localdate(e.created_at).isoformat(), 'createdBy': e.created_by}
              for e in InventoryEvent.objects.all()]
    return JsonResponse({'total': InventoryEvent.total(), 'events': events},
                        status=201 if request.method == 'POST' else 200)
