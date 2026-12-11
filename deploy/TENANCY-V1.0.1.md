# tenancy-v1.0.1：生产采集热修复合并及12月17日窗口B准备

本版本仅作上线准备。计划2026-12-17（周四）14:00北京时间执行窗口B，实际开工仍须负责人确认[逐条清单](TENANCY-WINDOW-B.md)、证书timer至少一次真实自动续期和APK真机验收。准备阶段不部署、迁移、启用或改生产配置。

## Git与冲突

- 发布分支保留`release/tenancy-v1.0.0`；原annotated tag `tenancy-v1.0.0`固定在9a726350476f7d73010e90cc0cf65a6e18115e5a。
- 使用真实merge合并生产main的78c10046d6f753a742547276f6a591c035b10861和f7eadd17efd5f3bb44b89f9f0153efb05314567c；原提交均保留在祖先链中。
- 合并提交d4449f2。只有`app/source-crawl-batch.tsx`一处内容冲突：保留多租户`PermissionButton point="sources.run"`、readonly/运行中禁用条件，同时保留waiting明细与汇总。其余7个文件自动合并。
- 未用单租户文件整份覆盖权限版组件；租户ID、会话、权限边界、调度和迁移schema不变。
- 新annotated tag使用`tenancy-v1.0.1`，原标签不移动；构建及所有最终验证从新标签执行。详细提交号和报告由本次交付清单记录。

## 两项生产变更

78c1004：`lib/source-resolver.mjs`只增加不受支持入口跳转时的既有公开正文备用核验；同作者同栏目、白名单、完整性与TLS校验保留。另有tests/source-resolver.test.mjs、tests/fixtures/collector-recovery.mjs、tests/collector-recovery-workflow.mjs三项测试文件。

f7eadd1：批量结果将“待源站更新”单独显示/计数，不改变后台截止与小时重试。涉及lib/source-crawl-batch.mjs、app/source-crawl-batch.tsx、app/globals.css及两项测试文件。

## 78c1004由谁部署、何时部署

由本项目聊天中的Codex助手在用户授权“修复采集失败”后，通过已授权且指纹固定的root@8.134.37.202 SSH连接执行。Git记录的作者身份为at1358，但不把它描述成人工登录操作人。

Git作者及提交时间为2026-12-12 01:57:29 +08:00。实际生产切换在**2026-12-12 02:00:01（北京时间）**：systemd日志显示02:00:01.150停止旧应用，02:00:01.815启动应用；随后的部署报告确认.deployed-commit=78c1004并完成逐表核对。02:02:27完成采集/服务验收。不能把构建产物mtime或Git时间当作上线时间。

当时生产备份为`/var/backups/period-observer/collector-recovery-78c1004-20261212/observer.sqlite`，前后11张表行数和哈希一致，2225条原始资料及计划保留。没有迁移schema、改变Nginx或写多租户就绪；后续f7eadd1于当日单独部署。

## 上线与演练清单补正

- B清单使用新标签，明确12月17日14:00、20:00回滚决策/20:30完成边界、人工口令与确认停点。
- 公共latest.json和原签名1.2.0 APK须先发布并以HTTP/HTTPS逐字核对，之后才进入维护并关闭HTTP业务；准备阶段不发布APK。
- 最终Nginx模板的维护判断仅放业务location，ACME和公开更新下载保持可用。新增真实隔离Nginx/TLS演练，使用临时证书和虚拟APK，不修改生产站点。
- 阶段6演练时钟可来自capture.rehearsalClock，避免最新副本被固定在旧日期；迁移报告逐项比较原始10表哈希与行数，不再只依赖工具未抛异常来记通过。
- 原独立证书监控继续使用窗口A已经安装的目录/环境/单元，不随业务包重装，不读取其Webhook。

## 最终验证命令

在Node24、固定新标签的隔离工作树执行；所有HTTP工作流使用隔离数据库与模拟外网：

```sh
node --test --test-concurrency=4 tests/*.test.mjs
node scripts/build-linux.mjs
node --test --test-concurrency=1 tests/tenant-backup.integration.mjs tests/tenant-http.integration.mjs tests/tenant-tick.integration.mjs tests/tenant-fairness.integration.mjs
node scripts/test-linux-tenancy-stage2.mjs
node node_modules/typescript/bin/tsc --noEmit
node scripts/check-stage2-lint.mjs
node scripts/check-tenant-boundaries.mjs
node scripts/check-network-boundaries.mjs
node scripts/audit-module-state.mjs
python tests/deploy_install_test.py
```

最新生产一致性副本通过只读连接VACUUM INTO生成；precheck只做结构与DNS检查。生产副本演练只在负责人允许的0700隔离目录进行，使用临时身份、封闭外网、独立回环端口。迁移、全库恢复、离线就绪及回滚均只作用于副本。实际新报告、失败与重试情况另行交付，不能把上版结果算作本版新测试。
