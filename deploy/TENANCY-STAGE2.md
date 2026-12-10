# Linux 多租户阶段2：后端权限接入

基线：已审阅 `0535786224d2a6e70f6328bc15e15c74989866bf`，分支 `feat/linux-tenancy-stage2`。本阶段未连接、部署或迁移生产；原D1迁移与Linux0009/0010均未修改。

后续审阅修正见[TENANCY-STAGE2-REVIEW.md](TENANCY-STAGE2-REVIEW.md)：租户修复Map、回收站原菜单权限、保存/启用的run权限、state字段白名单、全阶段就绪标记，以及合成库性能与缓存审计。下文357/119为首次交付历史结果。

升级库默认仍被拒绝访问。环境开关TENANCY_BACKEND_ENABLED=1与平台数据库的全部六阶段accepted标记必须同时存在；隔离夹具专门模拟此标记，生产没有标记且不能从接口开启。这不是上线指令，不能直接部署此分支。

## 实现及影响

API从服务端会话取得身份、租户和菜单×操作权限，所有对象/批量引用执行前检查归属。普通用户不能指定租户、身份或覆盖已存方案的workspace。全部业务权限不等于平台身份：租户业务管理员调用用户、模板、租户和审计接口403并记审计。密码、角色、权限、状态或所属租户变更撤销旧会话（含Android）；只改配额不踢会话。

超级管理员先以只读身份切换租户，核对密码后取得绑定会话、租户、上下文版本的15分钟写入租约，切换撤销旧租约。平台接口、跨租户业务访问及被拒绝操作均记录结构化审计，不写正文、密码、会话摘要或完整网址。

业务SQL继续经公共 `lib/db.ts` 进入适配器。受控SQL编译器把每个私有读表（含JOIN/子查询）改为绑定当前租户的派生表，写入强制填充租户，更新删除强制增加租户条件，冲突键包含租户。执行时重新检查上下文；禁止跨请求复用语句、读取上下文写库。只接受仓库内部固定SQL，未知表、显式schema、注释、额外语句及不支持的表组/写法拒绝，不接收用户SQL。平台身份与原生归属查询仅在登记仓储内。

数量配额在写事务内检查；来源、全站与批量采集间隔在受控接口检查。保留原文、首次时间、版本、计划及统计算法；原单租户继续运行，不对Workers引入D1多租户。

### 阶段2强制条件1–6

| 条件 | 实现与测试 |
| --- | --- |
| 1 设置归属 | overviewDisplay→overview；sourceNavigation→sources；sourceReference*→reference；purgedPeriod→materials；组合及结果/运行/租约按本租户已存workspace；显式伪造及省略workspace均测试。 |
| 2 通用设置7键 | 仅collectionSchedule、drawSchedule、customMaterialSchedule、rules、drawSource、historySource、overviewDisplay；内部运行/租约/去重键403；开启计划另需对应run。 |
| 3 HTTPS | 租户及超级管理员同一策略。实际socket提供TLS/对端事实，缺失时拒绝；仅明确配置的回环代理可声明规范域名HTTPS；伪造URL/转发头的负向测试通过。 |
| 4 WebSocket | HTTP(S) upgrade绑定已验证地址，保留TLS/SNI/证书校验；测试重绑定、逐跳复查、污染丢弃、IPv4优先、握手/报文限制。 |
| 5 外键 | 每个连接使用外键开启的统一工厂；实际运行时测试跨租户引用另一租户确有的来源，触发FOREIGN KEY错误且无写入。 |
| 6 全部服务边界 | 扫描所有*-service.ts及管理/生命周期/采集/推送/备份，禁止裸原生查询；仓储检查JOIN/子查询各侧；真实适配器使用重复ID、多侧JOIN和嵌套查询验证。 |

HTTPS接入使用规范外部域名 `TENANCY_PUBLIC_ORIGIN=https://实际域名`；仅本机反向代理时设置 `TENANCY_TRUST_PROXY=1`，应用仍绑定回环，Nginx覆盖客户端的Host、X-Forwarded-Host、X-Forwarded-Proto。构建入口采集真实socket信息，缺失事实时拒绝；不允许凭请求头自行开启HTTPS。此说明用于后续演练，不应现在更改生产配置。

### 外部网络与维护入口

Linux采集、开奖正文/JSON、企业微信及WebSocket全部使用统一传输器。每次连接/跳转重新校验URL及DNS，并绑定实际连接，禁用跨验证连接池复用，无系统DNS回退。保留已审阅策略：仅丢弃2001::/32污染候选，其他非公网候选仍导致整体拒绝；只有污染地址也拒绝。采集/开奖优先IPv4，Webhook仅允许qyapi.weixin.qq.com指定HTTPS机器人接口且不跟随跳转；接口不回显完整Webhook。

静态检查只豁免三个底层传输模块，禁止业务裸fetch、WebSocket、http(s).request。Workers通过独立旧适配器保留单租户网络行为。

`/api/service`、`/api/tick` 不向普通业务账号开放。可信机器令牌必须显式绑定单个有效tenantId，再执行对应业务权限策略，不能管理平台用户；无租户、跨租户对象及根/嵌套ID不一致拒绝。生产tick.mjs逐租户编排尚待阶段3，不能在此阶段启动多租户巡检。

