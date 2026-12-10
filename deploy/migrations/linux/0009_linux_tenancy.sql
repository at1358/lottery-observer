-- Linux/SQLite ONLY. Not part of the Workers/D1 migration chain.
-- Run only through deploy/migrate-linux-tenancy.mjs while application/tick are stopped.
-- Every original value and rowid is copied; orphan checks happen before this transaction.
CREATE TABLE tenants (
 id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('active','disabled','importing')),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, state_revision INTEGER NOT NULL DEFAULT 1,
 max_sources INTEGER NOT NULL DEFAULT 100 CHECK(max_sources>=0),
 max_combinations INTEGER NOT NULL DEFAULT 50 CHECK(max_combinations>=0),
 max_simulations INTEGER NOT NULL DEFAULT 50 CHECK(max_simulations>=0),
 min_collection_interval INTEGER NOT NULL DEFAULT 60 CHECK(min_collection_interval>=1)
);
INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES('default','默认租户','active',strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
CREATE TABLE role_templates(id TEXT PRIMARY KEY NOT NULL,name TEXT NOT NULL,permissions_json TEXT NOT NULL CHECK(json_valid(permissions_json)),revision INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
CREATE TABLE platform_state(key TEXT PRIMARY KEY NOT NULL,value TEXT NOT NULL CHECK(json_valid(value)));
CREATE TABLE platform_audit_logs(id TEXT PRIMARY KEY NOT NULL,actor_id TEXT,target_tenant_id TEXT,action TEXT NOT NULL,resource TEXT,result TEXT NOT NULL,metadata TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL);
CREATE INDEX audit_time ON platform_audit_logs(created_at);
CREATE INDEX audit_tenant_time ON platform_audit_logs(target_tenant_id,created_at);
CREATE TABLE admin_write_leases(token_hash TEXT PRIMARY KEY NOT NULL,session_hash TEXT NOT NULL,tenant_id TEXT NOT NULL,context_revision INTEGER NOT NULL,created_at TEXT NOT NULL,expires_at TEXT NOT NULL,revoked_at TEXT,FOREIGN KEY(tenant_id) REFERENCES tenants(id));
CREATE INDEX write_lease_session ON admin_write_leases(session_hash);
ALTER TABLE app_users ADD COLUMN user_kind TEXT NOT NULL DEFAULT 'tenant' CHECK(user_kind IN ('tenant','platform_admin'));
ALTER TABLE app_users ADD COLUMN tenant_id TEXT REFERENCES tenants(id);
ALTER TABLE app_users ADD COLUMN template_id TEXT REFERENCES role_templates(id);
ALTER TABLE app_users ADD COLUMN permission_overrides TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(permission_overrides));
ALTER TABLE app_users ADD COLUMN auth_revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE app_users ADD COLUMN deleted_at TEXT;
UPDATE app_users SET tenant_id='default',template_id='builtin:'||role;
CREATE INDEX users_tenant ON app_users(tenant_id);
CREATE TRIGGER users_identity_insert BEFORE INSERT ON app_users WHEN NOT ((NEW.user_kind='tenant' AND NEW.tenant_id IS NOT NULL AND NEW.template_id IS NOT NULL) OR (NEW.user_kind='platform_admin' AND NEW.tenant_id IS NULL AND NEW.template_id IS NULL)) BEGIN SELECT RAISE(ABORT,'invalid tenant identity'); END;
CREATE TRIGGER users_identity_update BEFORE UPDATE ON app_users WHEN NOT ((NEW.user_kind='tenant' AND NEW.tenant_id IS NOT NULL AND NEW.template_id IS NOT NULL) OR (NEW.user_kind='platform_admin' AND NEW.tenant_id IS NULL AND NEW.template_id IS NULL)) BEGIN SELECT RAISE(ABORT,'invalid tenant identity'); END;
DELETE FROM app_sessions;
DELETE FROM login_attempts;
ALTER TABLE app_sessions ADD COLUMN auth_revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE app_sessions ADD COLUMN active_tenant_id TEXT REFERENCES tenants(id);
ALTER TABLE app_sessions ADD COLUMN view_mode TEXT NOT NULL DEFAULT 'tenant_read' CHECK(view_mode IN ('tenant_read','all_read','tenant_write'));
ALTER TABLE app_sessions ADD COLUMN context_revision INTEGER NOT NULL DEFAULT 1;
CREATE INDEX sessions_user ON app_sessions(user_id);

CREATE TABLE "__tenant_sources" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "id" TEXT NOT NULL,
 "name" TEXT NOT NULL,
 "url" TEXT NOT NULL DEFAULT '',
 "kind" TEXT NOT NULL,
 "year" INTEGER NOT NULL,
 "selector" TEXT NOT NULL DEFAULT 'body',
 "enabled" INTEGER NOT NULL DEFAULT 0,
 "interval" INTEGER NOT NULL DEFAULT 60,
 "last_run" TEXT,
 "next_run" TEXT,
 "error" TEXT,
 "created_at" TEXT NOT NULL,
 "sample" TEXT NOT NULL DEFAULT '',
 "content_url" TEXT NOT NULL DEFAULT '',
 "schedule_mode" TEXT NOT NULL DEFAULT 'inherit',
 "daily_time" TEXT NOT NULL DEFAULT '16:30',
 "cutoff_time" TEXT NOT NULL DEFAULT '21:35',
 "tracking_from" TEXT,
 "folder_id" TEXT,
 "sort_order" INTEGER NOT NULL DEFAULT 0,
 "deleted_batch" TEXT,
 "locator_identity" TEXT,
 "auto_relocate" INTEGER NOT NULL DEFAULT 1,
 "entry_mode" TEXT NOT NULL DEFAULT 'direct',
 "entry_keyword" TEXT NOT NULL DEFAULT '',
 "entry_line" TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(tenant_id,"id"),
 FOREIGN KEY(tenant_id,"folder_id") REFERENCES "folders"(tenant_id,id) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO "__tenant_sources"(rowid,tenant_id,"id","name","url","kind","year","selector","enabled","interval","last_run","next_run","error","created_at","sample","content_url","schedule_mode","daily_time","cutoff_time","tracking_from","folder_id","sort_order","deleted_batch","locator_identity","auto_relocate","entry_mode","entry_keyword","entry_line") SELECT rowid,'default',"id","name","url","kind","year","selector","enabled","interval","last_run","next_run","error","created_at","sample","content_url","schedule_mode","daily_time","cutoff_time","tracking_from","folder_id","sort_order","deleted_batch","locator_identity","auto_relocate","entry_mode","entry_keyword","entry_line" FROM "sources";
DROP TABLE "sources";
ALTER TABLE "__tenant_sources" RENAME TO "sources";
CREATE INDEX "sources_tenant" ON "sources"(tenant_id);

CREATE TABLE "__tenant_predictions" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "id" TEXT NOT NULL,
 "source_id" TEXT NOT NULL,
 "year" INTEGER NOT NULL,
 "issue" TEXT NOT NULL,
 "kind" TEXT NOT NULL,
 "raw" TEXT NOT NULL,
 "parsed" TEXT NOT NULL,
 "first_seen" TEXT NOT NULL,
 "last_seen" TEXT NOT NULL,
 "historical" INTEGER NOT NULL DEFAULT 0,
 "changed" INTEGER NOT NULL DEFAULT 0,
 "deleted_batch" TEXT,
 "latest_raw" TEXT,
 "latest_parsed" TEXT,
 "latest_kind" TEXT,
 "latest_version" INTEGER NOT NULL DEFAULT 0,
 "retroactive" INTEGER NOT NULL DEFAULT 0,
 "first_verdict" TEXT,
 "first_complete_raw" TEXT,
 "first_complete_parsed" TEXT,
 "first_complete_kind" TEXT,
 "first_complete_seen_at" TEXT,
 PRIMARY KEY(tenant_id,"id"),
 FOREIGN KEY(tenant_id,"source_id") REFERENCES "sources"(tenant_id,id) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO "__tenant_predictions"(rowid,tenant_id,"id","source_id","year","issue","kind","raw","parsed","first_seen","last_seen","historical","changed","deleted_batch","latest_raw","latest_parsed","latest_kind","latest_version","retroactive","first_verdict","first_complete_raw","first_complete_parsed","first_complete_kind","first_complete_seen_at") SELECT rowid,'default',"id","source_id","year","issue","kind","raw","parsed","first_seen","last_seen","historical","changed","deleted_batch","latest_raw","latest_parsed","latest_kind","latest_version","retroactive","first_verdict","first_complete_raw","first_complete_parsed","first_complete_kind","first_complete_seen_at" FROM "predictions";
DROP TABLE "predictions";
ALTER TABLE "__tenant_predictions" RENAME TO "predictions";
CREATE INDEX "predictions_tenant" ON "predictions"(tenant_id);
CREATE UNIQUE INDEX "predictions_tenant_period" ON "predictions"(tenant_id,source_id,year,issue);

CREATE TABLE "__tenant_draws" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "id" TEXT NOT NULL,
 "year" INTEGER NOT NULL,
 "issue" TEXT NOT NULL,
 "number" INTEGER NOT NULL,
 "zodiac" TEXT,
 "element" TEXT,
 "drawn_at" TEXT,
 "provenance" TEXT NOT NULL,
 "updated_at" TEXT NOT NULL,
 "numbers" TEXT NOT NULL DEFAULT '[]',
 "zodiacs" TEXT NOT NULL DEFAULT '[]',
 "draw_date" TEXT,
 PRIMARY KEY(tenant_id,"id")
);
INSERT INTO "__tenant_draws"(rowid,tenant_id,"id","year","issue","number","zodiac","element","drawn_at","provenance","updated_at","numbers","zodiacs","draw_date") SELECT rowid,'default',"id","year","issue","number","zodiac","element","drawn_at","provenance","updated_at","numbers","zodiacs","draw_date" FROM "draws";
DROP TABLE "draws";
ALTER TABLE "__tenant_draws" RENAME TO "draws";
CREATE INDEX "draws_tenant" ON "draws"(tenant_id);
CREATE UNIQUE INDEX draws_tenant_period ON draws(tenant_id,year,issue);

