FROM python:3.12-slim-bookworm AS dependencies
WORKDIR /srv/app
COPY --from=offline / /srv/offline
COPY frontend ./frontend
RUN python /srv/offline/setup_deps.py frontend

FROM node:22-bookworm-slim AS ui
WORKDIR /ui
COPY --from=dependencies /srv/app/frontend ./
RUN node node_modules/vite/bin/vite.js build

FROM python:3.12-slim-bookworm
WORKDIR /srv/app
COPY requirements.lock ./
RUN --mount=type=bind,from=offline,source=/wheels,target=/wheels pip install --no-index --no-cache-dir --find-links /wheels -r requirements.lock
COPY --from=ui /ui/dist ./frontend/dist
COPY backend ./backend
COPY scripts ./scripts
ENV FIELDPULSE_DB=/data/fieldpulse.db
EXPOSE 8000 4173
CMD ["python","scripts/run_stack.py","--host","0.0.0.0","--built"]
