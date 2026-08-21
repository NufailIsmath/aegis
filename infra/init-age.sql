-- Enables Apache AGE (openCypher on Postgres) as the Atlas graph store.
-- Runs once on first container init (docker-entrypoint-initdb.d).
CREATE EXTENSION IF NOT EXISTS age;
LOAD 'age';
SET search_path = ag_catalog, "$user", public;

SELECT create_graph('atlas');
