# IP HTTPS、短期证书与 Android 测试交接

固定入口为 **https://8.134.37.202**，没有域名。本文是未来获准维护窗口的步骤；本轮不安装服务器工具、不修改生产配置、不申请正式证书、不部署 APK。六阶段代码已审阅，发布基线见[TENANCY-RELEASE.md](TENANCY-RELEASE.md)。

## 1. Certbot snap 与 IP 证书

Certbot 5.3增加`--ip-address`，但**webroot支持IP从5.4开始**，所以本方案要求snap稳定版**至少5.4**（满足“5.3或更高”）。IP必须选择shortlived，有效期约160小时；不是90天证书。[官方IP申请方式](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)、[有效期说明](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability)。

在获准的维护窗口执行，服务器已有snap；使用明确的`/snap/bin/certbot`，不混用apt旧版本，不用nginx安装插件或standalone停服务：

```sh
sudo snap install --classic certbot
/snap/bin/certbot --version
# 已装snap时用 sudo snap refresh certbot --channel=latest/stable
```

核对版本至少5.4，否则停止；snap安装方法见[Certbot官方说明](https://certbot.eff.org/instructions?os=snap&ws=other)。Ubuntu/Rocky必须先具备受支持的snapd；本机不是snapd环境时不能改用低版本包凑通过。

安全组和主机防火墙允许公网TCP80/443，应用只监听127.0.0.1:3000。80上的HTTP-01验证需长期保留，不能在旧APK过渡期结束时一起关闭。

## 2. 先准备80验证路径，再试申请

先备份现有Nginx站点，在维护窗口修改；检查实际文件名，不能覆盖其他站点。挑战目录只存临时验证文件：

```sh
sudo cp -a /etc/nginx/conf.d/period-observer.conf /root/period-observer-before-ip-tls.conf
sudo install -d -m 755 /var/www/letsencrypt/.well-known/acme-challenge
sudoedit /etc/nginx/conf.d/period-observer.conf
```

首次申请前仅使用HTTP块（不能引用尚未签发的证书）。旧APK下载如仍需保留，复制最终模板中的两个精确静态location；不要保留HTTP业务代理：

```nginx
server {
    listen 80;
    server_name 8.134.37.202;
    if ($host != 8.134.37.202) { return 444; }
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/letsencrypt;
        default_type text/plain;
        try_files $uri =404;
    }
    location / { return 503; }
}
```

`nginx -t`成功后才reload。检查外网能读取刚创建的无敏感测试文件，核验后删除该测试文件。IP匹配的server块必须实际处理该请求，不能误用默认站点的webroot。

试申请使用独立配置、工作和日志目录，不覆盖正式证书，也不使用任何deploy hook；它会创建暂存ACME账户和临时验证文件，不是零写入操作：

```sh
sudo install -d -m 700 /root/private/ip-acme-precheck
sudo /snap/bin/certbot certonly --dry-run --non-interactive --agree-tos \
  --register-unsafely-without-email --preferred-profile shortlived \
  --webroot --webroot-path /var/www/letsencrypt --ip-address 8.134.37.202 \
  --config-dir /root/private/ip-acme-precheck/config \
  --work-dir /root/private/ip-acme-precheck/work \
  --logs-dir /root/private/ip-acme-precheck/logs
```

只有退出码0、ACME验证成功才继续。失败就保留维护状态，检查入口/防火墙/时钟；不使用`--standalone`、不停止Nginx、不关闭TLS验证。`--dry-run`使用测试CA，不会产生可给用户使用的正式证书。[Certbot webroot与试运行说明](https://eff-certbot.readthedocs.io/en/stable/using.html)。

正式申请（仅获准窗口执行，邮箱替换为负责人地址）：

```sh
sudo /snap/bin/certbot certonly --non-interactive --agree-tos --email YOUR_EMAIL \
  --preferred-profile shortlived --webroot --webroot-path /var/www/letsencrypt \
  --ip-address 8.134.37.202 --cert-name 8.134.37.202
sudo openssl x509 -in /etc/letsencrypt/live/8.134.37.202/fullchain.pem -noout -dates -ext subjectAltName
```

核对IP SAN包含8.134.37.202、时间正确、证书非测试CA。私钥只由root/Nginx主进程读取，不上传分享。

## 3. 最终Nginx与应用环境

使用`deploy/tenancy-https.conf.example`，固定`server_name 8.134.37.202`和证书路径`/etc/letsencrypt/live/8.134.37.202/{fullchain,privkey}.pem`。`deploy/mobile-routing.conf`的map在http作用域只包含一次。IP不配置HSTS。

80只保留ACME挑战、精确的`/app-downloads/latest.json`与`/app-downloads/PeriodObserver-1.2.0.apk`只读静态下载；其他路径308到HTTPS，不代理登录或业务。443保留手机版路由、API、备份大文件及静态下载。未知Host拒绝；客户端转发头由Nginx覆盖，应用再核对Host和X-Forwarded-Host，不以客户端伪造头提升信任。

```sh
sudo nginx -t
sudo systemctl reload nginx
openssl s_client -connect 8.134.37.202:443 -verify_ip 8.134.37.202 -verify_return_error </dev/null
curl -I https://8.134.37.202/
curl -I http://8.134.37.202/
```

不得用`-k`。HTTP应308；维护时HTTPS503，放行后正常。用sudoedit修改实际EnvironmentFile，保留秘密，只改：

```dotenv
HOST="127.0.0.1"
PORT="3000"
TENANCY_PUBLIC_ORIGIN="https://8.134.37.202"
TENANCY_TRUST_PROXY="1"
TENANCY_BACKEND_ENABLED="1"
```

origin不写额外端口、路径、query或账号。只信任真实回环Nginx，3000不对公网开放。就绪离线命令也接受这个IP origin；环境开关不能代替六阶段就绪标记。本轮没有在生产设置这些值。

放行后的本机负向检查（未就绪时应503）：

```sh
curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' --data '{}' http://127.0.0.1:3000/api/auth/login
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: attacker.example' -H 'X-Forwarded-Proto: https' -H 'X-Forwarded-Host: 8.134.37.202' -H 'Content-Type: application/json' --data '{}' http://127.0.0.1:3000/api/auth/login
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: 8.134.37.202' -H 'X-Forwarded-Proto: https' -H 'X-Forwarded-Host: attacker.example' -H 'Content-Type: application/json' --data '{}' http://127.0.0.1:3000/api/auth/login
```

三项均403；正常HTTPS入口空登录为401。公网伪造Host被Nginx拒绝，伪造转发头被覆盖为真实值，不能取得额外权限。IP单元与真实HTTP集成测试同时覆盖超级管理员和租户用户。

## 4. 每日至少两次续期与每日告警

安装deploy hook（文件内容如下；必须先验证配置再reload）：

```sh
sudo install -d -m 755 /etc/letsencrypt/renewal-hooks/deploy
sudoedit /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
```

```sh
#!/bin/sh
set -eu
/usr/sbin/nginx -t
/usr/bin/systemctl reload nginx
```

```sh
sudo chmod 755 /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
sudo /snap/bin/certbot renew --dry-run --cert-name 8.134.37.202
```

为确保频率，配置独立四次/日任务（每6小时一次，所有证书照常renew）；先核实`/snap/bin/certbot`路径。只运行一套续期timer，避免与snap自带任务重复：

```ini
# /etc/systemd/system/period-observer-cert-renew.service
[Unit]
Description=Renew short-lived IP certificates
[Service]
Type=oneshot
ExecStart=/snap/bin/certbot renew --quiet
```

```ini
# /etc/systemd/system/period-observer-cert-renew.timer
[Unit]
Description=Check IP certificate renewal four times daily
[Timer]
OnCalendar=*-*-* 00,06,12,18:00:00
RandomizedDelaySec=5min
Persistent=true
[Install]
WantedBy=timers.target
```

每日检查使用本仓库`check-ip-certificate.mjs`和三个`period-observer-cert-*`单元：检查IP SAN、生效时间、剩余天数；少于3天、缺文件、解析失败都退出1，写journal并触发`daemon.alert`和本机`wall`告警，不含Webhook，不向真实企业微信群发测试消息。运维监控应采集该failed单元/日志；本机无人登录时不能把wall当作已通知负责人。以下每日监控在current切换至发布目录后启用，避免旧版本缺少脚本；证书签发后应立即配置续期。

```sh
TARGET_RELEASE=/opt/period-observer/releases/tenancy-v1.0.0
sudo install -m 644 "$TARGET_RELEASE/deploy/period-observer-cert-check.service" /etc/systemd/system/
sudo install -m 644 "$TARGET_RELEASE/deploy/period-observer-cert-check.timer" /etc/systemd/system/
sudo install -m 644 "$TARGET_RELEASE/deploy/period-observer-cert-alert@.service" /etc/systemd/system/
sudo systemctl daemon-reload
if systemctl cat snap.certbot.renew.timer >/dev/null 2>&1; then sudo systemctl disable --now snap.certbot.renew.timer; fi
sudo systemctl enable --now period-observer-cert-renew.timer period-observer-cert-check.timer
sudo systemctl start period-observer-cert-check.service
systemctl list-timers '*cert*'
journalctl -u period-observer-cert-check.service -u period-observer-cert-renew.service --since today --no-pager
```

两份renew单元需先保存上述内容。检查timer未来24小时四次续期、每日检查正常；ACME挑战路由持续保留，不能依赖人工每周更新。Rocky保留SELinux Enforcing，核对静态目录标签与`httpd_can_network_connect`，不清空防火墙。

## 5. Android 1.2.0 测试包与过渡期

已修改HOME_URL为`https://8.134.37.202/m`；SitePolicy只认该IP的HTTPS默认443，ExportController仅允许HTTPS消息来源，UpdateManifest只从HTTPS下载清单和APK，network_security_config全局关闭明文。versionCode=3，versionName=1.2.0，包名不变。使用原签名构建，不能创建新密钥。[Android更新签名说明](https://developer.android.com/studio/publish/app-signing)。

测试包仅交用户，不上传服务器、不更改latest.json、不运行发布脚本。真机检查：原1.1.0覆盖安装、账号登录与重开/指纹、CSV导出、检查更新和下载校验；迁移清空会话后需重新登录。**当前生产尚无HTTPS，登录与在线下载不能先验收通过**；等IP证书/隔离HTTPS测试环境准备好再完成网络项。不能放宽证书校验或回退HTTP来通过测试。

获准发布并且真机通过后，HTTPS清单指向`https://8.134.37.202/app-downloads/PeriodObserver-1.2.0.apk`。旧1.1.0接受同IP的HTTPS下载，因此旧HTTP清单可指向该HTTPS包；HTTP仍仅保留清单与这一个APK的精确静态路径作为过渡，绝不代理登录。

过渡关闭条件：确认所有仍使用的旧APK已升级到code≥3，负责人验收新APK的HTTPS更新下载通过，观察旧HTTP清单/APK请求至少7天没有合法使用，负责人明确同意后删除80的两个下载location；其余308保留，**80的ACME挑战必须一直保留**。不能只等7天就自动关闭旧客户端更新路径。

## 6. 本轮生产只读检查

2026-12-11 02:48 UTC：SSH可用；Node24.23.0；外网80 TCP成功、443 ECONNREFUSED。服务器Nginx仅监听80，无443监听；UFW inactive；当前ACME测试路径404、匹配IP的站点没有独立webroot挑战location。snap存在，Certbot未安装，所以`--dry-run`没有执行，不声称ACME已通过。

未读取云端安全组管理权限/凭证，无法直接核验阿里云安全组规则；80连通只证明该测试路径可达，443拒绝不能单独判断安全组允许或拒绝。没有安装Certbot、修改Nginx/安全组/防火墙、停止或重启生产服务，也没有申请正式证书。完整结果见本机`开发交接文档/tenancy-ip-生产只读检查.json`。
