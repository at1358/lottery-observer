# 窗口A：只启用旧版HTTPS与证书监控（待确认，不执行）

本清单只包含窗口A。**负责人确认后才可登录服务器执行。** 不切current、不安装新业务版本、不停止/重启应用或业务tick、不改应用环境文件、不运行迁移或就绪命令。旧版正常登录会按原逻辑写会话，不代表升级数据库。窗口A回滚仅恢复备份的Nginx站点并reload。

参数`MONITOR_COMMIT`、制品SHA256和测试手机公网IPv4必须在执行前核对；本机交付副本已填入提交和摘要。告警机器人只能在服务器编辑环境文件，不能发到聊天、命令行或Git。

## A0. 核对实例、制品与备份，定义唯一回滚命令

服务器root交互终端，禁止`set -x`：

```sh
set -eu
umask 077
NODE_BIN=/opt/period-observer-node/current/bin/node
NGINX_SITE=/etc/nginx/conf.d/period-observer.conf
A_DIR=/root/private/window-a
MONITOR_ROOT=/opt/period-observer-cert-monitor
MONITOR_COMMIT=REPLACE_WITH_REVIEWED_COMMIT
MONITOR_SHA256=REPLACE_WITH_MONITOR_ARCHIVE_SHA256
MONITOR_ARCHIVE="$A_DIR/cert-monitor.tar.gz"
MONITOR_SOURCE="$A_DIR/monitor-source"
BACKUP_DIR="$A_DIR/backup-$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 700 "$A_DIR" "$BACKUP_DIR"
test -f "$NGINX_SITE"
test -x "$NODE_BIN"
systemctl is-active period-observer.service nginx.service period-observer-tick.timer
readlink -f /opt/period-observer/current > "$BACKUP_DIR/current.before"
systemctl show period-observer.service -p MainPID --value > "$BACKUP_DIR/app-pid.before"
systemctl cat period-observer.service period-observer-tick.service > "$BACKUP_DIR/units.before"
cp -p "$NGINX_SITE" "$BACKUP_DIR/period-observer.conf"
nginx -T > "$BACKUP_DIR/nginx.before" 2>&1
rollback_a() {
  cp -p "$BACKUP_DIR/period-observer.conf" "$NGINX_SITE"
  nginx -t && systemctl reload nginx
}
```

检查点：旧应用/timer仍active，current和MainPID记录仅供比较；配置输出保留在0700私有目录，不粘贴分享。确认站点实际路径如不同就停止核对。**后续任何Nginx检查失败均执行`rollback_a`；不执行应用重启或数据库恢复。** 已安装的Certbot/独立监控可保留，不在回滚时卸载或改业务数据。

将本次本机交付的`cert-monitor.tar.gz`上传到`$A_DIR`（只上传监控制品，不上传业务运行包）。在本机另开PowerShell，确认服务器A0目录已建好后执行：

```powershell
$sshKeyPath = Read-Host '请输入本机SSH私钥完整路径（不是私钥正文）'
scp -i $sshKeyPath 'D:\aifx\lottery-observer-github\outputs\window-a-delivery\cert-monitor.tar.gz' root@8.134.37.202:/root/private/window-a/cert-monitor.tar.gz
```

回到同一个服务器终端再执行：

```sh
printf '%s  %s\n' "$MONITOR_SHA256" "$MONITOR_ARCHIVE" | sha256sum -c -
test ! -e "$MONITOR_SOURCE"
install -d -m 700 "$MONITOR_SOURCE"
tar -xzf "$MONITOR_ARCHIVE" -C "$MONITOR_SOURCE"
test "$(cat "$MONITOR_SOURCE/REVISION")" = "$MONITOR_COMMIT"
test ! -e "$MONITOR_ROOT"
install -d -m 755 "$MONITOR_ROOT"
cp -a "$MONITOR_SOURCE/deploy" "$MONITOR_SOURCE/lib" "$MONITOR_ROOT/"
```

检查点：摘要和REVISION吻合；制品只有证书工具/模板及SSRF依赖，没有业务server.js、迁移或数据库。若独立监控目录已有内容，停止人工核对，不覆盖。此步失败无需应用回滚；Nginx尚未改动。

## A1. 安装并核对snap Certbot≥5.4

```sh
command -v snap
if snap list certbot >/dev/null 2>&1; then snap refresh certbot --channel=latest/stable; else snap install --classic certbot; fi
/snap/bin/certbot --version
nginx -v
ss -ltnp '( sport = :80 or sport = :443 )'
```

检查点：Certbot至少5.4（5.3尚不支持IP webroot）；Nginx至少1.19.3以支持proxy_cookie_flags。上次只读检查snap已存在；本次若command -v失败就停止确认操作系统和安装方式，不假设已安装。80/443由负责人在安全组/防火墙确认允许，不清空防火墙、不停止Nginx。工具安装失败则停止，不改应用；安装本身不切换站点。

