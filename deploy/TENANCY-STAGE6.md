# Linux多租户阶段6交付（已审阅，未上线）

**b58d434已获用户审阅。** 发布/IP证书/Android补充以[TENANCY-RELEASE.md](TENANCY-RELEASE.md)、[现行HTTPS方案](TENANCY-HTTPS.md)及runbook为准；下面是b58d434实际副本演练的历史记录，不表示本次又访问或部署生产。

前置阶段5 `46b9c25` 和CSV补正 `a7dfa08` 已由用户审阅通过。本轮分支 `feat/linux-tenancy-stage6`。本轮实际通过SSH在生产服务器生成一致性副本，并在root私有目录运行迁移/HTTP/TLS/回滚演练；**没有迁移生产库、部署代码、切换current、重启/停止生产服务、配置生产证书、写生产就绪标记或发送真实企业微信消息**。

## 1. 全库恢复的完整私有启用清单

- 只在成功校验的全库恢复中创建 `_restore_manifest`、`_restore_tenants`、`_restore_sources`、`_restore_settings`。不改0000–0010，不增加D1迁移，也不改变业务schemaVersion=10。此清单属于平台私有恢复材料，不是租户业务API表。
- 每个来源完整保存tenant_id、source_id、原enabled和next_run；每个有任务开关的设置键完整保存各enabled路径、原值/是否存在，以及原始JSON文本。包括全站采集、实时/历史开奖、开奖计划、自建、概率计划、WeCom、提醒、组合计算/推送、模拟。缺失而由暂停补入的设置记录key_existed=false。
- 不截断：API报告中的256条样例上限不影响私有表。验证覆盖600来源、300组合；真实副本52来源及251项有效设置恢复后逐表哈希一致。
- 清单保存原始JSON保证字节一致；实际副本发现wecomPush的空白格式会被json_set压缩，已通过原JSON恢复解决。原JSON可能包含Webhook，按数据库同等私有权限保护，不在预览、API、CSV或审计中回显。
- 清单摘要和暂停后整行摘要用于校验；恢复后配置若有变化即拒绝覆盖。恢复逐租户事务进行，完成写审计并标记完成。重复执行跳过已完成租户。不会变更租户active/disabled状态，不自动启动systemd timer。
- 单租户导入始终暂停，不创建清单；不能用此命令把单租户导入前的启用状态恢复出来。新增租户不在旧清单中。
- 清单写入、暂停和摘要封存仅在私有校验库事务中进行，减少逐条落盘；对运行库的单租户导入事务仍沿用阶段5，不扩大锁范围。

## 2. 两个专用本机离线命令

```sh
node deploy/enable-tenancy.mjs --database /绝对路径/observer.sqlite --super-user admin --environment-file /实际环境文件 --accept-stages 1,2,3,4,5,6 --dry-run
node deploy/enable-tenancy.mjs --database /绝对路径/observer.sqlite --super-user admin --environment-file /实际环境文件 --accept-stages 1,2,3,4,5,6

node deploy/restore-automation.mjs --database /绝对路径/observer.sqlite --super-user admin --all-tenants --dry-run
node deploy/restore-automation.mjs --database /绝对路径/observer.sqlite --super-user admin --tenant 租户UUID
```

只接受Linux本机root交互终端、本地数据库，拒绝管道和网络文件系统数据库。SSH进入服务器后操作TTY可以，API、普通用户、角色为管理员的租户用户均不行。每次验证现有已启用超级管理员的密码，确认内容绑定hostname、数据库realpath和操作；恢复还绑定清单摘要与目标。密码不进参数、环境、历史文件或审计，readline不保存输入历史。

dry-run只读并打印完整预览。正式就绪操作要求明确接受六阶段、有效HTTPS origin和本机可信代理配置，写平台审计。恢复操作逐租户记审计，权限或密码变化使已取得的离线能力失效。离线写权限模块不由运行时导入；静态检查和真实HTTP测试确保API不能设置就绪或执行私有清单恢复。

另提供 `deploy/restore-legacy-snapshot.mjs`，只把阶段1 OBSENC01快照解密到新的私有文件；验证旧结构、输出逐表哈希，清空会话/登录限流，再由操作者核对后离线安装。支持`--report`保存无口令的0600 JSON，拒绝覆盖已有输出。迁移CLI提示移到stderr，重定向stdout可得到纯JSON，口令仍从TTY隐藏输入。

## 3. 实际生产副本演练

