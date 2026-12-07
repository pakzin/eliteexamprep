#!/usr/bin/env bash
# One-command local setup: local Postgres (Docker) + migrations + seed.
# External services (Neon, Cloudinary, Brevo) are NOT needed for local
# development — they are added later by setting env vars (see README).
# Safe to re-run: it never overwrites an existing .env.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  cp .env.example .env
  sed -i 's|^DATABASE_URI=.*|DATABASE_URI=postgresql://elite:elite@localhost:5432/elite_exam_prep|' .env
  if command -v openssl >/dev/null 2>&1; then
    SECRET="$(openssl rand -hex 32)"
    sed -i "s|^PAYLOAD_SECRET=.*|PAYLOAD_SECRET=${SECRET}|" .env
  fi
  echo "Created .env with local Postgres defaults (Cloudinary/Brevo left blank = local fallbacks)."
else
  echo ".env already exists — leaving it untouched."
fi

if [ ! -d node_modules ]; then
  echo "Installing dependencies…"
  npm install
fi

DB_STARTED=false
if docker compose version >/dev/null 2>&1; then
  echo "Starting local Postgres…"
  docker compose up -d db
  DB_STARTED=true
  echo "Waiting for Postgres to accept connections…"
  for i in $(seq 1 30); do
    if docker compose exec -T db pg_isready -U elite -d elite_exam_prep >/dev/null 2>&1; then
      break
    fi
    sleep 1
    if [ "$i" = "30" ]; then echo "Postgres did not become ready in time." >&2; exit 1; fi
  done
elif command -v pg_isready >/dev/null 2>&1; then
  echo "Docker Compose not found — assuming a local Postgres is already running (pg_isready available)."
  pg_isready || { echo "No local Postgres is accepting connections. Install Docker and re-run, or start Postgres and set DATABASE_URI in .env." >&2; exit 1; }
else
  echo "Docker Compose not found and no local Postgres detected." >&2
  echo "Install Docker Desktop (https://www.docker.com/products/docker-desktop/) and re-run this script," >&2
  echo "or install Postgres locally and set DATABASE_URI in .env." >&2
  exit 1
fi

echo "Applying migrations…"
npm run migrate
echo "Seeding curriculum, questions and demo organizations…"
npm run seed

echo ""
echo "Local setup done."
echo "  Run the app:  npm run dev   (http://localhost:3000)"
echo "  Admin panel:  http://localhost:3000/admin  (create the first super admin there)"
echo "  Demo logins:  see the seed output above / README (password: Demo1234!)"
echo "  Service status: GET http://localhost:3000/api/app/dev-status"
echo "  Stop the DB:  docker compose down   (data is kept in the pgdata volume)"