## A2. 保留HTTP业务，增加ACME webroot

先确认mobile-routing的map在哪里定义：若现有站点内定义，设`MOBILE_MODE=inline`；若在其他http配置中已定义一次，设external。不能重复定义。若位置不明，停止核对。

```sh
MOBILE_MODE=inline
grep -nF 'map $http_user_agent $period_observer_phone' "$NGINX_SITE" || true
WEBROOT=/var/www/letsencrypt
install -d -m 755 "$WEBROOT/.well-known/acme-challenge"
render_a() {
  case "$MOBILE_MODE" in
    inline) cat "$MONITOR_SOURCE/deploy/mobile-routing.conf" "$1" > "$2" ;;
    external) cp "$1" "$2" ;;
    *) echo 'STOP: confirm mobile map location'; return 1 ;;
  esac
}
render_a "$MONITOR_SOURCE/deploy/tenancy-http-window-a.conf.example" "$A_DIR/nginx.http.conf"
install -m 644 "$A_DIR/nginx.http.conf" "$NGINX_SITE"
if ! nginx -t; then rollback_a; exit 1; fi
systemctl reload nginx
PROBE=window-a-$(date +%s)
printf '%s\n' "$PROBE" > "$WEBROOT/.well-known/acme-challenge/$PROBE"
curl --fail -H 'Host: 8.134.37.202' "http://127.0.0.1/.well-known/acme-challenge/$PROBE"
printf '外网核对地址：http://8.134.37.202/.well-known/acme-challenge/%s\n' "$PROBE"
```

检查点：外部电脑/手机打开该地址得到原字符串；原HTTP登录和`/m`仍可用。不能把本机curl当作安全组已验证。确认后仅删本次探针：

```sh
rm -f "$WEBROOT/.well-known/acme-challenge/$PROBE"
```

失败执行`rollback_a`，保持旧HTTP业务，不改应用或数据库。

## A3. 独立目录试申请，再正式申请

```sh
/snap/bin/certbot certonly --dry-run --non-interactive --agree-tos \
  --register-unsafely-without-email --preferred-profile shortlived \
  --webroot --webroot-path "$WEBROOT" --ip-address 8.134.37.202 \
  --config-dir "$A_DIR/acme-test/config" --work-dir "$A_DIR/acme-test/work" --logs-dir "$A_DIR/acme-test/logs"
```

检查点：必须退出0、测试CA验证通过；不安装测试证书、不执行deploy hook。失败停止并执行`rollback_a`；不以standalone抢占80、不关闭TLS验证。

```sh
/snap/bin/certbot certonly --non-interactive --agree-tos \
  --register-unsafely-without-email --preferred-profile shortlived \
  --webroot --webroot-path "$WEBROOT" --ip-address 8.134.37.202 --cert-name 8.134.37.202
openssl x509 -in /etc/letsencrypt/live/8.134.37.202/fullchain.pem -noout -dates -ext subjectAltName
openssl x509 -in /etc/letsencrypt/live/8.134.37.202/fullchain.pem -noout -fingerprint -sha256 > "$BACKUP_DIR/initial-certificate-fingerprint"
```

检查点：正式可信CA、SAN为8.134.37.202、有效期约160小时。命令选择不登记邮箱，依靠独立机器人/监控告警；它不会关闭TLS校验。失败恢复Nginx即可，不安装或恢复任何数据库。

## A4. 开启443反代旧应用，80业务继续保留

```sh
render_a "$MONITOR_SOURCE/deploy/tenancy-https-window-a.conf.example" "$A_DIR/nginx.https.conf"
install -m 644 "$A_DIR/nginx.https.conf" "$NGINX_SITE"
if ! nginx -t; then rollback_a; exit 1; fi
systemctl reload nginx
openssl s_client -connect 8.134.37.202:443 -verify_ip 8.134.37.202 -verify_return_error </dev/null
curl -I https://8.134.37.202/m
curl -I http://8.134.37.202/m
```

检查点：真实证书验证成功，不用`-k`；两种入口都返回旧版页面。443会在Nginx层给observer_session添加Secure/HttpOnly/SameSite=Strict，不改旧应用。用浏览器现有账号检查登录、刷新、`/m`、CSV导出和退出；不把密码、Cookie发到聊天或日志。

```sh
test "$(readlink -f /opt/period-observer/current)" = "$(cat "$BACKUP_DIR/current.before")"
test "$(systemctl show period-observer.service -p MainPID --value)" = "$(cat "$BACKUP_DIR/app-pid.before")"
systemctl is-active period-observer.service period-observer-tick.timer
```

