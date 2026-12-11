# 两窗口与独立证书通知：交付检查

**7e34dc8之后的窗口A执行前补正见[TENANCY-WINDOW-A-REVIEW.md](TENANCY-WINDOW-A-REVIEW.md)：持久会话、逐次diff确认、A7恢复A4、移动数据验收、确认式测试通知、家庭Wi-Fi和snap备用。以下为上一轮历史测试记录，不替代新版清单。**

2026-12-11。开发分支`fix/window-a-certificate-alerts`。仅本机修改、隔离测试及Git提交推送；本轮没有登录生产，没有安装生产Certbot、改Nginx、迁移数据库、写就绪标记、公开发布APK或发送真实企业微信消息。原发布标签`tenancy-v1.0.0`不移动。

## 改动范围与影响

| 文件 | 内容 |
| --- | --- |
| `deploy/TENANCY-RUNBOOK.md`、`TENANCY-WINDOW-A.md`、`TENANCY-WINDOW-B.md` | 入口拆分，A仅旧版HTTPS/证书/真机验收；B保留原迁移步骤，增加正式自动续期与真机门禁 |
| `deploy/TENANCY-HTTPS.md` | IP证书、旧版Cookie兼容、告警隔离和更新过渡说明 |
| `deploy/tenancy-http-window-a.conf.example`、`tenancy-https-window-a.conf.example` | 先HTTP验证路径、再443；A保持HTTP业务；HTTPS补Secure Cookie，不改旧应用 |
| `deploy/window-a-apk-test-locations.conf.example` | 仅测试出口获取1.2.0更新，不覆盖公共清单，不向其他用户发布 |
| `deploy/cert-alert.mjs`、`configure-cert-alert.mjs` | 独立机器人、隐藏输入写0600环境文件、严格官方URL/SSRF、每日限额与安全错误输出 |
| `deploy/period-observer-cert-alert@.service`、`period-observer-cert-check.service` | 私有环境、跨进程锁、wall/journal保留；监控与current解耦 |
| `deploy/period-observer-cert-renew.service`、`period-observer-cert-renew.timer` | 每6小时正常续期，失败触发独立告警 |
| `deploy/reload-nginx-after-cert-renew.sh`、`record-ip-certificate-reload.mjs` | nginx -t后才reload；失败告警；成功仅保存公开证书指纹和时间 |
| `scripts/package-cert-monitor.mjs` | 干净提交打包；仅17个白名单工具/配置文件，不含业务包、数据库或私密文件 |
| `tests/cert-alert.test.mjs` | 9项模拟传输测试，含限额、故障、脱敏、配置、SSRF与hook |
| `tests/window-a-legacy-workflow.mjs`、`tests/fixtures/window-a-local-network.mjs` | 固定旧版、真实本机Nginx/TLS、隔离库、阻断外网的集成验证 |
| `README.md`、`deploy/README.md`、`TENANCY-RELEASE.md`、`TENANCY-MODULE-STATE.md` | 文档入口和共享状态审计同步 |

业务应用、数据库结构、权限实现、采集统计和Android源码均未改。本轮新增监控单独安装在`/opt/period-observer-cert-monitor`，无需部署多租户运行包。

## 通知边界

`CERT_ALERT_WEBHOOK`只在服务器`/etc/period-observer-cert-alert.env`，不进入主业务环境、数据库、API、日志、审计或业务备份。用隐藏输入工具校验后原子写入；不提供参数传值、不打印输入、不借用租户Webhook。

少于3天、证书缺失/无效、续期或重载失败均可触发通知；北京时间每种问题每日最多两次**发送尝试**，失败也占次数。systemd使用flock串行，发送前持久化预留；损坏配额不重置，不外发。私有配额只有日期/问题/次数。提供商异常可能包含URL，因此不输出原异常或响应正文；wall/journal仍保存固定本机告警。

## 测试命令与实测

均在本机Node24.23.0运行，日志位于忽略的outputs目录：

| 检查 | 命令（Node24） | 结果 |
| --- | --- | --- |
| 全部单元 | `node --test tests/*.test.mjs` | 411/411通过，0失败/跳过；含9项新监控测试，约119.9秒 |
| 旧版TLS集成 | `node tests/window-a-legacy-workflow.mjs` | 固定旧版4a16642，11项检查全部通过；外部请求0 |
| 类型 | `node node_modules/typescript/bin/tsc --noEmit` | 退出0 |
| Lint差量 | `node scripts/check-stage2-lint.mjs` | 141个改动/新增代码文件无新增错误；226个存量错误保留 |
| SQL隔离 | `node scripts/check-tenant-boundaries.mjs` | 通过 |
| 网络边界 | `node scripts/check-network-boundaries.mjs` | 通过 |
| 模块状态 | `node scripts/audit-module-state.mjs` | 235项已登记候选，通过 |
| 文档与hook | Bash `-n`、PowerShell语法解析 | 36段Shell、2段PowerShell及hook通过；未执行其中服务器命令 |
| 补丁空白 | `git diff --check` | 通过 |

旧版实际构建来自独立worktree，未改变开发分支：`4a166423bc503a772d29ee9df78c6583d1907054`。本机真实Nginx1.24.0来自官方签名包；使用专门测试CA并开启证书校验，未用-k。验证登录、网页12小时/App90天Cookie、Secure/HttpOnly/Strict、认证/m、认证下载、退出、HTTP业务保留及按真实出口定向更新。两个本机出口分别拿到测试/原清单，非测试出口下载测试包403。首次原文和结构不变，不生成租户表。报告`outputs/window-a-legacy-report.json`。

该结果只证明方案兼容旧代码，**不表示生产443/证书/Android真机已验收**。没有重新跑前一轮的149项HTTP验收或全部旧业务流程，不把历史结果算作本轮新测试。

## 仍需负责人确认和未来执行

1. 审阅只含窗口A的本地逐条命令清单；未确认前不登录生产修改。
2. 执行时重新核对现有Nginx路径/上游/移动map、snap版本和80/443；不根据历史快照猜配置。
3. 独立告警机器人由负责人在服务器隐藏输入；本轮测试不含真实值和真实消息，机器人实际投递仍待发生告警后核验。
4. 测试手机需要可控公网IPv4；先真机验收既有同签名1.2.0，不改公共更新清单。
5. 正式自动续期须新指纹+成功加载回执+timer/journal相互对应；未到期退出0或dry-run不算。通常观察数天。
6. A回滚仅恢复备份Nginx并reload，不动应用和数据库；B须另行批准。原固定标签、迁移就绪和7天后可选迁移范围不变。

本地具体命令清单将在提交后填入该提交和监控制品SHA256；它与制品一起交付，避免在提交中自引用尚未产生的哈希。
