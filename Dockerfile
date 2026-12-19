# Gari Go API image for Railway.
#
# Not part of the upstream repository: it exists in the local checkout that
# `railway up` uploads, because the repository's deploy kit builds on a VM with
# systemd and Caddy. This file replaces that build and run step.
#
# One stage on purpose: the Prisma client is generated here and must survive
# into the runtime, and a second stage would have to copy pnpm's symlinked
# store by hand for no benefit at this size.

FROM node:22-bookworm-slim

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true

# openssl and ca-certificates: Prisma's engine and TLS to the database.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable

WORKDIR /app

# Dependencies first, so a source change does not reinstall the world.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY packages ./packages
COPY services ./services
COPY apps ./apps
RUN pnpm install --frozen-lockfile --prod=false

# Prisma client, then the two packages the API needs. The Next.js and Expo apps
# are not built: nothing here serves them.
COPY . .
RUN pnpm db:generate \
 && pnpm --filter @gari-go/shared build \
 && pnpm --filter @gari-go/api build

ENV NODE_ENV=production

# The API reads API_PORT (set to 8080 on the service, alongside PORT=8080).
CMD ["node", "services/api/dist/main.js"]
