# Linux多租户：阶段1交付与升级边界

阶段1审阅后的修正以[TENANCY-PREFLIGHT.md](TENANCY-PREFLIGHT.md)为准：账号提升参数化、分批哈希、流式备份、只读预检及配额/汇总/间隔修正。本文原验收数量保留为阶段1历史记录。

日期：2026-12-10。开发基线：`4a166423bc503a772d29ee9df78c6583d1907054`，开发分支：`feat/linux-tenancy-stage1`。本文件是阶段1说明，不代表生产已开启多租户。

## 已完成的范围

1. `authorizeService`：Workers/Sites缺少平台身份时返回401，已有身份仍须管理员身份；Linux服务令牌及管理员校验保持原行为。这项安全修复独立提交为`73acc07`。
2. Linux专用0009：全部10张业务表加`tenant_id`，包括开奖、目录、回收站及settings；私有实体使用`(tenant_id,id)`，settings使用`(tenant_id,key)`。年度/期号、版本唯一索引包含租户；跨表关联使用租户复合外键。原始D1 schema和0000–0008迁移不变。
3. 现有数据归`default`，只提升现有启用管理员`admin`为平台身份，其他账号归默认租户并映射管理员/操作员/只读模板。密码摘要保留；全部会话清空。不存在指定账号时中止，不创建默认凭证。
4. 租户仓储：从已验证会话取得上下文，拒绝伪造上下文、普通账号指定租户、停用租户及过期会话；查询与写入绑定租户。批量操作先检查全部记录，失败整批回滚。目录及业务ID可以跨租户重复。底层物理删除额外要求回收站彻底删除权限；普通业务删除仍须接入原软删除/墓碑流程。
5. 超级管理员选择租户默认为只读；再次校验当前密码后，获得绑定会话、租户与上下文版本的15分钟写租约。切换租户、停用、租约过期均使写授权失效。平台管理身份不能通过业务权限授予。
6. 来源/组合/模拟配额及采集间隔下限在写事务中检查，含恢复计划的额度检查；双连接并发新增不能超额。默认租户配额按现存量兜底，不改已有计划。新租户为空，没有来源、开奖或映射；缺失计划和来源的仓储默认值均为关闭。
7. 平台审计表、结构化审计与180天默认保留配置；提供受平台身份保护的配置和清理方法。审计不记录口令、会话令牌、原始请求体或Webhook地址。
8. HTTPS与SSRF基础模块：只接受明确配置的HTTPS入口或明确受信任的本机代理；外部URL检查协议、凭证、域名及全部DNS结果，并将公网地址绑定到实际连接。每次跳转重新验证，TLS证书校验保持开启。Webhook只允许HTTPS的`qyapi.weixin.qq.com/cgi-bin/webhook/send`且不跟随跳转。响应大小、解析及连接时间均有限制。
9. GET移除业务维护写入：state/history不再自动补历史或判定截止；模拟和成本页必要时只在内存核算。tick执行历史补全、截止判定、旧模拟结果修复与成本持久化；暂停的定时计划不被自动开启。
10. 升级工具创建一致性SQLite快照，再用scrypt及AES-256-GCM生成认证加密归档；口令仅交互输入，不接受命令行/环境变量/口令文件，不保存。临时快照正常退出时清理。迁移保留每个业务字段和rowid，并逐表核对；未知settings键、孤立关联、完整性异常及重复迁移均中止。失败回滚整个事务。

## 文件与代码入口

