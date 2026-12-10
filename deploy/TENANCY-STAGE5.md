# Linux 多租户阶段5：产品加密备份与导入（待审，未上线）

前置 CSV 补正已独立提交 `a7dfa08`（`fix/csv-formula-escaping`）；本阶段在 `feat/linux-tenancy-stage5` 开发。没有连接生产 SSH、部署、迁移生产、改生产计划或发送真实企业微信消息。阶段6未完成，生产就绪标记仍不开放。

## 数据格式和权限

- 入口：平台管理「加密备份与导入」，桌面和 `/m` 共用。租户用户不可见，直接访问页面404；五个备份接口均独立验证 HTTPS、有效会话、超级管理员身份和同源请求。业务管理员无法通过全业务权限、伪造租户或对象ID取得平台权限。备份不借用租户写入租约。
- 每次操作输入12–1024字符口令，经 POST 请求体传递；不进 URL、数据库、作业状态、审计或文件名。前端提交后清空口令，不用本地存储。服务端只在当前操作内存使用，派生密钥 Buffer 最终清零；JS字符串本身不承诺可物理擦除。备份口令丢失不能恢复。
- 沿用 `OBSENC01`：8字节标识、16字节盐、12字节IV、16字节GCM标签、AES-256-GCM密文；scrypt N=32768/r=8/p=1，头部作为AAD。文件加解密使用64KiB流，不把整个文件读成Buffer。认证完成前不发布明文文件；口令错误、篡改和截断均拒绝并清理私有临时文件。
- 本次产品载荷为 `period-observer-backup-v2` SQLite，schemaVersion=10、policyVersion=1；显式清单记录表、列、行数和逻辑主键排序后的逐表 SHA-256。单租户哈希排除物理tenant_id以支持新UUID；物理rowid不作为业务身份。不执行归档内SQL、触发器或视图。
- 创建载荷时，通过 SQLite 只读 ATTACH + 单一读事务获得一致性快照，再用显式列的 SQL 复制。原生产库仍由原服务运行。过滤后启用 secure_delete 并 VACUUM，避免已排除的缓存残留在空闲页。

## 备份归属清单

| 范围 | 包含 | 不包含 |
| --- | --- | --- |
| 全库 | tenants、role_templates、app_users、必要的platform_audit_logs、platform_state中的auditRetentionDays，以及下列10张业务表 | importing租户及其业务/用户；app_sessions、admin_write_leases、login_attempts；就绪标记、轮转游标等平台运行状态；环境主密钥 |
| 单租户 | 该租户 sources、predictions、draws、jobs、revisions、snapshots、collection_periods、folders、trash、settings | 其他租户的任何业务行；平台身份、账号、角色模板、平台审计 |

原文、首次采集时间、内容版本、首次完整证据、人工更正、墓碑、回收站、年度号码对照、业务配置、组合/自建/模拟/成本结果和历史保留。全库也是逐租户保留独立开奖结果与规则，没有全局开奖合并。

过滤的设置运行状态：scheduler、drawSync、historySync、drawSocket（上一次实时连接结果）、drawScheduleState、wecomPushState、wecomDrawRefresh、wecomTestLease、customMaterialScheduleState/Lease、probabilityForecastCurrent/Runtime/Lease、tenantTickLease/State及阶段后缀、combinationLease/Runtime、simulationLease/Runtime、sourceAlertRuntime。尚在sending/pending的外发占位不复制；已完成外发历史保留。匿名HTTP字节缓存和连接限频原本仅在内存，未进入归档。

## 单租户导入与原子性

1. 先在0700私有作业目录接收文件（0600），再完整认证解密；最大上传8GiB，检查空间并在上传中保留64MiB余量。最多2个处理作业、最多32个作业/上传记录；已结束临时作业30分钟后在后续请求中清理。
2. 不接受目标tenant_id、覆盖选项或现有租户ID。服务端生成新的随机UUID。校验在独立、由已审阅SQL迁移创建的规范库中进行，与现有业务库分开。
3. 拒绝未知表/列（包含隐藏生成列）、非规范列类型、视图/触发器/虚表、错误列顺序、重复主键、非规范字段类型、非法/重复键JSON、错误行数或摘要、外键错误、跨租户结构化引用、未知设置键和不一致方案ID。来源/开奖/WebSocket/Webhook配置重新走统一publicTarget校验，Webhook仍只允许官方域名；不发采集请求或群消息。DNS不能确认安全时拒绝，保留现有业务数据供人工判断。含悬空结构化对象引用的旧文件同样拒绝，不会自动补源、删除或修改历史配置。
4. 校验后禁用所有sources并清空next_run；collectionSchedule、drawSchedule、drawSource、historySource、customMaterialSchedule、probabilityForecastSchedule、wecomPush、sourceAlertRule均enabled=false；组合calculation/push、模拟schedule关闭。缺失且旧代码会隐式启动的计划补显式关闭值。Webhook保留在加密业务配置内，但不会启用。历史配置和原文不被改写。
5. 最后才对运行库开始 `BEGIN IMMEDIATE`，插入状态为importing的新租户及其10表数据，逐表再次比较安全规范化后的摘要，最后改active并一次提交。导入事务提交前对其他连接不可见，不会调度；失败或进程退出由事务回滚，不留下部分可用租户。各类列表/切换/状态修改也明确拒绝importing。结构化JSON中的原租户标识会改为新UUID，原文不做字符串替换。
6. `verifiedTables` 是暂停前与归档比对的哈希；`restoredTables` 是暂停/补关闭默认值/租户标识规范化后再次校验的哈希。sources.enabled/next_run和settings的上述变动是明确的安全转换，不虚称所有配置字节完全相等。暂停报告包含总数和最多256条样例，不把大表放进作业响应。

