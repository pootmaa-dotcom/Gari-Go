-- Runs once, when the docker volume is first created.
--
-- The API must NOT connect as the database owner: row level security is what
-- keeps one merchant's rows away from another's, and the owner bypasses it.
-- This creates the non-superuser role the API uses, with a local development
-- password. In a deployment the password comes from the secret store and this
-- file is not used.
CREATE ROLE gari_app LOGIN PASSWORD 'gari_dev_only' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;

GRANT USAGE ON SCHEMA public TO gari_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gari_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO gari_app;

-- Tables created later by migrations get the same grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gari_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO gari_app;
