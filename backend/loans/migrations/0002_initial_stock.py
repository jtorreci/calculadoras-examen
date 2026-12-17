from django.conf import settings
from django.db import migrations


def initial_stock(apps, schema_editor):
    """Parque inicial (INITIAL_STOCK). Después, el stock se cambia en Conserjería > Gestión de Inventario."""
    InventoryEvent = apps.get_model('loans', 'InventoryEvent')
    if settings.INITIAL_STOCK > 0 and not InventoryEvent.objects.exists():
        InventoryEvent.objects.create(kind='alta', quantity=settings.INITIAL_STOCK, reason='Parque inicial')


class Migration(migrations.Migration):

    dependencies = [('loans', '0001_initial')]

    operations = [migrations.RunPython(initial_stock, migrations.RunPython.noop)]
