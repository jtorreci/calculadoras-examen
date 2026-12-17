from datetime import datetime, timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


class Loan(models.Model):
    """Una reserva de calculadoras para un examen."""

    UNCONFIRMED = 'unconfirmed'   # creada; el profesor aún no ha pulsado el enlace del correo
    PENDING = 'pending'           # confirmada por el profesor; espera aprobación
    APPROVED = 'approved'
    REJECTED = 'rejected'
    DELIVERED = 'delivered'       # entregada en conserjería
    RETURNED = 'returned'         # devuelta (con o sin incidencias)
    CANCELLED = 'cancelled'
    STATUS_CHOICES = [
        (UNCONFIRMED, 'Sin confirmar'),
        (PENDING, 'Pendiente de aprobación'),
        (APPROVED, 'Aprobada'),
        (REJECTED, 'Rechazada'),
        (DELIVERED, 'Entregada'),
        (RETURNED, 'Devuelta'),
        (CANCELLED, 'Cancelada'),
    ]
    # Estados que ocupan calculadoras en su franja. Sin confirmar no ocupa (S2).
    HOLDING = (PENDING, APPROVED, DELIVERED)
    CANCELLABLE = (UNCONFIRMED, PENDING, APPROVED)

    subject = models.CharField('asignatura', max_length=200)
    date = models.DateField('fecha')
    start_time = models.TimeField('hora de inicio')
    duration = models.PositiveSmallIntegerField('duración (horas)')
    quantity = models.PositiveSmallIntegerField('calculadoras')
    teacher_name = models.CharField('profesor', max_length=200, blank=True)
    teacher_email = models.EmailField('correo del profesor')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=UNCONFIRMED)

    created_at = models.DateTimeField(auto_now_add=True)
    requester_ip = models.GenericIPAddressField(null=True, blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.EmailField(blank=True)
    decision_notes = models.TextField(blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    delivered_by = models.EmailField(blank=True)
    returned_at = models.DateTimeField(null=True, blank=True)
    returned_by = models.EmailField(blank=True)
    incident_notes = models.TextField('incidencias', blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.EmailField(blank=True)

    class Meta:
        ordering = ['date', 'start_time', 'id']
        indexes = [models.Index(fields=['date', 'status'])]

    def __str__(self):
        return f'{self.subject} {self.date} {self.start_time:%H:%M} ({self.quantity})'

    @property
    def start_minutes(self):
        return self.start_time.hour * 60 + self.start_time.minute

    @property
    def end_minutes(self):
        return self.start_minutes + self.duration * 60

    def overlaps(self, date, start_minutes, end_minutes):
        return self.date == date and self.start_minutes < end_minutes and self.end_minutes > start_minutes

    @property
    def confirm_deadline(self):
        return self.created_at + timedelta(hours=settings.BOOKING_CONFIRM_HOURS)

    def is_expired(self, now=None):
        return self.status == self.UNCONFIRMED and (now or timezone.now()) > self.confirm_deadline

    @property
    def starts_at(self):
        return timezone.make_aware(datetime.combine(self.date, self.start_time))


class InventoryEvent(models.Model):
    """Altas y bajas de calculadoras; el total es la suma."""

    ALTA = 'alta'
    BAJA = 'baja'
    KIND_CHOICES = [(ALTA, 'Alta'), (BAJA, 'Baja')]

    kind = models.CharField(max_length=4, choices=KIND_CHOICES)
    quantity = models.PositiveSmallIntegerField()
    reason = models.CharField(max_length=300)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.EmailField(blank=True)

    class Meta:
        ordering = ['created_at', 'id']

    @classmethod
    def total(cls):
        totals = dict(cls.objects.values_list('kind').annotate(n=models.Sum('quantity')).values_list('kind', 'n'))
        return max(0, (totals.get(cls.ALTA) or 0) - (totals.get(cls.BAJA) or 0))


class MailSent(models.Model):
    """Registro de correos con enlace enviados, para limitar abusos (por dirección y por IP)."""

    kind = models.CharField(max_length=20)
    address = models.EmailField()
    ip = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