HTTP与HTTPS不保证共享登录状态，可能需分别登录；保留HTTP入口不代表在同一浏览器降级复用Secure Cookie。检查失败执行`rollback_a`，不切current、不重启应用。

## A5. 独立企业微信告警配置（只在服务器编辑）

```sh
"$NODE_BIN" "$MONITOR_ROOT/deploy/configure-cert-alert.mjs"
```

由你在服务器root交互终端隐藏输入独立告警地址；工具先校验再原子写入0600环境文件，仅包含CERT_ALERT_WEBHOOK一项，避免无效环境行被systemd记录。**不要在命令参数、shell历史或聊天填写真实值；不放进/etc/period-observer.env、数据库或租户设置，不复制业务Webhook。** 不使用cat/env/systemctl show Environment打印此值。

```sh
systemd-run --wait --pipe --collect --unit=period-observer-cert-config-check \
  --property=Type=oneshot --property=EnvironmentFile=/etc/period-observer-cert-alert.env \
  "$NODE_BIN" "$MONITOR_ROOT/deploy/cert-alert.mjs" validate
```

检查点：仅输出格式验证成功，不发送消息、不显示地址。只允许官方HTTPS的qyapi.weixin.qq.com。失败重新运行隐藏输入工具修正；Nginx业务不受影响。没有任何Webhook回退到租户配置。

## A6. 安装续期、检查、通知单元

```sh
install -d -m 700 /var/lib/period-observer-cert-monitor
install -d -m 755 /etc/letsencrypt/renewal-hooks/deploy
test ! -e /etc/letsencrypt/renewal-hooks/deploy/period-observer-ip-nginx.sh
install -m 755 "$MONITOR_SOURCE/deploy/reload-nginx-after-cert-renew.sh" /etc/letsencrypt/renewal-hooks/deploy/period-observer-ip-nginx.sh
for unit in period-observer-cert-renew.service period-observer-cert-renew.timer period-observer-cert-check.service period-observer-cert-check.timer period-observer-cert-alert@.service; do
  test ! -e "/etc/systemd/system/$unit"
  install -m 644 "$MONITOR_SOURCE/deploy/$unit" /etc/systemd/system/
done
systemctl daemon-reload
/snap/bin/certbot renew --cert-name 8.134.37.202 --dry-run
/snap/bin/certbot certificates
```

检查点：先人工确认输出仅有本IP证书，没有其他证书依赖snap任务；否则停止核对续期方案，不继续下一段。确认后再执行：

```sh
if systemctl cat snap.certbot.renew.timer >/dev/null 2>&1; then systemctl disable --now snap.certbot.renew.timer; fi
systemctl enable --now period-observer-cert-renew.timer period-observer-cert-check.timer
systemctl start period-observer-cert-check.service
systemctl list-timers '*cert*'
journalctl -u period-observer-cert-check.service -u period-observer-cert-renew.service --since today --no-pager
```

检查点：若文件已存在就停下核对，不能盲目覆盖。续期每6小时，检查每日一次；缺文件、少于3天、续期/重载失败会触发独立机器人，并保留wall/journal。同一问题北京时间每天最多2次发送尝试，网络/平台失败也占次数；跨进程flock串行，配额只保存在私有alerts.json，不含Webhook。正常健康检查不发群消息。本清单没有主动发送测试消息的命令。

hook只在`nginx -t`通过后reload，成功后才记录公开指纹回执；失败会告警。这里的dry-run只证明验证流程，不算真正自动续期，不用`--run-deploy-hooks`或`--force-renewal`制造通过记录。失败保留本机日志、修复监控配置；如需退回旧站仍只执行`rollback_a`。

## A7. 真机验收与定向在线更新

先通过本机文件把既有同签名1.2.0测试包交到手机。检查原1.1.0覆盖安装、HTTPS登录/重开/指纹、CSV导出和退出。不能关闭证书验证来验收。

在线更新使用**独立测试手机公网IPv4白名单**，不覆盖公共latest.json；执行前提供一个可控且不与其他用户共用的出口。没有这个条件就暂停在线更新验收，不能进入下一窗口。Nginx按真实remote_addr判断，不信任客户端X-Forwarded-For；若主机有全局real_ip改写，先核对可信边界。

把已验证同签名的`PeriodObserver-1.2.0.apk`上传到`$A_DIR`。本机PowerShell执行（复用A0本机终端的sshKeyPath）：

```powershell
scp -i $sshKeyPath 'D:\aifx\lottery-observer-github\outputs\android-release\PeriodObserver-1.2.0.apk' root@8.134.37.202:/root/private/window-a/PeriodObserver-1.2.0.apk
```

回服务器终端校验，为测试目录生成清单。先记录公共清单摘要：