| 文件 | 用途 |
| --- | --- |
| `lib/accounts.ts`、`tests/service-authorization.test.mjs` | 独立的无身份鉴权修复及5项测试 |
| `db/schema-linux.ts`、`deploy/migrations/linux/0009_linux_tenancy.sql` | Linux结构、联合主键/外键、租户与平台表 |
| `lib/tenancy/migration.mjs`、`archive.mjs`、`deploy/migrate-linux-tenancy.mjs` | 离线预检、加密快照、事务迁移、逐字段核对及演练 |
| `lib/tenancy/context.mjs`、`store.mjs`、`platform-store.mjs` | 会话上下文、租户查询、配额、只读切换/确认写入和审计 |
| `lib/tenancy/permissions.mjs`、`settings-registry.mjs`、`tables.mjs` | 业务权限矩阵、54类配置登记、表归属 |
| `lib/tenancy/https-policy.mjs`、`ssrf.mjs` | HTTPS门禁、DNS与实际连接绑定的统一外部请求组件 |
| `lib/runtime-node.mjs` | 未迁移库继续单租户；升级库拒绝旧SQL适配器，含已缓存连接 |
| `lib/service.ts`、`lib/simulation-service.ts`、`lib/cost-ledger-service.ts` | GET只读和tick维护迁移 |
| `scripts/build-linux.mjs` | 将离线迁移依赖打进Linux运行包 |
| `scripts/check-tenant-boundaries.mjs` | 检查新租户目录的SQL边界和仓储租户绑定 |
| `scripts/test-linux-tenancy-stage1.mjs` | 独立本地端口、隔离数据、封闭网络的HTTP回归入口 |
| `tests/tenant-*.test.mjs`、`tests/fixtures/tenant-database.mjs` | 迁移保真/回滚、权限、隔离、租约、配额并发、网络及运行时封锁 |
| `tests/read-only-get-workflow.mjs` | 14个真实GET接口不写库、tick补全/截止/账本回归 |
| `tests/relocation-history-workflow.mjs`、`tests/first-complete-workflow.mjs` | 旧流程改为显式调用tick执行维护，原核验断言保留 |
| `README.md`、`deploy/README.md`、`deploy/TENANCY-STAGE1.md` | 阶段边界、验证结果、HTTPS及备份/升级/回滚/观察期说明 |

## 迁移演练结果

演练使用隔离测试库，覆盖全部10张私有表：来源1、资料2（含墓碑）、开奖1、任务1、版本2、快照1、截止记录1、目录1、回收项1、settings6；4个旧账号、2个旧会话。原文换行、首次完整原文/时间、后改版本、事后更改标识、核验结果、墓碑、计划、密码摘要及rowid逐值保留。管理员只提升`admin`，其它角色保留模板映射；旧会话归零。

同时验证：演练不改原库；加密备份可还原为升级前快照，错误口令被拒；事务中途失败恢复全部旧结构/数据；重复升级被拒；新租户为空；相同ID和期号不覆盖；外租户关联被数据库拒绝。Linux Node24与本地Node22均有测试记录。**未迁移或复制生产数据库**；实际生产副本演练须在全部阶段完成后的上线窗口再执行。

## 测试及复现

```powershell
$taskTests=(Get-ChildItem tests -Filter '*.test.mjs').FullName
node --test @taskTests
node scripts/check-tenant-boundaries.mjs
npx tsc --noEmit
npm run build:linux
node scripts/test-linux-tenancy-stage1.mjs
```

新增覆盖：权限模板和用户覆盖、缺上下文拒绝、迁移逐字段保真/失败回滚/演练、租户读写隔离、只读写入拒绝、密码确认与15分钟过期、失效会话、审计配置、配额恢复/双连接竞争、SSRF/DNS绑定/HTTPS和旧适配器封锁。真实HTTP流程验证14种GET读取所有表无变化，并验证tick之后资料核验、截止失败、模拟与成本结果。

本阶段实测：325项单元测试通过（原299项+独立鉴权5项+租户基础21项）；Linux Node24.23.0临时隔离目录18项通过；42个既有Linux业务workflow分组完成回归，另有新增GET只读workflow通过。包括Android会话、概率参考和采集恢复专项。`tsc --noEmit`、Linux构建和租户边界检查通过；新文件ESLint无错误，旧改动文件相比原基线无新增错误。测试账号仅位于隔离本地测试库，企业微信请求全部模拟。生产数据库、代码、服务和定时器未变。

