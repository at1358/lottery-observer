import test from 'node:test';
import assert from 'node:assert/strict';
import {BUSINESS_PERMISSIONS, ROLE_TEMPLATES, effectivePermissions, hasPermission} from '../lib/tenancy/permissions.mjs';
import {FIXED_SETTINGS, SETTING_PREFIXES, registeredSetting, emptyTenantSetting} from '../lib/tenancy/settings-registry.mjs';
test('three legacy roles map only to business permissions', () => {
  assert.deepEqual(ROLE_TEMPLATES.map(t => t.role), ['admin', 'operator', 'viewer']);
  assert.equal(ROLE_TEMPLATES[0].permissions.length, BUSINESS_PERMISSIONS.length);
  assert.ok(ROLE_TEMPLATES.every(t => t.permissions.every(p => !/management|platform/.test(p))));
  assert.ok(hasPermission(ROLE_TEMPLATES[1].permissions, 'sources.run'));
  assert.equal(hasPermission(ROLE_TEMPLATES[1].permissions, 'wecom.edit'), false);
  assert.equal(hasPermission(ROLE_TEMPLATES[2].permissions, 'sources.delete'), false);
});
test('individual deny overrides templates and all actions require view', () => {
  const permissions = effectivePermissions(ROLE_TEMPLATES[0].permissions, {'sources.delete': 'deny', 'materials.view': 'deny'});
  assert.equal(hasPermission(permissions, 'sources.delete'), false);
  assert.equal(hasPermission(permissions, 'materials.run'), false);
  assert.ok(hasPermission(effectivePermissions(ROLE_TEMPLATES[2].permissions, {'sources.run': 'allow'}), 'sources.run'));
  assert.throws(() => effectivePermissions([], {'user-management.create': 'allow'}), e => e.status === 403);
  assert.throws(() => effectivePermissions(['platform-audit.view']), e => e.status === 403);
});
test('all 60 setting families including zodiac ranking plans and phase tick leases are tenant scoped and missing feeds are disabled', () => {
  assert.equal(FIXED_SETTINGS.length, 30); assert.equal(SETTING_PREFIXES.length, 30);
  for(const key of ['tenantTickLease','tenantTickState','rankingZodiacPlans'])assert.equal(registeredSetting(key),true);
  assert.ok(registeredSetting('combinationPlan:example')); assert.equal(registeredSetting('arbitrary'), false);
  for (const key of ['historySource', 'drawSource', 'drawSchedule', 'collectionSchedule', 'customMaterialSchedule', 'wecomPush','probabilityForecastSchedule']) assert.equal(emptyTenantSetting(key).enabled, false);
});