新租户没有账号，超级管理员核对后再创建用户，并按需要手动启用计划。导入的数量不会覆盖其他租户配额；新租户沿用空租户默认配额，可由超级管理员另行调整。

## 全库恢复及 v1 兼容

- 全库导入生成 `DATA_DIR/private/restored/<job-id>/observer.sqlite`，只允许创建新文件，原子发布且不覆盖已有文件。不会替换运行库、重启服务、切换代码目录或自动开放登录；页面只显示私有相对路径，不提供明文下载。恢复库所有会话/租约/限流表为空，不包含tenancyReleaseReadiness；上线仍须阶段6离线验证和就绪流程。
- 本阶段全库“导出→导入新库”已校验平台身份、权限、租户和审计，业务表按相同安全转换暂停。全库保留原租户ID；单租户只创建新ID。
- 兼容 `period-observer-backup-v1` JSON，按64KiB流读取、逐行解析和校验，不JSON.parse整个文件。单行上限64MiB，JSON深度128。旧账号字段仅校验后忽略，不导入平台账号；未知字段/表（含空未知表）拒绝。只能导入新租户，不支持v1覆盖现有租户或全库替换。
- 旧迁移工具的OBSENC01原库快照属于离线回滚格式，产品v2不会把缺少规范清单的任意SQLite文件当作可在线导入备份。

## 路由与负向测试

| 接口 | 用途 | 验证 |
| --- | --- | --- |
| POST /api/platform/backups/export | JSON范围及本次口令，202作业 | HTTPS/平台身份、未知租户、短口令、未知字段、URL参数与伪造头拒绝 |
| POST /api/platform/backups/upload | 原始文件流，201上传ID | 先授权再读body、大小/空间上限、上传ID归属 |
| POST /api/platform/backups/import | JSON上传ID/口令/新租户名称或full | 无现有租户目标，未知/嵌套字段拒绝，错误口令/损坏文件异步失败 |
| GET /api/platform/backups/status?job=UUID | 有限状态、表摘要和安全转换报告 | 平台身份+作业所有者，另一超级管理员也不能猜ID读取 |
| GET /api/platform/backups/download?job=UUID | 只下载完成的加密导出文件 | 平台身份+所有者，导入/恢复作业及明文拒绝 |

普通用户拒绝写审计；每次导出/导入有started、completed/failed，下载另记；完成审计遇临时SQLite写锁会重试，记录成功后才开放完成状态和加密文件下载，已通过9秒写锁的实际HTTP故障测试。只记录操作者ID、租户ID、任务ID和结果，不保存请求体、口令、Webhook或会话。原 `/api/backup` 在升级库继续拒绝明文导出。原14 GET/57 POST/25 operation无减少；新增平台接口累计18个，权限矩阵已更新。

Nginx示例及安装生成器增加备份专用location：8g、proxy_request_buffering off、proxy_buffering off、access_log off，转发可信HTTPS身份；其他路径保留2m。这样口令请求体不会进入Nginx请求临时文件。应用后台worker处理大文件，页面请求不等待整库加密或恢复；worker每阶段重验会话，并从安装产物加载自身依赖。

## 修改文件

| 用途 | 文件 |
| --- | --- |
| 格式/流式认证 | lib/tenancy/archive.mjs、backup-schema.mjs、backup-hash.mjs、backup-legacy.mjs |
| 校验、过滤、暂停、原子导入 | lib/tenancy/backup-validation.mjs、backup-policy.mjs、backup-store.mjs |
| 平台边界和后台作业 | lib/tenancy/backup-routes.mjs、backup-http.mjs、backup-worker.mjs、http-access.mjs、route-policy.mjs |
| importing不可见 | lib/tenancy/context.mjs、accounts.mjs、platform-store.mjs |
| 桌面/手机平台入口 | app/backup-console.tsx、platform-console.tsx、workspace.tsx、tenancy.css |
| 代理配置 | deploy/nginx.conf.example、install_support.py |
| 校验/演练 | tests/tenant-backup.test.mjs、tenant-backup.integration.mjs、scripts/benchmark-tenant-backup.mjs、check-tenant-boundaries.mjs、audit-module-state.mjs、generate-tenant-route-matrix.mjs、tests/deploy_install_test.py |
| 文档 | README.md、deploy/README.md、本文件、TENANCY-STAGE2-ROUTES.md、TENANCY-MODULE-STATE.md |

