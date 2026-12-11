# 窗口A执行前补正：7项审阅意见

2026-12-11，基于已审阅的7e34dc8；分支`fix/window-a-certificate-alerts`。本轮只改本地文件、隔离测试及提交推送，**没有SSH生产、改服务器配置、启停生产服务、迁移、写就绪、公开发布APK或发真实通知**。旧发布标签不移动。

## 修改与负向验证

| 审阅项 | 最终行为 | 验证 |
| --- | --- | --- |
| 断线安全 | A0原子保存0600 env.sh，含固定时间戳BACKUP_DIR、全部跨段变量和恢复函数；重连source；失败STOP/return，不退出交互shell | 三个独立Bash进程验证变量持久化；拒绝覆盖旧会话；遗留自动退出选项在source时关闭，失败后shell仍存活 |
| 替换前diff | 唯一站点替换入口先diff -u、交互确认，再核对两端摘要未变，才install/校验/reload；A0列出所有location、大小限制及include展开 | 确认取消、无TTY、diff失败、确认后候选变化均不install；记录顺序为diff→confirm→install→test→reload |
| A7恢复 | restore_a4恢复已审阅正常HTTPS；rollback_a仅整体撤回到最初HTTP。A7基于实际A4文件插入规则，结束/失败恢复A4 | 伪Nginx校验失败不reload；新进程source后restore保留HTTPS，整体rollback另恢复原HTTP；两基线文件保持不变 |
| 外网验收 | A4手机关Wi-Fi走移动数据，证书无警告且/m正常才算443/安全组通过 | 清单契约检查；真实外网检查待负责人批准后执行，本轮未声称已通过 |
| 测试通知 | cert-alert.mjs test要求Linux本机root+TTY并输入SEND-CERT-TEST，一次只发固定测试内容，不读写自动限额；A5收到消息才继续 | 无确认/错误确认/非交互拒绝；模拟发送仅一次，限额耗尽/损坏也不改动；统一SSRF、禁止跳转和安全错误输出继续生效 |
| 定向更新网络 | A7用固定家庭Wi-Fi公网IPv4，另一用户测试期间在另一网络；测试后移除定向配置 | 文档检查；原APK和Nginx测试location模板未改；真实手机验收仍待执行 |
| snap备用 | 保留并核对snap.certbot.renew.timer，不停止/关闭；同正式目录由Certbot锁避免并行改写 | 文档测试断言无关闭命令；重叠锁忙可能使某次失败，说明等待下一次，不删锁/绕锁 |

Certbot锁依据：[官方Lock Files](https://eff-certbot.readthedocs.io/en/stable/using.html#lock-files)。不把“有锁”解释为两个同时启动的命令都保证成功。

## 文件清单

- `deploy/TENANCY-WINDOW-A.md`：重连会话、原功能核对、统一diff确认、两个恢复函数、移动数据检查、A5测试、家庭Wi-Fi和snap备用。
- `deploy/cert-alert.mjs`：手工测试子命令及固定内容；复用原安全传输，自动告警限额不变。
- `tests/cert-alert.test.mjs`：新增3项测试通知验证。
- `tests/window-a-checklist.test.mjs`：新增5项实际Bash会话/配置流程及清单约束验证。
- `deploy/TENANCY-HTTPS.md`、`TENANCY-RUNBOOK.md`、`TENANCY-WINDOW-REVIEW.md`：同步行为和本轮交付入口。
- `deploy/TENANCY-MODULE-STATE.md`：自动审计同步行号。
- 本文件：本轮要求、结果和边界。

没有修改业务应用、数据库结构、迁移、Android源码/签名或原统计口径。监控制品仍只包含17个白名单工具/模板文件，不部署业务运行包。

## 测试命令和结果

在本机Windows Node24.23.0和Git Bash执行；不连接生产：

| 命令 | 结果 |
| --- | --- |
| `node --test tests/*.test.mjs` | 最终419/419通过，0失败/跳过，约103.5秒 |
| `node --test tests/cert-alert.test.mjs tests/window-a-checklist.test.mjs` | 专项17/17通过；所有传输模拟，不发真实消息 |
| `node node_modules/typescript/bin/tsc --noEmit` | 退出0 |
| `node scripts/check-stage2-lint.mjs` | 142个改动/新增代码文件无新增错误；226个存量错误保留 |
| `node scripts/check-tenant-boundaries.mjs`、`check-network-boundaries.mjs` | 通过 |
| `node scripts/audit-module-state.mjs` | 235项候选审计通过 |
| A/B文档Bash -n、PowerShell解析、hook语法 | 40段Shell、2段PowerShell、hook通过；未执行服务器命令 |
| `git diff --check` | 通过 |

日志为outputs/window-a-revision-all-unit-final.log、window-a-revision-targeted.log、window-a-revision-lint.log、window-a-revision-tsc.log。清单会话测试真实写入隔离临时文件并跨进程source；Nginx/systemd是测试替身。Git Bash无法设置本机临时目录POSIX权限，Windows测试仅替换chmod/目录mode操作，文件读写和持久化仍实测；Linux0600/root所有权由清单A0的stat检查确认，不能声称本机已验收生产权限。此前7e34dc8的真实Nginx/旧版TLS验证未在本轮重跑；相关模板和旧应用未改。

## 仍未执行

待负责人重新确认新版窗口A清单，再登录执行。实际旧配置差异、80/443与移动数据证书、独立机器人收件、Android真机更新、正式自动续期均在未来窗口A检查。本轮没有读取或配置真实CERT_ALERT_WEBHOOK；A5的真实测试发送必须到服务器终端再次确认。B迁移/就绪/关闭HTTP仍另行批准。
