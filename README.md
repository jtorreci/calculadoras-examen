# Préstamo de calculadoras para exámenes

Aplicación web para que un centro universitario gestione el préstamo de sus calculadoras: el profesorado reserva, Dirección aprueba y Conserjería entrega y recoge. Nació en la Escuela Politécnica de la Universidad de Extremadura y se puede instalar en cualquier otro centro sin tocar el código.

![Pantalla de reserva](docs/img/reserva.png)

## Por dónde empezar

| Quiero... | Ve a |
|---|---|
| Verla funcionar en mi ordenador | [Prueba rápida](#prueba-rápida) |
| Instalarla en mi centro | [Manual de despliegue](docs/despliegue.md) |
| Aprender a usarla | [Manual de usuario](docs/manual-usuario.md) |

## Prueba rápida

Solo necesitas Docker. No hace falta dominio ni servidor de correo.

```bash
git clone https://github.com/jtorreci/calculadoras-examen.git calculadoras
cd calculadoras
docker compose -f compose.demo.yml up --build
```

Abre <http://localhost:8000>. En la demo los correos no se envían: aparecen en ese mismo terminal, con sus enlaces.

1. Reserva con cualquier correo `@unex.es` inventado y abre el enlace de confirmación que sale en el terminal.
2. En «Acceso personal» escribe `direccion@unex.es`, abre el enlace y aprueba la reserva.
3. Repite con `conserjeria@unex.es` para entregarla y recogerla.

Al terminar: `docker compose -f compose.demo.yml down`.

## Cómo funciona

- **Sin contraseñas.** El profesorado confirma cada reserva desde su correo institucional y el personal entra con un enlace de un solo uso.
- **Sin reservas de más.** Nunca se comprometen más calculadoras de las que hay en cada franja.
- **Configuración en un solo fichero.** Nombre del centro, modelo, roles y horario van en `.env`.

Por dentro: Django y PostgreSQL, con la interfaz en React, todo en contenedores Docker.

## Desarrollo

```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
export DEBUG=1 INITIAL_STOCK=50 APPROVER_EMAILS=direccion@unex.es PUBLIC_BASE_URL=http://localhost:3000
.venv/bin/python manage.py migrate
.venv/bin/python manage.py runserver          # API en :8000; los correos salen en la consola
.venv/bin/python manage.py test loans         # tests

cd frontend && npm ci && npm run dev          # en otro terminal: http://localhost:3000
```

## Licencia

© 2026 Jesus Torrecilla Pinero. Publicado bajo la [Licencia Pública de la Unión Europea, EUPL-1.2](LICENSE) ([texto oficial en español](https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32017D0863)).

Puedes usarlo, adaptarlo y compartirlo. Si distribuyes una versión modificada o la ofreces como servicio, debes facilitar su código en las condiciones de la licencia.