备份SQL集中在登记的数据层：全库扫描只用于平台授权后的私有归档/规范校验库；写运行库只允许新UUID租户的单事务插入。业务service没有新增裸SQL或裸网络请求。作业Map按操作者校验所有权，只存有限状态与路径，不缓存租户查询结果或口令。

## 验证命令与结果

```powershell
node scripts/build-linux.mjs
$tests = rg --files tests | Where-Object { $_ -match '\.test\.mjs$' }
node --test --test-concurrency=4 $tests
node --test --test-concurrency=1 tests/tenant-backup.integration.mjs tests/tenant-http.integration.mjs tests/tenant-tick.integration.mjs tests/tenant-fairness.integration.mjs
node scripts/test-linux-tenancy-stage2.mjs
node node_modules/typescript/bin/tsc --noEmit
node scripts/check-stage2-lint.mjs
node scripts/check-tenant-boundaries.mjs
node scripts/check-network-boundaries.mjs
node scripts/audit-module-state.mjs
node scripts/generate-tenant-route-matrix.mjs
node scripts/benchmark-tenant-backup.mjs
python tests/deploy_install_test.py
```

使用本机Windows + Node24.23.0的Linux目标构建，SQLite隔离库和回环端口；网络流程使用模拟源/模拟企业微信。CSV单元和实际HTTP覆盖 =HYPERLINK(...)、+1、-1、@x、TAB=1及CR前缀。

最终结果：391项单元（含15项备份专项）、147项真实HTTP（含14项备份/页面专项）、47次原有流程回归（43种流程、5组隔离库）全部通过。Linux目标构建、tsc、SQL/网络边界、222项模块状态审计和路由目录通过。累计118个改动/新增JS/TS文件无新增Lint错误，226个存量错误保留。安装器Python契约测试14项：13通过、1项因Windows环境跳过；包含备份代理流式/不落请求日志及保留其他路径小请求限制的检查。

迁移演练：本阶段没有新SQL迁移，不改0000–0010。测试继续从旧单库升级到0010，保留默认租户行数/哈希和隐式计划等价检查；本阶段另完成单租户→新租户、全库→独立新库和v1→新租户演练。失败用例断言所有现有租户业务哈希及租户数量不变。同时运行1GB压力演练或较重静态检查时，公平性用例曾触发其原有1秒压缩预算；未修改该用例，单独复测及停止其他重负载后的最终按文件串行147项完整验收均通过，各用例内部的租户并发仍保留。

## 大库占用与限制

最终1GB合成库：原库1,082,339,328字节，加密文件1,080,741,940字节；导出142.415秒，恢复168.824秒。导出峰值RSS175.95MiB，全过程峰值214.12MiB（恢复前后15表哈希验证通过）。基准使用真实落盘SQLite，而非仅估算：2048个512KiB快照、66k jobs、2.2k predictions、268 settings，逐表哈希比对15表。

SQLite连接缓存8MiB、mmap=0、临时存储落盘，哈希批次最多128行/512KiB，超大文本分64KiB读取。单条JSON仍需要解析，限制64MiB；极大单条JSON的内存须另计。最多2个后台作业，实际上线建议额外预留1GiB内存，并按真实数据库副本演练；Windows测值不是Linux实测承诺。导出按SQLite逻辑页数（含WAL中的新页）与主库文件较大者，预留至少2倍库大小+64MiB空闲空间；导入预留6倍文件大小+64MiB，另给持续运行库的WAL增长留余量。

最终提交新租户的大事务会与同一SQLite的其他写入竞争，建议大批量导入安排低峰；不删除或更改其他租户。解密临时文件位于私有目录，成功/失败最终清理，但不承诺介质级安全擦除。异常进程退出留下的临时作业目录在后续请求按过期时间清理。

## 后续阶段与上线前提

阶段5代码待用户审阅；阶段6最终升级/回滚、专用本机超级管理员确认并记审计的就绪标记离线命令、HTTPS整体验证尚未交付。任何API（包括导入）不能写就绪标记。本次不执行生产备份/导入、升级、部署、服务停止/重启或主密钥处理。

最终上线顺序仍为：先独立加密备份旧生产 → VACUUM INTO副本预检与恢复演练 → HTTPS与完整阶段验收 → 维护窗口离线迁移 → 隔离验证 → 专用离线就绪确认 → 7天观察。所有会话含Android须重新登录；回滚会丢失备份以后写入的数据。