PC、/m及资料/自建详情页已有服务端访问检查；快速计算请求补workspace参数。本阶段未重做前端权限矩阵或菜单布局。

## 路由覆盖

[路由 → 权限点 → 负向测试完整矩阵](TENANCY-STAGE2-ROUTES.md)逐项列出14 GET、57 POST、25 operation，以及12个新增平台接口。生成脚本与实际路由分支比对，不允许目录遗漏。公共认证测试错误口令/重复初始化/仅退出本人，维护operation测试全业务权限仍不能借用机器入口；另有可信机器调用者的租户边界测试。

## 改动文件

| 范围 | 文件 |
| --- | --- |
| 数据上下文/仓储 | lib/tenancy/context.mjs、request-context.mjs、scoped-sql.mjs、store.mjs；lib/runtime-node.mjs |
| 身份/HTTP | lib/tenancy/accounts.mjs、http-access.mjs、route-policy.mjs；lib/accounts.ts、tenant-access.ts；app/api/[...path]/route.ts |
| HTTPS事实 | lib/tenancy/socket-context.mjs、https-policy.mjs；scripts/build-linux.mjs（构建必须成功安装边界） |
| 网络出站 | lib/external-network.ts、legacy-network.ts、service.ts、wecom.ts、wecom-push.mjs；lib/tenancy/ssrf.mjs、safe-websocket.mjs |
| 页面路由 | app/page.tsx、materials/[sourceId]/page.tsx、self-materials/[materialId]/page.tsx、combination-panel.tsx |
| 静态与验收脚本 | scripts/check-tenant-boundaries.mjs、check-network-boundaries.mjs、check-stage2-lint.mjs、generate-tenant-route-matrix.mjs、test-linux-tenancy-stage2.mjs |
| 新增测试 | tests/tenant-http.integration.mjs、tenant-runtime.test.mjs、tenant-scoped-sql.test.mjs、tenant-setting-menu.test.mjs、tenant-websocket.test.mjs、network-boundaries.test.mjs |
| 既有测试/模拟适配 | tests/tenant-boundaries.test.mjs、tenant-network.test.mjs、service-authorization.test.mjs；tests/fixtures/wecom-transport.mjs、pinned-http-transport.mjs |
| 文档 | 本文、TENANCY-STAGE2-ROUTES.md、README.md、deploy/README.md |

## 命令及验收

实际运行环境：本机Windows，Node24.23.0构建Linux目标并在回环端口运行；另在Node22.23.5运行单元回归。不是生产或真实Linux主机验收。所有账号、密钥和数据库仅隔离夹具；所有外部请求/群消息使用模拟传输。

```powershell
node scripts/build-linux.mjs
$files = rg --files tests | Where-Object { $_ -match '\.test\.mjs$' }
node --test $files
node --test tests/tenant-http.integration.mjs
node scripts/test-linux-tenancy-stage2.mjs
node node_modules/typescript/bin/tsc --noEmit
node scripts/check-stage2-lint.mjs
node scripts/check-tenant-boundaries.mjs
node scripts/check-network-boundaries.mjs
node scripts/generate-tenant-route-matrix.mjs
git diff --check
```

- 单元：357项通过；包含原迁移/默认值固化/归档测试及新增上下文、SQL、外键、权限与网络测试。
- HTTP：119项通过，覆盖全部96个既有路由/operation、12个平台端点及复合场景；每次越权拒绝前后比较全部10张业务表及用户表哈希。列表/详情/混合批量/恢复/快照/CSV/引用ID/嵌套字段/workspace伪造403/404且业务不变，仅平台审计/认证安全状态可变化。
- 旧库流程：43个不同Linux本地工作流通过；原38个业务流程，加批量采集、采集恢复、概率预判、Android会话、GET只读，管理初始化各组重复。命令可按legacy/collector/probability/sessions/readonly分组执行。
- 类型检查、Linux目标构建、两个边界检查、路由目录检查通过；改动代码不新增Lint错误，存量错误按已审阅0535786逐文件逐规则比对，不宣称全仓零错误。
- source-workflow.mjs与draw-workflow.mjs是写死5173端口、依赖旧D1及真实外站的历史Worker流程，未运行，也未计入43个Linux流程。

测试日志保存在本地outputs/stage2-*；不将测试数据库或有效凭证加入Git。

## 演练及后续边界

隔离测试从旧结构迁移至现有0009/0010再访问，原迁移/默认值固化测试保真检查继续通过；本阶段没有新迁移，不执行生产演练。生产服务、数据、定时器均未触碰。

仍未完成：

- 阶段3：逐租户巡检、租约/每日去重/失败隔离、同URL限频及完整调度演练。
- 阶段4：完整菜单/按钮隐藏、权限矩阵、租户切换/持续身份提示、全部租户列表及带租户列CSV。当前已有后端拒绝和汇总计数接口，不代表这些界面已交付。
- 阶段5：全库/单租户加密产品导入导出。升级库GET /api/backup租户403、平台501，明确阻止旧明文导出；未升级单租户导出保留，离线迁移流式加密归档保留。
- 最终上线：真实HTTPS完成后，先加密备份→一致性副本演练→迁移→隔离验证；所有会话（含Android）重新登录，回滚丢失备份后数据，保留7天观察期。本文不授权执行生产步骤。
