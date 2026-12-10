-- Linux only. The CLI binds the audited, missing legacy defaults into this
-- temporary input table. Never update an existing value or any other tenant.
INSERT INTO settings(tenant_id,key,value)
SELECT 'default',d.key,d.value FROM temp.migration_implicit_defaults d
WHERE NOT EXISTS(
 SELECT 1 FROM settings s WHERE s.tenant_id='default' AND s.key=d.key
);
DROP TABLE temp.migration_implicit_defaults;