```sh
sha256sum /var/www/period-observer-app/latest.json > "$BACKUP_DIR/public-latest.before.sha256"
TESTER_IPV4=REPLACE_WITH_TEST_PHONE_PUBLIC_IPV4
python3 - "$TESTER_IPV4" <<'PY'
import ipaddress,sys
assert ipaddress.ip_address(sys.argv[1]).version==4 and ipaddress.ip_address(sys.argv[1]).is_global
PY
printf '%s  %s\n' c72f963e85dbaf2d871d477b261dcd8ed8120fe951d0b694736a47c1381b29a8 "$A_DIR/PeriodObserver-1.2.0.apk" | sha256sum -c -
install -d -m 755 /var/www/period-observer-apk-test
install -m 644 "$A_DIR/PeriodObserver-1.2.0.apk" /var/www/period-observer-apk-test/
python3 - /var/www/period-observer-apk-test <<'PY'
import hashlib,json,pathlib,sys
root=pathlib.Path(sys.argv[1]); package=root/'PeriodObserver-1.2.0.apk'
value={'versionCode':3,'versionName':'1.2.0','packageName':'com.aifx.observer','url':'https://8.134.37.202/app-downloads/PeriodObserver-1.2.0.apk','sha256':hashlib.sha256(package.read_bytes()).hexdigest(),'size':package.stat().st_size,'notes':'仅测试设备验收，未向全部用户发布'}
(root/'latest.json').write_text(json.dumps(value,ensure_ascii=False),encoding='utf-8')
PY
python3 - "$MONITOR_SOURCE" "$TESTER_IPV4" "$A_DIR/nginx.test-template.conf" <<'PY'
import pathlib,sys
root=pathlib.Path(sys.argv[1]); snippet=(root/'deploy/window-a-apk-test-locations.conf.example').read_text().replace('TESTER_IPV4',sys.argv[2])
text=(root/'deploy/tenancy-https-window-a.conf.example').read_text()
marker='# Optional per-tester APK locations belong here; public latest.json stays unchanged.'
assert text.count(marker)==2
pathlib.Path(sys.argv[3]).write_text(text.replace(marker,snippet))
PY
render_a "$A_DIR/nginx.test-template.conf" "$A_DIR/nginx.test.conf"
install -m 644 "$A_DIR/nginx.test.conf" "$NGINX_SITE"
if ! nginx -t; then rollback_a; exit 1; fi
systemctl reload nginx
sha256sum -c "$BACKUP_DIR/public-latest.before.sha256"
```

检查点：测试出口获取code3清单、能下载HTTPS包；其他出口仍获取原公共清单，直接下载测试包为403。保存原公共清单摘要确认未改。用测试手机上的旧1.1.0走“检查更新→下载→同签名覆盖到1.2.0”，再验证1.2.0的HTTPS更新检查。1.2.0看到code3应显示已是最新版；不存在更高版本时不能伪造code4来声称升级通过。

若定向规则不符或验收失败，执行`rollback_a`；测试文件留在独立目录，不写应用/数据库，回滚配置后不再映射到公网路径。真机未通过不对所有用户发布。

## A8. 保持旧版运行，记录退出条件

确认HTTP/HTTPS旧业务正常，应用current/PID未变，证书监控有效。至少等待**一次由续期timer触发的正式续期**：

```sh
systemctl show period-observer-cert-renew.timer -p LastTriggerUSec -p NextElapseUSecRealtime
journalctl -u period-observer-cert-renew.service --since today --no-pager
cat /var/lib/period-observer-cert-monitor/reload-receipt.json
openssl x509 -in /etc/letsencrypt/live/8.134.37.202/fullchain.pem -noout -fingerprint -sha256
"$NODE_BIN" "$MONITOR_ROOT/deploy/check-ip-certificate.mjs"
```

检查点：新指纹不同于A3的初始指纹，hook回执与新指纹相同，时间对应timer触发且日志无失败；有效期延长。`renew`退出0但显示未到期、仅dry-run通过，都不算已自动续期。通常需观察数天，不强制提前续期。

把真机逐项结果、续期回执和日志摘要交负责人确认。本窗口到此结束，继续运行旧版；不执行数据库升级、就绪设置或HTTP关闭。若需回到窗口A开始前状态，仅执行：

```sh
rollback_a
```

检查旧HTTP业务恢复，current/PID仍是原值；不重启应用、不恢复/改写数据库。证书、独立监控及私有环境文件保留，可继续告警，不把它们混入业务备份或Git。仅HTTPS的1.2.0测试客户端在撤回443后不能继续登录，应暂用旧客户端/浏览器；同一浏览器残留Secure Cookie时需在客户端清除此站点Cookie后重新用HTTP登录，不能用改密码/清库代替。