未运行两个旧Workers实站流程`source-workflow.mjs`、`draw-workflow.mjs`：它们写死5173端口，依赖外层平台登录、本地D1种子及真实外站，不属于本次Linux隔离测试。没有为了运行它们访问真实资料站或改动D1；对应采集/截止/开奖记录行为由Linux的采集、开奖核验及新增GET回归覆盖。Workers无身份鉴权分支已通过专项单元测试。后续如需发布Workers，应按其独立环境验收。

存量ESLint错误不在此阶段重构：新文件须无错误；旧改动文件按规则及报错内容对比基线，不新增错误。不通过关闭全局规则掩盖问题。运行记录存本机`outputs/tenancy-*.log`，不包含生产密钥，不将整个outputs提交Git。

## 不能在本阶段启用的功能

目前生产接口仍使用原单租户服务；多租户仓储尚未接入这些接口。因此`runtime-node.mjs`对升级库固定返回503，**没有可跳过此保护的环境开关**。静态检查范围为新Linux租户数据层；不声称旧服务里的裸SQL已经全部完成租户改造。

后续按已确认顺序完成：

- 阶段2：逐路由租户与菜单操作校验、普通用户仅改本人密码、平台专管用户/权限、HTTP防伪造租户测试；在实际登录入口接入HTTPS门禁，在采集/开奖/推送入口接入统一SSRF请求器。
- 阶段3：按租户巡检、复核、计算、推送、租约/去重/重试；审计清理定时化；同URL短时缓存与站点限流，只缓存外部响应，各租户分别验证入库；补全默认租户等价回归和租户失败隔离测试。
- 阶段4：PC、手机、Android网页的菜单/按钮授权、用户权限矩阵、租户切换/全部租户汇总及持续写入提示。
- 阶段5：产品备份界面/接口限定超级管理员，加密全库/单租户归档、指定新租户导入、导入后计划暂停及旧格式兼容。本阶段的加密离线升级快照不等于已完成产品备份功能。
- 阶段6：完整文档与全部验收后才开放运行，解除旧适配器的方式是替换为经过测试的租户适配器，不能直接删掉保护条件。

Sites/Workers继续单租户，不执行0009，不修改D1迁移链。本阶段不向主生产分支合入、不部署、不恢复真实任务或发送微信。

## 未来上线步骤（完整版本通过后）

1. 配置真实域名、有效证书和HTTPS；Nginx覆盖转发头，只信任本机反向代理。同步Android服务器入口及更新签名包。未达到HTTPS前不开放新租户登录。
2. 选择维护窗口，停应用和tick，确认没有在途采集/推送。将旧代码与数据库作为成套回滚基线。
3. 先在隔离副本运行演练（绝不将生产目录作为练习目录）：

```sh
node deploy/migrate-linux-tenancy.mjs \
  --database /path/to/isolated-copy/observer.sqlite \
  --backup-directory /path/to/private-backups \
  --promote-user admin --dry-run
```

口令在终端输入两次，不显示、不落盘。备份目录只允许维护账号访问；SQLite原库也需受同等访问保护。退出异常/断电后检查并清理遗留临时快照，不在共享目录演练。

4. 核对全表计数、原文/首次时间/版本/墓碑、所有设置键、账本、密码摘要及完整性；确认跨租户、权限、配额、计划、推送和HTTPS测试均通过。
5. 完整版本准备好后，对停止服务的目标库将`--dry-run`替换为`--confirm-upgrade`显式迁移。仅升级库而继续运行旧程序会被拒绝，不能用阶段1代码承接生产访问。
6. **所有用户会话含Android全部重新登录**；超级管理员账号为原`admin`，不生成或发送默认密码。新租户不复制默认租户任何来源、开奖、映射；模板初始化号码对照须由超级管理员单独执行。
7. 验证后恢复原计划状态，设**7天观察期**，检查采集、核验、定时去重、推送、账本及审计。
8. 回滚须停任务、保存故障证据，以加密备份还原数据库并恢复匹配旧代码；重新清除还原库中的会话，不能重新激活快照里的旧登录。**回滚会丢失备份之后写入的数据**，不是仅切换旧代码；不能混用新旧数据库或自动把新结构降级。
