# 默认租户隐式默认值固化

日期：2026-12-10。阶段2前置补充；不读取或迁移生产业务库，不解除升级库保护。旧af8c107工具包没有隐式默认值清单，请使用本次新版。

## 核对结果

旧服务和迁移共用无依赖的`lib/legacy-defaults.mjs`，原模块继续导出原常量，离线工具无需安装Cheerio或其它npm包。

| settings键 | 旧库缺键行为 | 默认租户升级 | 新租户缺键 |
| --- | --- | --- | --- |
| collectionSchedule | 启用，每60分钟，16:30时间字段，北京时间 | 缺失时固化原配置 | 关闭，不写记录 |
| drawSchedule | 启用，每天21:38，interval=1440 | 缺失时固化原配置 | 关闭，不写记录 |
| historySource | 启用，2026年，默认历史开奖URL | 缺失时固化原配置 | 关闭，不继承地址 |
| customMaterialSchedule | 启用，每天21:45，interval=60 | 缺失时固化原配置 | 关闭，不写记录 |
| probabilityForecastSchedule（新增内部键） | 原无独立开关，每天12:00到点运行 | 显式启用12:00，保留成功/重试/去重状态 | 关闭，不写记录 |
| wecomPush | 关闭，默认时间21:40，无Webhook | 缺失时固化原配置 | 关闭，无Webhook |
| overviewDisplay | range=20、area图、显示错误统计 | 缺失时固化显示配置 | 中性UI回退，不写记录 |

默认历史地址保持`https://2026kj.zkclhb.com:2026/am.html`及年份2026，不擅自切换年份或来源。配置字段缺失与配置键缺失不同：**已有键不合并、不补字段、不改字节**，包括关闭值、部分配置及JSON格式。

其它任务：组合/快速计算依赖已有方案且明确启用calculation/push；模拟依赖已有方案且schedule.enabled；特别提醒依赖启用规则及本租户Webhook；模拟结果修复依赖已有模拟及变动组合。成本核算仅在已有costLedger文档时执行，缺账本直接跳过，**不固化空账本**。这些规则列在报告`guardedTasks`中，不新建方案、来源或账本；租约、运行状态、成功日期和去重记录也不补造或重置。

## 预检和迁移报告

命令不变：`node deploy/migrate-linux-tenancy.mjs --database /path/to/consistent-copy/observer.sqlite --promote-user admin --precheck > precheck-report.json`。仍要求使用无WAL/回滚日志的一致性副本；预检不写库、不插入默认值、不创建备份或锁文件。

新增`implicitDefaults`只列副本中缺失的上述配置键，每项包含`key`、`enabled`、`defaultValue`、`source`；显示配置的enabled为null。默认地址同样通过SSRF/DNS检查，失败项标记`implicitDefault:true`；DNS失败/超时仍为unresolved。已有historySource只检查其实际配置，不回退默认地址。

原0000–0008和Linux0009 SQL均未修改。新增Linux数据迁移`0010_materialize_legacy_defaults.sql`，由升级器在同一事务内执行0009、0010：

1. 在旧库记录缺失键，计算原表及原账号字段哈希。
2. 0009复制原始数据并提升指定账号。
3. 参数绑定将缺失默认值放入临时表；0010只向tenant_id=default且缺失的键插入，其它租户不写、原键不更新。
4. 逐项校验新增值；原settings排除这些新增键后，继续与升级前做分批哈希比较。其它表完整比较。
5. `materializedDefaults`单列新增配置；`counts`为原行数，`countsAfter`包含新增行；`hashVerification.settings.excludedMaterializedKeys`明确原数据哈希的范围。

采集间隔配额也参考缺键时的旧全站默认60分钟，避免固化后出现计划60分钟、租户下限240分钟的冲突。入口仍从0008一致性副本升级；已升级的旧演练库请从原库重新VACUUM INTO取得副本，不重复执行0009。生产升级仍须完整阶段验收及HTTPS就绪。

## 测试与边界

新增4项测试：原默认常量/出口兼容；只读预检及隐式地址DNS；默认租户补缺/已有字节不变/新租户0条设置；实际tick及开奖、自建、概率调度在11:59、12:00、21:37、21:38、21:45前后等价，含重复巡检去重、历史同步失败、概率成功日期、关闭日期、重试等待及明确暂停。

调度测试执行实际函数，外部网络及领域重算用记录器替代，不发送微信；不是尚未完成的多租户HTTP适配器验收。阶段2接入必须使用租户仓储的缺键关闭规则，不能重新使用旧的开启回退。

本轮335项单元测试、Linux Node24.23.0的31项租户专项、类型检查及Linux构建通过；管理、概率预判、GET只读3组隔离HTTP流程通过。改动文件无新增Lint错误。此前1GB内存实测是前一轮的历史结果，本次未重跑1GB库，新增配置至多7项。

## 文件清单

- `lib/legacy-defaults.mjs`、`lib/tenancy/defaults.mjs`：共享常量、缺键清单及新租户关闭回退。
- `lib/tenancy/precheck.mjs`：implicitDefaults和默认地址检查。
- `lib/tenancy/migration.mjs`、`table-hash.mjs`：固化报告及原设置/新增设置分开核验。
- `deploy/migrations/linux/0010_materialize_legacy_defaults.sql`：只插入默认租户缺失键。
- `lib/tenancy/settings-registry.mjs`、`tables.mjs`：55类设置登记、内部计划键及数据迁移版本。
- `lib/schedule.mjs`、`collection-deadline.mjs`、`draw-history.mjs`、`custom-material-schedule.mjs`、`wecom-push.mjs`：原常量改为共享导入/重新导出，数值不变。
- `lib/service.ts`：总览回退使用共享常量。
- `lib/probability-forecast.mjs`、`probability-forecast-service.ts`：独立内部计划及关闭态，保留原时刻/去重。
- `scripts/build-linux.mjs`：离线运行包包含共享常量。
- `tests/tenant-implicit-defaults.test.mjs`、`fixtures/implicit-defaults-scheduler.mjs`：默认值与真实调度回归。
- `tests/tenant-permissions.test.mjs`、`tenant-review-precheck.test.mjs`：设置登记和CLI封闭网络夹具。
- README及部署文档：工具使用、报告和本轮范围。
