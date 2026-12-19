# Running it locally

## Requirements

- Node 20 or newer (22 recommended)
- pnpm 9
- PostgreSQL 14 or newer, reachable over TCP
- Redis: **not required**

## Steps

```bash
cp .env.example .env          # set DATABASE_URL and DATABASE_URL_MIGRATE
pnpm install
pnpm --filter @gari-go/shared build
pnpm db:migrate               # prisma migrate deploy
pnpm db:seed                  # 27 governorates + demo data
pnpm --filter @gari-go/api build
pnpm api:dev                  # http://localhost:4000/api/v1/health
node scripts/smoke.mjs        # 71 checks against the running API
```

Or one command, which resets the database, seeds, builds, starts the API, runs
the smoke test and stops:

```bash
./scripts/verify.sh
```

## Two database roles on purpose

| Role | Used by | Why |
| --- | --- | --- |
| owner (`DATABASE_URL_MIGRATE`) | migrations, seeds | needs DDL, bypasses row level security |
| `gari_app` (`DATABASE_URL`) | the API | no DDL, subject to row level security |

The tenant isolation only works if the API is not the owner. Create the role once:

```sql
CREATE ROLE gari_app LOGIN PASSWORD '…' NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO gari_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gari_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO gari_app;
```

The migration that creates the policies also creates the role if it is missing,
without a password: set the password in your deployment's secret store.

## Demo accounts (seeded)

| Phone | Password | Role |
| --- | --- | --- |
| +201200000001 | Passw0rd!23 | customer |

> These passwords are for local work. A deployed host generates a different one
> for all four accounts (`/etc/gari-go/demo-credentials.txt`, printed once by
> `deploy-app.sh`); see `docs/DEPLOY-ORACLE-VM.md`.
| +201000000001 | Passw0rd!23 | merchant owner (Sohag Fresh Market) |
| +201000000002 | Passw0rd!23 | merchant owner (El Manshaa Pharmacy) |
| +201200000009 | Passw0rd!23 | platform admin |

Demo data only. Change or delete these before anything is public.

## Useful commands

```bash
pnpm --filter @gari-go/db migrate:dev      # create a migration while developing
pnpm --filter @gari-go/db seed             # re-run the seed (idempotent)
pnpm --filter @gari-go/db studio           # browse the data
pnpm typecheck                             # every package
```

## Troubleshooting

- `new row violates row-level security policy`: a query ran outside
  `runAsPlatform` / `runAsMerchant` / `runAsCustomer`. That is the guard working.
- `permission denied for table`: the API is connecting as the owner and the
  policy is forced, or `gari_app` is missing a grant. Re-run migrations.
- `Environment variable not found: DATABASE_URL`: Prisma reads `.env` from the
  package directory, so export it or run through the root scripts.
