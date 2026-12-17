# ADR 0003: a Postgres outbox instead of Redis in the first version

**Status:** accepted

**Context.** Notifications, settlement runs and webhook retries need reliable
background work. Redis plus BullMQ is the usual answer, and it is another
service to run, secure, monitor and pay for before the first order exists.

**Decision.** An `outbox_events` table written in the same transaction as the
business change, drained by `services/worker`. No Redis in v1.

**Consequences.** Background work is exactly-once-*queued*: if the transaction
commits, the job exists; if it rolls back, the job does not. No extra service to
operate, and the queue is inspectable with SQL. The limit is throughput and
polling latency; when volume justifies it, BullMQ can consume the same table, so
the switch is additive rather than a rewrite.
