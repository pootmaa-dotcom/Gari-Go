# ADR 0002: enforce seller isolation in PostgreSQL, not only in the API

**Status:** accepted

**Context.** Sellers must not see each other's data. Application-level filtering
is one forgotten `where` clause away from a breach, and this codebase will be
maintained by more than one person over time.

**Decision.** Row level security on every merchant-owned table, forced, with the
tenant set per transaction (`SET LOCAL app.current_merchant`). The API connects
as a non-owner role so the policies apply to it.

**Consequences.** Forgetting the scope fails closed (zero rows) instead of
leaking. Migrations and seeds need the owner role, so there are two connection
strings. Some queries need a deliberate `EXISTS` policy for child tables. The
cost is real but it is paid once, in the migration, instead of on every query
forever.