CREATE TABLE "__tenant_jobs" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "id" TEXT NOT NULL,
 "source_id" TEXT,
 "name" TEXT NOT NULL,
 "status" TEXT NOT NULL,
 "message" TEXT NOT NULL,
 "count" INTEGER NOT NULL DEFAULT 0,
 "created_at" TEXT NOT NULL,
 PRIMARY KEY(tenant_id,"id"),
 FOREIGN KEY(tenant_id,"source_id") REFERENCES "sources"(tenant_id,id) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO "__tenant_jobs"(rowid,tenant_id,"id","source_id","name","status","message","count","created_at") SELECT rowid,'default',"id","source_id","name","status","message","count","created_at" FROM "jobs";
DROP TABLE "jobs";
ALTER TABLE "__tenant_jobs" RENAME TO "jobs";
CREATE INDEX "jobs_tenant" ON "jobs"(tenant_id);

CREATE TABLE "__tenant_revisions" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "id" TEXT NOT NULL,
 "prediction_id" TEXT NOT NULL,
 "raw" TEXT NOT NULL,
 "created_at" TEXT NOT NULL,
 "change_type" TEXT NOT NULL DEFAULT 'legacy',
 "metadata" TEXT,
 "version" INTEGER,
 PRIMARY KEY(tenant_id,"id"),
 FOREIGN KEY(tenant_id,"prediction_id") REFERENCES "predictions"(tenant_id,id) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO "__tenant_revisions"(rowid,tenant_id,"id","prediction_id","raw","created_at","change_type","metadata","version") SELECT rowid,'default',"id","prediction_id","raw","created_at","change_type","metadata","version" FROM "revisions";
