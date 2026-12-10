export const PRIVATE_TABLES = Object.freeze([
  'sources', 'predictions', 'draws', 'jobs', 'revisions', 'snapshots',
  'collection_periods', 'folders', 'trash', 'settings',
]);
export const PLATFORM_TABLES = Object.freeze([
  'tenants', 'role_templates', 'platform_state', 'platform_audit_logs', 'admin_write_leases',
  'app_users', 'app_sessions', 'login_attempts',
]);
export const DEFAULT_TENANT_ID = 'default';
export const TENANCY_SCHEMA_VERSION = 10;
