# Manual de despliegue

Resultado: la aplicación funcionando en `https://tu-dominio`, con los roles de tu centro.

## Antes de empezar

- [ ] Un servidor Linux con [Docker](https://docs.docker.com/engine/install/) y el complemento `docker compose`.
- [ ] Un nombre de dominio que apunte a ese servidor.
- [ ] Una cuenta de correo desde la que enviar por SMTP (servidor, puerto, usuario y contraseña).
- [ ] La lista de correos de quienes aprueban y de Conserjería.

El dominio y la cuenta de correo suelen depender del servicio de informática: pídelos primero. **Sin correo la aplicación no sirve**, porque las reservas se confirman y el personal entra con enlaces enviados por correo.

## Instalación

```bash
git clone https://github.com/jtorreci/calculadoras-examen.git calculadoras
cd calculadoras
cp .env.example .env
chmod 600 .env
nano .env                       # ver «El fichero .env»
docker compose up -d --build
docker compose ps               # «app» debe acabar en «healthy»
```

Comprueba el correo antes de anunciar nada:

```bash
docker compose exec app python manage.py sendtestemail tu-correo@unex.es
```

Después abre `https://tu-dominio`, entra por «Acceso personal» y haz una reserva de prueba completa.

## El fichero .env

### Mínimo imprescindible

| Variable | Qué poner |
|---|---|
| `CENTER_NAME` | Nombre del centro, entre comillas. Sale en la cabecera y el pie |
| `CALCULATOR_MODEL` | Modelo de calculadora. Puede quedar vacío |
| `INITIAL_STOCK` | Calculadoras que tenéis. **Solo cuenta en el primer arranque**; después se cambia en la pestaña de Conserjería |
| `DOMAIN` | El dominio, sin `https://` ni barras |
| `COMPOSE_PROFILES` | `caddy` si la máquina es solo para esto; si no, borra la línea ([ver abajo](#https)) |
| `SECRET_KEY`, `DB_PASSWORD` | Una clave distinta para cada una: `openssl rand -hex 32` |
| `APPROVER_EMAILS`, `CONSERJERIA_EMAILS`, `APPROVAL_NOTIFY_EMAILS` | Los [roles](#roles) |
| `EMAIL_*`, `DEFAULT_FROM_EMAIL` | El [correo saliente](#correo-saliente) |

No cambies `DB_PASSWORD` después del primer arranque: la base de datos conserva la original y la aplicación dejaría de conectar.

### Roles

Los roles son listas de correos separados por comas. No hay que crear usuarios.

| Variable | Qué puede hacer | Pestañas que ve |
|---|---|---|
| `APPROVER_EMAILS` | Aprobar, rechazar, modificar y anular, además de todo lo de Conserjería | Reserva, Aprobación y Conserjería |
| `CONSERJERIA_EMAILS` | Entregar, recoger, anotar incidencias y llevar el inventario | Conserjería |
| `APPROVAL_NOTIFY_EMAILS` | Nada por sí sola: son quienes reciben un aviso por cada reserva pendiente | — |

Ejemplo: Dirección y Secretaría aprueban, pero solo Secretaría recibe los avisos.

```ini
APPROVER_EMAILS=direccion@example.org,secretaria@example.org
CONSERJERIA_EMAILS=conserjeria@example.org
APPROVAL_NOTIFY_EMAILS=secretaria@example.org
```

- Quien reciba avisos debe estar **también** en `APPROVER_EMAILS`; si no, no podrá aprobar.
- El aviso incluye los correos del resto de aprobadores, por si quien lo recibe no puede atenderlo.
- El profesorado no va en ninguna lista: reserva cualquiera con un correo de `BOOKING_EMAIL_DOMAINS`.

**Para añadir o quitar a alguien**, edita `.env` y ejecuta `docker compose up -d`. Con `docker compose restart` no basta, porque no vuelve a leer el fichero. A quien quites pierde el acceso aunque tuviera la sesión abierta.

### Correo saliente

Los datos te los da quien administre el correo. Las dos combinaciones habituales son:

| Puerto | `EMAIL_USE_TLS` | `EMAIL_USE_SSL` |
|---|---|---|
| 587 | `True` | `False` |
| 465 | `False` | `True` |

Nunca pongas las dos a `True`. Deja la contraseña entre comillas simples, por si lleva símbolos como `$` o `#`.

### Opcionales

| Variable | Por defecto | Para qué |
|---|---|---|
| `UNIVERSITY_NAME` | Universidad de Extremadura | Cabecera y pie |
| `BOOKING_EMAIL_DOMAINS` | `unex.es` | Dominios que pueden reservar. Debe coincidir entero: `alumnos.unex.es` no entra si no lo añades |
| `OPENING_HOUR`, `CLOSING_HOUR` | 8 y 21 | Horario reservable, en horas enteras |
| `MAX_DURATION_HOURS` | 6 | Duración máxima de un préstamo |
| `BOOKING_CONFIRM_HOURS` | 24 | Plazo para confirmar una reserva |
| `LOGIN_LINK_MINUTES` | 15 | Validez del enlace de acceso del personal |
| `MAIL_LIMIT_PER_ADDRESS`, `MAIL_LIMIT_PER_IP` | 5 y 20 | Máximo de correos por hora, contra abusos |
| `APP_PORT` | 8000 | Puerto local de la aplicación |
| `URL_PREFIX` | vacío | Para servirla en una ruta, como `/calculadoras` |

## HTTPS

La aplicación exige HTTPS. Elige según tu servidor.

### La máquina es solo para esto

Deja `COMPOSE_PROFILES=caddy`. Se levanta un Caddy que obtiene y renueva el certificado. Necesita los puertos 80 y 443 libres y **accesibles desde internet**. Si el servidor solo se ve desde la red de la universidad, el certificado automático fallará: usa la otra opción con un certificado de tu institución.

### Ya tienes un servidor web delante

Borra `COMPOSE_PROFILES`. La aplicación escucha en `127.0.0.1:8000` y tu servidor web le pasa las peticiones. Con nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Para servirla en una ruta del dominio, añade `URL_PREFIX=/calculadoras` al `.env` y quita el prefijo en el proxy. Las barras finales importan:

```nginx
location = /calculadoras { return 301 /calculadoras/; }
location /calculadoras/ {
    proxy_pass http://127.0.0.1:8000/;
    # ...las mismas cabeceras que arriba
}
```

## Mantenimiento

**Actualizar** (haz antes una copia):

```bash
git pull --ff-only
docker compose up -d --build
```

**Copia de seguridad.** Guarda también el `.env`, en un lugar seguro:

```bash
docker compose exec -T db pg_dump -U calculadoras --clean --if-exists calculadoras | gzip > calculadoras-$(date +%F).sql.gz
```

**Restaurar.** Sustituye los datos actuales por los de la copia:

```bash
docker compose stop app
gunzip -c calculadoras-AAAA-MM-DD.sql.gz | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U calculadoras calculadoras
docker compose start app
```

`docker compose down` conserva los datos. `docker compose down -v` **los borra**.

**Datos personales.** La aplicación guarda nombre, correo y dirección IP de quien reserva, y no los borra automáticamente. Consulta con tu centro qué plazo de conservación corresponde.

## Si algo falla

El primer sitio donde mirar es el registro: `docker compose logs app --tail 50`.

| Síntoma | Causa probable |
|---|---|
| «No se ha podido enviar el correo» | Datos SMTP incorrectos. Prueba con `sendtestemail` |
| Alguien del personal pide el enlace y no le llega | Su correo no está en las listas, o falta `docker compose up -d` tras editarlas. La web no lo avisa, a propósito |
| Error 400 en todas las páginas | `DOMAIN` no coincide con la dirección que usas |
| Redirección infinita | El proxy no envía `X-Forwarded-Proto` |
| «0 libres» a cualquier hora | Se arrancó sin `INITIAL_STOCK`. Da de alta las calculadoras en Conserjería |
| El puerto 8000 está ocupado | Cambia `APP_PORT` |
