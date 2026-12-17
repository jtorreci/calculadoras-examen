"""
Roles del personal, deducidos del correo en cada petición (las listas viven en el .env: quitar a alguien
de la lista le retira el acceso en la siguiente petición).

- aprobación (APPROVER_EMAILS): ven las tres pestañas.
- conserjería (CONSERJERIA_EMAILS): entrega, devolución, incidencias e inventario.
- cualquiera, sin sesión: la pestaña de reserva.
"""

from django.conf import settings

APPROVER = 'approver'
CONSERJERIA = 'conserjeria'

TAB_BOOKING = 'reserva'
TAB_APPROVAL = 'aprobacion'
TAB_DESK = 'conserjeria'


def roles_for_email(email):
    email = (email or '').strip().lower()
    found = set()
    if email in settings.APPROVER_EMAILS:
        found.add(APPROVER)
    if email in settings.CONSERJERIA_EMAILS:
        found.add(CONSERJERIA)
    return found


def roles_for(user):
    if not user.is_authenticated:
        return set()
    return roles_for_email(user.email)


def is_staff_email(email):
    return bool(roles_for_email(email))


def tabs_for(user_roles):
    if APPROVER in user_roles:
        return [TAB_BOOKING, TAB_APPROVAL, TAB_DESK]
    if CONSERJERIA in user_roles:
        return [TAB_DESK]
    return [TAB_BOOKING]


def can_approve(user):
    return APPROVER in roles_for(user)


def can_use_desk(user):
    found = roles_for(user)
    return APPROVER in found or CONSERJERIA in found
