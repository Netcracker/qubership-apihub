-- maintain schema migration tables
CREATE TABLE IF NOT EXISTS public.schema_migrations
(
    version int4 NOT NULL,
    dirty bool NOT NULL,
    CONSTRAINT schema_migrations_pkey PRIMARY KEY (version)
);

CREATE TABLE IF NOT EXISTS public.stored_schema_migration
(
    num int4 NOT NULL,
    up_hash varchar NOT NULL,
    sql_up varchar NOT NULL,
    down_hash varchar NULL,
    sql_down varchar NULL,
    CONSTRAINT stored_schema_migration_pkey PRIMARY KEY (num)
);

-- remove all the previous migrations
TRUNCATE TABLE public.stored_schema_migration;
TRUNCATE TABLE public.schema_migrations;

INSERT INTO public.schema_migrations
VALUES (1, false);

-------------------------------------------

CREATE TABLE IF NOT EXISTS public.agent
(
    agent_id varchar NOT NULL,
    cloud varchar NOT NULL,
    namespace varchar NOT NULL,
    url varchar NOT NULL,
    last_active timestamp without time zone NOT NULL,
    backend_version varchar NOT NULL,
    name varchar,
    agent_version varchar,
    CONSTRAINT agent_pkey PRIMARY KEY (agent_id)
);
