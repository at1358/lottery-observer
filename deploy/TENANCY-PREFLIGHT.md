# 阶段2前置修正与只读预检

**默认值固化补充已完成**：请使用带implicitDefaults的新工具包；缺失计划及默认历史网址纳入预检，Linux0010只为默认租户固化旧行为。[查看默认值清单、迁移报告和调度等价测试](TENANCY-IMPLICIT-DEFAULTS.md)。下文331/24项数字及1GB实测为前一轮历史记录。

日期：2026-12-10。基于已审阅阶段1`f314c9d`；本轮只交付升级前工具及小项修正，阶段2后端权限接入尚未开始。生产库、站点及任务不作改动，原来的升级库访问保护继续保留。

## 先运行只读预检

使用Node24 LTS，在独立工具目录检出`feat/linux-tenancy-preflight`分支，或解压本轮提供的工具包；不需要安装npm依赖，不要在生产运行目录切换代码。命令中的数据库必须是已停止写入、没有WAL或回滚日志的一致性副本。

```sh
node deploy/migrate-linux-tenancy.mjs \
  --database /path/to/consistent-copy/observer.sqlite \
  --promote-user admin \
  --precheck > precheck-report.json
```

`--precheck`不需要`--backup-directory`、口令或交互终端，不创建备份、锁文件或数据库旁文件；数据库按只读和immutable方式打开，同时开启`query_only`。发现`-wal`或`-journal`会拒绝运行，不删除日志、不自动checkpoint，也不会悄悄忽略未合并的开奖或资料。符号链接会解析到实际数据库路径检查日志。

