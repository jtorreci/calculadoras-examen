# Préstamo de calculadoras: un solo contenedor. Etapa 1 compila el frontend (Vite);
# etapa 2 es Django + gunicorn, que sirve la API y, con WhiteNoise, el frontend compilado.

FROM node:20-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 FRONTEND_DIST=/app/frontend_dist
WORKDIR /app
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=frontend /build/dist ./frontend_dist
COPY deploy/entrypoint.sh /entrypoint.sh
RUN mkdir -p /app/staticfiles && chmod +x /entrypoint.sh && useradd --system --uid 10001 app && chown -R app /app
USER app
EXPOSE 8000
ENTRYPOINT ["/entrypoint.sh"]
