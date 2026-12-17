"""
Datos ficticios comunes. El descubridor de tests importa este módulo antes de crear la base de datos, así que
la migración del parque inicial ya ve estas 100 calculadoras.
"""

from django.conf import settings

settings.INITIAL_STOCK = 100
settings.BOOKING_EMAIL_DOMAINS = ['centro.example']
