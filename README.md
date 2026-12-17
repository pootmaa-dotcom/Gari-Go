# Gari Go

Multi-vendor marketplace for Egypt: customer, merchant and admin websites, four mobile
apps, one central API and one PostgreSQL database.

Phase 0 (this repository state) is the **skeleton**: real file structure, architecture
documentation, the full database schema, a running API, a running database and a smoke
test that exercises both. No deployment, no live payment integration.

## What is here

```
gari-go/
├─ apps/
│  ├─ customer-web/    Next.js  - storefront, cart, checkout
│  ├─ merchant-web/    Next.js  - seller console
│  ├─ admin-web/       Next.js  - platform console
│  ├─ customer-app/    Expo     - mobile customer
│  ├─ merchant-app/    Expo     - mobile seller
│  ├─ admin-app/       Expo     - mobile admin
│  └─ driver-app/      Expo     - mobile courier
├─ services/
│  ├─ api/             NestJS   - the only backend, all seven clients use it
│  └─ worker/          jobs     - notifications, settlement runs, webhook retries
├─ packages/
│  ├─ db/              Prisma schema, migrations, seeds
│  ├─ shared/          pure TypeScript domain code (no React, no React Native)
│  ├─ ui-web/          React + Tailwind components for the websites
│  ├─ ui-mobile/       React Native components for the apps
│  └─ config/          tsconfig presets, Tailwind preset
├─ infra/              docker-compose, CI workflow
├─ docs/               architecture, data model, finance, payments, geo, security
└─ scripts/            smoke test
```

`packages/shared` never imports React or React Native, and its browser-safe code is
the default entry (`@gari-go/shared`); server-only helpers such as Kashier
signature verification live in `@gari-go/shared/server`. Web UI lives in `ui-web`, mobile
UI in `ui-mobile`. That is the boundary that lets the same domain code run in a browser
and on a phone.

## Run it locally

```bash
cp .env.example .env          # then set DATABASE_URL
pnpm install
pnpm db:migrate               # apply migrations
pnpm db:seed                  # 27 governorates, demo merchants, demo catalog
pnpm --filter @gari-go/api build
pnpm api:dev                  # http://localhost:4000/api/v1/health
node scripts/smoke.mjs        # end-to-end smoke test against the running API
```

PostgreSQL 14+ is the only hard dependency. Redis is optional and not needed in v1.
`./scripts/verify.sh` does all of the above in one go: reset, migrate, seed, build,
start the API, run the 71-check smoke test, stop.

## Documentation

| Doc | What it covers |
| --- | --- |
| [docs/01-architecture.md](docs/01-architecture.md) | every part and how the pieces talk |
| [docs/02-data-model.md](docs/02-data-model.md) | schema and ERD |
| [docs/03-multi-tenancy.md](docs/03-multi-tenancy.md) | per-merchant isolation |
| [docs/04-finance.md](docs/04-finance.md) | commissions, balances, settlements, ledger |
| [docs/05-payments-kashier.md](docs/05-payments-kashier.md) | webhook hardening, idempotency, replay |
| [docs/06-geo.md](docs/06-geo.md) | 27 governorates and adding areas as data |
| [docs/07-roadmap.md](docs/07-roadmap.md) | phases and what is deliberately not built yet |
| [docs/08-local-development.md](docs/08-local-development.md) | running and testing |
| [SECURITY.md](SECURITY.md) | what is enforced today, backups, what needs review |
| [docs/09-security.md](docs/09-security.md) | threat model, what needs review before money moves |
