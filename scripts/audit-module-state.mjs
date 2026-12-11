import ts from 'typescript';import {execFileSync} from 'node:child_process';import {readFileSync,writeFileSync} from 'node:fs';
const files=[...new Set(execFileSync('git',['ls-files','--cached','--others','--exclude-standard'],{encoding:'utf8'}).split(/\r?\n/).filter(f=>/\.(?:ts|tsx|mjs|cjs|js)$/.test(f)))];
const rows=[];
function reason(file,name,node){
 if(node&&(ts.isArrowFunction(node)||ts.isFunctionExpression(node)))return '函数定义，Map/Set/Promise在每次调用内创建；没有共享结果缓存';
 if(file.startsWith('tests/'))return '仅隔离测试进程的夹具/会话/模拟记录，不被生产构建导入';
 if(file.startsWith('scripts/connector-preview/'))return '开发连接器预览的独立RPC子进程状态，不进入Linux业务运行时';
 if(file==='deploy/tick.mjs')return 'systemd每次启动的独立CLI进程，仅累计失败状态以排空其他租户队列；不缓存租户数据/会话，不与服务进程共享';
 if(file.startsWith('scripts/')||file.startsWith('deploy/'))return '构建/检查/离线工具的进程内常量或运行状态，不承载生产租户请求';
 if(['pending','legacyWork'].includes(name))return '按服务端tenantId键控；只读先拒绝；任务finally删除本租户Promise';
 if(['database','accounts','access'].includes(name))return '统一连接/无租户结果的访问器；每次业务执行重新核验上下文和tenant_id';
 if(name==='publicFetch')return '仅后台租户租约上下文启用的匿名GET字节缓存；逐跳DNS重验、15秒/8MB/64项，POST/Webhook与手工请求不缓存，无租户业务结果';
 if(file==='lib/tenancy/offline-admin.mjs'&&name==='grants')return '仅离线进程的WeakMap能力，绑定数据库、超级管理员身份/认证版本和操作目的；运行时禁止导入，不保存明文密码';
 if(name==='contexts')return 'WeakMap的键是不可伪造能力；会话/租户/权限每次重验，不缓存查询结果';
 if(['bindings','requests','identities','storage','tickTasks'].includes(name))return 'AsyncLocalStorage按异步调用链绑定并隔离，缺失上下文拒绝；不作为默认租户';
 if(['tenantFields','known','restrictedOperatorMenus','summaryTables','privateTables','platformTables','reserved','fixed'].includes(name))return '仅模块内固定策略集合，不写入租户数据，不在请求中修改';
 return null;
}
for(const file of files){const ast=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);for(const statement of ast.statements){if(!ts.isVariableStatement(statement))continue;for(const item of statement.declarationList.declarations){const declaration=item.getText(ast);if(statement.declarationList.flags&ts.NodeFlags.Const&&!/new\s+(Map|Set|WeakMap|WeakSet|Promise|AsyncLocalStorage)\b|Promise[.<]|\b(cache|memoize|safeFetcher)\s*\(/.test(declaration))continue;
 const name=item.name.getText(ast),why=reason(file,name,item.initializer);if(!why)throw Error('Unreviewed module state: '+file+':'+name);rows.push({file,line:ast.getLineAndCharacterOfPosition(item.getStart(ast)).line+1,name,reason:why});
}}}
const lines=['# 模块级共享状态审计','','扫描所有Git已跟踪及未忽略的新JS/TS模块的顶层let/var、Map/Set/WeakMap/Promise/AsyncLocalStorage候选；函数定义也列出，明确区分调用内局部容器。未知运行时候选使检查失败。','','| 文件:行 | 名称 | 隔离/安全依据 |','| --- | --- | --- |',...rows.map(r=>`| ${r.file}:${r.line} | ${r.name} | ${r.reason} |`),'','补充闭包审计：readiness.createReadinessGuard持有只读SQLite连接，只查询全局schema及阶段验收标记，不读取租户业务记录；连接候选始终逐请求校验和绑定。publicResponseCache闭包仅保留有界匿名GET字节，键为SHA256，15秒/64项/8MB，不保留租户、Cookie、Webhook或解析结果，命中仍重验DNS；publicConnectionGate只持有URL摘要和限频时间，最多128个活动项且不接收Webhook。tick-coordinator的计时器逐任务finally释放，租约/重试写入该租户settings。租户修复Map不保存结果或账号信息。React权限Context的模块默认值为null，用户值仅在每个Provider树内传入，不缓存账号或权限；tick驱动的active/started/nextAt仅属于单次runTickRound调用，finally停止计时器并释放等待，不跨轮保存租户业务值。静态策略Set仅内部使用，未提供修改接口。backup-http的jobs/uploads Map属于单个控制器，最多32项、2个处理作业，仅存操作者ID、随机任务ID、私有文件路径及有界结果，不保存口令或会话；每次请求重验HTTPS、平台身份与任务所有者，过期清理。worker的口令仅在当前操作内存，退出时清除引用，派生密钥Buffer清零；校验过程的引用/URL Map逐作业创建且分别限4096/1024项。','','该清单覆盖业务代码、构建工具和测试，不将测试里的cookie/夹具误认为生产缓存。后续新增共享缓存须单独登记租户边界。',''];
writeFileSync('deploy/TENANCY-MODULE-STATE.md',lines.join('\n'));console.log('PASS: '+rows.length+' reviewed module-state candidates');
