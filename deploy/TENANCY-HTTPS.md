# IP证书与两窗口HTTPS方案

入口固定 **https://8.134.37.202**。本轮不连接生产，不安装工具或改服务器；执行须先审阅[窗口A清单](TENANCY-WINDOW-A.md)。[总计划](TENANCY-RUNBOOK.md)分A、B，不能把证书准备和数据库升级连在一起。

## 1. 证书申请原则

snap Certbot使用稳定版≥5.4：5.3有IP参数，但webroot支持IP从5.4开始。IP使用shortlived，约160小时；先用独立config/work/log目录的dry-run验证，再正式申请，不能安装测试CA证书。80的ACME验证路径一直保留。[官方IP用法](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)、[有效期说明](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability)、[Certbot snap](https://certbot.eff.org/instructions?os=snap&ws=other)。

正式证书路径为`/etc/letsencrypt/live/8.134.37.202/fullchain.pem`及`privkey.pem`。验证使用openssl verify_ip/curl正常校验，不用-k、不开明文回退。IP不配置HSTS。

## 2. 窗口A保持旧应用，HTTP与HTTPS并行

使用`tenancy-http-window-a.conf.example`先增加ACME路径，再用`tenancy-https-window-a.conf.example`增加443。HTTP原业务、登录和下载仍服务；443用同一回环上游，不改应用current/环境/数据库，不停止业务tick。

旧代码Cookie的Secure标记依赖框架Request.url协议，不能仅假设转发头会改变它。A模板在443明确使用`proxy_cookie_flags observer_session secure httponly samesite=strict`，保留路径与相对跳转，并重写旧版可能产生的绝对HTTP跳转。要求Nginx≥1.19.3。[Nginx官方Cookie标记说明](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_cookie_flags)。HTTP不强行复用Secure Cookie，需要时分别登录。

本机实际旧版4a16642加真实Nginx隔离TLS验证已通过登录、12小时网页Cookie、90天App Cookie、/m页面、认证下载、退出和HTTP保留；没有数据库迁移、原文变化或外部请求。测试使用单独CA信任文件，不绕过证书验证。生产及Android真机结果仍需窗口A逐项确认。

窗口A回滚只恢复Nginx配置并reload，不切应用或恢复数据库。只走HTTPS的新APK在撤回443后不可用；需要旧客户端/浏览器及必要的客户端Cookie清理，不能因此清库或改密码。

## 3. 独立证书告警，严格隔离业务Webhook

- 仅允许配置项`CERT_ALERT_WEBHOOK`，文件固定为`/etc/period-observer-cert-alert.env`，root:root、0600。不要放入主业务环境文件或租户设置。
- 用`configure-cert-alert.mjs`隐藏输入后校验、原子写入；不从聊天/参数/历史获取，不打印地址。生成的单行配置避免无效环境行把值带入systemd错误日志。
- 不足3天、文件缺失/无效、续期失败以及Nginx验证/重载失败，均由独立通知服务处理。Webhook只允许官方`https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...`，DNS公网校验、地址绑定和禁止跳转沿用统一SSRF请求器。失败只输出固定状态，不记录提供商响应或URL。
- 北京时间每种问题每天最多2次发送尝试；网络/平台失败也计数。先持久化预留，再发请求；跨进程flock串行、原子写文件。配额只在0700监控目录的0600 alerts.json，只有日期/问题/次数，不含Webhook。损坏或无法保存时不外发、保留本机失败告警，不重置限额。
- wall和journal继续保留；独立环境文件只供通知单元加载，不供旧/新业务应用、数据库、API、审计或产品备份使用。自动测试全部用模拟DNS/传输，不向真实企业微信群发测试消息。

## 4. 续期、加载回执与B门禁

新单元`period-observer-cert-renew.timer`每6小时执行正常renew，不强制续期；每日检查由`period-observer-cert-check.timer`运行。独立脚本位于`/opt/period-observer-cert-monitor`，不指向应用current，窗口A不需要部署多租户代码。

deploy hook先nginx -t，通过后才reload；失败启动独立告警单元。成功加载IP证书后记录`reload-receipt.json`，只含公开证书指纹、到期时间及加载时间。Certbot任务本身失败由OnFailure告警。[Certbot续期和hook](https://eff-certbot.readthedocs.io/en/stable/using.html#renewing-certificates)。

进入窗口B前，必须取得至少一次**正式自动续期**：新指纹不同于首次签发，回执匹配新指纹并与timer/journal对应；“未到期、退出0”或dry-run不算。不能用force-renewal或run-deploy-hooks伪造门禁。通常需要观察数天。

## 5. Android真机与定向更新

仍使用既有1.2.0/code3同签名测试包，不修改APK。测试手机覆盖安装、HTTPS登录/持久会话/指纹、CSV导出及在线更新均需人工验收。在线更新用`window-a-apk-test-locations.conf.example`，只向指定公网测试出口定向提供测试清单和APK；公共latest.json不变，其他出口不可下载测试包。没有可控测试出口就暂停在线验收，不对所有用户发布。

从旧1.1.0在线升级1.2.0验证HTTPS包下载/签名/覆盖安装；1.2.0再检查更新应显示已是最新版。不存在更高版本时不伪造版本号来声称升级成功。详细命令、摘要及检查点见窗口A清单。

## 6. 窗口B才关闭HTTP业务

证书正式自动续期和真机验收都通过，再批准[窗口B](TENANCY-WINDOW-B.md)。此时才配置主应用`TENANCY_PUBLIC_ORIGIN=https://8.134.37.202`、可信回环代理和离线就绪标记，部署/迁移多租户。**窗口A不修改这些应用环境项。**

B最终使用原`tenancy-https.conf.example`，80不再代理业务/登录，只留ACME及旧APK更新下载，其余跳HTTPS。HTTP下载入口需在所有仍用旧APK的用户升级、至少7天无合法旧请求并经负责人同意后移除；ACME永不跟着移除。

此前2026-12-11生产只读结果（Certbot未装、443未监听、试申请未执行）是历史快照，本轮没有重新登录确认，不能把本机测试描述成生产已开通。
