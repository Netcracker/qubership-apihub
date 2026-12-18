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

-------------------------------------------

-- A registry row is a pointer to an external artifact registry. Credentials never land here: the service
-- reads them from its own config, keyed by registry.id.
CREATE TABLE IF NOT EXISTS public.registry
(
    id varchar NOT NULL,
    type varchar NOT NULL, -- 'artifactory' | 'nexus'
    base_url varchar NOT NULL,
    name varchar,
    created_at timestamp without time zone NOT NULL,
    created_by varchar NOT NULL,
    deleted_at timestamp without time zone,
    deleted_by varchar,
    CONSTRAINT pk_registry PRIMARY KEY (id)
);

-- A repository groups libraries within one registry: a Maven repository, a Go module host path, or an npm
-- scope. The name is the key, so it is unique across all registries, not only within one.
CREATE TABLE IF NOT EXISTS public.repository
(
    repository varchar NOT NULL,
    registry_id varchar NOT NULL,
    CONSTRAINT pk_repository PRIMARY KEY (repository),
    CONSTRAINT fk_repository_registry FOREIGN KEY (registry_id) REFERENCES public.registry (id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- coordinates is jsonb because its shape depends on language; coordinates_key is the normalised string the
-- service computes on write, so lookup and uniqueness do not have to reach into the document.
CREATE TABLE IF NOT EXISTS public.catalog
(
    id varchar NOT NULL,
    kind varchar NOT NULL,
    alias varchar NOT NULL,
    name varchar NOT NULL,
    description text,
    language varchar, -- 'java' | 'go' | 'js'
    repository varchar,
    parent_package_id varchar NOT NULL, -- portal-backend package_group.id, cross-service
    coordinates jsonb,
    coordinates_key varchar,
    default_role varchar DEFAULT 'viewer' NOT NULL,
    created_at timestamp without time zone NOT NULL,
    created_by varchar NOT NULL,
    deleted_at timestamp without time zone,
    deleted_by varchar,
    CONSTRAINT catalog_kind_fields CHECK (
        (kind = 'library' AND language IS NOT NULL AND repository IS NOT NULL
            AND coordinates IS NOT NULL AND coordinates_key IS NOT NULL)
        OR (kind = 'dashboard' AND language IS NULL AND repository IS NULL
            AND coordinates IS NULL AND coordinates_key IS NULL)
    ),
    CONSTRAINT pk_catalog PRIMARY KEY (id),
    CONSTRAINT fk_catalog_repository FOREIGN KEY (repository) REFERENCES public.repository (repository)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- A partial index rather than a UNIQUE constraint: a soft-deleted library must not keep its coordinates
-- reserved, otherwise the same library can never be tracked again.
CREATE UNIQUE INDEX IF NOT EXISTS uq_library_repository_coordinates
    ON public.catalog (repository, coordinates_key)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_catalog_parent_package_id ON public.catalog (parent_package_id);

-- A library version is never republished under the same version string, so there is no revision counter.
CREATE TABLE IF NOT EXISTS public.library_version
(
    library_id varchar NOT NULL,
    version varchar NOT NULL,
    previous_version varchar,
    status varchar NOT NULL, -- 'draft' | 'release'
    labels varchar [],
    metadata jsonb,
    created_at timestamp without time zone NOT NULL,
    created_by varchar NOT NULL,
    class_count integer DEFAULT 0 NOT NULL, -- class totals by kind, set when the inventory is imported
    interface_count integer DEFAULT 0 NOT NULL,
    enum_count integer DEFAULT 0 NOT NULL,
    annotation_type_count integer DEFAULT 0 NOT NULL,
    record_count integer DEFAULT 0 NOT NULL,
    deleted_at timestamp without time zone,
    deleted_by varchar,
    CONSTRAINT pk_library_version PRIMARY KEY (library_id, version),
    CONSTRAINT fk_library_version_catalog FOREIGN KEY (library_id) REFERENCES public.catalog (id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- Parsed build output, normalised to classes and their methods so the UI can filter and diff at that
-- granularity. data_hash is content-addressed, so a class unchanged between two versions shares one row.
CREATE TABLE IF NOT EXISTS public.library_class_data
(
    data_hash varchar NOT NULL,
    data bytea NOT NULL, -- full parsed class: kind, fields, annotations, japicmp details
    search_scope jsonb,
    CONSTRAINT pk_library_class_data PRIMARY KEY (data_hash)
);

CREATE TABLE IF NOT EXISTS public.library_class
(
    library_id varchar NOT NULL,
    version varchar NOT NULL,
    class_id varchar NOT NULL, -- stable across versions: the qualified name
    data_hash varchar NOT NULL,
    kind varchar NOT NULL, -- 'class' | 'interface' | 'enum' | 'annotation' | 'record'
    qualified_name varchar NOT NULL,
    package_name varchar,
    modifiers varchar [],
    deprecated boolean DEFAULT false NOT NULL,
    method_count integer DEFAULT 0 NOT NULL, -- constructors excluded; the counters are set at import
    constructor_count integer DEFAULT 0 NOT NULL,
    field_count integer DEFAULT 0 NOT NULL,
    CONSTRAINT pk_library_class PRIMARY KEY (library_id, version, class_id),
    CONSTRAINT fk_library_class_version FOREIGN KEY (library_id, version)
        REFERENCES public.library_version (library_id, version) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_library_class_data FOREIGN KEY (data_hash) REFERENCES public.library_class_data (data_hash)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS public.library_method_data
(
    data_hash varchar NOT NULL,
    data bytea NOT NULL, -- parameters, return type, annotations, japicmp details
    CONSTRAINT pk_library_method_data PRIMARY KEY (data_hash)
);

CREATE TABLE IF NOT EXISTS public.library_method
(
    library_id varchar NOT NULL,
    version varchar NOT NULL,
    class_id varchar NOT NULL,
    method_id varchar NOT NULL, -- stable id: erased signature, name plus parameter types
    data_hash varchar NOT NULL,
    name varchar NOT NULL,
    signature varchar NOT NULL, -- display signature
    modifiers varchar [],
    deprecated boolean DEFAULT false NOT NULL,
    CONSTRAINT pk_library_method PRIMARY KEY (library_id, version, class_id, method_id),
    CONSTRAINT fk_library_method_class FOREIGN KEY (library_id, version, class_id)
        REFERENCES public.library_class (library_id, version, class_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_library_method_data FOREIGN KEY (data_hash) REFERENCES public.library_method_data (data_hash)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- The comparison job record. The key carries previous_library_id as well as previous_version, so a
-- comparison can cross libraries (an upgrade-impact diff), not only compare against its own predecessor.
CREATE TABLE IF NOT EXISTS public.library_version_comparison
(
    library_id varchar NOT NULL,
    version varchar NOT NULL,
    previous_library_id varchar NOT NULL,
    previous_version varchar NOT NULL,
    comparison_id varchar NOT NULL,
    change_counts jsonb, -- counts per change_type and severity
    open_count bigint NOT NULL,
    last_active timestamp without time zone NOT NULL,
    no_content boolean NOT NULL,
    builder_version varchar,
    CONSTRAINT pk_library_version_comparison PRIMARY KEY
        (library_id, version, previous_library_id, previous_version),
    CONSTRAINT uq_library_version_comparison_id UNIQUE (comparison_id)
);

CREATE TABLE IF NOT EXISTS public.library_version_changes
(
    comparison_id varchar NOT NULL,
    change_id varchar NOT NULL,
    class_id varchar NOT NULL,
    kind varchar NOT NULL, -- 'class' | 'interface' | 'enum' | 'annotation'
    method_id varchar, -- null for a class-level change
    change_type varchar NOT NULL, -- 'added' | 'removed' | 'changed' | 'deprecated'
    severity varchar NOT NULL, -- 'breaking' | 'non-breaking' | 'annotation'
    description text,
    details jsonb, -- raw jdiff entry: old and new signature, japicmp codes
    CONSTRAINT pk_library_version_changes PRIMARY KEY (comparison_id, change_id),
    CONSTRAINT fk_library_version_changes_comparison FOREIGN KEY (comparison_id)
        REFERENCES public.library_version_comparison (comparison_id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_library_version_changes_class
    ON public.library_version_changes (comparison_id, class_id);

-- The Java build queue. 'none' is internal to the queue; java-task-consumer only ever posts the other three.
CREATE TABLE IF NOT EXISTS public.build
(
    build_id varchar NOT NULL,
    status varchar NOT NULL, -- 'none' | 'running' | 'complete' | 'error'
    details varchar,
    catalog_item_id varchar NOT NULL,
    version varchar NOT NULL,
    build_type varchar NOT NULL, -- 'import' | 'java-upgrade-impact' | 'publish-dashboard'
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    last_active timestamp without time zone DEFAULT now() NOT NULL,
    created_by varchar NOT NULL,
    restart_count integer DEFAULT 0 NOT NULL,
    started_at timestamp without time zone,
    builder_id varchar,
    priority integer DEFAULT 0 NOT NULL,
    metadata jsonb, -- the config.json metadata the worker receives
    CONSTRAINT pk_build PRIMARY KEY (build_id),
    CONSTRAINT fk_build_catalog FOREIGN KEY (catalog_item_id) REFERENCES public.catalog (id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- Supports the queue poll, which orders free builds by priority and age.
CREATE INDEX IF NOT EXISTS idx_build_status_priority_created
    ON public.build (status, priority DESC, created_at);

CREATE INDEX IF NOT EXISTS idx_build_catalog_item_version ON public.build (catalog_item_id, version);

CREATE UNIQUE INDEX IF NOT EXISTS uq_dashboard_publication ON public.build (catalog_item_id, version)
    WHERE build_type = 'publish-dashboard' AND status IN ('none', 'running');

CREATE TABLE IF NOT EXISTS public.build_result
(
    build_id varchar NOT NULL,
    data bytea NOT NULL, -- the result ZIP of an import build, or report.json of an upgrade-impact build
    CONSTRAINT pk_build_result PRIMARY KEY (build_id),
    CONSTRAINT fk_build_result_build FOREIGN KEY (build_id) REFERENCES public.build (build_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS public.catalog_item_favorite
(
    user_id varchar NOT NULL,
    catalog_item_id varchar NOT NULL,
    CONSTRAINT pk_catalog_item_favorite PRIMARY KEY (user_id, catalog_item_id),
    CONSTRAINT fk_catalog_item_favorite_catalog FOREIGN KEY (catalog_item_id) REFERENCES public.catalog (id)
        ON DELETE CASCADE
);

-- There is no local role table: the role catalogue is portal-backend's, so the two systems stay consistent
-- by construction. roles holds the role ids portal-backend defines.
CREATE TABLE IF NOT EXISTS public.catalog_item_member_role
(
    catalog_item_id varchar NOT NULL,
    user_id varchar NOT NULL,
    roles varchar [] DEFAULT '{}',
    created_at timestamp without time zone NOT NULL,
    created_by varchar NOT NULL,
    updated_at timestamp without time zone,
    updated_by varchar,
    CONSTRAINT pk_catalog_item_member_role PRIMARY KEY (catalog_item_id, user_id),
    CONSTRAINT fk_catalog_item_member_role_catalog FOREIGN KEY (catalog_item_id) REFERENCES public.catalog (id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- Search lives in narrow tables keyed by the searchable entity, the shape portal-backend uses for
-- operation search. The service rebuilds a row's search_vector whenever the source fields change.
CREATE TABLE IF NOT EXISTS public.catalog_item_search
(
    catalog_item_id varchar NOT NULL,
    search_vector tsvector NOT NULL,
    CONSTRAINT pk_catalog_item_search PRIMARY KEY (catalog_item_id),
    CONSTRAINT fk_catalog_item_search_catalog FOREIGN KEY (catalog_item_id) REFERENCES public.catalog (id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_catalog_item_search_vector ON public.catalog_item_search USING gin (search_vector);

CREATE TABLE IF NOT EXISTS public.library_class_search
(
    library_id varchar NOT NULL,
    version varchar NOT NULL,
    class_id varchar NOT NULL,
    search_vector tsvector NOT NULL,
    CONSTRAINT pk_library_class_search PRIMARY KEY (library_id, version, class_id),
    CONSTRAINT fk_library_class_search_class FOREIGN KEY (library_id, version, class_id)
        REFERENCES public.library_class (library_id, version, class_id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_library_class_search_vector
    ON public.library_class_search USING gin (search_vector);

CREATE TABLE IF NOT EXISTS public.library_method_search
(
    library_id varchar NOT NULL,
    version varchar NOT NULL,
    class_id varchar NOT NULL,
    method_id varchar NOT NULL,
    search_vector tsvector NOT NULL,
    CONSTRAINT pk_library_method_search PRIMARY KEY (library_id, version, class_id, method_id),
    CONSTRAINT fk_library_method_search_method FOREIGN KEY (library_id, version, class_id, method_id)
        REFERENCES public.library_method (library_id, version, class_id, method_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_library_method_search_vector
    ON public.library_method_search USING gin (search_vector);

-- Listing readable catalog items looks up direct roles by user_id. The primary key leads with catalog_item_id.
CREATE INDEX IF NOT EXISTS idx_catalog_item_member_role_user ON public.catalog_item_member_role (user_id);

CREATE TABLE IF NOT EXISTS public.activity
(
    id varchar NOT NULL,
    event_type varchar NOT NULL,
    params jsonb,
    catalog_item_id varchar NOT NULL,
    date timestamp without time zone NOT NULL,
    user_id varchar NOT NULL,
    user_name varchar,
    user_email varchar,
    user_avatar_url varchar,
    principal_type varchar NOT NULL, -- 'user' | 'apiKey'
    CONSTRAINT pk_activity PRIMARY KEY (id),
    CONSTRAINT fk_activity_catalog FOREIGN KEY (catalog_item_id) REFERENCES public.catalog (id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- The item feed reads one catalog item's newest page. The global feed sorts by date across items.
CREATE INDEX IF NOT EXISTS idx_activity_catalog_item_date ON public.activity (catalog_item_id, date, id);

CREATE INDEX IF NOT EXISTS idx_activity_date ON public.activity (date, id);

CREATE TABLE IF NOT EXISTS public.dashboard_version (
    dashboard_id varchar NOT NULL REFERENCES public.catalog(id),
    version varchar NOT NULL CHECK (version <> '' AND position('@' IN version) = 0),
    revision integer NOT NULL CHECK (revision > 0),
    previous_version varchar,
    status varchar NOT NULL CHECK (status IN ('draft', 'release')),
    labels varchar[],
    jdeps text,
    dependencies varchar[] NOT NULL,
    build_id varchar NOT NULL UNIQUE REFERENCES public.build(build_id),
    created_at timestamp NOT NULL DEFAULT now(),
    created_by varchar NOT NULL,
    deleted_at timestamp,
    deleted_by varchar,
    PRIMARY KEY (dashboard_id, version, revision)
);
CREATE INDEX IF NOT EXISTS idx_dashboard_predecessor ON public.dashboard_version (dashboard_id, previous_version)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.dashboard_reference (
    dashboard_id varchar NOT NULL,
    version varchar NOT NULL,
    revision integer NOT NULL,
    catalog_item_id varchar NOT NULL REFERENCES public.catalog(id),
    reference_version varchar NOT NULL,
    ordinal integer NOT NULL,
    PRIMARY KEY (dashboard_id, version, revision, catalog_item_id),
    FOREIGN KEY (dashboard_id, version, revision) REFERENCES public.dashboard_version ON DELETE CASCADE,
    CHECK (dashboard_id <> catalog_item_id)
);
CREATE INDEX IF NOT EXISTS idx_dashboard_reference_target ON public.dashboard_reference (catalog_item_id, reference_version);

CREATE TABLE IF NOT EXISTS public.dashboard_class_usage (
    dashboard_id varchar NOT NULL,
    version varchar NOT NULL,
    revision integer NOT NULL,
    class_id varchar NOT NULL,
    used_by varchar[] NOT NULL,
    PRIMARY KEY (dashboard_id, version, revision, class_id),
    FOREIGN KEY (dashboard_id, version, revision) REFERENCES public.dashboard_version ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.dashboard_version_comparison (
    dashboard_id varchar NOT NULL,
    version varchar NOT NULL,
    revision integer NOT NULL,
    comparison_id varchar UNIQUE NOT NULL,
    change_counts jsonb NOT NULL,
    PRIMARY KEY (dashboard_id, version, revision),
    FOREIGN KEY (dashboard_id, version, revision) REFERENCES public.dashboard_version ON DELETE CASCADE
);

-- A service pair can occur along several paths. Keep one breakdown row per pair and library, including zero changes.
CREATE TABLE IF NOT EXISTS public.dashboard_comparison_reference (
    comparison_id varchar NOT NULL REFERENCES public.dashboard_version_comparison(comparison_id) ON DELETE CASCADE,
    pair_id varchar NOT NULL,
    dashboard_id varchar NOT NULL REFERENCES public.catalog(id),
    dashboard_version varchar NOT NULL,
    previous_dashboard_version varchar NOT NULL,
    library_id varchar NOT NULL REFERENCES public.catalog(id),
    version varchar NOT NULL,
    previous_version varchar NOT NULL,
    paths jsonb NOT NULL,
    change_counts jsonb NOT NULL,
    PRIMARY KEY (comparison_id, pair_id, library_id)
);
CREATE INDEX IF NOT EXISTS idx_dashboard_pair ON public.dashboard_comparison_reference
    (dashboard_id, dashboard_version, previous_dashboard_version, library_id);

CREATE TABLE IF NOT EXISTS public.dashboard_version_changes (
    comparison_id varchar NOT NULL,
    pair_id varchar NOT NULL,
    library_id varchar NOT NULL,
    change_id varchar NOT NULL,
    class_id varchar NOT NULL,
    change jsonb NOT NULL,
    used_by varchar[] NOT NULL,
    PRIMARY KEY (comparison_id, pair_id, library_id, change_id),
    FOREIGN KEY (comparison_id, pair_id, library_id)
        REFERENCES public.dashboard_comparison_reference ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_dashboard_change_class ON public.dashboard_version_changes (comparison_id, class_id);