DROP TABLE "revisions";
ALTER TABLE "__tenant_revisions" RENAME TO "revisions";
CREATE INDEX "revisions_tenant" ON "revisions"(tenant_id);
CREATE UNIQUE INDEX revisions_tenant_version ON revisions(tenant_id,prediction_id,version) WHERE version IS NOT NULL;

CREATE TABLE "__tenant_snapshots" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "id" TEXT NOT NULL,
 "source_id" TEXT NOT NULL,
 "html" TEXT NOT NULL,
 "created_at" TEXT NOT NULL,
 PRIMARY KEY(tenant_id,"id"),
 FOREIGN KEY(tenant_id,"source_id") REFERENCES "sources"(tenant_id,id) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO "__tenant_snapshots"(rowid,tenant_id,"id","source_id","html","created_at") SELECT rowid,'default',"id","source_id","html","created_at" FROM "snapshots";
DROP TABLE "snapshots";
ALTER TABLE "__tenant_snapshots" RENAME TO "snapshots";
CREATE INDEX "snapshots_tenant" ON "snapshots"(tenant_id);

CREATE TABLE "__tenant_collection_periods" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "id" TEXT NOT NULL,
 "source_id" TEXT NOT NULL,
 "year" INTEGER NOT NULL,
 "issue" TEXT NOT NULL,
 "deadline_at" TEXT NOT NULL,
 "status" TEXT NOT NULL,
 "reason" TEXT NOT NULL,
 "finalized_at" TEXT NOT NULL,
 "deleted_batch" TEXT,
 PRIMARY KEY(tenant_id,"id"),
 FOREIGN KEY(tenant_id,"source_id") REFERENCES "sources"(tenant_id,id) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO "__tenant_collection_periods"(rowid,tenant_id,"id","source_id","year","issue","deadline_at","status","reason","finalized_at","deleted_batch") SELECT rowid,'default',"id","source_id","year","issue","deadline_at","status","reason","finalized_at","deleted_batch" FROM "collection_periods";
