-- This app uses PostgREST exclusively. pg_graphql's auto-exposed schema
-- triggers advisor warnings on every household-scoped table and provides no
-- value here. Drop it. Recreate with `create extension pg_graphql;` if
-- GraphQL is ever needed.
drop extension if exists pg_graphql;