实际服务器：Ubuntu24.04，Node24.23.0。由 `period-observer.service` 的EnvironmentFile `/etc/period-observer.env` 确认DATA_DIR，生产库 `/var/lib/period-observer/observer.sqlite`。生产release和提交仍为 `4a166423bc503a772d29ee9df78c6583d1907054`。

- 主库43,175,936字节；分区空闲21,290,758,144字节，大于所需2倍空间。
- 通过只读SQLite连接 `VACUUM INTO` 到 `/root/private/stage6-<随机UUID>/original.sqlite`，副本42,176,512字节，目录0700。复制瞬间主库stat大小/mtime一致。
- 原始行数：sources52、predictions2232、draws709、jobs67473、revisions193、snapshots260、collection_periods1470、folders2、trash10、settings271。升级只为默认租户补入缺失的probabilityForecastSchedule；原10表及原账号字段哈希通过。
- 新应用回环5412，旧应用比较进程回环5411，各用自己的DATA_DIR。外部HTTP一律模拟503、Webhook模拟成功；额外Socket层拒绝所有非隔离回环端口连接。记录只有计数，没有网址/请求体/密钥。两端都发生186次模拟外部HTTP、0条机器人请求、0次真实外连尝试。
- 使用仅在副本创建的临时超级管理员实际通过PTY执行就绪dry-run及正式确认；不是修改生产admin密码或替生产写就绪标记。演练后临时账号和会话清理。
- 独立Nginx回环5443/5444与临时证书；Curl使用明确CA文件验证，无`-k`。HTTPS临时账号登录200，Nginx覆盖伪造转发头后空登录401；HTTP308；直连后端HTTP/错proto/错host均403。最终HTTPS模板另经真实nginx -t通过。生产证书/配置未修改。
- 默认租户新版本一轮与旧版本7个8条批次排空比较：两边成功72、故意失败51、剩余0；原文、首次时间、开奖、目录、快照和回收证据摘要一致。失败51是外网503模拟情景，不能当作真实来源故障。
- 阶段1加密快照经实际交互回滚命令恢复到新文件，10表与原账号哈希一致、会话清空。追加验证迁移stdout重定向是有效JSON，回滚`--report`也是有效JSON。
- 真实副本产品全库“导出→新库→dry-run→逐租户恢复启用”再次验证15表；52来源、251有效设置恢复后哈希完全一致，就绪仍关闭。

| 步骤 | 实测耗时 |
| --- | ---: |
| 在线VACUUM副本 | 0.272秒 |
| 初始逐表哈希 | 2.022秒 |
| 迁移+阶段1流式加密快照+迁移比对 | 5.185秒 |
| 新版本启动 | 0.714秒 |
| 私有Nginx/TLS验证 | 0.565秒 |
| 新默认租户完整tick | 41.078秒 |
| 旧版本7批排空 | 6.107秒 |
| 加密快照回滚/哈希/会话检查 | 3.933秒 |
| 产品全库备份/导入/完整启用恢复复核 | 16.804秒 |
| 迁移CLI与回滚报告CLI额外复核 | 7.590秒 |

新tick包含统一连接限频的等待，处理量与原文证据相同，不把差异伪称为相同性能；本数据规模仍在两分钟场景内。实际外站延迟不是模拟值，未来多租户会按45秒普通任务预算退让。本次建议提前准备制品/证书后预留10–15分钟维护窗口，含人工验证和回滚余量。

完整原样JSON保存本机 `D:/aifx/开发交接文档/stage6-rehearsal-生产副本.json`。只保留脱敏报告，服务器私有明文库、加密演练归档、临时证书/密钥、应用副本已清理，测试端口均关闭。演练生成的归档口令只在内存，不作为可复用的生产备份。生产服务/Nginx/timer始终active、current未变。完整演练期间生产仍在线，末尾mtime已变化，报告如实记录；没有为保持stat不变去停服务。

## 4. HTTPS、Android、上线与回滚

- [HTTPS与证书完整步骤、可信代理、防伪造与Android换址](TENANCY-HTTPS.md)
- [逐条上线命令、检查点、失败回滚及7天观察](TENANCY-RUNBOOK.md)
- Nginx完整配置模板：`deploy/tenancy-https.conf.example`

没有正式域名和证书部署授权，本轮不发布APK或改生产HTTPS。Android需修改首页、来源白名单、WebMessage来源、更新地址和明文策略，提高版本号并使用原签名重新打包；迁移后所有网页和Android会话重新登录。不能新建另一把签名替换现有安装。

