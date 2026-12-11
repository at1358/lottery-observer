import {readFileSync,writeFileSync} from 'node:fs';
import {GET_POLICY,POST_POLICY,OPERATION_POLICY,PLATFORM_POLICY,SETTINGS_POLICY} from '../lib/tenancy/route-policy.mjs';
const source=readFileSync(new URL('../app/api/[...path]/route.ts',import.meta.url),'utf8');
const get=source.slice(source.indexOf("if(request.method==='GET'){"),source.indexOf('const origin='));
const sorted=values=>[...new Set(values)].sort();
const same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
if(!same([...get.matchAll(/path==='([^']+)'/g)].map(r=>r[1]),Object.keys(GET_POLICY))||!same([...source.matchAll(/case '([^']+)'/g)].map(r=>r[1]),Object.keys(POST_POLICY))||!same([...source.matchAll(/body\.operation==='([^']+)'/g)].map(r=>r[1]),Object.keys(OPERATION_POLICY)))throw Error('Route policy is not exhaustive');
const dynamic={
 '@state':'请求菜单的 view；CSV 为 export；隐藏菜单拒绝',
 '@setting':'严格按 7 键分派；启用计划再核验对应 run',
 '@combination.view':'已存 workspace → combinations.view / quick.view',
 '@combination.save':'已存 workspace → combinations/quick.create 或 edit；推送配置另需 wecom.edit',
 '@combination.run':'已存 workspace → combinations.run / quick.run',
 '@combination.edit':'已存 workspace → combinations.edit / quick.edit；推送配置另需 wecom.edit',
 '@combination.delete':'已存 workspace → combinations.delete / quick.delete',
 '@reference.save':'reference.create / edit（按租户内已存年份）',
 '@source.save':'sources.create / edit；启用/即时采集另需 sources.run',
 '@folder.save':'directory.create / edit', '@alert.save':'alerts.create / edit；启用另需 alerts.run',
 '@custom.save':'custom.create / edit + custom.run','@simulation.save':'simulation.create / edit + simulation.run',
 'trash.restore':'trash.restore + 原对象菜单.edit（快速计算按已存workspace）',
 'trash.purge':'trash.purge + 全部选中对象原菜单.delete',
 'wecom.edit':'wecom.edit；启用另需 wecom.run','simulation.edit':'simulation.edit + simulation.run（保存选择立即重算）',
 '@cost.void':'作废 cost.delete；恢复 cost.restore','@cost.save':'cost.create / edit','@cost.entry':'cost.create / edit','@draw.save':'draws.create / edit',
 platform:'仅超级管理员身份；租户账号拒绝并审计',public:'公共认证；不得指定/提升租户身份',self:'仅本人当前密码；他人重置走平台接口',service:'受保护服务入口；tick仅机器令牌可scope=all-tenants并逐租户租约，service见逐operation',
};
const point=value=>dynamic[value]||value;
const lines=['# 阶段2路由、权限点与负向测试矩阵','',
 `由 \`node scripts/generate-tenant-route-matrix.mjs\` 从固定策略及实际路由校验生成。当前 ${Object.keys(GET_POLICY).length} GET、${Object.keys(POST_POLICY).length} POST、${Object.keys(OPERATION_POLICY).length} operation 逐项列出（包括新增杀肖组合统计接口）；新增平台接口另列。`,
 '','所有业务行还要求服务端会话/受信机器令牌绑定的有效租户。全部对象和批量引用在业务执行前核验归属；负向测试同时校验10张业务表和用户表哈希不变。',
 '','每个测试 ID 对应 `tests/tenant-http.integration.mjs` 中动态注册并实际执行的同名子测试。公共认证行测试错误口令、重复初始化或仅退出本人会话；服务 operation 行测试拥有全部业务权限的租户账号仍不能借维护入口执行。额外跨租户、机器任务和workspace测试覆盖可调用者的对象边界。',''];
for(const [title,method,policies,prefix] of [[`${Object.keys(GET_POLICY).length} GET`,'GET',GET_POLICY,'HTTP-GET-'],[`${Object.keys(POST_POLICY).length} POST`,'POST',POST_POLICY,'HTTP-POST-'],[`${Object.keys(OPERATION_POLICY).length} service operation`,'POST /api/service',OPERATION_POLICY,'HTTP-OP-']]){
 lines.push('## '+title,'','| 路由 / operation | 权限点 / 身份 | 对应负向测试 |','| --- | --- | --- |');
 for(const [name,policy] of Object.entries(policies))lines.push('| `'+(prefix==='HTTP-OP-'?name:method+' /api/'+name)+'` | '+(prefix==='HTTP-OP-'?'明确单租户机器上下文或超级管理员，且 ':'')+point(policy)+' | `'+prefix+name+'` |');
 lines.push('');
}
lines.push('## 新增平台接口','','| 路由 | 权限 | 负向测试 |','| --- | --- | --- |');
for(const name of Object.keys(PLATFORM_POLICY))lines.push('| `'+name.replace(' platform/',' /api/platform/')+'` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-'+name+'` |');
lines.push('','## 通用设置键','','| key | 权限 |','| --- | --- |');for(const [key,value] of Object.entries(SETTINGS_POLICY))lines.push('| `'+key+'` | `'+value+'` |');
lines.push('','## 组合负向与正向验证','',
 '- `HTTP-FORGERY`：查询、请求头、嵌套字段、身份、workspace伪造。',
 '- `HTTP-ISOLATION`：列表、详情、混合批量、恢复、快照、CSV、引用ID与内部设置键；每次拒绝前后校验数据哈希。',
 '- `HTTP-AUTHORITY`、逐项 `HTTP-PLATFORM-*`：全部业务权限不等于平台身份，禁止修改用户/模板/租户/审计。',
 '- `HTTP-SERVICE`：可信机器令牌仍须显式租户；跨租户ID及未指定租户拒绝。',
 '- `HTTP-WORKSPACE`：仅快速计算权限不能借workspace参数读/跑普通组合，也不能省略workspace转换方案归属。',
 '- `HTTP-REVIEW`：恢复/彻底删除须原菜单权限；启用外发和保存重算须run；拒绝前后业务哈希不变。',
 '- `HTTP-STATE-FIELDS`：三种模板及逐菜单deny的精确字段集合；未知新字段拒绝输出。',
 '- `tests/tenant-tick.integration.mjs`：全租户巡检只接受机器令牌；分别采集/开奖/复核/n−k/组合/模拟/微信，失败隔离及更正数据哈希。',
 '- `HTTP-MENU`：PC、/m、资料及自建详情页直接访问越权时404。',
 '- `HTTP-HTTPS`：租户与超级管理员均拒绝明文及不匹配转发头。',
 '- `HTTP-PERMISSIONS`：按用户 deny 生效；变更权限撤销含Android在内的旧会话；配额变更不踢会话。',
 '- `tests/tenant-backup.integration.mjs`：五个备份接口的HTTPS/平台身份、跨操作者任务ID、流式上传、错密钥/篡改、只导入新租户、全库只恢复独立文件及桌面/m页面访问。',
 '- 正向验证：本租户原文采集、开奖复核、目录递归/回收、组合、成本和CSV；超级管理员只读、密码确认写入与审计。',
 '','## 阶段边界','',
 '`GET /api/backup` 在升级库上只允许超级管理员进入，随后返回501，拒绝旧明文导出；加密产品备份已在阶段5接入五个独立平台接口，详见TENANCY-STAGE5.md。未升级的旧单租户运行时保持原接口。阶段4界面已审阅，阶段5待审，阶段6最终升级验收尚未完成，生产就绪标记仍不得开启。','');
writeFileSync(new URL('../deploy/TENANCY-STAGE2-ROUTES.md',import.meta.url),lines.join('\n'));
console.log(`PASS route inventory: ${Object.keys(GET_POLICY).length} GET, ${Object.keys(POST_POLICY).length} POST, ${Object.keys(OPERATION_POLICY).length} operations, ${Object.keys(PLATFORM_POLICY).length} additional platform endpoints`);
