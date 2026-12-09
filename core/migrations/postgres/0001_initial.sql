CREATE TABLE pages (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,
    layout JSONB NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
);

CREATE INDEX idx_pages_path ON pages(path);

CREATE TABLE plugins (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    version TEXT NOT NULL,
    wasm_path TEXT NOT NULL,
    metadata JSONB NOT NULL,
    schema JSONB NOT NULL,
    ui_config JSONB NOT NULL,
    created_at BIGINT NOT NULL
);

CREATE TABLE collections (
    name TEXT PRIMARY KEY,
    schema JSONB NOT NULL,
    created_at BIGINT NOT NULL
);

CREATE TABLE collection_items (
    id TEXT PRIMARY KEY,
    collection_name TEXT NOT NULL REFERENCES collections(name) ON DELETE CASCADE,
    data JSONB NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
);

CREATE INDEX idx_collection_items_name ON collection_items(collection_name);

CREATE TABLE plugin_tables (
    plugin_id TEXT NOT NULL REFERENCES plugins(id) ON DELETE CASCADE,
    table_name TEXT NOT NULL,
    schema JSONB NOT NULL,
    display_name TEXT,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (plugin_id, table_name)
);

CREATE INDEX idx_plugin_tables_plugin ON plugin_tables(plugin_id);

-- PostgreSQL stores plugin-defined rows as JSONB instead of creating arbitrary
-- physical tables. This keeps runtime schemas safe and queryable while retaining
-- the plugin_id/table_name ownership boundary.
CREATE TABLE plugin_records (
    plugin_id TEXT NOT NULL,
    table_name TEXT NOT NULL,
    id TEXT NOT NULL,
    data JSONB NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    PRIMARY KEY (plugin_id, table_name, id),
    FOREIGN KEY (plugin_id, table_name)
        REFERENCES plugin_tables(plugin_id, table_name) ON DELETE CASCADE
);

CREATE INDEX idx_plugin_records_table
    ON plugin_records(plugin_id, table_name, created_at DESC);
CREATE INDEX idx_plugin_records_data
    ON plugin_records USING GIN(data);

CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at BIGINT NOT NULL
);

CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'editor')),
    disabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
);

CREATE UNIQUE INDEX idx_users_email_ci ON users(lower(email));

CREATE TABLE sessions (
    token TEXT PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf_token TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    last_seen_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL
);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE user_invitations (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL
);

CREATE INDEX idx_user_invitations_expires_at ON user_invitations(expires_at);

CREATE TABLE login_attempts (
    email TEXT PRIMARY KEY,
    failed_count INTEGER NOT NULL,
    locked_until BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
);

CREATE TABLE password_recoveries (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL
);

CREATE INDEX idx_password_recoveries_expires_at
    ON password_recoveries(expires_at);

CREATE TABLE audit_log (
    id BIGSERIAL PRIMARY KEY,
    actor_id TEXT,
    actor_email TEXT,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    outcome TEXT NOT NULL CHECK (outcome IN ('success', 'failure')),
    ip_address TEXT,
    user_agent TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at BIGINT NOT NULL
);

CREATE INDEX idx_audit_log_created_at ON audit_log(created_at DESC);
CREATE INDEX idx_audit_log_actor_id ON audit_log(actor_id);
CREATE INDEX idx_audit_log_action ON audit_log(action);
