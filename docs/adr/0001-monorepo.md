# ADR 0001: one monorepo for seven clients and one API

**Status:** accepted

**Context.** Three websites, four mobile apps, one backend, one database. The
types, the money rules and the commission calculation must be identical
everywhere, and a change to the order state machine has to reach seven clients
at once.

**Decision.** A pnpm workspace with Turborepo. `packages/shared` holds the
domain code, `packages/ui-web` and `packages/ui-mobile` hold the two UI kits,
`packages/db` owns the schema.

**Consequences.** One install, one typecheck, atomic changes across clients. The
cost is that a careless import from `shared` into a UI package (or the reverse)
breaks the boundary, so the rule is written down in the README and the package
names make it visible in review. Separate repositories were rejected: version
skew between seven clients and one API is exactly the bug class this project
cannot afford.
