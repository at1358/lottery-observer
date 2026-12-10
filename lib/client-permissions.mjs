import {ROLE_TEMPLATES,hasPermission} from './tenancy/permissions.mjs';
import {VIEW_MENU} from './tenancy/route-policy.mjs';
export const MENU_LABELS=Object.freeze({overview:'数据总览',materials:'采集资料',sources:'数据源管理',directory:'资料目录',draws:'开奖管理',reference:'号码对照',custom:'自建资料',combinations:'组合计算',quick:'快速计算',simulation:'模拟输赢',cost:'成本计算',wecom:'企业微信推送',alerts:'资料特别提醒',ranking:'统计排行',forecast:'概率估计',logs:'运行日志',settings:'系统设置',trash:'回收站'});
export const ACTION_LABELS=Object.freeze({view:'查看',create:'新增',edit:'编辑',delete:'删除',run:'执行',export:'导出',restore:'恢复',purge:'彻底删除'});
export function clientCan(user,point,at=Date.now()){
 if(point==='legacy:tick')return !user?.userKind&&user?.role==='admin';
 const permissions=user?.permissions||ROLE_TEMPLATES.find(t=>t.role===user?.role)?.permissions||[];
 if(!hasPermission(permissions,point))return false;
 if(user?.userKind==='platform_admin'&&!/\.(view|export)$/.test(point))return user.viewMode==='tenant_write'&&Date.parse(user.writeLeaseExpiresAt||'')>at;
 return true;
}
export function clientView(user,view){const menu=VIEW_MENU[view];if(menu==='self')return true;if(menu==='platform')return user?.userKind==='platform_admin';return !!menu&&clientCan(user,menu+'.view');}
export function initialWorkspaceView(user){if(user?.userKind==='platform_admin'&&!user.tenantId)return 'all-tenants';const view=Object.keys(VIEW_MENU).find(view=>VIEW_MENU[view]!=='self'&&VIEW_MENU[view]!=='platform'&&clientView(user,view))||'account';return view==='quick'?'quick-combinations':view;}