DROP TABLE "collection_periods";
ALTER TABLE "__tenant_collection_periods" RENAME TO "collection_periods";
CREATE INDEX "collection_periods_tenant" ON "collection_periods"(tenant_id);
CREATE UNIQUE INDEX "collection_periods_tenant_period" ON "collection_periods"(tenant_id,source_id,year,issue);

CREATE TABLE "__tenant_folders" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "id" TEXT NOT NULL,
 "name" TEXT NOT NULL,
 "parent_id" TEXT,
 "sort_order" INTEGER NOT NULL DEFAULT 0,
 "deleted_batch" TEXT,
 "created_at" TEXT NOT NULL,
 PRIMARY KEY(tenant_id,"id"),
 FOREIGN KEY(tenant_id,"parent_id") REFERENCES "folders"(tenant_id,id) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO "__tenant_folders"(rowid,tenant_id,"id","name","parent_id","sort_order","deleted_batch","created_at") SELECT rowid,'default',"id","name","parent_id","sort_order","deleted_batch","created_at" FROM "folders";
DROP TABLE "folders";
ALTER TABLE "__tenant_folders" RENAME TO "folders";
CREATE INDEX "folders_tenant" ON "folders"(tenant_id);

CREATE TABLE "__tenant_trash" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "id" TEXT NOT NULL,
 "type" TEXT NOT NULL,
 "name" TEXT NOT NULL,
 "count" INTEGER NOT NULL,
 "payload" TEXT NOT NULL,
 "created_at" TEXT NOT NULL,
 "restored_at" TEXT,
 PRIMARY KEY(tenant_id,"id")
);
INSERT INTO "__tenant_trash"(rowid,tenant_id,"id","type","name","count","payload","created_at","restored_at") SELECT rowid,'default',"id","type","name","count","payload","created_at","restored_at" FROM "trash";
DROP TABLE "trash";
ALTER TABLE "__tenant_trash" RENAME TO "trash";
CREATE INDEX "trash_tenant" ON "trash"(tenant_id);

CREATE TABLE "__tenant_settings" (
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 "key" TEXT NOT NULL,
 "value" TEXT NOT NULL,
 PRIMARY KEY(tenant_id,"key"),
 CHECK(json_valid(value))
);
INSERT INTO "__tenant_settings"(rowid,tenant_id,"key","value") SELECT rowid,'default',"key","value" FROM "settings";
DROP TABLE "settings";
ALTER TABLE "__tenant_settings" RENAME TO "settings";
CREATE INDEX "settings_tenant" ON "settings"(tenant_id);
