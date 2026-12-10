// Linux business permissions. Platform management is an identity boundary,
// never a permission that can be granted to a tenant account.
export const BUSINESS_ACTIONS = Object.freeze({
  overview: ['view', 'edit', 'export'],
  materials: ['view', 'edit', 'delete', 'run', 'export'],
  sources: ['view', 'create', 'edit', 'delete', 'run', 'export'],
  directory: ['view', 'create', 'edit', 'delete'],
  draws: ['view', 'create', 'edit', 'run', 'export'],
  reference: ['view', 'create', 'edit', 'run', 'export'],
  custom: ['view', 'create', 'edit', 'run', 'export'],
  combinations: ['view', 'create', 'edit', 'delete', 'run', 'export'],
  quick: ['view', 'create', 'edit', 'delete', 'run', 'export'],
  simulation: ['view', 'create', 'edit', 'delete', 'run', 'export'],
  cost: ['view', 'create', 'edit', 'delete', 'run', 'export', 'restore'],
  wecom: ['view', 'edit', 'run'],
  alerts: ['view', 'create', 'edit', 'delete', 'run', 'restore'],
  ranking: ['view', 'edit', 'export'],
  forecast: ['view', 'run'],
  logs: ['view', 'export'],
  settings: ['view', 'edit'],
  trash: ['view', 'restore', 'purge'],
});
for (const actions of Object.values(BUSINESS_ACTIONS)) Object.freeze(actions);
export const BUSINESS_PERMISSIONS = Object.freeze(Object.entries(BUSINESS_ACTIONS)
  .flatMap(([menu, actions]) => actions.map(action => `${menu}.${action}`)));
const known = new Set(BUSINESS_PERMISSIONS);
const restrictedOperatorMenus = new Set(['reference', 'wecom', 'alerts', 'settings']);
export const ROLE_TEMPLATES = Object.freeze([
  Object.freeze({id: 'builtin:admin', role: 'admin', name: '管理员', permissions: BUSINESS_PERMISSIONS}),
  Object.freeze({id: 'builtin:operator', role: 'operator', name: '操作员', permissions: Object.freeze(BUSINESS_PERMISSIONS.filter(point => {
    const [menu, action] = point.split('.');
    return restrictedOperatorMenus.has(menu) ? ['view', 'export'].includes(action) : point !== 'trash.purge';
  }))}),
  Object.freeze({id: 'builtin:viewer', role: 'viewer', name: '只读', permissions: Object.freeze(BUSINESS_PERMISSIONS.filter(point => /\.(view|export)$/.test(point)))}),
]);

export function permissionError(message = '没有操作权限') {
  return Object.assign(new Error(message), {status: 403, code: 'PERMISSION_DENIED'});
}

export function effectivePermissions(template, overrides = {}) {
  if (!Array.isArray(template) || template.some(point => !known.has(point))) throw permissionError('角色模板包含非法权限');
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw permissionError('用户权限覆盖无效');
  const result = new Set(template);
  for (const [point, action] of Object.entries(overrides)) {
    if (!known.has(point) || !['allow', 'deny', 'inherit'].includes(action)) throw permissionError('租户账号不能获得平台权限或未知权限');
    if (action === 'allow') result.add(point);
    if (action === 'deny') result.delete(point);
  }
  return Object.freeze([...result].filter(point => result.has(`${point.split('.')[0]}.view`)).sort());
}

export function hasPermission(permissions, point) {
  return known.has(point) && permissions.includes(point) && permissions.includes(`${point.split('.')[0]}.view`);
}