## 5. 历史开奖跨年

采用用户允许的“开奖管理明确提醒”，不推测新年域名/端口。DEFAULT_HISTORY作为旧配置参考保持2026；已保存配置和默认租户固化值不变。北京时间进入2027且启用历史源仍是2026时，PC和/m的开奖页显示提醒，年份选项自动包含2027，并提供明确保存自动年份/网址的按钮。用户核对真实新地址后再保存；不会后台静默换源。

测试覆盖北京时间12月31日23:59:59至1月1日00:00:00、已配置当年不提醒、暂停不误报、原配置不被修改及新年度可选。原跨年历史核验、n−k、号码年度映射和统计口径保持原实现。

## 6. 文件与验证

| 范围 | 改动文件 |
| --- | --- |
| 私有清单/完整恢复 | lib/tenancy/restore-manifest.mjs、backup-policy.mjs、backup-store.mjs |
| 离线授权/确认/恢复 | lib/tenancy/offline-admin.mjs、offline-activation.mjs；deploy/offline-tenancy.mjs、enable-tenancy.mjs、restore-automation.mjs、restore-legacy-snapshot.mjs |
| 迁移提示与可解析报告 | deploy/migrate-linux-tenancy.mjs |
| 真实副本演练与封闭网络 | deploy/rehearse-tenancy.mjs、rehearse-full-activation.mjs；tests/fixtures/stage6-closed-network.mjs、stage6-offline-pty.py、stage6-migration-pty.py |
| 跨年提醒 | lib/history-year.mjs、app/draw-panel.tsx |
| 权限/边界测试 | tests/tenant-stage6.test.mjs、tenant-http.integration.mjs；scripts/check-tenant-boundaries.mjs、audit-module-state.mjs |
| 文档 | README、deploy/README、android/README、本文件、RUNBOOK、HTTPS、Nginx模板及共享状态审计 |

```powershell
node scripts/build-linux.mjs
$tests=rg --files tests | Where-Object { $_ -match '\.test\.mjs$' }
node --test --test-concurrency=4 $tests
node --test --test-concurrency=1 tests/tenant-backup.integration.mjs tests/tenant-http.integration.mjs tests/tenant-tick.integration.mjs tests/tenant-fairness.integration.mjs
node scripts/test-linux-tenancy-stage2.mjs
node node_modules/typescript/bin/tsc --noEmit
node scripts/check-stage2-lint.mjs
node scripts/check-tenant-boundaries.mjs
node scripts/check-network-boundaries.mjs
node scripts/audit-module-state.mjs
python tests/deploy_install_test.py
```

最终验证全部通过：

| 检查 | 结果 |
| --- | --- |
| `tests/*.test.mjs` | 398/398，通过；其中新增阶段6单元7项 |
| 四个租户HTTP/调度集成文件 | 148/148，通过，串行执行；含新增HTTP-STAGE6禁写就绪/恢复清单 |
| 既有Linux工作流 | 5组、47次运行、43种不同流程，全部通过 |
| 备份及阶段6专项追加回归 | 22/22，通过 |
| Linux最终构建、`tsc --noEmit` | 通过 |
| 改动文件Lint基线检查 | 相对阶段2基线0535786的131个JS/TS文件无新增错误，保留226个存量错误 |
| 租户SQL/业务服务边界、统一网络出口 | 通过 |
| 全仓模块状态审计 | 230个候选已登记，通过 |
| API路由清单 | 14 GET、57 POST、25 service operation、18个平台端点，原清单不变 |
| Python部署测试 | 14项中13项通过、1项Windows平台跳过，无失败 |
| `git diff --check` | 通过 |

本机Node24.23.0；Python使用已有捆绑运行时。最终日志保留于本机忽略目录 `outputs/stage6-*-final.log`。测试数据与网络隔离；公平性压缩时钟测试单独串行文件运行，避免同时进行大库/构建压力造成环境性超时。生产副本的实际Linux命令、HTTPS和回滚验证另见第3节与原样JSON，未用本机测试冒充生产副本结果。

## 7. 明确没有执行或纳入的工作

没有上线生产、申请正式证书、发布Android、修改真实计划/密钥、恢复真实推送或开启生产租户登录。可选的jobs复合索引和运行日志保留期限本轮未加入，避免额外迁移；原文/版本/快照和统计保留不变。上线前仍需操作者选定域名、通过正式证书验证、审阅阶段6，并在维护窗口按runbook交互确认。
