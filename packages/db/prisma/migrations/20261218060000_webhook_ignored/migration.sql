-- A verified callback that asks for a move the payment state refuses is kept,
-- not dropped: the raw event is the record a disputed payment is replayed from.
ALTER TYPE "WebhookProcessingStatus" ADD VALUE IF NOT EXISTS 'IGNORED';
