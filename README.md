# Cyburg App Backend

NestJS API for **CYBURG INDUSTRIAL EQUIPMENT TRADING** — Prisma + PostgreSQL on [Supabase](https://supabase.com), JWT auth.

See the root [README](../README.md) for the full system overview, architecture docs, and deployment steps. This file covers backend-only installation and local running.

## Prerequisites

- Node.js **20+**
- npm
- A [Supabase](https://supabase.com) project (or any PostgreSQL database)

## Installation

```powershell
cd "D:\PROGRAMMING\CYBURG APP\cyburg-app-backend"
npm install
```

## Configuration

```powershell
Copy-Item .env.example .env   # skip if .env already exists
```

Edit `.env` and fill in:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | Transaction pooler connection string (port `6543`), used by the app at runtime |
| `DIRECT_URL` | Session pooler / direct connection string (port `5432`), used by Prisma migrate / db push |
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_SECRET_KEY` | Supabase service/secret key |
| `PORT` | API port (default `4000`) |
| `JWT_ACCESS_SECRET` / `JWT_ACCESS_EXPIRES_IN` | Access token secret and expiry |
| `JWT_REFRESH_SECRET` / `JWT_REFRESH_EXPIRES_IN` | Refresh token secret and expiry |
| `CORS_ORIGINS` | Allowed frontend origin(s), e.g. `http://localhost:3000` |

See the root [README](../README.md#2-database--supabase) for how to get the Supabase connection strings.

## Database setup

```powershell
npx prisma generate            # generate Prisma client
npx prisma db push             # create/sync tables on the database
npm run prisma:seed            # seed permissions, roles, default admin, and demo data
```

## Running

```powershell
npm run start:dev      # development, with watch mode — http://localhost:4000
npm run start           # development, no watch
npm run build && npm run start:prod   # production
```

Other useful commands:

```powershell
npm run lint             # lint and auto-fix
npm run format           # prettier
npm run prisma:studio    # open Prisma Studio (DB browser)
npm run prisma:migrate   # create a new migration (dev)
npm run prisma:migrate:deploy   # apply migrations (prod)
```

Once running:

- API base: http://localhost:4000/api
- Swagger docs (dev): http://localhost:4000/api/docs

## Default admin user

Created by `npm run prisma:seed`:

| Field    | Value               |
|----------|---------------------|
| Email    | admin@cyburg.local  |
| Username | admin               |
| Password | Admin@12345         |

**Change this password before production.**
