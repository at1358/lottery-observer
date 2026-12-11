# 多租户 HTTPS 与 Android 换址

本文件是上线操作说明，不代表已经在生产申请证书、修改Nginx或发布APK。生产当前仍是HTTP单租户；本轮只在服务器私有副本、回环端口和临时证书上验证。

## 1. 域名、证书和端口

先确定正式域名，将DNS A指向8.134.37.202；若没有可用IPv6，不要配置指向其他机器的AAAA。下面 `observer.example.com` 和邮箱必须替换为自己的值，不是可使用的站点。安全组开放80/443；应用只监听127.0.0.1:3000，不对公网开放3000或演练端口。

使用已签发证书时，准备完整证书链和对应私钥，私钥只给root/Nginx主进程读取。也可用Certbot的webroot方式申请，挑战目录保持可被80端口访问。[Nginx官方HTTPS配置](https://nginx.org/en/docs/http/configuring_https_servers.html)、[Let's Encrypt挑战说明](https://letsencrypt.org/docs/challenge-types/)。

Ubuntu24.04：

```sh
sudo apt update
sudo apt install nginx openssl certbot
```

Rocky9（Certbot使用EPEL包，不替换系统Python）：

```sh
sudo dnf install epel-release
sudo dnf install nginx openssl certbot
```

Rocky安装依据见[Rocky官方证书文档](https://docs.rockylinux.org/latest/guides/security/generating_ssl_keys_lets_encrypt/)。不需要用pip改系统Python，也不需要执行来源不明的安装脚本。

在维护窗口先备份当前站点配置，创建挑战目录：

```sh
sudo install -d -m 755 /var/www/letsencrypt/.well-known/acme-challenge
sudo cp -a /etc/nginx/conf.d/period-observer.conf /root/period-observer-http-before-tls.conf
sudoedit /etc/nginx/conf.d/period-observer.conf
```

初次申请证书时，先仅配置下列HTTP块，其他业务路径返回维护响应；不要先引用尚未生成的证书文件：

```nginx
server {
    listen 80;
    server_name observer.example.com;
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/letsencrypt;
        default_type text/plain;
        try_files $uri =404;
    }
    location / { return 503; }
}
```

```sh
sudo nginx -t
sudo systemctl reload nginx
sudo certbot certonly --webroot -w /var/www/letsencrypt -d observer.example.com --email admin@example.com --agree-tos
sudo test -r /etc/letsencrypt/live/observer.example.com/fullchain.pem
sudo test -r /etc/letsencrypt/live/observer.example.com/privkey.pem
```

失败时恢复备份的站点配置，`nginx -t`成功后再reload；停止升级，不开放多租户登录。证书命令不会停止应用服务。申请方法见[Certbot官方webroot说明](https://eff-certbot.readthedocs.io/en/stable/using.html#webroot)。

## 2. 最终Nginx配置

使用本仓库 `deploy/tenancy-https.conf.example`，把域名与证书路径全部替换为正式值，保存为现有站点配置；`deploy/mobile-routing.conf` 的map在http作用域只引入一次，不能与旧配置重复定义。其他站点配置保留，不添加冲突的default_server。

这个模板包含：80挑战目录与308跳转、443 TLS1.2/1.3、未知Host拒绝、手机路由、APK静态下载、2m普通请求、8g流式备份、可信转发头覆盖、备份关闭请求缓冲与访问日志。`Host`和`X-Forwarded-Host`固定为本站域名，`X-Forwarded-Proto`使用Nginx实际scheme，不透传客户端伪造值。HTTP永不代理业务请求。维护标记 `/run/period-observer-maintenance` 存在时HTTPS返回503。

```sh
sudo nginx -t
sudo systemctl reload nginx
sudo openssl s_client -connect observer.example.com:443 -servername observer.example.com -verify_hostname observer.example.com -verify_return_error </dev/null
curl -I http://observer.example.com/
curl -I https://observer.example.com/
```

预期证书验证成功；HTTP为308；HTTPS在维护中为503、放行后为正常页面。不能使用`curl -k`或关闭证书校验来宣称验证通过。HSTS先保持300秒，7天观察成功后再考虑延长。

Rocky启用SELinux时，保留Enforcing：

```sh
sudo setsebool -P httpd_can_network_connect 1
sudo restorecon -Rv /var/www/letsencrypt /var/www/period-observer-app
```

只允许Nginx访问回环应用端口；若主机防火墙已启用，按其既有策略放行http/https，不要清空整套防火墙规则。

## 3. 应用环境与防伪造检查

通过 `systemctl show period-observer -p EnvironmentFiles` 确认实际环境文件，用sudoedit只改下列非秘密项，保留原服务令牌等内容，不打印整份环境：

```dotenv
HOST="127.0.0.1"
PORT="3000"
TENANCY_PUBLIC_ORIGIN="https://observer.example.com"
TENANCY_TRUST_PROXY="1"
TENANCY_BACKEND_ENABLED="1"
```

PUBLIC_ORIGIN必须是唯一HTTPS origin，不能有账号、路径、query或fragment。TRUST_PROXY=1只信任真实回环连接的Nginx；应用以socket事实校验远端，不能通过`X-Forwarded-For:127.0.0.1`改变连接身份。若不用本机代理而用远程负载均衡，不得直接套用此设置，应先单独设计可信代理边界。

升级期间先写环境但保持应用停止。六阶段验收和HTTPS完成后，按runbook执行本机离线就绪命令；单独设置环境变量不会开放升级库。环境变更需在批准的维护窗口启动/重启服务，本轮没有执行。

后端直连的负向检查（仅在服务器本机）：

```sh
curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' --data '{}' http://127.0.0.1:3000/api/auth/login
curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' -H 'X-Forwarded-Proto: http' -H 'X-Forwarded-Host: observer.example.com' --data '{}' http://127.0.0.1:3000/api/auth/login
curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' -H 'X-Forwarded-Proto: https' -H 'X-Forwarded-Host: attacker.example' --data '{}' http://127.0.0.1:3000/api/auth/login
```

放行后的三条均应403，未就绪时为503；不能出现200。公网HTTP即使加伪造头也只能跳转，不能取得会话。经正常HTTPS入口发送空登录JSON应401（进入了正常身份校验）；伪造头会被Nginx覆盖成真实连接信息，不应因此取得额外权限。本机root自己发送正确的可信代理头属于已信任主机范围，不是对公网开放的绕过口。

本轮副本实测：隔离Nginx5443/5444、应用5412；自签测试证书通过明确的`--cacert`验证，正常HTTPS临时测试账号登录200，空登录附伪造头401，HTTP308，后端直接HTTP/错proto/错host均403。没有在生产部署测试证书。

## 4. 续期

```sh
sudo certbot renew --dry-run
sudo install -d -m 755 /etc/letsencrypt/renewal-hooks/deploy
sudoedit /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
```

钩子内容：

```sh
#!/bin/sh
set -eu
nginx -t
systemctl reload nginx
```

```sh
sudo chmod 755 /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
systemctl list-timers '*certbot*'
```

检查发行版是否已有续期timer；已有就沿用，不重复创建。若没有，建立本机Certbot服务/12小时timer执行`certbot renew --quiet`，启用后再次检查最近运行结果。挑战目录在最终HTTP/HTTPS配置中持续保留，续期不用停应用。

仅在确认没有现成续期任务时，创建以下两个文件（先用`command -v certbot`核实ExecStart路径）：

```ini
# /etc/systemd/system/period-observer-cert-renew.service
[Unit]
Description=Renew observer TLS certificates
[Service]
Type=oneshot
ExecStart=/usr/bin/certbot renew --quiet
```

```ini
# /etc/systemd/system/period-observer-cert-renew.timer
[Unit]
Description=Check observer TLS certificates twice daily
[Timer]
OnCalendar=*-*-* 00,12:00:00
RandomizedDelaySec=1h
Persistent=true
[Install]
WantedBy=timers.target
```

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now period-observer-cert-renew.timer
systemctl list-timers period-observer-cert-renew.timer
```

## 5. Android必须同步改哪里

当前APK的地址和白名单写死8.134.37.202。本轮没有域名，不能直接替你发布HTTPS新版；仅服务端重定向不能完成跨域名换址。正式域名确定后改：

1. `android/app/build.gradle`：HOME_URL改为`https://正式域名/m`，提高versionCode（当前2，至少3）和versionName。
2. `SitePolicy.java`：仅信任新HTTPS origin，准确匹配域名和端口；不能只改HOME_URL而保留旧IP判断，也不能改成任意域名都放行。
3. `ExportController.java`：WebMessage导出允许来源改为新HTTPS origin，移除旧HTTP来源。
4. `UpdateManifest.java`：更新清单地址改为`https://正式域名/app-downloads/latest.json`；下载包也必须匹配允许来源。
5. `network_security_config.xml`：关闭明文流量，移除旧IP HTTP例外，使用正常系统CA验证。`MainActivity.java` 的关于信息同步改成新服务器及HTTPS说明。

需要重新构建并签署APK，但应使用原来的签名密钥，不是新建另一把密钥。包名保持`com.aifx.observer`。Android更新需要签名兼容；HTTPS证书与APK签名是两套不同的证书。[Android官方签名说明](https://developer.android.com/studio/publish/app-signing)、[网络安全配置](https://developer.android.com/privacy-and-security/security-config)。

```powershell
# 使用原SigningConfig，不带-CreateSigningKey；签名文件不能提交Git。
./android/build-apk.ps1 -JavaHome 'D:/tools/jdk-17' -SdkRoot 'D:/tools/android-sdk' -SigningConfig 'D:/aifx/lottery-observer-github/outputs/android-signing/signing.json'
```

构建会运行单元/Lint/签名检查，另用真机检查登录、指纹、CSV、同签名覆盖安装和更新下载。未经批准不运行发布脚本或上传签名密钥。

迁移会清空所有会话，原HTTP/IP Cookie也不能迁到新HTTPS域名，Android和网页都要重新登录。建议先通过新HTTPS下载页分发同签名新版；过渡期旧IP仅保留安装包下载/维护提示，不再代理业务登录。旧APK自动更新只信任旧IP时，先在它认可的下载入口分发同签名新版，或让用户通过浏览器打开正式HTTPS下载页安装，不能把旧白名单放宽为全域名。