副本应通过SQLite一致性备份或`VACUUM INTO`等方法取得，不能只复制正在运行的WAL库主文件。SQLite的immutable模式假定文件不会改变，不能用在运行中的生产库。依据：[SQLite只读WAL说明](https://www.sqlite.org/wal.html#read_only_databases)、[immutable参数说明](https://www.sqlite.org/uri.html#uriimmutable)。预检最后也会检查副本大小和修改时间是否变化。

报告包含：

- `databaseBytes`：数据库主文件字节数。
- `counts`：所有应用表及迁移记账表行数。
- `promotedAccount`：指定账号是否存在、启用及管理员角色，不包含密码摘要。
- `unknownSettings`、`invalidJsonSettings`、`orphans`：未登记键、无效JSON、各类孤立关联数量及最多20个记录ID样本。
- `dnsPoisoningDropped`：按来源/设置字段单独记录丢弃的`2001::/32`解析地址；每项的`droppedAddresses`仅为IP字符串，不含网址、路径或查询参数。缓存命中也保留对应来源的记录。该记录本身不算`findings`，不影响`readyForMigration`。
- `urlCheck`：检查来源`url/content_url`、开奖/历史来源、已记录的开奖WebSocket和企业微信Webhook。检查协议、凭证、域名与全部DNS结果；只发DNS查询，不请求资料正文、不建立WebSocket、不发送消息。重复检查缓存有界，DNS超时单独列为`unresolved`，不能当作已通过。
- `readyForMigration`：结构和网址检查是否都通过。退出码0为通过，2为发现问题，1为工具/参数或副本条件错误。

地址报告保留域名，隐藏路径及全部查询值；例如Webhook显示`https://qyapi.weixin.qq.com/…?…`。根据来源ID、名称或设置键回查具体配置即可，不应为了排障输出密钥。完整结构计数包含软删除记录，用于保真；业务汇总另按有效记录统计。

预检通过只说明这份副本的结构及当时DNS符合条件，不是发布许可。迁移工具不修改不安全网址来“清错”；后续运行时仍须独立SSRF验证及绑定实际连接。

### DNS污染处理与连接候选

按已确认的部署策略，`publicTarget`仅将`2001::/32`（前两个16位字为`2001:0000`，包括压缩/完整写法）的DNS结果视为污染并丢弃，不将它们标为公网，也不尝试连接。`publicAddress`仍拒绝该特殊地址段。丢弃后必须至少剩一个公网候选；如果任何剩余地址是私网、回环、链路本地、`2002::/16`、映射地址、文档地址或其他现有策略拒绝的地址，整个目标仍被拒绝。只有污染地址时也会产生阻断项，不能预检通过。

`publicTarget`返回的`droppedAddresses`仅含IP；`addresses`仅含剩余合规候选，采集、开奖JSON和开奖WebSocket用途将IPv4排在IPv6之前。HTTP传输的`pinnedLookup`只使用这些候选，没有回退系统DNS的路径；每次跳转都重新解析、过滤、校验并绑定地址，TLS证书校验仍开启。阶段2实际WebSocket适配器仍需按同样候选执行连接绑定，不能把此工具修正视为已完成该接入。

网段边界同时修正：IPv4精确拒绝`192.0.0.0/24`、`192.0.2.0/24`，不再误拒`192.0.0.0/16`和`192.2.0.0/16`；IPv6文档段精确拒绝`3fff::/20`，不再扩大为`3fff::/16`。其他拒绝策略不变。

工具包必须从已提交并已推送的Git版本导出；`VERSION.txt`记录完整提交号。生产预检仍只在独立工具目录和一致性副本运行，不部署业务代码、不执行迁移、不更改生产来源。

本轮本机Node22回归：343项单元测试通过，网络/预检专项18项通过，`tsc --noEmit`及4个改动代码文件的ESLint通过。模拟网络测试覆盖污染地址丢弃、IPv4优先与实际连接候选、仅污染地址拒绝、其他非公网混合拒绝、同域跳转重新解析及预检脱敏/缓存/数据库不变。生产Node24的独立工具复测和真实副本报告在提交后另行保存，不能用本机测试替代。

## 迁移与内存改动

- `--promote-user`现在是真正参数，预检查询该账号是否存在、`enabled=1`且角色为管理员。实际升级仍按用户确认执行`--promote-user admin`，没有默认账号/口令。
- 每张私有表按rowid做最多128行的分页，普通批次原始载荷最多512KiB；大字段按64KiB读取并累计SHA-256。记录包含行号、列名、SQLite类型及值的长度分帧，支持NULL、64位整数、浮点、二进制和原始TEXT字节，不用全表JSON序列化。迁移前后逐表比较行数和哈希，原账号字段也校验。
- 备份使用64KiB流式管道和AES-256-GCM，保持`OBSENC01`归档格式。scrypt口令派生仅在内存；完整密文及认证标签同步后才发布最终文件，不覆盖已有归档，失败清理加密临时文件。
- SQLite连接缓存每个8MiB，禁用mmap，临时排序使用文件。`database.mjs`统一给每个新连接开启并检查外键。只有离线重建事务暂时关闭外键，提交前检查，退出时恢复。
- 只改配额保留会话和写入租约；停用租户撤销会话及租约。业务配额每次写入仍读最新值。
- 全部租户汇总排除软删除来源、资料、目录及已恢复回收项；资料同时排除已删除来源下的记录。
- 默认租户采集间隔下限取现有来源与全站计划中的最小有效间隔，无配置时才回落60分钟，不改现有计划。

### 1GB库的内存估算

本地完整演练：Windows Node22.23.5，合成库`1,075,318,784`字节，1025条快照（其中1024条每条1MiB），包含全部业务表、账号、版本、墓碑和计划。执行一致性快照、流式加密、隔离迁移、全表前后哈希与完整性检查，耗时113.817秒，进程峰值RSS **109.62MiB**；最大JS哈希载荷64KiB，备份大小为原库加52字节格式开销。数据与口令均为临时生成，演练后删除。

对于字段大小相近的1GB库，Linux Node24按 **128–256MiB峰值估算，建议为该维护进程预留512MiB**；这是估算，不冒充Linux 1GB实测。内存主要是Node基础开销、SQLite缓存、scrypt约32MiB及少量流缓冲，不随总库大小线性增长。**单条超大JSON或超大单元格可能增加SQLite自身的临时分配**，以上范围不是任意数据分布的硬上限，应以生产副本实测为准。磁盘另需容纳副本、快照、密文、迁移新表与回滚日志，建议至少预留库大小8倍的临时空间，并同时检查系统临时目录空间。

可复现纯合成测试（不会读取生产库）：

```sh
node scripts/benchmark-tenant-migration.mjs 1024 outputs
```

日志输出库大小、耗时和进程峰值；最终清理测试库与归档。此脚本属于开发仓库，不是预检所必需。

## 文件清单与测试

| 文件 | 变化 |
| --- | --- |
| `lib/tenancy/migration.mjs` | 参数账号、异步流式备份、有界哈希、全站间隔参考 |
| `lib/tenancy/archive.mjs` | 流式加密与完整文件发布，不覆盖已有归档 |
| `lib/tenancy/table-hash.mjs` | 分批/分块类型保真哈希 |
| `lib/tenancy/precheck.mjs`、`database.mjs` | 只读结构/DNS预检、连接外键初始化 |
| `lib/tenancy/platform-store.mjs` | 配额不踢会话、有效记录汇总 |
| `lib/tenancy/ssrf.mjs` | 为预检识别`ws/wss`的独立用途；实际WebSocket连接绑定仍属阶段2 |
| `deploy/migrate-linux-tenancy.mjs` | `--precheck`、退出码、异步迁移 |
| `scripts/check-tenant-boundaries.mjs` | 明确新的离线工具/连接工厂边界，不宣称业务服务已全部转换 |
| `scripts/benchmark-tenant-migration.mjs` | 独立合成库内存测量 |
| `tests/fixtures/tenant-database.mjs`、`tenant-migration.test.mjs`、`tenant-boundaries.test.mjs` | 适配异步迁移和统一连接 |
| `tests/tenant-review-precheck.test.mjs` | 6项新增预检、哈希、流加密、账号、会话、汇总及跨租户外键测试 |
| README及部署文档 | 本轮范围、命令和下一阶段验收条件 |

新增测试验证：预检前后数据库字节哈希、目录文件列表不变，SQL写入被拒；CLI无TTY可运行且不回显URL密钥；其他管理员可按参数提升，停用/只读账号拒绝；最小rowid、非法UTF-8字节和跨批次大值保真，一字节变化可检出；归档可解密、篡改被拒、不会覆盖；配额修改保留登录；跨租户引用被每个新连接的外键拒绝。

本轮结果：331项单元测试通过；Linux Node24.23.0临时隔离目录24项通过；类型检查、Linux构建、专项Lint及阶段1范围边界检查通过；管理与GET只读两组隔离HTTP流程回归通过。本轮不对生产业务库执行预检或升级，由用户先在副本运行。本轮没有重复运行阶段1全部42组业务流程，因为这些业务服务代码没有改动。

## 阶段2强制验收条件（尚未完成接入）

1. 设置归属修正：`overviewDisplay→overview`，`sourceNavigation→sources`，`sourceReference*→reference`，`purgedPeriod→materials`；组合及其运行/结果按本租户**已存方案**的workspace分到`combinations/quick`，不能相信请求里的workspace伪造授权。
2. `/api/settings`严格只放行7键：`collectionSchedule/drawSchedule/customMaterialSchedule/rules/drawSource/historySource/overviewDisplay`；租约、去重、运行状态均不允许从此接口写入，业务配置走对应菜单受控接口。
3. 超级管理员与租户用户登录均强制HTTPS，不能给超级管理员开HTTP例外；服务端验证受信任代理，不能相信客户端伪造转发头。
4. 真实开奖WebSocket除同等URL/DNS校验外，**必须将地址绑定到实际连接**，保持TLS主机名/证书校验；不能仅检查DNS后仍调用未绑定的原生WebSocket。补重绑定及跳转攻击测试。
5. 新运行时每个连接都用外键开启的工厂，并证明另一租户确实存在的来源仍不能被跨租户引用。
6. 边界检查覆盖所有业务service、管理/账本/推送等入口，验证JOIN及子查询各个私有表别名均受tenant_id约束；不能以阶段1的旧服务例外作为阶段2通过条件。

本轮没有解除升级库保护，不迁移生产，不开始租户登录。先使用预检结果核对生产副本，再按上述条件完成阶段2。
